# Painel — Entrega 1 da Parte B: o hero vira caixa realizado — Plano de Implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fazer o número grande do hero do Painel ser o **saldo realizado do mês** (caixa de verdade: lançamento pago + baixas de título pela data da baixa), igual, por construção e por teste, à variação do conjunto de caixa (contas com `incluir_no_saldo_geral`, não arquivadas, `tipo <> 'cartao'`), pela definição de `saldo_efetivado_da_conta` e da projeção de 13 semanas; o TOTAL do bloco Caixa pode diferir se cartão estiver incluído no saldo geral (não ocorre em produção na leitura de 02/10) — e parar de afirmar "regime de caixa" sobre uma soma por vencimento.

**Architecture:** Uma migration (`0074`) com **uma** função `fluxo_de_caixa_do_painel(p_espaco, p_competencia) returns jsonb` (`stable security definer`, `search_path` vazio) que soma o MESMO movimento de `saldo_efetivado_da_conta` (lançamento efetivado sem baixa por `data` + baixas por `data_baixa`) no conjunto de contas do caixa, copia o predicado de `transacoes_select` em CADA leitura de `transacoes` e confere as quatro pernas do escopo e o vínculo em cada trecho de leitura, com qualquer alias, num bloco `do $$`. No cliente: um leitor que recusa forma errada, um hook com chave própria, o modelo `modeloResultadoCaixa(FluxoDeCaixaDoPainel)` e texto honesto (rótulo "Previsto", subtítulos). `totais_do_painel` e o bloco Resultado **não mudam**.

**Tech Stack:** PostgreSQL 17.6 (produção) / PGlite 18.3 (teste) · React 19 + TypeScript strict · TanStack Query 5 · Playwright (`playwright/test`) nos projetos `unit`, `visual` e `visual-empresa`.

**Spec:** `docs/superpowers/specs/2026-10-02-painel-caixa-realizado-design.md` (HEAD `b2b5fea`) — decisões D1–D3 do dono e M1–M7 fechadas; **não reabrir**. Leia a spec inteira antes da primeira tarefa; este plano a cita por seção (`§4`, `§5`, `§7`…).

**Contagem de tarefas: 6 de execução e nenhuma de aplicação em produção.** Aplicar a `0074` e publicar é **só com a palavra do dono**, pelo roteiro de toda migration do projeto — a Task 6 deixa o item 89 escrito no `docs/PENDENTE-DO-DONO.md`, e o plano termina em "pronto para aplicar".

---

## Baseline medido antes de começar (02/10/2026, HEAD `b2b5fea`, worktree `contas`)

Serve para distinguir falha **nova** de falha **pré-existente**. Nada abaixo estava vermelho.

- `npx playwright test --project=unit tests/painel-modelos.spec.ts tests/painel-leitores.spec.ts tests/painel-resumos.spec.ts tests/painel-vistas-caixa.spec.ts` (de `app/`): **44 passed, 0 failed (18,4 s)**. Qualquer falha nesses quatro arquivos durante a fase é NOVA.
- `npx tsc -b`: limpo (sem saída). `npm run lint`: **exit 0, 49 avisos**, todos pré-existentes e fora do Painel e da `0074`; a fase não pode acrescentar nenhum (conte as linhas `warning` antes e depois).
- **Ensaio histórico, anterior a esta revisão:** o SQL e os 23 casos originais das Tasks 1 e 2 foram **rodados contra a `0073` no PGlite antes de virar texto deste plano** (**23 passed**) e **de novo a partir do texto do plano**, extraindo os blocos e aplicando-os como a Task 1 (**13 passed**) e a Task 2 original (**23 passed**) mandavam. A Task 2 revisada contém **35 casos**; esse placar histórico não valida os casos acrescentados. Com a `0074` presente, `migration-0073-totais`, `migration-0073-contas-comercial-vendas`, `migration-0073-contratos-faturamento-suporte`, `migration-0072` e `migration-0071-coerencia` dão **88 passed**, e `servicos-paridade-banco`, `migration-0069-sondas`, `migration-0068-assercoes`, `migration-0071-rpcs`, `migration-0069-rollback`, `migration-0050` e `migration-0064` dão **147 passed** — nenhuma colisão de contagem de funções nem de grants.

---

## Global Constraints

Valem para **toda** tarefa, implícitas em cada uma. As tarefas repetem as que mais mordem.

### Onde e como

- Trabalho no worktree `C:\Users\Administrator\Documents\app financ\.claude\worktrees\contas`, branch **`worktree-contas`**. Todo comando de teste, lint e build roda **de dentro de `app/`**.
- **Shell fixo: todos os comandos deste plano são para Git Bash (bash tool), inclusive os da Task 6; não usar PowerShell.** Comandos `git` e de documentação rodam na raiz do worktree; testes, lint e build rodam em `app/`. Ao mudar de passo, confira o diretório e use `cd` no Git Bash.
- **Um commit por tarefa**, no `worktree-contas`, com a mensagem exata que o passo mostra. 🔴 **Nada de `push`, `merge`, `rebase`, `stash`, `reset`, `checkout`, `switch`, `restore`** — o controlador cuida disso. Stage só os arquivos que o passo lista (`git add <arquivo>`), nunca `git add -A`: o worktree tem `.impeccable/` e `app/.impeccable/` não rastreados que não são seus.
- 🔴 **Commit SEM trailer:** nenhum `Co-Authored-By`, nenhuma menção a IA, Claude ou assistente. Mensagem em português **ASCII, uma linha**, no estilo do repo (`feat(painel): ...`, `test(painel): ...`, `docs(painel): ...`).
- 🔴 **Nunca aplicar migration em produção** (ref `ngqebrprfnxbkrcbptns`) e **nunca `git push`**. Nenhum teste cria usuário real; teste de browser intercepta toda rede com `page.route` + `route.fulfill`, **nunca `route.continue`**. Nunca abrir `credenciais-supabase.secret.txt`; nenhum token em arquivo versionado.
- 🔴 **O `CLAUDE.md` do repo NÃO é editado** (teto de 280 linhas).
- 🔴 **Fim de linha: o repo é LF** (e o `.gitattributes` manda `*.sql text eol=lf`; specs leem a migration e ancoram em `\n`). As ferramentas de leitura/edição/criação de arquivo preservam e gravam LF (medido em bytes, 02/10). Não regrave arquivo existente por inteiro com outra ferramenta, e antes de cada commit confira com `git diff --stat`: só as linhas que você mudou — um arquivo inteiro no diff é fim de linha trocado, desfaça. (Não use `grep $'\r'` para conferir: nesta máquina o `$'\r'` não chega ao `grep` e dá falso positivo em todas as linhas.)
- **Modo token (dono, 02/10):** o executor de cada tarefa é Sonnet; o portão por tarefa é **leve** (lint + `tsc -b` + os testes unit dos arquivos tocados); o portão completo é **só da Task 6**; revisão **uma só, no fecho da fase** (não por tarefa); teste de browser = **UMA** spec de fumaça do hero, atualizada (não uma nova).
- **Karpathy:** cirúrgico. Nenhuma abstração nova, nenhum código vizinho tocado. O que o plano não manda mudar não muda.

### Testes

- Unit (Node + PGlite): `npx playwright test --project=unit tests/<arquivo>.spec.ts`. Browser: `npx playwright test --project=visual-empresa tests/visual-empresa/<arquivo>.spec.ts --workers=1` e `--project=visual tests/visual/<arquivo>.spec.ts --workers=1`.
- 🔴 **Todo comando de teste roda em PRIMEIRO PLANO com `timeout: 600000`.** O hook `guarda-teste-em-background` bloqueia suíte em segundo plano ou com timeout menor; se uma rodada puder passar de 10 minutos, fatie por arquivo — **nunca** mande para segundo plano. Por tarefa roda-se **SÓ** o que a tarefa toca, arquivo por arquivo.
- 🔴 **Nunca dois Playwright ao mesmo tempo**, nem Playwright junto de `npm run build`. **`| tail` mascara o exit code**: leia a linha `N passed` / `N failed`, nunca o status do shell.
- O import é **`from 'playwright/test'`** — `@playwright/test` **NÃO** está instalado.
- 🔴 **Todo `expect` negativo tem âncora positiva no MESMO teste** (o cenário prova que o número certo ENTROU, não só que o errado ficou de fora). Cada asserção nova responde no comentário: *"consegue ficar vermelha? por qual entrada?"*.
- 🔴 **Vermelho antes do verde, colado no relatório da tarefa** (`docs/HARNESS.md` §5, regra 1): o teste roda ANTES do código e a saída vermelha vai literal. Onde um caso já nasce verde (o código da tarefa anterior o cobre), o passo diz isso e a âncora é a prova por mutação.
- 🔴 Busca textual em `prosrc` mede comentário junto: toda asserção que procura CÓDIGO recorta linha a linha descartando o que começa com `--` (`regexp_split_to_table(p.prosrc, E'\n')` + `linha !~ '^\s*--'`).
- **As datas saem do banco** (`e.hoje`, `e.competencia`, `dataRel`, `mesRel`), nunca de `new Date()`: o spec roda em qualquer dia, **inclusive no último dia do mês**. Nada pode depender de existir um dia entre hoje e o fim do mês: para "a realizar" do mês corrente use pendente com `data` = fim do mês; para efetivado futuro use o MÊS SEGUINTE. A Task 2 fixa temporariamente `public.hoje_no_espaco(uuid)` no PGlite em `2026-09-30` e `2026-09-01`, guarda `pg_get_functiondef` antes e restaura em `finally`; não muda o relógio da produção.
- Fábricas moram em `app/tests/helpers/`. 🔴 **Nunca importar de um `.spec.ts`** (reimportar registra os `test()` dele de novo).

### Banco (cada regra já custou caro)

- Migration `0074_fluxo_de_caixa_do_painel.sql` e `rollback/0074_down.sql`. **Nada abaixo de `0074` é editado** (`0072`/`0073` imutáveis).
- 🔴 **ASCII puro** no arquivo. Acento só em constante `U&'...\00E7...'` dentro de `declare` (`raise exception U&'...'` direto não compila). Em comentário SQL escreva `--`, `->` e aspas retas; nada de `·`, `—`, `→`.
- 🔴 **Doutrina do nulo:** guarda de parâmetro com perna `is null` explícita e **primeiro** (`22023`); toda checagem de permissão em `if not` vai em **`coalesce(..., false)`** (argumento nulo vira NULL e `if not NULL` não entra no ramo).
- 🔴 `security definer` leva `set search_path = ''` e qualifica tudo com `public.`/`pg_catalog.`; **cast explícito em `date_trunc`**: `pg_catalog.date_trunc('month', x::timestamp)`.
- 🔴 **Marcador `-- 0074 `** (um espaço depois do número) na primeira linha de código do corpo; a asserção M2 cobra.
- 🔴 **Nunca `current_date`**: o "hoje" é `public.hoje_no_espaco(p_espaco)` (a sessão do PostgREST roda em UTC).
- 🔴 **Grant fino depois do martelo da `0016`:** `revoke all ... from public, anon, authenticated` **e só então** `grant execute ... to authenticated`.
- 🔴 **O predicado de escopo é o literal de `transacoes_select`**, em CADA leitura de `transacoes` (qualquer alias), cada perna em linha própria: `espaco_id in (select public.espacos_meus())` e `( espaco_id in (select public.espacos_escopo_tudo()) or setor_id in (select public.meus_setores()) or (setor_id is null and espaco_id in (select public.espacos_sem_setor())) or criado_por = (select auth.uid()) )`. **NUNCA `posso_no_setor`** (responde verdadeiro para setor nulo e, numa SOMA, vaza a linha sem setor de todo o espaço).
- **A regra do dinheiro (spec §4):** perna A = `transacoes` efetivada **sem baixa**, por `data`, valor de face; perna B = `titulo_baixas` por `data_baixa`, `valor_principal + juros + multa` (o **desconto não entra**). Conjunto de caixa = contas do espaço com `incluir_no_saldo_geral`, `not arquivada`, `tipo <> 'cartao'`. Pendente = `saldo_do_titulo(t.id)`, **nunca o `valor`**.
- Dinheiro em **centavos inteiros** (`bigint`, via `public.em_centavos(...)`, chave terminada em `_cent`). Parte que o cargo não alcança volta **`null`, nunca zero**.
- 🔴 **Passada incompleta (`docs/HARNESS.md` §5):** o bloco de auto-verificação **não nasce** na Task 1 — entra completo na Task 2. Asserção que falha dá `raise` e derruba a migration inteira; no meio da construção isso deixaria todos os casos vermelhos pelo mesmo motivo.

### Front

- `lib/` é a **única porta** para o backend; tipos do banco em `app/src/types/database.ts`. 🔴 **Nenhum `as` sobre retorno de RPC** — todo `jsonb` passa por um leitor de `lib/painel/leitores.ts`.
- 🔴 **Nenhum `.reduce(` em arquivo do Painel** (a varredura `painel-sem-soma-de-lista.spec.ts` lê as pastas `painel/`, `graficos/`, `terminal/` e a página como texto). Use `map`/laço.
- Um `.tsx` que exporta componente **não exporta mais nada** (regra `react/only-export-components`).
- **Não mudam:** `registroDeBlocos.ts` (`resultado_caixa` segue `modulo: null`), `PainelPage.tsx`, `CorpoResultado.tsx`, `CorpoUltimosLancamentos.tsx`, `totais_do_painel`, `modeloResultado`, `RioFluxo`.
- `impeccable` fica **de fora** (M6: não há decisão de design nova); `frontend-design` e `taste-skill` estão **banidas** (`docs/HARNESS.md` §11).
- Vocabulário do mapa: o Painel atende **`12.5`** e **`2.5`**; docblocks e nomes de teste citam a numeração.

### Disciplina de execução

- Antes de cada commit: `npm run lint` (sem aviso novo) e `npx tsc -b` (limpo), e os unit dos arquivos tocados.
- Conserte o que leva menos de 5 minutos e está na sua área; o resto vira linha no relatório, não segunda frente (`docs/HARNESS.md` §5, regra 6).
- Divergência que o executor precisar tomar vai **registrada no relatório da tarefa**, nunca calada. Nenhum `TODO`/`FIXME` sem entrada de dívida.

---

## Review Focus

As cinco entradas que mais mordem quem usa o hero e que a spec sugere sem escrever. Cada linha tem o teste que a prende, na tarefa dona do código.

1. **Título de mês anterior pago HOJE** entra no mês da **baixa**, não no do vencimento — o caso que distingue caixa de vencimento. → Task 1, teste *"item 2, Review Focus 1"* (e o invariante do mês fechado, que prova que a parte paga hoje não vaza para o mês fechado).
2. **Baixa parcial:** só o baixado entra; o saldo restante vai para o a realizar (e o título segue não efetivado, com dinheiro já movido). → Task 1, teste *"item 2, Review Focus 2"*.
3. **Último dia do mês / virada de mês e de ano** (hoje = fim do mês): nada quebra e o a realizar não exige um dia "entre". → Task 1: o pendente com `data` = fim do mês nos casos de baixa parcial e de mês futuro, e *"Review Focus 3"* (janeiro compara com dezembro, o ano é só janeiro, o rio atravessa a virada). Task 2: testes determinísticos *"Review Focus 3: hoje fixo"*, com realizado, `a_realizar` e comparação no dia 1 e no último dia. Task 4: o modelo no mês passado e no futuro.
4. **Cargo com escopo de setor** vê só as linhas do seu escopo, o invariante fecha para ele, e **uma perna de transferência interna visível sozinha conta**. → Task 2, testes *"item 10"* (mês corrente e fechado, setor e próprios; `sem_setor` com e sem setores) e *"item 12"*.
5. **Conta arquivada, conta fora do saldo geral e cartão** ficam fora do realizado (inclusive a baixa que caiu numa conta arquivada). → Task 1, testes *"item 5"* e *"item 6"*.

---

## Divergências do plano em relação ao brief e à spec

Descobertas ao ler o código; cada uma está repetida dentro da tarefa que a implementa. Nenhuma reabre decisão do dono.

| # | O que muda | Por quê (lido ou medido) | Tarefa |
|---|---|---|---|
| D-P1 | `fluxoExemplo()` (fixture) nasce na **Task 3**, não na 4 | o teste do leitor, que é da Task 3, precisa dela | 3 |
| D-P2 | A troca de `useTotaisDoPainel` por `useFluxoDeCaixaDoPainel` em `CorpoResultadoCaixa.tsx` vai na **Task 4**, não na 5 | `modeloResultadoCaixa` muda de assinatura; sem a troca, `tsc -b` fica vermelho entre as duas tarefas (o `CorpoResultadoCaixa` é o único chamador) | 4 |
| D-P3 | Sem `ver_contas`, o hero continua (com `mes` e `comparacao`); a linha de previsto e a frase do 7º ponto somem | segue M4 e §7/§9 R4; `registroDeBlocos` fica `modulo: null` | 5 |
| D-P4 | Subtítulo do Resultado: `DRE gerencial por vencimento e gasto por setor` (a spec §6 escreve `DRE gerencial · por vencimento`) | mantém a segunda metade do texto que o bloco já tinha; só a palavra falsa muda | 5 |
| D-P5 | O dia da semana vem do calendário: **02/10/2026 é sexta** | spec §6 e testes usam `sex`/`dom`; não fixar `qui` | 5 |
| D-P6 | `data-testid="painel-projetado"` vira **`painel-previsto`**; a legenda do rio "Projeção" vira **"Previsto"** | o rótulo da linha d mudou, o id e a legenda de uma coisa que agora é "previsto" não podem continuar dizendo "projeção". O texto acessível do `RioFluxo` ("projetado") é componente compartilhado e fica de fora — dívida 333 | 5 |
| D-P7 | A **nota** da linha d fica como está (`+R$ x a receber · −R$ y a pagar até dd/mm`) | M6 pede "a realizar … na nota"; a nota atual já é exatamente o a realizar e é a do mockup aprovado (HARNESS §14) | 5 |
| D-P8 | No a realizar, a "perna A futura" exclui linha de transferência | `transferir_entre_contas` recusa data futura desde a `0069` (22023); não existe transferência efetivada à frente de hoje | 1 |
| D-P9 | Testes de **mutação** da auto-verificação (M4, M5, M6), incluindo cada perna, duplicação compensatória e alias diferente entram na Task 2 | o brief pede a auto-verificação; um bloco `do $$` que nunca foi visto falhar é o falso verde clássico (HARNESS §5, regra 2) | 2 |
| D-P10 | Os docs dizem que as `0072`/`0073` ainda são "a aplicar" (item 87 do pendente) e a spec diz que já estão em produção | a `0074` **chama** `em_centavos`, `periodo_de_comparacao` e `hoje_no_espaco`; o pré-voo do item 89 confere antes de qualquer coisa | 6 |

---

## Estrutura de arquivos

| Arquivo | Ação | Responsabilidade |
|---|---|---|
| `supabase/migrations/0074_fluxo_de_caixa_do_painel.sql` | criar | a função, os grants e (Task 2) o bloco de asserções |
| `supabase/migrations/rollback/0074_down.sql` | criar | `drop function` |
| `app/tests/helpers/painel-fabricas.ts` | modificar | `lancar` aceita `conta?` |
| `app/tests/migration-0074-fluxo-de-caixa.spec.ts` | criar | os casos do banco, o invariante, as guardas, a auto-verificação |
| `app/src/lib/painel/tipos.ts` | modificar | `FluxoDoMes`, `FluxoDeCaixaDoPainel` |
| `app/src/lib/painel/leitores.ts` | modificar | `lerFluxoDeCaixaDoPainel` |
| `app/src/lib/services/painel.ts` | modificar | `buscarFluxoDeCaixaDoPainel` |
| `app/src/lib/hooks/usePainel.ts` | modificar | `useFluxoDeCaixaDoPainel` (já reexportado por `lib/hooks`) |
| `app/src/types/database.ts` | modificar | assinatura da RPC |
| `app/src/features/empresa/components/painel/modelosDosBlocos.ts` | modificar | `modeloResultadoCaixa(FluxoDeCaixaDoPainel)`, `lider`, `liderEhPrevisto` |
| `app/src/features/empresa/components/painel/resumosDoPainel.ts` | modificar | chave e texto do resumo do hero |
| `app/src/features/empresa/components/painel/CorpoResultadoCaixa.tsx` | modificar | lê o hook novo |
| `app/src/features/empresa/components/painel/vistas/VistaResultadoCaixa.tsx` | modificar | rótulos, `painel-previsto`, legenda |
| `app/src/features/empresa/components/painel/subtitulosDoPainel.ts` | modificar | subtítulos do hero e do Resultado |
| `app/src/lib/fitaCaixa.ts` | modificar | só o comentário da linha 9 |
| `app/tests/helpers/painelRespostas.ts`, `painelB2.ts`, `mockPainel.ts` | modificar | fixtures e a RPC nova no mock |
| `app/tests/painel-leitores.spec.ts`, `painel-modelos.spec.ts`, `painel-resumos.spec.ts`, `painel-vistas-caixa.spec.ts` | modificar | migrados para o fluxo |
| `app/tests/painel-invalidacao.spec.ts` | modificar | fluxo e totais invalidados pelo mesmo MutationCache; meta de exceção preservada |
| `app/tests/painel-subtitulos.spec.ts` | criar | os subtítulos novos |
| `app/tests/visual-empresa/painel-novo-fumaca.spec.ts` (a **fumaça**), `painel-hub.spec.ts`, `painel-acumulado-ano.spec.ts`, `recorte-visivel.spec.ts`, `app/tests/visual/empresa-vistas.spec.ts` | modificar | migrados para o fluxo |
| `docs/ROADMAP-EMPRESA.md`, `docs/PENDENTE-DO-DONO.md`, `RETOMAR-AQUI.md` | modificar | fecho documental |

---

### Task 1: SQL do caixa realizado e os testes do núcleo

**Files:**
- Create: `supabase/migrations/0074_fluxo_de_caixa_do_painel.sql`
- Create: `supabase/migrations/rollback/0074_down.sql`
- Create: `app/tests/migration-0074-fluxo-de-caixa.spec.ts`
- Modify: `app/tests/helpers/painel-fabricas.ts:126-150` (`lancar` ganha a opção `conta`)

**Interfaces:**
- Consumes (todas já existem, ver spec §4): `public.saldo_efetivado_da_conta(uuid, date)` (0068:179), `public.saldo_do_titulo(uuid)` (0067), `public.periodo_de_comparacao(date, date)`, `public.em_centavos(numeric)`, `public.hoje_no_espaco(uuid)`, `public.espacos_meus()`, `public.espacos_escopo_tudo()`, `public.meus_setores()`, `public.espacos_sem_setor()`, `public.espacos_onde_posso(public.permissao_cargo)`, `public.transferir_entre_contas(uuid, uuid, numeric, date, text)`.
- Produces: `public.fluxo_de_caixa_do_painel(p_espaco uuid, p_competencia date) returns jsonb`, com esta forma (as tarefas 3 a 5 a leem):

```json
{
  "competencia": "2026-10-01", "hoje": "2026-10-02",
  "mes":        { "entradas_cent": 0, "saidas_cent": 0, "saldo_cent": 0 },
  "comparacao": { "de": "…", "ate": "…", "anterior_de": "…", "anterior_ate": "…",
                  "atual": { "entradas_cent": 0, "saidas_cent": 0, "saldo_cent": 0 },
                  "anterior": { "entradas_cent": 0, "saidas_cent": 0, "saldo_cent": 0 } },
  "ano":        { "entradas_cent": 0, "saidas_cent": 0, "saldo_cent": 0 },
  "serie":      [ { "mes_ref": "2026-05", "entradas_cent": 0, "saidas_cent": 0 } ],
  "a_realizar": { "a_receber_cent": 0, "a_pagar_cent": 0, "previsto_cent": 0 }
}
```
  `comparacao` é `null` em mês futuro; `ano` e `serie` são `null` sem `ver_dre_analises`; `a_realizar` é `null` sem `ver_contas` e em mês **passado**. E `lancar(db, e, { ..., conta?: string })` nas fábricas.

- [ ] **Step 1: Dar à fábrica `lancar` a opção `conta`**

Mudança exata em `app/tests/helpers/painel-fabricas.ts` (a linha do comentário e três linhas da função):

```diff
-/** Um lancamento. `efetivada` padrao `true`; `autor` padrao o dono; `setor` padrao nulo. */
+/** Um lancamento. `efetivada` padrao `true`; `autor` padrao o dono; `setor` padrao nulo; `conta` padrao a conta da empresa. */
 export async function lancar(
@@
     efetivada?: boolean;
     transferencia?: string | null;
     categoria?: string | null;
+    conta?: string;
   },
 ): Promise<string> {
@@
-    [e.espaco, e.conta, o.valor, o.tipo, o.data, o.efetivada ?? true, o.autor ?? e.dono,
+    [e.espaco, o.conta ?? e.conta, o.valor, o.tipo, o.data, o.efetivada ?? true, o.autor ?? e.dono,
      o.setor ?? null, o.transferencia ?? null, o.categoria ?? null],
```

- [ ] **Step 2: Escrever os testes (vermelhos) — `app/tests/migration-0074-fluxo-de-caixa.spec.ts`**

Crie o arquivo com **exatamente** este conteúdo. Ele cobre os itens 1 a 8 da spec §7, a comparação, a virada de ano e o INVARIANTE (mês corrente e mês fechado). Os itens 9 a 12 e a auto-verificação entram na Task 2.

```ts
/**
 * 0074 -- `fluxo_de_caixa_do_painel`: o hero do Painel vira caixa REALIZADO
 * (spec 2026-10-02-painel-caixa-realizado-design, secoes 4, 5 e 7).
 * Microprocessos 12.5 e 2.5.
 *
 * UM banco para o arquivo: cada teste monta a propria empresa. As datas saem do
 * banco (`e.hoje`, `e.competencia`, `dataRel`, `mesRel`), nunca de `new Date()`:
 * o spec roda em qualquer dia, inclusive no ULTIMO dia do mes -- nada aqui
 * depende de existir um dia entre hoje e o fim do mes.
 */
import type { PGlite } from '@electric-sql/pglite';
import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, comoUsuario } from './helpers/pglite-rls';
import { baixar, chamarComo, contaDoTipo, dataRel, empresaDoPainel, lancar, mesRel } from './helpers/painel-fabricas';
import type { EmpresaDoPainel } from './helpers/painel-fabricas';
import { periodoDeComparacao } from '../src/features/empresa/components/painel/formulasDoPainel';

test.describe.configure({ mode: 'serial' });

let db: PGlite;
test.beforeAll(async () => {
  db = await bancoComMigrationsReais();
});
test.afterAll(async () => {
  await db.close();
});

type Perna = { entradas_cent: number; saidas_cent: number; saldo_cent: number };
type Fluxo = {
  competencia: string;
  hoje: string;
  mes: Perna;
  comparacao: null | { de: string; ate: string; anterior_de: string; anterior_ate: string; atual: Perna; anterior: Perna };
  ano: Perna | null;
  serie: { mes_ref: string; entradas_cent: number; saidas_cent: number }[] | null;
  a_realizar: { a_receber_cent: number; a_pagar_cent: number; previsto_cent: number } | null;
};

const fluxo = (uid: string, espaco: string, competencia: string) =>
  chamarComo<Fluxo>(db, uid, 'select public.fluxo_de_caixa_do_painel($1, $2::date) as r', [espaco, competencia]);

async function fimDoMes(competencia: string): Promise<string> {
  return dataRel(db, await mesRel(db, competencia, 1), -1);
}

/** Baixa DIRETO no livro com juros, multa e desconto (a `baixar` da fabrica so aceita o principal). */
async function baixarCom(
  e: EmpresaDoPainel,
  titulo: string,
  o: { principal: number; juros?: number; multa?: number; desconto?: number; data: string; conta?: string },
): Promise<void> {
  await db.query(
    `insert into public.titulo_baixas
       (espaco_id, transacao_id, data_baixa, valor_principal, juros, multa, desconto, conta_id, origem, criado_por)
     values ($1, $2, $3::date, $4, $5, $6, $7, $8, 'manual', $9)`,
    [e.espaco, titulo, o.data, o.principal, o.juros ?? 0, o.multa ?? 0, o.desconto ?? 0, o.conta ?? e.conta, e.dono],
  );
}

/** Transferencia de verdade, pela RPC, COMO o usuario (e assim que o pagamento de fatura nasce). */
async function transferir(uid: string, origem: string, destino: string, valor: number, data: string, descricao: string): Promise<void> {
  await comoUsuario(db, uid, () =>
    db.query('select public.transferir_entre_contas($1, $2, $3, $4::date, $5)', [origem, destino, valor, data, descricao]),
  );
}

/** O conjunto de caixa, lido como superusuario: contas do espaco no saldo geral, nao arquivadas, fora cartao. */
async function contasDeCaixa(e: EmpresaDoPainel): Promise<string[]> {
  const { rows } = await db.query<{ id: string }>(
    `select id from public.contas
      where espaco_id = $1 and incluir_no_saldo_geral and not arquivada and tipo <> 'cartao'`,
    [e.espaco],
  );
  return rows.map((r) => r.id);
}

/**
 * O INVARIANTE: a variacao do caixa que o extrato das Contas ja mostra --
 * soma, no conjunto, de saldo_efetivado_da_conta(c, ate) - saldo_efetivado_da_conta(c, de - 1).
 * Roda COMO o usuario (a funcao aplica o escopo dele), em centavos.
 */
async function variacaoDoCaixa(uid: string, contas: string[], de: string, ate: string): Promise<number> {
  return comoUsuario(db, uid, async () => {
    const { rows } = await db.query<{ v: string }>(
      `select round(coalesce(sum(public.saldo_efetivado_da_conta(c, $2::date)
                                 - public.saldo_efetivado_da_conta(c, $3::date - 1)), 0) * 100)::bigint::text as v
         from unnest($1::uuid[]) as c`,
      [contas, ate, de],
    );
    return Number(rows[0]!.v);
  });
}

test('12.5 (item 1): lancamento pago a mao entra pela perna A -- pendente e mes vizinho ficam fora', async () => {
  const e = await empresaDoPainel(db, 'Fluxo direto');
  const c = e.competencia;
  await lancar(db, e, { tipo: 'entrada', valor: 1000, data: c });
  await lancar(db, e, { tipo: 'saida', valor: 300, data: c });
  await lancar(db, e, { tipo: 'entrada', valor: 500, data: c, efetivada: false });
  await lancar(db, e, { tipo: 'entrada', valor: 50, data: await mesRel(db, c, -1) });
  await lancar(db, e, { tipo: 'entrada', valor: 60, data: await mesRel(db, c, 1) });
  const f = await fluxo(e.dono, e.espaco, c);
  // ANCORA: o que deveria entrar entrou (1.000 de entrada, 300 de saida).
  expect(f.mes).toEqual({ entradas_cent: 100_000, saidas_cent: 30_000, saldo_cent: 70_000 });
  expect(f.competencia).toBe(c);
  expect(f.hoje).toBe(e.hoje);
  // O pendente de 500 NAO e realizado (nem o mes vizinho): vai para o a realizar.
  expect(f.a_realizar).toEqual({ a_receber_cent: 50_000, a_pagar_cent: 0, previsto_cent: 120_000 });
  // O ultimo ponto do rio e o proprio mes.
  expect(f.serie).toHaveLength(6);
  expect(f.serie!.at(-1)).toEqual({ mes_ref: c.slice(0, 7), entradas_cent: 100_000, saidas_cent: 30_000 });
});

test('12.5 (item 2, Review Focus 1): titulo do mes anterior pago HOJE entra no mes da BAIXA, nao no do vencimento', async () => {
  const e = await empresaDoPainel(db, 'Fluxo baixa de outro mes');
  const c = e.competencia;
  const anterior = await mesRel(db, c, -1);
  const titulo = await lancar(db, e, { tipo: 'entrada', valor: 1000, data: await dataRel(db, c, -5), efetivada: false });
  await baixar(db, e, titulo, 1000, e.hoje);
  // Ancora do mes anterior: um lancamento direto que ENTRA la (prova que a consulta do mes anterior funciona).
  await lancar(db, e, { tipo: 'entrada', valor: 40, data: await dataRel(db, anterior, 3) });
  const corrente = await fluxo(e.dono, e.espaco, c);
  expect(corrente.mes.entradas_cent).toBe(100_000);
  // Baixa total: o titulo ficou efetivado e nao ha mais o que realizar.
  expect(corrente.a_realizar!.a_receber_cent).toBe(0);
  const passado = await fluxo(e.dono, e.espaco, anterior);
  // O titulo VENCEU no mes anterior, mas o dinheiro andou HOJE: so os 40 da ancora estao la.
  expect(passado.mes.entradas_cent).toBe(4_000);
});

test('12.5 (item 2, Review Focus 2): baixa parcial -- so o baixado entra; o saldo restante vai para a realizar', async () => {
  const e = await empresaDoPainel(db, 'Fluxo baixa parcial');
  const c = e.competencia;
  const fim = await fimDoMes(c);
  const titulo = await lancar(db, e, { tipo: 'entrada', valor: 1000, data: fim, efetivada: false });
  await baixar(db, e, titulo, 300, e.hoje);
  // ANCORA do cenario: o titulo continua NAO efetivado (baixa parcial), com dinheiro ja movido.
  const { rows } = await db.query<{ efetivada: boolean }>('select efetivada from public.transacoes where id = $1', [titulo]);
  expect(rows[0]!.efetivada).toBe(false);
  const f = await fluxo(e.dono, e.espaco, c);
  expect(f.mes).toEqual({ entradas_cent: 30_000, saidas_cent: 0, saldo_cent: 30_000 });
  // O restante (700) e o SALDO do titulo, nunca o face (1.000).
  expect(f.a_realizar).toEqual({ a_receber_cent: 70_000, a_pagar_cent: 0, previsto_cent: 100_000 });
});

test('12.5 (item 3): juros e multa entram no caixa, o desconto nao', async () => {
  const e = await empresaDoPainel(db, 'Fluxo juros multa desconto');
  const c = e.competencia;
  const titulo = await lancar(db, e, { tipo: 'entrada', valor: 1000, data: c, efetivada: false });
  await baixarCom(e, titulo, { principal: 900, juros: 30, multa: 20, desconto: 100, data: e.hoje });
  const f = await fluxo(e.dono, e.espaco, c);
  // 900 + 30 + 20 = 950. O desconto de 100 abateu o titulo (saldo zero) e nao moveu dinheiro.
  expect(f.mes).toEqual({ entradas_cent: 95_000, saidas_cent: 0, saldo_cent: 95_000 });
  // Titulo liquidado: nada a receber.
  expect(f.a_realizar!.a_receber_cent).toBe(0);
});

test('12.5 (item 4): transferencia interna SOME; o pagamento de fatura (caixa -> cartao) conta como UMA saida', async () => {
  const e = await empresaDoPainel(db, 'Fluxo transferencias');
  const c = e.competencia;
  const banco2 = await contaDoTipo(db, e, { nome: 'Banco 2', tipo: 'banco' });
  const cartao = await contaDoTipo(db, e, { nome: 'Cartao', tipo: 'cartao' });
  await lancar(db, e, { tipo: 'entrada', valor: 1000, data: c });
  await transferir(e.dono, e.conta, banco2, 400, e.hoje, 'Reserva');
  await transferir(e.dono, e.conta, cartao, 250, e.hoje, 'Pagamento de fatura');
  // ANCORA: as QUATRO pernas existem no banco (sem o recorte, entrariam 650 de saida e 400 de entrada).
  const { rows } = await db.query<{ n: number }>(
    'select count(*)::int as n from public.transacoes where espaco_id = $1 and transferencia_id is not null', [e.espaco],
  );
  expect(rows[0]!.n).toBe(4);
  const f = await fluxo(e.dono, e.espaco, c);
  // Entrada de 1.000 (ancora positiva) e UMA saida de 250: a da fatura. A reserva (400) nao aparece.
  expect(f.mes).toEqual({ entradas_cent: 100_000, saidas_cent: 25_000, saldo_cent: 75_000 });
  // E o saldo do hero e a variacao do caixa das Contas.
  expect(await variacaoDoCaixa(e.dono, await contasDeCaixa(e), c, e.hoje)).toBe(75_000);
});

test('12.5 (item 5): compra no cartao NAO entra no caixa (a saida e o pagamento da fatura)', async () => {
  const e = await empresaDoPainel(db, 'Fluxo compra no cartao');
  const c = e.competencia;
  const cartao = await contaDoTipo(db, e, { nome: 'Cartao', tipo: 'cartao' });
  await lancar(db, e, { tipo: 'saida', valor: 90, data: c, conta: cartao });
  await lancar(db, e, { tipo: 'saida', valor: 30, data: c });
  // ANCORA: a compra existe no cartao.
  const { rows } = await db.query<{ n: number }>('select count(*)::int as n from public.transacoes where conta_id = $1', [cartao]);
  expect(rows[0]!.n).toBe(1);
  const f = await fluxo(e.dono, e.espaco, c);
  // So a saida de 30 (conta do conjunto) entrou.
  expect(f.mes).toEqual({ entradas_cent: 0, saidas_cent: 3_000, saldo_cent: -3_000 });
});

test('12.5 (item 6): conta arquivada, conta fora do saldo geral e baixa nelas ficam FORA do realizado', async () => {
  const e = await empresaDoPainel(db, 'Fluxo contas fora');
  const c = e.competencia;
  const arquivada = await contaDoTipo(db, e, { nome: 'Antiga', tipo: 'banco', arquivada: true });
  const foraDoTotal = await contaDoTipo(db, e, { nome: 'Reserva', tipo: 'banco', noTotal: false });
  await lancar(db, e, { tipo: 'entrada', valor: 111, data: c, conta: arquivada });
  await lancar(db, e, { tipo: 'entrada', valor: 222, data: c, conta: foraDoTotal });
  const titulo = await lancar(db, e, { tipo: 'entrada', valor: 333, data: c, efetivada: false });
  await baixarCom(e, titulo, { principal: 333, data: e.hoje, conta: arquivada });
  await lancar(db, e, { tipo: 'entrada', valor: 5, data: c });
  // ANCORA: as tres linhas fora existem; so os 5 da conta do conjunto entram.
  const { rows } = await db.query<{ n: number }>(
    'select count(*)::int as n from public.transacoes where espaco_id = $1', [e.espaco],
  );
  expect(rows[0]!.n).toBe(4);
  const f = await fluxo(e.dono, e.espaco, c);
  expect(f.mes).toEqual({ entradas_cent: 500, saidas_cent: 0, saldo_cent: 500 });
});

test('12.5 (item 7): mes passado nao tem a_realizar; mes futuro tem realizado ZERO e so o previsto', async () => {
  const e = await empresaDoPainel(db, 'Fluxo tres meses');
  const c = e.competencia;
  const passado = await mesRel(db, c, -1);
  const futuro = await mesRel(db, c, 1);
  await lancar(db, e, { tipo: 'entrada', valor: 70, data: await dataRel(db, passado, 2) });
  await lancar(db, e, { tipo: 'saida', valor: 20, data: await fimDoMes(passado) });
  // Atrasado do mes corrente: entra no a realizar do MES CORRENTE, nao no do futuro.
  await lancar(db, e, { tipo: 'entrada', valor: 999, data: c, efetivada: false });
  await lancar(db, e, { tipo: 'entrada', valor: 300, data: futuro, efetivada: false });
  await lancar(db, e, { tipo: 'saida', valor: 100, data: futuro, efetivada: false });

  const doPassado = await fluxo(e.dono, e.espaco, passado);
  // ANCORA: o mes fechado somou o mes INTEIRO (inclusive o ultimo dia).
  expect(doPassado.mes).toEqual({ entradas_cent: 7_000, saidas_cent: 2_000, saldo_cent: 5_000 });
  expect(doPassado.a_realizar).toBeNull();
  expect(doPassado.comparacao).not.toBeNull();

  const doFuturo = await fluxo(e.dono, e.espaco, futuro);
  expect(doFuturo.mes).toEqual({ entradas_cent: 0, saidas_cent: 0, saldo_cent: 0 });
  expect(doFuturo.comparacao).toBeNull();
  // So o que cai DENTRO do mes futuro: 300 a receber e 100 a pagar (o atrasado de 999 fica de fora).
  expect(doFuturo.a_realizar).toEqual({ a_receber_cent: 30_000, a_pagar_cent: 10_000, previsto_cent: 20_000 });

  const doCorrente = await fluxo(e.dono, e.espaco, c);
  // ANCORA do atrasado: ele esta no a realizar do mes corrente.
  expect(doCorrente.a_realizar).toEqual({ a_receber_cent: 99_900, a_pagar_cent: 0, previsto_cent: 99_900 });
});

test('12.5 (item 8): efetivado com data FUTURA nao e realizado -- vai para o a realizar do mes dele', async () => {
  const e = await empresaDoPainel(db, 'Fluxo efetivado futuro');
  const c = e.competencia;
  const futuro = await mesRel(db, c, 1);
  await lancar(db, e, { tipo: 'entrada', valor: 700, data: futuro, efetivada: true });
  await lancar(db, e, { tipo: 'entrada', valor: 10, data: c });
  const doFuturo = await fluxo(e.dono, e.espaco, futuro);
  expect(doFuturo.mes.entradas_cent).toBe(0);
  // ANCORA: os 700 estao la, como a receber.
  expect(doFuturo.a_realizar).toEqual({ a_receber_cent: 70_000, a_pagar_cent: 0, previsto_cent: 70_000 });
  // No mes corrente os 700 nao aparecem (ficam no mes deles): so os 10 do realizado.
  const doCorrente = await fluxo(e.dono, e.espaco, c);
  expect(doCorrente.mes.entradas_cent).toBe(1_000);
  expect(doCorrente.a_realizar).toEqual({ a_receber_cent: 0, a_pagar_cent: 0, previsto_cent: 1_000 });
});

test('2.5 (D20): a comparacao soma os dois periodos da regra, com o realizado cortado em hoje', async () => {
  const e = await empresaDoPainel(db, 'Fluxo comparacao');
  const c = e.competencia;
  const p = periodoDeComparacao(c, e.hoje)!;
  const antFim = await dataRel(db, c, -1);
  const sementes = [
    { data: c, valor: 100 }, { data: e.hoje, valor: 200 },
    { data: p.anterior_de, valor: 10 }, { data: p.anterior_ate, valor: 20 }, { data: antFim, valor: 40 },
  ];
  for (const s of sementes) await lancar(db, e, { tipo: 'entrada', valor: s.valor, data: s.data });
  const soma = (de: string, ate: string) =>
    sementes.filter((s) => s.data >= de && s.data <= ate).reduce((t, s) => t + s.valor * 100, 0);
  const f = await fluxo(e.dono, e.espaco, c);
  expect(f.comparacao).not.toBeNull();
  expect(f.comparacao!.de).toBe(p.de);
  expect(f.comparacao!.ate).toBe(p.ate);
  expect(f.comparacao!.anterior_de).toBe(p.anterior_de);
  expect(f.comparacao!.anterior_ate).toBe(p.anterior_ate);
  expect(f.comparacao!.atual.entradas_cent).toBe(soma(p.de, p.ate));
  expect(f.comparacao!.anterior.entradas_cent).toBe(soma(p.anterior_de, p.anterior_ate));
  // No mes corrente o realizado do mes e o periodo ATUAL (os dois vao ate hoje).
  expect(f.mes.entradas_cent).toBe(soma(c, e.hoje));
  expect(Object.keys(f.comparacao!.atual).sort()).toEqual(['entradas_cent', 'saidas_cent', 'saldo_cent']);
});

test('2.5 (Review Focus 3): virada de mes e de ano -- janeiro compara com dezembro, o ano e so janeiro, o rio atravessa a virada', async () => {
  const e = await empresaDoPainel(db, 'Fluxo janeiro');
  const ano = Number(e.hoje.slice(0, 4)) - 1;
  const jan = `${ano}-01-01`;
  // Dezembro anterior: um titulo que VENCE em dezembro e e pago em janeiro (caixa de janeiro).
  const titulo = await lancar(db, e, { tipo: 'entrada', valor: 100, data: `${ano - 1}-12-20`, efetivada: false });
  await baixar(db, e, titulo, 100, `${ano}-01-15`);
  await lancar(db, e, { tipo: 'entrada', valor: 7, data: `${ano - 1}-12-31` });
  await lancar(db, e, { tipo: 'entrada', valor: 9, data: `${ano}-02-01` });
  const f = await fluxo(e.dono, e.espaco, jan);
  expect(f.mes.entradas_cent).toBe(10_000);
  expect(f.ano?.entradas_cent).toBe(10_000);
  expect(f.comparacao?.anterior_de).toBe(`${ano - 1}-12-01`);
  expect(f.comparacao?.anterior_ate).toBe(`${ano - 1}-12-31`);
  expect(f.comparacao?.anterior.entradas_cent).toBe(700);
  expect(f.serie?.map((s) => s.mes_ref)).toEqual([
    `${ano - 1}-08`, `${ano - 1}-09`, `${ano - 1}-10`, `${ano - 1}-11`, `${ano - 1}-12`, `${ano}-01`,
  ]);
  expect(f.serie?.find((s) => s.mes_ref === `${ano - 1}-12`)?.entradas_cent).toBe(700);
  // Mes passado: nada a realizar.
  expect(f.a_realizar).toBeNull();
});

test('INVARIANTE (mes corrente): o saldo realizado do hero = a variacao do caixa das Contas, com baixas, juros, transferencias e cartao', async () => {
  const e = await empresaDoPainel(db, 'Fluxo invariante corrente');
  const c = e.competencia;
  const anterior = await mesRel(db, c, -1);
  const banco2 = await contaDoTipo(db, e, { nome: 'Banco 2', tipo: 'banco', saldoInicial: 5000 });
  const cartao = await contaDoTipo(db, e, { nome: 'Cartao', tipo: 'cartao' });
  await lancar(db, e, { tipo: 'entrada', valor: 1000, data: c });
  await lancar(db, e, { tipo: 'saida', valor: 300, data: e.hoje, conta: banco2 });
  const receber = await lancar(db, e, { tipo: 'entrada', valor: 800, data: await dataRel(db, anterior, 4), efetivada: false });
  await baixarCom(e, receber, { principal: 500, juros: 12.5, data: e.hoje });
  await baixarCom(e, receber, { principal: 250, multa: 7.25, desconto: 50, data: e.hoje, conta: banco2 });
  const pagar = await lancar(db, e, { tipo: 'saida', valor: 400, data: c, efetivada: false });
  await baixar(db, e, pagar, 150, e.hoje);
  await transferir(e.dono, e.conta, banco2, 600, e.hoje, 'Reserva');
  await transferir(e.dono, banco2, cartao, 220, e.hoje, 'Pagamento de fatura');
  await lancar(db, e, { tipo: 'saida', valor: 90, data: c, conta: cartao });
  const contas = await contasDeCaixa(e);
  expect(contas).toHaveLength(2);
  const f = await fluxo(e.dono, e.espaco, c);
  const variacao = await variacaoDoCaixa(e.dono, contas, c, e.hoje);
  // ANCORA: o cenario produziu movimento (nao e a igualdade vazia 0 = 0).
  expect(variacao).not.toBe(0);
  expect(f.mes.entradas_cent).toBeGreaterThan(0);
  expect(f.mes.saldo_cent).toBe(variacao);
});

test('INVARIANTE (mes fechado): o saldo realizado do mes passado = a variacao do caixa naquele mes', async () => {
  const e = await empresaDoPainel(db, 'Fluxo invariante fechado');
  const c = e.competencia;
  const fechado = await mesRel(db, c, -1);
  const dia = (n: number) => dataRel(db, fechado, n);
  const banco2 = await contaDoTipo(db, e, { nome: 'Banco 2', tipo: 'banco' });
  const cartao = await contaDoTipo(db, e, { nome: 'Cartao', tipo: 'cartao' });
  await lancar(db, e, { tipo: 'entrada', valor: 1000, data: await dia(1) });
  await lancar(db, e, { tipo: 'saida', valor: 300, data: await fimDoMes(fechado), conta: banco2 });
  // Titulo pago em DOIS meses: 400 no mes fechado, o resto so hoje (nao entra no fechado).
  const receber = await lancar(db, e, { tipo: 'entrada', valor: 900, data: await dia(2), efetivada: false });
  await baixarCom(e, receber, { principal: 400, juros: 10, data: await dia(6) });
  await baixarCom(e, receber, { principal: 500, data: e.hoje });
  await transferir(e.dono, e.conta, banco2, 350, await dia(8), 'Reserva');
  await transferir(e.dono, e.conta, cartao, 180, await dia(9), 'Pagamento de fatura');
  await lancar(db, e, { tipo: 'saida', valor: 60, data: await dia(10), conta: cartao });
  const contas = await contasDeCaixa(e);
  const f = await fluxo(e.dono, e.espaco, fechado);
  const variacao = await variacaoDoCaixa(e.dono, contas, fechado, await fimDoMes(fechado));
  expect(variacao).not.toBe(0);
  expect(f.mes.entradas_cent).toBeGreaterThan(0);
  expect(f.mes.saldo_cent).toBe(variacao);
  // E a parte que so andou HOJE nao vazou para o mes fechado.
  expect(f.mes.entradas_cent).toBe(100_000 + 40_000 + 1_000);
});
```

- [ ] **Step 3: Rodar e colar o vermelho**

Run (de `app/`, em primeiro plano, `timeout: 600000`): `npx playwright test --project=unit tests/migration-0074-fluxo-de-caixa.spec.ts`
Expected: **1 failed, 12 did not run** — o arquivo é `serial` (um banco só), então a primeira falha, `function public.fluxo_de_caixa_do_painel(unknown, date) does not exist` (o `$1` chega sem tipo; o resto da mensagem é o mesmo), não deixa as outras doze rodarem. Cole a saída no relatório da tarefa.

- [ ] **Step 4: Criar a migration e o rollback**

`supabase/migrations/0074_fluxo_de_caixa_do_painel.sql` — **o arquivo inteiro, ASCII puro**, sem o bloco de asserções (que entra na Task 2):

```sql
-- 0074_fluxo_de_caixa_do_painel.sql
-- ============================================================================
-- O HERO DO PAINEL VIRA CAIXA REALIZADO (spec
-- docs/superpowers/specs/2026-10-02-painel-caixa-realizado-design.md, secoes 4 e 5).
-- Microprocessos 12.5 (fluxo de caixa) e 2.5 (forecast).
--
-- UMA FUNCAO, UM `jsonb`: `fluxo_de_caixa_do_painel(p_espaco, p_competencia)`.
-- O movimento de caixa e o MESMO de `saldo_efetivado_da_conta` (0068:179-212):
--   perna A -- lancamento efetivado SEM baixa, por `data`, valor de face;
--   perna B -- baixa de titulo, por `data_baixa`, principal + juros + multa
--              (o desconto abate o titulo e nao move dinheiro).
-- O conjunto de contas e o de `projecao_de_caixa` (0071:1038-1043): contas do
-- espaco com `incluir_no_saldo_geral`, nao arquivadas, que nao sao cartao.
--
-- TRANSFERENCIA (M2): a linha de transferencia sai da soma quando a OUTRA
-- perna esta em conta do conjunto E passa no MESMO predicado de escopo. O
-- pagamento de fatura (caixa -> cartao) cruza a fronteira e conta como saida.
--
-- `stable security definer` (spec do Painel, 7.2.1): usa `hoje_no_espaco`
-- (revogada de authenticated). O preco e copiar LITERALMENTE o predicado de
-- `transacoes_select` (0032:285-296) em CADA leitura de `transacoes`; o bloco
-- de assercoes no fim confere o trecho de CADA leitura, com qualquer alias.
--
-- O MARCADOR DESTA MIGRATION E `-- 0074 ` (UM espaco). ASCII PURO: acento em
-- escape Unicode dentro de `declare`.
-- ============================================================================

begin;

create or replace function public.fluxo_de_caixa_do_painel(p_espaco uuid, p_competencia date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $fn$
declare
  c_sem_espaco        constant text := U&'informe a empresa';
  c_sem_competencia   constant text := U&'informe a compet\00EAncia (o 1\00BA dia do m\00EAs)';
  c_competencia_dia_1 constant text := U&'a compet\00EAncia \00E9 sempre o 1\00BA dia do m\00EAs';
  c_sem_vinculo       constant text := U&'voc\00EA n\00E3o participa desta empresa';
  v_hoje        date;
  v_ini_mes_cor date;
  v_fim_mes     date;
  v_ini_ano     date;
  v_ini_serie   date;
  v_piso        date;
  v_teto        date;
  v_piso_ar     date;
  v_cmp_de      date;
  v_cmp_ate     date;
  v_ant_de      date;
  v_ant_ate     date;
  v_ve_dre      boolean;
  v_ve_contas   boolean;
  v_somas       jsonb;
  v_meses       jsonb;
  v_mes         jsonb;
  v_comparacao  jsonb := null;
  v_ano         jsonb := null;
  v_serie       jsonb := null;
  v_a_realizar  jsonb := null;
  v_receber     bigint;
  v_pagar       bigint;
begin
  -- 0074 -- caixa realizado do mes e o previsto: o hero do Painel (12.5, 2.5)
  --  ORDEM DAS GUARDAS (a de totais_do_painel, 0073:217-228): espaco nulo,
  -- competencia nula, dia diferente de 1, vinculo. O `coalesce(..., false)` e
  -- obrigatorio: `null in (select ...)` e NULL e `if not NULL` nao entra no ramo.
  if p_espaco is null then
    raise exception '%', c_sem_espaco using errcode = '22023';
  end if;
  if p_competencia is null then
    raise exception '%', c_sem_competencia using errcode = '22023';
  end if;
  if extract(day from p_competencia) <> 1 then
    raise exception '%', c_competencia_dia_1 using errcode = '22023';
  end if;
  if not coalesce(p_espaco in (select public.espacos_meus()), false) then
    raise exception '%', c_sem_vinculo using errcode = '42501';
  end if;

  v_hoje        := public.hoje_no_espaco(p_espaco);
  v_ini_mes_cor := pg_catalog.date_trunc('month', v_hoje::timestamp)::date;
  v_fim_mes     := (p_competencia + interval '1 month' - interval '1 day')::date;
  v_ini_ano     := pg_catalog.date_trunc('year', p_competencia::timestamp)::date;
  v_ini_serie   := (p_competencia - interval '5 months')::date;
  --  O piso cobre o ano e a serie (o mes anterior da comparacao cai dentro da
  -- serie). O teto e o FIM DO MES cortado em HOJE: realizado nunca olha o futuro.
  v_piso        := least(v_ini_ano, v_ini_serie);
  v_teto        := least(v_fim_mes, v_hoje);
  v_ve_dre      := coalesce(p_espaco in (select public.espacos_onde_posso('ver_dre_analises'::public.permissao_cargo)), false);
  v_ve_contas   := coalesce(p_espaco in (select public.espacos_onde_posso('ver_contas'::public.permissao_cargo)), false);

  select pc.de, pc.ate, pc.anterior_de, pc.anterior_ate
    into v_cmp_de, v_cmp_ate, v_ant_de, v_ant_ate
    from public.periodo_de_comparacao(p_competencia, v_hoje) pc;

  --  O REALIZADO, UMA LEITURA SO (a CTE `caixa` e lida pelas janelas e pela
  -- serie, entao o Postgres a materializa uma vez). Cada leitura de
  -- `transacoes` traz o vinculo e as quatro pernas do escopo, em linhas proprias.
  with conjunto as (
    select ct.id
      from public.contas ct
     where ct.espaco_id = p_espaco
       and ct.incluir_no_saldo_geral
       and not ct.arquivada
       and ct.tipo <> 'cartao'
  ),
  caixa as (
    --  PERNA A: efetivado sem baixa, por `data`, valor de face.
    select t.tipo, t.data as dia, public.em_centavos(t.valor) as cent
      from public.transacoes t
     where t.espaco_id = p_espaco
       and t.conta_id in (select c.id from conjunto c)
       and t.efetivada
       and not exists (select 1 from public.titulo_baixas b where b.transacao_id = t.id)
       and t.data between v_piso and v_teto
       and t.espaco_id in (select public.espacos_meus())
       and ( t.espaco_id in (select public.espacos_escopo_tudo())
             or t.setor_id in (select public.meus_setores())
             or (t.setor_id is null and t.espaco_id in (select public.espacos_sem_setor()))
             or t.criado_por = (select auth.uid()) )
       --  M2: some a linha de transferencia cuja OUTRA perna esta no conjunto e
       -- e VISIVEL pelo mesmo predicado. Quem enxerga so uma perna a soma.
       and not exists (
             select 1
               from public.transacoes o
              where t.transferencia_id is not null
                and o.transferencia_id = t.transferencia_id
                and o.id <> t.id
                and o.conta_id in (select c.id from conjunto c)
                and o.espaco_id in (select public.espacos_meus())
                and ( o.espaco_id in (select public.espacos_escopo_tudo())
                      or o.setor_id in (select public.meus_setores())
                      or (o.setor_id is null and o.espaco_id in (select public.espacos_sem_setor()))
                      or o.criado_por = (select auth.uid()) ))
    union all
    --  PERNA B: baixas, por `data_baixa`, principal + juros + multa. O sinal e
    -- o do TITULO; a conta e a da BAIXA (onde o dinheiro caiu).
    select t.tipo, b.data_baixa as dia, public.em_centavos(b.valor_principal + b.juros + b.multa) as cent
      from public.titulo_baixas b
      join public.transacoes t on t.id = b.transacao_id
     where b.conta_id in (select c.id from conjunto c)
       and t.espaco_id = p_espaco
       and b.data_baixa between v_piso and v_teto
       and t.espaco_id in (select public.espacos_meus())
       and ( t.espaco_id in (select public.espacos_escopo_tudo())
             or t.setor_id in (select public.meus_setores())
             or (t.setor_id is null and t.espaco_id in (select public.espacos_sem_setor()))
             or t.criado_por = (select auth.uid()) )
  ),
  janelas (nome, de, ate) as (
    values ('mes'::text, p_competencia, v_fim_mes),
           ('ano'::text, v_ini_ano, v_fim_mes),
           ('atual'::text, v_cmp_de, v_cmp_ate),
           ('anterior'::text, v_ant_de, v_ant_ate)
  ),
  somas as (
    select j.nome,
           coalesce(sum(x.cent) filter (where x.tipo = 'entrada'::public.tipo_transacao), 0)::bigint as entradas,
           coalesce(sum(x.cent) filter (where x.tipo = 'saida'::public.tipo_transacao), 0)::bigint   as saidas
      from janelas j
      left join caixa x on x.dia between j.de and j.ate
     where j.de is not null
     group by j.nome
  ),
  meses as (
    select pg_catalog.to_char(g.m, 'YYYY-MM') as mes_ref,
           coalesce(sum(x.cent) filter (where x.tipo = 'entrada'::public.tipo_transacao), 0)::bigint as entradas,
           coalesce(sum(x.cent) filter (where x.tipo = 'saida'::public.tipo_transacao), 0)::bigint   as saidas
      from pg_catalog.generate_series(v_ini_serie::timestamp, p_competencia::timestamp, interval '1 month') as g(m)
      left join caixa x on x.dia >= g.m::date and x.dia < (g.m + interval '1 month')::date
     group by g.m
  )
  select (select pg_catalog.jsonb_object_agg(s.nome, pg_catalog.jsonb_build_object(
                   'entradas_cent', s.entradas, 'saidas_cent', s.saidas, 'saldo_cent', s.entradas - s.saidas))
            from somas s),
         (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                   'mes_ref', m.mes_ref, 'entradas_cent', m.entradas, 'saidas_cent', m.saidas) order by m.mes_ref), '[]'::jsonb)
            from meses m)
    into v_somas, v_meses;

  v_mes := v_somas -> 'mes';

  --  Mes futuro: `periodo_de_comparacao` devolve zero linhas e a chave vale null.
  if v_cmp_de is not null then
    v_comparacao := pg_catalog.jsonb_build_object(
      'de', v_cmp_de, 'ate', v_cmp_ate, 'anterior_de', v_ant_de, 'anterior_ate', v_ant_ate,
      'atual', v_somas -> 'atual',
      'anterior', v_somas -> 'anterior');
  end if;

  --  `ano` e `serie` pedem ver_dre_analises; sem o verbo a chave vale null, nunca zero.
  if v_ve_dre then
    v_ano   := v_somas -> 'ano';
    v_serie := v_meses;
  end if;

  --  O A REALIZAR (M5): pede ver_contas e so existe no mes corrente e nos
  -- futuros (mes passado nao tem o que realizar). Mes corrente: pendentes de
  -- qualquer data ate o fim do mes (inclui atrasados) + efetivado a frente de
  -- hoje. Mes futuro: so o que cai DENTRO do mes (piso = a competencia).
  if v_ve_contas and p_competencia >= v_ini_mes_cor then
    v_piso_ar := case when p_competencia > v_ini_mes_cor then p_competencia else '-infinity'::date end;

    with conjunto as (
      select ct.id
        from public.contas ct
       where ct.espaco_id = p_espaco
         and ct.incluir_no_saldo_geral
         and not ct.arquivada
         and ct.tipo <> 'cartao'
    ),
    a_ver as (
      --  Pendente: o SALDO do titulo (baixa parcial nao conta de novo), nunca o face.
      select t.tipo, public.em_centavos(public.saldo_do_titulo(t.id)) as cent
        from public.transacoes t
       where t.espaco_id = p_espaco
         and t.conta_id in (select c.id from conjunto c)
         and not t.efetivada
         and t.transferencia_id is null
         and public.saldo_do_titulo(t.id) > 0
         and t.data between v_piso_ar and v_fim_mes
         and t.espaco_id in (select public.espacos_meus())
         and ( t.espaco_id in (select public.espacos_escopo_tudo())
               or t.setor_id in (select public.meus_setores())
               or (t.setor_id is null and t.espaco_id in (select public.espacos_sem_setor()))
               or t.criado_por = (select auth.uid()) )
      union all
      --  Efetivado com data a frente de hoje: ainda nao e realizado.
      select t.tipo, public.em_centavos(t.valor)
        from public.transacoes t
       where t.espaco_id = p_espaco
         and t.conta_id in (select c.id from conjunto c)
         and t.efetivada
         and t.transferencia_id is null
         and not exists (select 1 from public.titulo_baixas b where b.transacao_id = t.id)
         and t.data > v_hoje
         and t.data between v_piso_ar and v_fim_mes
         and t.espaco_id in (select public.espacos_meus())
         and ( t.espaco_id in (select public.espacos_escopo_tudo())
               or t.setor_id in (select public.meus_setores())
               or (t.setor_id is null and t.espaco_id in (select public.espacos_sem_setor()))
               or t.criado_por = (select auth.uid()) )
    )
    select coalesce(sum(a.cent) filter (where a.tipo = 'entrada'::public.tipo_transacao), 0)::bigint,
           coalesce(sum(a.cent) filter (where a.tipo = 'saida'::public.tipo_transacao), 0)::bigint
      into v_receber, v_pagar
      from a_ver a;

    v_a_realizar := pg_catalog.jsonb_build_object(
      'a_receber_cent', v_receber,
      'a_pagar_cent', v_pagar,
      'previsto_cent', (v_mes ->> 'saldo_cent')::bigint + v_receber - v_pagar);
  end if;

  return pg_catalog.jsonb_build_object(
    'competencia', p_competencia,
    'hoje', v_hoje,
    'mes', v_mes,
    'comparacao', v_comparacao,
    'ano', v_ano,
    'serie', v_serie,
    'a_realizar', v_a_realizar);
end;
$fn$;

revoke all on function public.fluxo_de_caixa_do_painel(uuid, date) from public, anon, authenticated;
grant execute on function public.fluxo_de_caixa_do_painel(uuid, date) to authenticated;

commit;
```

`supabase/migrations/rollback/0074_down.sql`:

```sql
-- rollback/0074_down.sql -- desfaz a 0074_fluxo_de_caixa_do_painel.sql
--  Uma funcao so; nada depende dela (as auxiliares da 0073 ficam).
begin;
drop function if exists public.fluxo_de_caixa_do_painel(uuid, date);
commit;
```

- [ ] **Step 5: Rodar até ficar verde**

Run: `npx playwright test --project=unit tests/migration-0074-fluxo-de-caixa.spec.ts`
Expected: **13 passed**. Se um caso do invariante falhar, **não ajuste o teste**: o `saldo_cent` da função é que tem de bater com `saldo_efetivado_da_conta` — releia as duas pernas e o `not exists` da transferência.

- [ ] **Step 6: Portão leve e commit**

Run: `npm run lint` (exit 0, 49 avisos — nenhum novo) e `npx tsc -b` (limpo).

```bash
git add supabase/migrations/0074_fluxo_de_caixa_do_painel.sql supabase/migrations/rollback/0074_down.sql app/tests/migration-0074-fluxo-de-caixa.spec.ts app/tests/helpers/painel-fabricas.ts
git commit -m "feat(painel): 0074 fluxo_de_caixa_do_painel, o caixa realizado do mes e o previsto"
```

---

### Task 2: Guardas, gradação, escopo e a auto-verificação da migration

**Files:**
- Modify: `supabase/migrations/0074_fluxo_de_caixa_do_painel.sql` (o bloco `do $$` antes do `commit;` final)
- Modify: `app/tests/migration-0074-fluxo-de-caixa.spec.ts` (imports + testes acrescentados ao fim)

**Interfaces:**
- Consumes: a função da Task 1 e as fábricas `membroDoPainel`, `e.doSetorA`, `e.proprios`, `e.semVer`, `e.setorA`, `e.setorB`, `contaDoTipo`.
- Produces: o bloco de asserções M1–M6 da `0074` (a função existe com UMA assinatura; definer/stable/`search_path`/marcador; `execute` só para `authenticated`; sem `current_date` e com `hoje_no_espaco(` em código; **cada leitura de `transacoes`, com qualquer alias, contém o vínculo e as quatro pernas no seu próprio trecho (até a próxima leitura ou o fim)**; os verbos `ver_dre_analises` e `ver_contas` cobrados em código) e os testes que o provam por **mutação**.

- [ ] **Step 1: Acrescentar os testes (guardas, gradação, escopo, auto-verificação, rollback)**

Em `app/tests/migration-0074-fluxo-de-caixa.spec.ts`, **troque o bloco de imports** (a Task 1 usa só o necessário; a Task 2 precisa de mais):

Antes:

```ts
import type { PGlite } from '@electric-sql/pglite';
import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, comoUsuario } from './helpers/pglite-rls';
import { baixar, chamarComo, contaDoTipo, dataRel, empresaDoPainel, lancar, mesRel } from './helpers/painel-fabricas';
```

Depois:

```ts
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PGlite } from '@electric-sql/pglite';
import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, comoUsuario, criarUsuario, erroDe, pastaDasMigrations } from './helpers/pglite-rls';
import {
  baixar,
  chamarComo,
  contaDoTipo,
  dataRel,
  empresaDoPainel,
  lancar,
  membroDoPainel,
  mesRel,
} from './helpers/painel-fabricas';
```

E **acrescente ao FIM do arquivo** (depois do último teste da Task 1):

```ts
test('7.2.2 (item 9): espaco e competencia nulos e competencia fora do dia 1 dao 22023; nao membro 42501', async () => {
  const e = await empresaDoPainel(db, 'Fluxo guardas');
  const estranho = await criarUsuario(db, { email: `estranho-${randomUUID().slice(0, 8)}@painel.local` });
  // ANCORA: a chamada valida responde.
  expect((await fluxo(e.dono, e.espaco, e.competencia)).competencia).toBe(e.competencia);
  const erro = (uid: string, params: unknown[]) =>
    comoUsuario(db, uid, () => erroDe(() => db.query('select public.fluxo_de_caixa_do_painel($1, $2::date)', params)));
  expect((await erro(e.dono, [null, e.competencia])).code).toBe('22023');
  expect((await erro(e.dono, [e.espaco, null])).code).toBe('22023');
  expect((await erro(e.dono, [e.espaco, await dataRel(db, e.competencia, 14)])).code).toBe('22023');
  expect((await erro(estranho, [e.espaco, e.competencia])).code).toBe('42501');
});

test('R1 (item 10): cargo de setor NAO enxerga lancamento nem baixa de outro setor; o proprio setor entra', async () => {
  const e = await empresaDoPainel(db, 'Fluxo escopo');
  const c = e.competencia;
  await lancar(db, e, { tipo: 'entrada', valor: 100, data: c, setor: e.setorA });
  await lancar(db, e, { tipo: 'entrada', valor: 900, data: c, setor: e.setorB });
  await lancar(db, e, { tipo: 'entrada', valor: 5, data: c, setor: e.setorA, autor: e.proprios });
  // Perna B: o titulo do setor A (40) e o do setor B (700), ambos baixados hoje.
  const doA = await lancar(db, e, { tipo: 'saida', valor: 40, data: c, efetivada: false, setor: e.setorA });
  await baixar(db, e, doA, 40, e.hoje);
  const doB = await lancar(db, e, { tipo: 'saida', valor: 700, data: c, efetivada: false, setor: e.setorB });
  await baixar(db, e, doB, 700, e.hoje);

  const dono = await fluxo(e.dono, e.espaco, c);
  expect(dono.mes).toEqual({ entradas_cent: 100_500, saidas_cent: 74_000, saldo_cent: 26_500 });
  // Setor A: 100 + 5 de entrada e a baixa de 40. Nada do setor B (900 e 700).
  const doSetor = await fluxo(e.doSetorA, e.espaco, c);
  expect(doSetor.mes).toEqual({ entradas_cent: 10_500, saidas_cent: 4_000, saldo_cent: 6_500 });
  // Proprios: so o que ele mesmo criou (os 5).
  const proprios = await fluxo(e.proprios, e.espaco, c);
  expect(proprios.mes).toEqual({ entradas_cent: 500, saidas_cent: 0, saldo_cent: 500 });
  // O INVARIANTE vale para quem ve menos: o saldo dele = a variacao do caixa que ELE ve.
  const contas = await contasDeCaixa(e);
  expect(await variacaoDoCaixa(e.doSetorA, contas, c, e.hoje)).toBe(doSetor.mes.saldo_cent);
  expect(await variacaoDoCaixa(e.proprios, contas, c, e.hoje)).toBe(proprios.mes.saldo_cent);
  expect(await variacaoDoCaixa(e.dono, contas, c, e.hoje)).toBe(dono.mes.saldo_cent);
});

for (const escopo of ['doSetorA', 'proprios'] as const) {
  test(`R1 (item 10): INVARIANTE no mes FECHADO para ${escopo}`, async () => {
    const e = await empresaDoPainel(db, `Fluxo fechado ${escopo}`);
    const c = await mesRel(db, e.competencia, -1);
    const fim = await fimDoMes(c);
    const autor = e[escopo];
    await lancar(db, e, { tipo: 'entrada', valor: 100, data: c, setor: e.setorA, autor });
    await lancar(db, e, { tipo: 'entrada', valor: 900, data: c, setor: e.setorB });
    const titulo = await lancar(db, e, { tipo: 'saida', valor: 70, data: c, efetivada: false, setor: e.setorA, autor });
    await baixar(db, e, titulo, 40, fim);
    await baixar(db, e, titulo, 30, e.hoje); // Pago hoje NAO entra no fechado.
    const outro = await lancar(db, e, { tipo: 'saida', valor: 700, data: c, efetivada: false, setor: e.setorB });
    await baixar(db, e, outro, 700, fim);
    const f = await fluxo(autor, e.espaco, c);
    // ANCORA: a linha do escopo entrou (100 direto e 40 baixado). Tirar o corte/escopo muda estes valores.
    expect(f.mes).toEqual({ entradas_cent: 10_000, saidas_cent: 4_000, saldo_cent: 6_000 });
    expect(await variacaoDoCaixa(autor, await contasDeCaixa(e), c, fim)).toBe(6_000);
    expect(f.a_realizar).toBeNull();
  });
}

test('R1 (item 10): sem_setor LIGA na empresa sem setores para membro de escopo setor', async () => {
  const e = await empresaDoPainel(db, 'Fluxo sem setores', { semSetores: true });
  await lancar(db, e, { tipo: 'entrada', valor: 100, data: e.competencia, setor: null });
  const titulo = await lancar(db, e, { tipo: 'saida', valor: 40, data: e.competencia, setor: null, efetivada: false });
  await baixar(db, e, titulo, 40, e.hoje);
  // ANCORA: linhas de OUTRO autor e setor nulo entram nas duas pernas; retirar sem_setor zera tudo.
  const f = await fluxo(e.doSetorA, e.espaco, e.competencia);
  expect(f.mes).toEqual({ entradas_cent: 10_000, saidas_cent: 4_000, saldo_cent: 6_000 });
  expect(await variacaoDoCaixa(e.doSetorA, await contasDeCaixa(e), e.competencia, e.hoje)).toBe(6_000);
});

test('R1 (item 10): sem_setor DESLIGA na empresa COM setores; nulo de outro autor nao vaza', async () => {
  const e = await empresaDoPainel(db, 'Fluxo nulo com setores');
  await lancar(db, e, { tipo: 'entrada', valor: 100, data: e.competencia, setor: e.setorA });
  await lancar(db, e, { tipo: 'entrada', valor: 900, data: e.competencia, setor: null });
  const titulo = await lancar(db, e, { tipo: 'saida', valor: 700, data: e.competencia, setor: null, efetivada: false });
  await baixar(db, e, titulo, 700, e.hoje);
  // ANCORA: os 100 do setor A entram; liberar setor nulo faria aparecer 1.000 de entrada e 700 de saida.
  expect((await fluxo(e.doSetorA, e.espaco, e.competencia)).mes).toEqual({ entradas_cent: 10_000, saidas_cent: 0, saldo_cent: 10_000 });
  expect((await fluxo(e.dono, e.espaco, e.competencia)).mes).toEqual({ entradas_cent: 100_000, saidas_cent: 70_000, saldo_cent: 30_000 });
});

for (const hoje of ['2026-09-30', '2026-09-01']) {
  test(`Review Focus 3: hoje fixo ${hoje} -- realizado, a_realizar e comparacao`, async () => {
    const { rows } = await db.query<{ definicao: string }>(
      "select pg_catalog.pg_get_functiondef('public.hoje_no_espaco(uuid)'::regprocedure) as definicao",
    );
    const original = rows[0]!.definicao;
    try {
      // TEMPORARIO, so neste PGlite serial. Literal vem da lista fechada acima, nunca do usuario.
      await db.exec(`create or replace function public.hoje_no_espaco(p_espaco uuid)
        returns date language sql stable security definer set search_path = ''
        as $$ select date '${hoje}' $$;`);
      const e = await empresaDoPainel(db, `Fluxo hoje fixo ${hoje}`);
      expect(e.hoje).toBe(hoje); // ANCORA: o relogio do banco foi realmente substituido.
      await lancar(db, e, { tipo: 'entrada', valor: 100, data: '2026-09-01' });
      await lancar(db, e, { tipo: 'saida', valor: 30, data: '2026-09-30' });
      await lancar(db, e, { tipo: 'entrada', valor: 50, data: '2026-09-30', efetivada: false });
      await lancar(db, e, { tipo: 'saida', valor: 20, data: '2026-09-30', efetivada: false });
      await lancar(db, e, { tipo: 'entrada', valor: 40, data: '2026-08-01' });
      await lancar(db, e, { tipo: 'saida', valor: 10, data: '2026-08-30' });
      await lancar(db, e, { tipo: 'entrada', valor: 9, data: '2026-08-31' }); // Fora do mesmo periodo no dia 30.
      const f = await fluxo(e.dono, e.espaco, e.competencia);
      const ultimoDia = hoje === '2026-09-30';
      const realizado = { entradas_cent: 10_000, saidas_cent: ultimoDia ? 3_000 : 0, saldo_cent: ultimoDia ? 7_000 : 10_000 };
      // ANCORA positiva nos dois dias: os 100 realizados e os 50 pendentes entram. Retirar o corte falha no dia 1.
      expect(f.mes).toEqual(realizado);
      expect(f.a_realizar).toEqual({ a_receber_cent: 5_000, a_pagar_cent: ultimoDia ? 2_000 : 5_000, previsto_cent: 10_000 });
      expect(f.comparacao).toEqual({
        de: '2026-09-01', ate: hoje, anterior_de: '2026-08-01', anterior_ate: ultimoDia ? '2026-08-30' : '2026-08-01',
        atual: realizado,
        anterior: { entradas_cent: 4_000, saidas_cent: ultimoDia ? 1_000 : 0, saldo_cent: ultimoDia ? 3_000 : 4_000 },
      });
    } finally {
      await db.exec(original);
    }
    const { rows: restaurada } = await db.query<{ definicao: string }>(
      "select pg_catalog.pg_get_functiondef('public.hoje_no_espaco(uuid)'::regprocedure) as definicao",
    );
    expect(restaurada[0]!.definicao).toBe(original);
  });
}

test('D5/M4 (item 11): so vinculo -> mes e comparacao; ver_dre_analises abre ano e serie; ver_contas abre a_realizar', async () => {
  const e = await empresaDoPainel(db, 'Fluxo gradacao');
  const c = e.competencia;
  await lancar(db, e, { tipo: 'entrada', valor: 100, data: c });
  await lancar(db, e, { tipo: 'saida', valor: 30, data: await fimDoMes(c), efetivada: false });
  const soVinculo = e.semVer;
  const comDre = await membroDoPainel(db, e.espaco, { escopo: 'tudo', setor: e.setorA, verbos: ['lancar', 'ver_dre_analises'] });
  const comContas = await membroDoPainel(db, e.espaco, { escopo: 'tudo', setor: e.setorA, verbos: ['lancar', 'ver_contas'] });

  const a = await fluxo(soVinculo, e.espaco, c);
  // ANCORA: o hero responde para quem so tem vinculo (o numero esta la).
  expect(a.mes.entradas_cent).toBe(10_000);
  expect(a.comparacao).not.toBeNull();
  expect(a.ano).toBeNull();
  expect(a.serie).toBeNull();
  expect(a.a_realizar).toBeNull();

  const b = await fluxo(comDre, e.espaco, c);
  expect(b.ano?.entradas_cent).toBe(10_000);
  expect(b.serie).toHaveLength(6);
  expect(b.a_realizar).toBeNull();

  const d = await fluxo(comContas, e.espaco, c);
  expect(d.a_realizar).toEqual({ a_receber_cent: 0, a_pagar_cent: 3_000, previsto_cent: 7_000 });
  expect(d.ano).toBeNull();
  expect(d.serie).toBeNull();
});

test('M2 (item 12): quem enxerga so UMA perna de transferencia interna a soma, e o invariante fecha para ele', async () => {
  const e = await empresaDoPainel(db, 'Fluxo uma perna');
  const c = e.competencia;
  const banco2 = await contaDoTipo(db, e, { nome: 'Banco 2', tipo: 'banco' });
  const par = randomUUID();
  // A perna de SAIDA (conta principal) e do setor A; a de ENTRADA (banco 2) e do setor B.
  await lancar(db, e, { tipo: 'saida', valor: 200, data: c, setor: e.setorA, transferencia: par });
  await lancar(db, e, { tipo: 'entrada', valor: 200, data: c, setor: e.setorB, transferencia: par, conta: banco2 });
  await lancar(db, e, { tipo: 'entrada', valor: 1000, data: c, setor: e.setorA });
  const contas = await contasDeCaixa(e);
  expect(contas).toHaveLength(2);

  // O dono ve as duas pernas, as duas em conta do conjunto: a transferencia some.
  const dono = await fluxo(e.dono, e.espaco, c);
  expect(dono.mes).toEqual({ entradas_cent: 100_000, saidas_cent: 0, saldo_cent: 100_000 });
  // O cargo do setor A ve SO a perna de saida: ela conta (a outra e invisivel para ele).
  const doSetor = await fluxo(e.doSetorA, e.espaco, c);
  expect(doSetor.mes).toEqual({ entradas_cent: 100_000, saidas_cent: 20_000, saldo_cent: 80_000 });
  // O invariante fecha para os dois -- e e por isso que a perna visivel sozinha tem de contar.
  expect(await variacaoDoCaixa(e.dono, contas, c, e.hoje)).toBe(100_000);
  expect(await variacaoDoCaixa(e.doSetorA, contas, c, e.hoje)).toBe(80_000);
});

// -- O catalogo, a autoverificacao e o rollback --------------------------------

const arquivo0074 = () => readFileSync(join(pastaDasMigrations(), '0074_fluxo_de_caixa_do_painel.sql'), 'utf8');

test('7.2.6: no catalogo -- uma assinatura, definer, stable, search_path, marcador, execute certo', async () => {
  const { rows } = await db.query<{ n: number; ok: boolean; auth: boolean; anon: boolean }>(
    `select count(*) over ()::int as n,
            (p.prosecdef and p.provolatile = 's' and 'search_path=""' = any (p.proconfig)
             and p.prosrc like '%-- 0074 %') as ok,
            has_function_privilege('authenticated', p.oid, 'execute') as auth,
            has_function_privilege('anon', p.oid, 'execute') as anon
       from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
      where ns.nspname = 'public' and p.proname = 'fluxo_de_caixa_do_painel'`,
  );
  expect(rows).toEqual([{ n: 1, ok: true, auth: true, anon: false }]);
});

test('o arquivo da migration e ASCII puro (acento so em escape Unicode)', () => {
  const sql = arquivo0074();
  expect(sql.length).toBeGreaterThan(1000);
  // ANCORA: o escape Unicode esta la (o acento existe, so nao como caractere).
  expect(sql).toContain('\\00EA');
  // eslint-disable-next-line no-control-regex
  expect(/^[\x00-\x7F]*$/.test(sql)).toBe(true);
});

/** Aplica a 0074 ALTERADA num banco so ate a 0073 e devolve o erro de Postgres que a autoverificacao levanta. */
async function aplicarAlterada(troca: [string, string]): Promise<string> {
  const original = arquivo0074();
  const alterado = original.replace(troca[0], troca[1]);
  // ANCORA: a troca aconteceu (sem isto, o "vermelho" abaixo poderia ser acaso).
  expect(alterado).not.toBe(original);
  const proprio = await bancoComMigrationsReais(73);
  try {
    await proprio.exec(alterado);
  } catch (erro) {
    return (erro as Error).message;
  } finally {
    await proprio.close();
  }
  throw new Error('a migration alterada deveria ter sido recusada, mas passou');
}

for (const [nome, perna] of [
  ['tudo', 'o.espaco_id in (select public.espacos_escopo_tudo())'],
  ['setor', 'o.setor_id in (select public.meus_setores())'],
  ['sem_setor', '(o.setor_id is null and o.espaco_id in (select public.espacos_sem_setor()))'],
  ['criado_por', 'o.criado_por = (select auth.uid())'],
  ['vinculo', 'o.espaco_id in (select public.espacos_meus())'],
] as const) {
  test(`autoverificacao M5: tirar ${nome} de UMA leitura derruba a migration`, async () => {
    // ANCORA: aplicarAlterada exige que a troca aconteceu; as outras leituras seguem completas.
    const mensagem = await aplicarAlterada([perna, 'false']);
    expect(mensagem).toMatch(/0074 M5/);
    expect(mensagem).toContain('leitura 2 (alias o)');
  });
}

test('autoverificacao M5: duplicar perna em outra leitura NAO compensa a perna ausente', async () => {
  const mensagem = await aplicarAlterada([
    'or o.criado_por = (select auth.uid()) ))',
    'or false )) and (t.criado_por = (select auth.uid()) or true)',
  ]);
  expect(mensagem).toMatch(/0074 M5/);
  expect(mensagem).toContain('leitura 2 (alias o)');
});

test('autoverificacao M5: alias diferente e reconhecido, com e sem uma perna', async () => {
  const original = arquivo0074();
  const renomeado = original.replace(/\bo\./g, 'outra.').replace('from public.transacoes o\n', 'from public.transacoes outra\n');
  expect(renomeado).toContain('from public.transacoes outra\n');
  const proprio = await bancoComMigrationsReais(73);
  try {
    await proprio.exec(renomeado); // ANCORA: leitura completa com alias novo passa.
    const erro = await erroDe(() => proprio.exec(renomeado.replace('outra.criado_por = (select auth.uid())', 'false')));
    expect(erro.message).toMatch(/0074 M5/);
    expect(erro.message).toContain('leitura 2 (alias outra)');
  } finally {
    await proprio.close();
  }
});

test('autoverificacao M6: sem ver_contas cobrado em codigo, a migration cai', async () => {
  const mensagem = await aplicarAlterada([
    "espacos_onde_posso('ver_contas'::public.permissao_cargo)",
    "espacos_onde_posso('ver_dre_analises'::public.permissao_cargo)",
  ]);
  expect(mensagem).toMatch(/0074 M6/);
});

test('autoverificacao M4: current_date em codigo derruba a migration', async () => {
  const mensagem = await aplicarAlterada(['v_hoje        := public.hoje_no_espaco(p_espaco);', 'v_hoje        := current_date;']);
  expect(mensagem).toMatch(/0074 M4/);
});

test('7.2.7: rollback sobe-desce-sobe', async () => {
  const proprio = await bancoComMigrationsReais();
  try {
    const down = readFileSync(join(pastaDasMigrations(), 'rollback', '0074_down.sql'), 'utf8');
    const conta = async () => {
      const { rows } = await proprio.query<{ n: number }>(
        `select count(*)::int as n from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
          where ns.nspname = 'public' and p.proname = 'fluxo_de_caixa_do_painel'`,
      );
      return rows[0]!.n;
    };
    expect(await conta()).toBe(1);
    await proprio.exec(down);
    expect(await conta()).toBe(0);
    await proprio.exec(arquivo0074());
    expect(await conta()).toBe(1);
  } finally {
    await proprio.close();
  }
});
```

- [ ] **Step 2: Rodar — o que já nasce verde e o que tem de nascer vermelho**

Run: `npx playwright test --project=unit tests/migration-0074-fluxo-de-caixa.spec.ts`
Expected: **25 passed, 1 failed, 9 skipped** (35 casos após as adições desta revisão; o ensaio histórico tinha 23 casos). Os casos novos que exercitam o código da Task 1 (guardas, escopo, gradação, uma perna, catálogo, ASCII) já nascem verdes. O vermelho da tarefa é o primeiro teste de auto-verificação, `autoverificacao M5`, com `a migration alterada deveria ter sido recusada, mas passou` — ainda não existe bloco que recuse nada; o arquivo é `serial`, então a primeira falha **pula** os nove seguintes (outras seis mutações M5, `M6`, `M4` e rollback). Cole essa saída no relatório.

- [ ] **Step 3: Prova por mutação dos casos que nasceram verdes (não commitar)**

Os casos de transferência e de escopo precisam provar que **conseguem** ficar vermelhos. Em `supabase/migrations/0074_fluxo_de_caixa_do_painel.sql`, na subconsulta `not exists` da perna A, troque a primeira condição:

```diff
-              where t.transferencia_id is not null
+              where false
```

Run, **um de cada vez** (o arquivo é `serial`: com os dois juntos o segundo seria pulado, não reprovado): `npx playwright test --project=unit tests/migration-0074-fluxo-de-caixa.spec.ts --grep "item 4"` e depois `... --grep "item 12"`.
Expected (medido no ensaio do plano): **1 failed em cada** (a transferência interna deixa de sumir; a perna visível sozinha deixa de se distinguir). Cole a saída. **Desfaça a mutação** (a mesma linha, de volta a `where t.transferencia_id is not null`) e confirme `git diff -- supabase/migrations/0074_fluxo_de_caixa_do_painel.sql` vazio.

- [ ] **Step 4: Escrever o bloco de auto-verificação**

Em `supabase/migrations/0074_fluxo_de_caixa_do_painel.sql`, **troque o final do arquivo** (as duas últimas instruções) pelo bloco de asserções, que fica **sempre por último**:

Antes:

```sql
grant execute on function public.fluxo_de_caixa_do_painel(uuid, date) to authenticated;

commit;
```

Depois:

```sql
grant execute on function public.fluxo_de_caixa_do_painel(uuid, date) to authenticated;

-- === AS ASSERCOES. SEMPRE O ULTIMO EXECUTAVEL ================================
do $$
declare
  c_nome constant text := 'fluxo_de_caixa_do_painel';
  c_sig  constant text := 'public.fluxo_de_caixa_do_painel(uuid, date)';
  -- Vinculo + quatro pernas, com o MESMO alias da leitura examinada.
  c_pernas_regex constant text[] := array[
    '%1$s\.espaco_id\s+in\s+\(select public\.espacos_escopo_tudo\(\)\)',
    '%1$s\.setor_id\s+in\s+\(select public\.meus_setores\(\)\)',
    '\(%1$s\.setor_id is null and %1$s\.espaco_id in \(select public\.espacos_sem_setor\(\)\)\)',
    '%1$s\.criado_por = \(select auth\.uid\(\)\)',
    '%1$s\.espaco_id in \(select public\.espacos_meus\(\)\)'];
  c_pernas_nome constant text[] := array[
    'espacos_escopo_tudo()', 'meus_setores()', 'setor_id is null + espacos_sem_setor()',
    'criado_por = (select auth.uid())', 'espaco_id in (select espacos_meus())'];
  c_verbos constant text[] := array['ver_dre_analises', 'ver_contas'];
  v_n        integer;
  v_leituras integer := 0;
  v_corpo    text;
  v_trecho   text;
  v_alias    text;
  v_perna    integer;
  v_verbo    text;
begin
  -- M1. A funcao existe com UMA assinatura (sobrecarga calada, 0071:767-769).
  select count(*) into v_n
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = c_nome;
  if v_n <> 1 then
    raise exception '0074 M1: % tem % assinaturas (esperava 1)', c_nome, v_n;
  end if;

  -- M2. security definer, stable, search_path vazio, marcador.
  select count(*) into v_n
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = c_nome
     and p.prosecdef and p.provolatile = 's'
     and 'search_path=""' = any (p.proconfig)
     and p.prosrc like '%-- 0074 %';
  if v_n <> 1 then
    raise exception '0074 M2: % nao e definer/stable/search_path/marcada', c_nome;
  end if;

  -- M3. execute: authenticated SIM, anon NAO.
  if not has_function_privilege('authenticated', c_sig, 'execute') then
    raise exception '0074 M3: % sem execute para authenticated', c_sig;
  end if;
  if has_function_privilege('anon', c_sig, 'execute') then
    raise exception '0074 M3: % com execute para anon', c_sig;
  end if;

  -- M4. Nenhum `current_date` em CODIGO (a sessao do PostgREST e UTC), e a
  -- ANCORA: a funcao chama hoje_no_espaco em codigo.
  select count(*) into v_n
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = c_nome
     and exists (select 1 from pg_catalog.regexp_split_to_table(p.prosrc, E'\n') as linha
                  where linha ~* '\mcurrent_date\M' and linha !~ '^\s*--');
  if v_n <> 0 then
    raise exception '0074 M4: % usa current_date em codigo', c_nome;
  end if;
  select count(*) into v_n
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = c_nome
     and exists (select 1 from pg_catalog.regexp_split_to_table(p.prosrc, E'\n') as linha
                  where linha ~ 'hoje_no_espaco\(' and linha !~ '^\s*--');
  if v_n <> 1 then
    raise exception '0074 M4: % nao chama hoje_no_espaco em codigo', c_nome;
  end if;

  -- M5. Segmenta por CADA (from|join) public.transacoes <alias>, qualquer alias.
  -- O trecho termina na proxima leitura ou no fim; contagens globais nao provam escopo.
  select pg_catalog.string_agg(linha, E'\n' order by ordem) into v_corpo
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace,
         pg_catalog.regexp_split_to_table(p.prosrc, E'\n') with ordinality as l(linha, ordem)
   where n.nspname = 'public' and p.proname = c_nome and linha !~ '^\s*--';
  foreach v_trecho in array pg_catalog.regexp_split_to_array(
    v_corpo, '(?=\m(?:from|join)\s+public\.transacoes\s+[a-z_][a-z0-9_]*\M)', 'i'
  ) loop
    v_alias := (pg_catalog.regexp_match(
      v_trecho, '^\m(?:from|join)\s+public\.transacoes\s+([a-z_][a-z0-9_]*)\M', 'i'
    ))[1];
    if v_alias is null then continue; end if; -- Prefixo antes da primeira leitura.
    v_leituras := v_leituras + 1;
    for v_perna in 1 .. pg_catalog.cardinality(c_pernas_regex) loop
      if v_trecho !~* pg_catalog.format(c_pernas_regex[v_perna], v_alias) then
        raise exception '0074 M5: % leitura % (alias %) sem % no seu trecho',
          c_nome, v_leituras, v_alias, c_pernas_nome[v_perna];
      end if;
    end loop;
  end loop;
  if v_leituras < 1 then
    raise exception '0074 M5: % nao tem nenhuma leitura de transacoes reconhecida', c_nome;
  end if;

  -- M6. A funcao cobra `espacos_onde_posso('<verbo>'` em CODIGO, um por verbo.
  foreach v_verbo in array c_verbos loop
    select count(*) into v_n
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = c_nome
       and exists (select 1 from pg_catalog.regexp_split_to_table(p.prosrc, E'\n') as linha
                    where linha ~ ('espacos_onde_posso\(''' || v_verbo || '''')
                      and linha !~ '^\s*--');
    if v_n <> 1 then
      raise exception '0074 M6: % nao cobra % em codigo', c_nome, v_verbo;
    end if;
  end loop;
end $$;

commit;
```

- [ ] **Step 5: Rodar até ficar verde, e as vizinhas**

Run: `npx playwright test --project=unit tests/migration-0074-fluxo-de-caixa.spec.ts`
Expected: **35 passed**.

Depois, para pegar colisão de catálogo (contagem de funções, listas de grants):
`npx playwright test --project=unit tests/migration-0073-totais.spec.ts tests/migration-0073-contas-comercial-vendas.spec.ts tests/migration-0073-contratos-faturamento-suporte.spec.ts tests/migration-0072.spec.ts tests/migration-0071-coerencia.spec.ts`
Expected (medido no rascunho): **88 passed**. Se algum falhar por causa da `0074`, o conserto é no **teste vizinho** (um nome de função numa lista) — nunca editar a `0073`.

- [ ] **Step 6: Portão leve e commit**

Run: `npm run lint` (nenhum aviso novo) e `npx tsc -b`.

```bash
git add supabase/migrations/0074_fluxo_de_caixa_do_painel.sql app/tests/migration-0074-fluxo-de-caixa.spec.ts
git commit -m "test(painel): 0074 guardas, gradacao, escopo e auto-verificacao por mutacao"
```

---

### Task 3: Camada de dados do front (tipo, leitor, serviço, hook)

**Files:**
- Modify: `app/src/lib/painel/tipos.ts` (depois de `TotaisDoPainel`)
- Modify: `app/src/lib/painel/leitores.ts` (import de tipos + novas funções antes de `lerCentro`)
- Modify: `app/src/lib/services/painel.ts`
- Modify: `app/src/lib/hooks/usePainel.ts`
- Modify: `app/src/types/database.ts:2640`
- Modify: `app/tests/helpers/painelRespostas.ts` (nova `fluxoExemplo()`)
- Modify: `app/tests/painel-leitores.spec.ts`
- Modify: `app/tests/painel-invalidacao.spec.ts`

**Interfaces:**
- Consumes: a RPC da Task 1 (forma acima) e os helpers privados de `leitores.ts` (`objeto`, `campo`, `lista`, `texto`, `int`, `dt`, `lerComparacao`).
- Produces: `FluxoDoMes`, `FluxoDeCaixaDoPainel` (tipos); `lerFluxoDeCaixaDoPainel(v: unknown): FluxoDeCaixaDoPainel`; `buscarFluxoDeCaixaDoPainel(espacoId: UUID, competencia: DataISO): Promise<FluxoDeCaixaDoPainel>`; `useFluxoDeCaixaDoPainel(competencia: DataISO)` (chave `[...CHAVE_PAINEL, espacoId, 'fluxo', competencia, hoje]`); `fluxoExemplo(): FluxoDeCaixaDoPainel` — as Tasks 4 e 5 consomem essas interfaces. **Divergência D-P1:** a fixture nasce aqui porque o teste do leitor a usa.

- [ ] **Step 1: A fixture `fluxoExemplo()`**

Em `app/tests/helpers/painelRespostas.ts`, acrescente `FluxoDeCaixaDoPainel` ao `import type { ... } from '../../src/lib/painel/tipos'` (em ordem alfabética, antes de `ItemDoHoje`) e, **antes** de `export function orcadoExemplo`, a função abaixo. Os números são os do hero de `totaisExemplo()` (setembro/2026, hoje 27/09) — o previsto fecha a conta: `2.500.000 + 800.000 − 300.000 = 3.000.000`.

```ts
/** O hero (`fluxo_de_caixa_do_painel`, 0074): os mesmos numeros do hero de `totaisExemplo()`, agora como caixa REALIZADO. */
export function fluxoExemplo(): FluxoDeCaixaDoPainel {
  return {
    competencia: COMPETENCIA_EXEMPLO,
    hoje: HOJE_EXEMPLO,
    mes: { entradas_cent: 5_000_000, saidas_cent: 2_500_000, saldo_cent: 2_500_000 },
    comparacao: {
      de: '2026-09-01', ate: '2026-09-27', anterior_de: '2026-08-01', anterior_ate: '2026-08-27',
      atual: { entradas_cent: 4_800_000, saidas_cent: 2_300_000, saldo_cent: 2_500_000 },
      anterior: { entradas_cent: 4_000_000, saidas_cent: 2_400_000, saldo_cent: 1_600_000 },
    },
    ano: { entradas_cent: 40_000_000, saidas_cent: 30_000_000, saldo_cent: 10_000_000 },
    serie: [
      { mes_ref: '2026-04', entradas_cent: 3_000_000, saidas_cent: 2_000_000 },
      { mes_ref: '2026-05', entradas_cent: 3_500_000, saidas_cent: 2_200_000 },
      { mes_ref: '2026-06', entradas_cent: 4_000_000, saidas_cent: 2_600_000 },
      { mes_ref: '2026-07', entradas_cent: 3_800_000, saidas_cent: 2_900_000 },
      { mes_ref: '2026-08', entradas_cent: 4_200_000, saidas_cent: 2_400_000 },
      { mes_ref: '2026-09', entradas_cent: 5_000_000, saidas_cent: 2_500_000 },
    ],
    a_realizar: { a_receber_cent: 800_000, a_pagar_cent: 300_000, previsto_cent: 3_000_000 },
  };
}
```

- [ ] **Step 2: Escrever os testes do leitor (vermelhos)**

Em `app/tests/painel-leitores.spec.ts`: acrescente `lerFluxoDeCaixaDoPainel,` à lista de imports de `'../src/lib/painel/leitores'` (antes de `lerLinhaDePreferencias,`) e `fluxoExemplo,` à de `'./helpers/painelRespostas'` (primeira da lista). Depois, **antes** do teste `test('6.11/6.3/6.5/6.6/6.7: os resumos aceitam o exemplo inteiro', ...)`, acrescente:

```ts
test('6.2 (0074): fluxo de caixa -- aceita a forma certa; ano, serie, a_realizar e comparacao null leem null', () => {
  // ANCORA POSITIVA: o exemplo inteiro passa e volta igual.
  expect(lerFluxoDeCaixaDoPainel(doFio(fluxoExemplo()))).toEqual(fluxoExemplo());
  // As partes que o cargo nao alcanca (e o mes futuro) chegam null -- e leem null, nunca zero.
  const semAlcance = { ...fluxoExemplo(), ano: null, serie: null, a_realizar: null, comparacao: null };
  expect(lerFluxoDeCaixaDoPainel(doFio(semAlcance))).toEqual(semAlcance);
});

test('6.2 (0074): fluxo de caixa -- chave ausente, centavo fracionado e mes_ref ruim sao recusados', () => {
  // A parte sem alcance vem null, nunca some: chave AUSENTE e desvio.
  const { a_realizar: _fora, ...semChave } = fluxoExemplo();
  expect(() => lerFluxoDeCaixaDoPainel(doFio(semChave))).toThrow(ErroDeFormaDoPainel);
  expect(() => lerFluxoDeCaixaDoPainel(doFio(semChave))).toThrow(/a_realizar/);
  const fracionado = doFio(fluxoExemplo()) as { mes: Record<string, unknown> };
  fracionado.mes.saldo_cent = 12.5;
  expect(() => lerFluxoDeCaixaDoPainel(fracionado)).toThrow(/mes\.saldo_cent/);
  const mesRuim = doFio(fluxoExemplo()) as { serie: Record<string, unknown>[] };
  mesRuim.serie[0]!.mes_ref = '2026/04';
  expect(() => lerFluxoDeCaixaDoPainel(mesRuim)).toThrow(/mes_ref/);
  // ANCORA: o texto de digitos do bigint (o que o PostgREST pode entregar) converte.
  const comTexto = doFio(fluxoExemplo()) as { mes: Record<string, unknown> };
  comTexto.mes.entradas_cent = '5000000';
  expect(lerFluxoDeCaixaDoPainel(comTexto).mes.entradas_cent).toBe(5_000_000);
});
```

Antes da implementação, leia `app/src/lib/query-client.ts` e `app/tests/painel-invalidacao.spec.ts`: o `onSuccess` global invalida `CHAVE_PAINEL`, exceto `META_NAO_INVALIDA_PAINEL`. Acrescente ao teste existente (reutiliza seus imports e `mutar`):

```ts
test('0074: gravacao de lancamento/baixa invalida fluxo e totais pelo MESMO MutationCache', async () => {
  const espacoId = 'fluxo-invalidacao';
  const competencia = '2026-09-01';
  const hoje = '2026-09-26';
  const chaves = [
    [...CHAVE_PAINEL, espacoId, 'totais', competencia],
    [...CHAVE_PAINEL, espacoId, 'fluxo', competencia, hoje],
  ];
  try {
    for (const chave of chaves) {
      queryClient.setQueryData(chave, { ok: true });
      expect(queryClient.getQueryState(chave)?.isInvalidated).toBe(false);
    }
    await mutar(); // Mesmo caminho global das gravacoes de lancamento e baixa.
    for (const chave of chaves) expect(queryClient.getQueryState(chave)?.isInvalidated).toBe(true);
  } finally {
    for (const chave of chaves) queryClient.removeQueries({ queryKey: chave, exact: true });
  }
});

test('0074: META_NAO_INVALIDA_PAINEL preserva fluxo e totais; mutacao comum os invalida', async () => {
  const espacoId = 'fluxo-meta';
  const competencia = '2026-09-01';
  const hoje = '2026-09-26';
  const chaves = [
    [...CHAVE_PAINEL, espacoId, 'totais', competencia],
    [...CHAVE_PAINEL, espacoId, 'fluxo', competencia, hoje],
  ];
  try {
    for (const chave of chaves) {
      queryClient.setQueryData(chave, { ok: true });
      expect(queryClient.getQueryState(chave)?.data).toEqual({ ok: true }); // ANCORA: consultas existem.
    }
    await mutar({ ...META_NAO_INVALIDA_PAINEL });
    for (const chave of chaves) expect(queryClient.getQueryState(chave)?.isInvalidated).toBe(false);
    await mutar(); // ANCORA positiva: retirar a guarda de meta ou a invalidacao deixa este teste vermelho.
    for (const chave of chaves) expect(queryClient.getQueryState(chave)?.isInvalidated).toBe(true);
  } finally {
    for (const chave of chaves) queryClient.removeQueries({ queryKey: chave, exact: true });
  }
});
```

Estes dois casos já nascem verdes: exercitam a invalidação real existente, sem mudar `query-client.ts`. A primeira consulta prova a paridade com totais, a segunda leva competência e hoje exatamente como o hook novo.

- [ ] **Step 3: Rodar e colar o vermelho**

Run: `npx playwright test --project=unit tests/painel-leitores.spec.ts`
Expected: **os dois testes novos falham** com `lerFluxoDeCaixaDoPainel is not a function` (o leitor ainda não existe); os demais passam. Cole a saída.

- [ ] **Step 4: Tipos e leitor**

`app/src/lib/painel/tipos.ts` — logo **depois** da `interface TotaisDoPainel` (e antes de `CentroOrcado`):

```ts
/** Uma janela do fluxo de caixa REALIZADO (0074): centavos inteiros. */
export interface FluxoDoMes {
  entradas_cent: number;
  saidas_cent: number;
  saldo_cent: number;
}

/**
 * `fluxo_de_caixa_do_painel` (0074) -- o hero: caixa REALIZADO do mes (lancamento
 * pago + baixas pela data da baixa) e o previsto. `comparacao` e `null` em mes
 * futuro; `ano` e `serie` exigem `ver_dre_analises`; `a_realizar` exige
 * `ver_contas` e so existe no mes corrente e nos futuros.
 */
export interface FluxoDeCaixaDoPainel {
  competencia: DataISO;
  hoje: DataISO;
  mes: FluxoDoMes;
  comparacao: Comparacao<FluxoDoMes>;
  ano: FluxoDoMes | null;
  serie: { mes_ref: string; entradas_cent: number; saidas_cent: number }[] | null;
  a_realizar: { a_receber_cent: number; a_pagar_cent: number; previsto_cent: number } | null;
}
```

`app/src/lib/painel/leitores.ts` — (a) no `import type { ... } from './tipos'`, acrescente `FluxoDeCaixaDoPainel,` e `FluxoDoMes,` entre `EstagioAberto,` e `GastoPorSetorDoBanco,`; (b) **antes** de `function lerCentro(`, acrescente:

```ts
function lerFluxoDoMes(v: unknown, c: string): FluxoDoMes {
  const o = objeto(v, c);
  return { entradas_cent: int(o, 'entradas_cent', c), saidas_cent: int(o, 'saidas_cent', c), saldo_cent: int(o, 'saldo_cent', c) };
}

/**
 * `fluxo_de_caixa_do_painel` (0074): o hero. A parte que o cargo nao alcanca
 * (`ano`, `serie`, `a_realizar`) e a `comparacao` do mes futuro chegam `null`;
 * chave ausente, tipo errado e centavo fracionado viram `ErroDeFormaDoPainel`.
 */
export function lerFluxoDeCaixaDoPainel(v: unknown): FluxoDeCaixaDoPainel {
  const c = 'fluxo_de_caixa_do_painel';
  const o = objeto(v, c);
  const ano = campo(o, 'ano', c);
  const serie = campo(o, 'serie', c);
  const aRealizar = campo(o, 'a_realizar', c);
  return {
    competencia: dt(o, 'competencia', c),
    hoje: dt(o, 'hoje', c),
    mes: lerFluxoDoMes(campo(o, 'mes', c), `${c}.mes`),
    comparacao: lerComparacao(campo(o, 'comparacao', c), `${c}.comparacao`, lerFluxoDoMes),
    ano: ano === null ? null : lerFluxoDoMes(ano, `${c}.ano`),
    serie: serie === null ? null : lista(serie, `${c}.serie`).map((x, i) => {
      const p = objeto(x, `${c}.serie[${i}]`);
      const mesRef = texto(campo(p, 'mes_ref', `${c}.serie[${i}]`), `${c}.serie[${i}].mes_ref`);
      if (!/^\d{4}-\d{2}$/.test(mesRef)) throw new ErroDeFormaDoPainel(`${c}.serie[${i}].mes_ref`, 'AAAA-MM');
      return { mes_ref: mesRef, entradas_cent: int(p, 'entradas_cent', `${c}.serie[${i}]`), saidas_cent: int(p, 'saidas_cent', `${c}.serie[${i}]`) };
    }),
    a_realizar: aRealizar === null ? null : (() => {
      const p = objeto(aRealizar, `${c}.a_realizar`);
      return {
        a_receber_cent: int(p, 'a_receber_cent', `${c}.a_realizar`),
        a_pagar_cent: int(p, 'a_pagar_cent', `${c}.a_realizar`),
        previsto_cent: int(p, 'previsto_cent', `${c}.a_realizar`),
      };
    })(),
  };
}

```

- [ ] **Step 5: Serviço, hook e assinatura da RPC**

`app/src/lib/services/painel.ts`:
- no `import { ... } from '../painel/leitores'`, acrescente `lerFluxoDeCaixaDoPainel,` antes de `lerOrcadoVersusRealizado,`;
- no `import type { ... } from '../painel/tipos'`, acrescente `FluxoDeCaixaDoPainel,` antes de `ModuloDoHoje,`;
- **antes** de `export async function buscarOrcadoVersusRealizado(`, acrescente:

```ts
export async function buscarFluxoDeCaixaDoPainel(espacoId: UUID, competencia: DataISO): Promise<FluxoDeCaixaDoPainel> {
  const { data, error } = await supabase.rpc('fluxo_de_caixa_do_painel', { p_espaco: espacoId, p_competencia: competencia });
  if (error) throw error;
  return lerFluxoDeCaixaDoPainel(data);
}

```

`app/src/lib/hooks/usePainel.ts`:
- no `import { ... } from '../services/painel'`, acrescente `buscarFluxoDeCaixaDoPainel,` antes de `buscarOrcadoVersusRealizado,`;
- no `import type { ... } from '../painel/tipos'` (o segundo, com `OrcadoVersusRealizado`), acrescente `FluxoDeCaixaDoPainel,` como primeiro item;
- **antes** de `export function useOrcadoVersusRealizado(`, acrescente (mesmas opções ao vivo e mesmo `placeholderDoMesmoEspaco` do `useTotaisDoPainel`; o `hoje` do fuso entra na chave para a virada do dia refazer a consulta):

```ts
/** O hero (0074): caixa REALIZADO do mes. Chave propria COM competencia; mutacoes invalidam a raiz `['painel']` e ela herda. */
export function useFluxoDeCaixaDoPainel(competencia: DataISO) {
  const { espacoId } = useEspacoAtivo();
  const { hoje } = useHojeDoEspaco();
  return useQuery({
    queryKey: [...CHAVE_PAINEL, espacoId, 'fluxo', competencia, hoje],
    queryFn: () => buscarFluxoDeCaixaDoPainel(exigir(espacoId), competencia),
    enabled: espacoId !== null && hoje !== null,
    ...OPCOES_AO_VIVO,
    placeholderData: placeholderDoMesmoEspaco<FluxoDeCaixaDoPainel>(espacoId),
  });
}

```

`app/src/types/database.ts` — logo **depois** da linha `totais_do_painel: { Args: ...; Returns: unknown };` (mesmo `Returns: unknown` de propósito: a forma é conferida pelo leitor):

```ts
      /** 12.5/2.5 (0074) -- o hero: caixa REALIZADO do mes e o previsto. */
      fluxo_de_caixa_do_painel: { Args: { p_espaco: string; p_competencia: string }; Returns: unknown };
```

(`lib/hooks/index.ts` já faz `export * from './usePainel'` — nada a acrescentar lá.)

- [ ] **Step 6: Verde e portão leve**

Run: `npx playwright test --project=unit tests/painel-leitores.spec.ts tests/painel-invalidacao.spec.ts`
Expected: **0 failed** (os dois novos do leitor e os dois novos da invalidação passam).
Run: `npm run lint` (nenhum aviso novo) e `npx tsc -b` (limpo).

- [ ] **Step 7: Commit**

```bash
git add app/src/lib/painel/tipos.ts app/src/lib/painel/leitores.ts app/src/lib/services/painel.ts app/src/lib/hooks/usePainel.ts app/src/types/database.ts app/tests/helpers/painelRespostas.ts app/tests/painel-leitores.spec.ts app/tests/painel-invalidacao.spec.ts
git commit -m "feat(painel): camada de dados do hero, leitor, servico e hook do fluxo de caixa"
```

---

### Task 4: Modelo do hero, resumo e fixtures

**Files:**
- Modify: `app/src/features/empresa/components/painel/modelosDosBlocos.ts` (import, interface e função `modeloResultadoCaixa`)
- Modify: `app/src/features/empresa/components/painel/resumosDoPainel.ts`
- Modify: `app/src/features/empresa/components/painel/CorpoResultadoCaixa.tsx` (D-P2: só trocar o hook)
- Modify: `app/tests/helpers/painelB2.ts`, `app/tests/helpers/mockPainel.ts`
- Modify: `app/tests/painel-modelos.spec.ts`, `app/tests/painel-resumos.spec.ts`, `app/tests/painel-vistas-caixa.spec.ts` (só a troca de fixture)

**Interfaces:**
- Consumes: `FluxoDeCaixaDoPainel`, `fluxoExemplo()`, `useFluxoDeCaixaDoPainel` (Task 3); `periodoDeComparacao(competencia, hoje)` (devolve `null` em mês futuro), `recorteDe`, `variacaoDe`, `numero` (já em `modelosDosBlocos.ts`/`formulasDoPainel.ts`).
- Produces: `modeloResultadoCaixa(f: FluxoDeCaixaDoPainel): ModeloResultadoCaixa`, que **mantém** todos os campos atuais (`saldo`, `entradas`, `saidas`, `variacoes`, `ano`, `projecao`, `serie`, `projecaoDoRio`, `semMovimento`) e **acrescenta** `lider: NumeroChave` e `liderEhPrevisto: boolean` (mês futuro com `a_realizar` presente usa o previsto; os demais usam o saldo realizado). `projecao.saldoProjetado` agora carrega o `previsto_cent`. `chaveDoBloco` do hero devolve `lider.texto`. `fluxoDoB2()`, e `fluxo_de_caixa_do_painel` na lista e no padrão de `mockarPainel` — a Task 5 consome.

- [ ] **Step 1: Migrar os testes de modelo e de resumo (vermelhos)**

`app/tests/painel-modelos.spec.ts`:
- acrescente `import { fluxoDoB2 } from './helpers/painelB2';` para o teste D20;
- no `import { ... } from './helpers/painelRespostas'`, acrescente `fluxoExemplo,` como primeiro item (`totaisExemplo` continua: o bloco Resultado ainda usa);
- **troque** os três testes que vão de `test('6.2: bloco 1 -- saldo, 7o ponto do rio ...` até o fim de `test('Review Focus 1: competencia de janeiro ...` (eles passam a ler o fluxo) pelos testes abaixo (os três migrados, mês passado/futuro e recorte do B2):

```ts
test('6.2: bloco 1 -- saldo REALIZADO, 7o ponto do rio com o a realizar, acumulado do ano rotulado ate o mes ativo', () => {
  const m = modeloResultadoCaixa(fluxoExemplo());
  expect(m.saldo).toEqual({ valor: 2_500_000, texto: formatarCentavos(2_500_000) });
  // Mes corrente: o lider e o saldo realizado, nao o previsto.
  expect(m.lider).toEqual(m.saldo);
  expect(m.liderEhPrevisto).toBe(false);
  expect(m.entradas.valor).toBe(5_000_000);
  expect(m.saidas.valor).toBe(2_500_000);
  expect(m.serie).toHaveLength(6);
  expect(m.serie?.[5]).toEqual({ mesRef: '2026-09', rotulo: 'set', entradas: 50_000, saidas: 25_000 });
  // O 7o ponto = ultimo real + a_receber / a_pagar (blocosDeTendencia.tsx:105-117).
  expect(m.projecaoDoRio).toEqual({ entradas: 58_000, saidas: 28_000 });
  // O previsto vem do banco (previsto_cent); o cliente nao recalcula.
  expect(m.projecao?.saldoProjetado).toEqual({ valor: 3_000_000, texto: formatarCentavos(3_000_000) });
  expect(m.ano?.rotulo).toBe('Acumulado 2026 · jan–set');
  expect(m.variacoes.saldo?.recorte).toBe('1–27/09 vs 1–27/08');
});

test('D20 (0074): B2 compara o MESMO periodo -- 1–26/09 vs 1–26/08', () => {
  const f = fluxoDoB2();
  expect(f.comparacao).toMatchObject({ de: '2026-09-01', ate: '2026-09-26', anterior_de: '2026-08-01', anterior_ate: '2026-08-26' });
  expect(f.comparacao?.anterior).toEqual({ entradas_cent: 3_900_000, saidas_cent: 3_300_000, saldo_cent: 600_000 });
  const m = modeloResultadoCaixa(f);
  // ANCORA: o realizado de setembro permanece; usar agosto inteiro mudaria a variacao.
  expect(m.saldo.valor).toBe(895_231);
  expect(m.variacoes.saldo?.recorte).toBe('1–26/09 vs 1–26/08');
  expect(m.variacoes.saldo?.texto).toBe('49,2%');
});

test('6.2: sem ver_contas (a_realizar null) nao ha 7o ponto nem linha de previsto; a realizar zerado tambem nao desenha o 7o ponto', () => {
  const semContas = { ...fluxoExemplo(), a_realizar: null };
  expect(modeloResultadoCaixa(semContas).projecaoDoRio).toBeUndefined();
  expect(modeloResultadoCaixa(semContas).projecao).toBeNull();
  const zerada = { ...fluxoExemplo(), a_realizar: { a_receber_cent: 0, a_pagar_cent: 0, previsto_cent: 2_500_000 } };
  // ANCORA: com a_realizar nao-nulo o bloco TEM a linha de previsto...
  expect(modeloResultadoCaixa(zerada).projecao).not.toBeNull();
  // ...mas o rio nao ganha um 7o ponto identico ao 6o.
  expect(modeloResultadoCaixa(zerada).projecaoDoRio).toBeUndefined();
});

test('Review Focus 1: competencia de janeiro -- acumulado "jan–jan" e rotulo curto do rio atravessando o ano', () => {
  const t = fluxoExemplo();
  const jan = {
    ...t, competencia: '2027-01-01', hoje: '2027-01-15', comparacao: null,
    serie: [
      { mes_ref: '2026-08', entradas_cent: 1, saidas_cent: 0 }, { mes_ref: '2026-09', entradas_cent: 1, saidas_cent: 0 },
      { mes_ref: '2026-10', entradas_cent: 1, saidas_cent: 0 }, { mes_ref: '2026-11', entradas_cent: 1, saidas_cent: 0 },
      { mes_ref: '2026-12', entradas_cent: 1, saidas_cent: 0 }, { mes_ref: '2027-01', entradas_cent: 1, saidas_cent: 0 },
    ],
  };
  const m = modeloResultadoCaixa(jan);
  expect(m.ano?.rotulo).toBe('Acumulado 2027 · jan–jan');
  expect(m.serie?.map((p) => p.rotulo)).toEqual(['ago', 'set', 'out', 'nov', 'dez', 'jan']);
});

test('M5 (0074): mes passado nao tem a realizar; mes futuro tem o PREVISTO como lider e o realizado em zero', () => {
  const base = fluxoExemplo();
  // Mes PASSADO (hoje ja e outubro): a_realizar vem null; o lider segue sendo o saldo realizado do mes fechado.
  const passado = modeloResultadoCaixa({ ...base, hoje: '2026-10-03', a_realizar: null });
  expect(passado.liderEhPrevisto).toBe(false);
  expect(passado.lider).toEqual(passado.saldo);
  expect(passado.projecao).toBeNull();
  expect(passado.projecaoDoRio).toBeUndefined();
  // ANCORA do passado: o saldo e o realizado do exemplo (nao zero).
  expect(passado.saldo.valor).toBe(2_500_000);

  // Mes FUTURO: nada realizado; o lider e o previsto (700.000), e o saldo realizado segue zero.
  const zero = { entradas_cent: 0, saidas_cent: 0, saldo_cent: 0 };
  const futuro = modeloResultadoCaixa({
    ...base, competencia: '2026-10-01', comparacao: null, mes: zero,
    a_realizar: { a_receber_cent: 1_200_000, a_pagar_cent: 500_000, previsto_cent: 700_000 },
  });
  expect(futuro.liderEhPrevisto).toBe(true);
  expect(futuro.lider).toEqual({ valor: 700_000, texto: formatarCentavos(700_000) });
  expect(futuro.saldo.valor).toBe(0);
  expect(futuro.variacoes).toEqual({ saldo: null, entradas: null, saidas: null });
  // Futuro SEM ver_contas: sem previsto o lider volta a ser o saldo (zero) -- nunca um previsto inventado.
  const futuroSemContas = modeloResultadoCaixa({ ...base, competencia: '2026-10-01', comparacao: null, mes: zero, a_realizar: null });
  expect(futuroSemContas.liderEhPrevisto).toBe(false);
  expect(futuroSemContas.lider.valor).toBe(0);
});
```

`app/tests/painel-resumos.spec.ts`:
- no `import { ... } from './helpers/painelRespostas'`, acrescente `fluxoExemplo,` como primeiro item;
- na constante `ONZE`, troque `{ bloco: 'resultado_caixa', modelo: modeloResultadoCaixa(totaisExemplo()) },` por `{ bloco: 'resultado_caixa', modelo: modeloResultadoCaixa(fluxoExemplo()) },`;
- na asserção literal do bloco 1 (`test('5.6: os textos literais ...`), troque `· projetado ${formatarCentavos(3_000_000)}` por `· previsto ${formatarCentavos(3_000_000)}`;
- no teste `Review Focus 3: saldo negativo ...`, troque a primeira linha do corpo por
  `const f = { ...fluxoExemplo(), mes: { entradas_cent: 100_000, saidas_cent: 223_456, saldo_cent: -123_456 } };` e a seguinte por `const d: DadosDoBloco = { bloco: 'resultado_caixa', modelo: modeloResultadoCaixa(f) };`;
- **depois** desse teste, acrescente:

```ts
test('9.6 (0074): no mes futuro a chave que viaja e o PREVISTO -- a mesma string do numero-lider', () => {
  const zero = { entradas_cent: 0, saidas_cent: 0, saldo_cent: 0 };
  const f = {
    ...fluxoExemplo(), competencia: '2026-10-01', comparacao: null, mes: zero,
    a_realizar: { a_receber_cent: 1_200_000, a_pagar_cent: 500_000, previsto_cent: 700_000 },
  };
  const d: DadosDoBloco = { bloco: 'resultado_caixa', modelo: modeloResultadoCaixa(f) };
  expect(chaveDoBloco(d)).toBe(formatarCentavos(700_000));
  expect(textoDoResumo(d)).toBe(`Previsto ${formatarCentavos(700_000)} · entradas ${formatarCentavos(0)} · saídas ${formatarCentavos(0)}`);
  // ANCORA: no mes corrente a chave continua sendo o saldo realizado.
  expect(chaveDoBloco(ONZE[0]!)).toBe(formatarCentavos(2_500_000));
});
```

`app/tests/painel-vistas-caixa.spec.ts` — **só a troca de fixture** nos testes do hero (os rótulos novos entram na Task 5; os testes de `VistaResultado` — três chamadas com `modeloResultado(totaisExemplo())` — **não mudam**):
- import: `import { fluxoExemplo, resumoDeContasExemplo, totaisExemplo } from './helpers/painelRespostas';`
- `modeloResultadoCaixa(totaisExemplo())` → `modeloResultadoCaixa(fluxoExemplo())` (**as duas ocorrências**);
- `modeloResultadoCaixa({ ...totaisExemplo(), projecao: null })` → `modeloResultadoCaixa({ ...fluxoExemplo(), a_realizar: null })`;
- `modeloResultadoCaixa({ ...totaisExemplo(), ano: null })` → `modeloResultadoCaixa({ ...fluxoExemplo(), ano: null })`;
- `const t = { ...totaisExemplo(), serie: null, ano: null, por_setor: null, projecao: null };` → `const t = { ...fluxoExemplo(), serie: null, ano: null, a_realizar: null };`;
- no teste `9.3/A5`, `const t = totaisExemplo();` → `const t = fluxoExemplo();`.

- [ ] **Step 2: Rodar e colar o vermelho**

Run: `npx playwright test --project=unit tests/painel-modelos.spec.ts tests/painel-resumos.spec.ts tests/painel-vistas-caixa.spec.ts`
Expected: **falhas** nos testes do hero (o modelo ainda lê `TotaisDoPainel`: `lider` indefinido, números `NaN`). Cole a saída.

- [ ] **Step 3: O modelo**

`app/src/features/empresa/components/painel/modelosDosBlocos.ts`:

(a) no `import type { ... } from '../../../../lib/painel/tipos'`, acrescente `FluxoDeCaixaDoPainel,` logo depois de `EstagioAberto,` (`TotaisDoPainel` continua importado: `modeloResultado` o usa).

(b) na `interface ModeloResultadoCaixa`, **troque o início** (`export interface ModeloResultadoCaixa {` até `saidas: NumeroChave;`) por:

```ts
export interface ModeloResultadoCaixa {
  /**
   * O NUMERO-LIDER (e a string que viaja para o resumo, §5.6): o saldo REALIZADO
   * do mes -- caixa de verdade. No mes FUTURO, onde nada foi realizado ainda, e o
   * PREVISTO (`liderEhPrevisto`); sem `ver_contas` nao ha previsto e o lider
   * continua sendo o saldo.
   */
  lider: NumeroChave;
  liderEhPrevisto: boolean;
  /** O saldo realizado do mes: entradas menos saidas de caixa, ate hoje. */
  saldo: NumeroChave;
  entradas: NumeroChave;
  saidas: NumeroChave;
```

(o resto da interface fica como está; no campo `projecao`, `saldoProjetado` agora é o **previsto** do fim do mês).

(c) **substitua a função `modeloResultadoCaixa` inteira** (de `export function modeloResultadoCaixa(t: TotaisDoPainel): ModeloResultadoCaixa {` até o `}` que a fecha, logo antes do comentário `// ── Caixa (§6.3)`) por:

```ts
export function modeloResultadoCaixa(f: FluxoDeCaixaDoPainel): ModeloResultadoCaixa {
  const recorte = recorteDe(f);
  const c = f.comparacao;
  const variacoes =
    c !== null && recorte !== null
      ? {
          saldo: variacaoDe('saldo_do_mes', c.atual.saldo_cent, c.anterior.saldo_cent, recorte),
          entradas: variacaoDe('entradas_do_mes', c.atual.entradas_cent, c.anterior.entradas_cent, recorte),
          saidas: variacaoDe('saidas_do_mes', c.atual.saidas_cent, c.anterior.saidas_cent, recorte),
        }
      : { saldo: null, entradas: null, saidas: null };
  const serie =
    f.serie === null
      ? null
      : f.serie.map((p) => ({
          mesRef: p.mes_ref,
          rotulo: rotuloCurtoDoMes(p.mes_ref),
          entradas: p.entradas_cent / 100,
          saidas: p.saidas_cent / 100,
        }));
  const ultimo = serie?.at(-1);
  const aRealizar = f.a_realizar;
  const projecaoDoRio =
    aRealizar !== null && ultimo !== undefined && (aRealizar.a_receber_cent !== 0 || aRealizar.a_pagar_cent !== 0)
      ? {
          entradas: ultimo.entradas + aRealizar.a_receber_cent / 100,
          saidas: ultimo.saidas + aRealizar.a_pagar_cent / 100,
        }
      : undefined;
  const mesAtivo = Number(f.competencia.slice(5, 7));
  const saldo = numero(f.mes.saldo_cent);
  const previsto = aRealizar === null ? null : numero(aRealizar.previsto_cent);
  //  Mes FUTURO = `periodoDeComparacao` nao devolve periodo (o mesmo criterio que
  // deixa a `comparacao` null no banco). Nada foi realizado: o lider vira o previsto.
  const futuro = periodoDeComparacao(f.competencia, f.hoje) === null;
  return {
    lider: futuro && previsto !== null ? previsto : saldo,
    liderEhPrevisto: futuro && previsto !== null,
    saldo,
    entradas: numero(f.mes.entradas_cent),
    saidas: numero(f.mes.saidas_cent),
    variacoes,
    ano:
      f.ano === null
        ? null
        : {
            saldo: numero(f.ano.saldo_cent),
            receita_cent: f.ano.entradas_cent,
            despesa_cent: f.ano.saidas_cent,
            rotulo: `Acumulado ${f.competencia.slice(0, 4)} · jan–${MESES_CURTOS[mesAtivo - 1] ?? ''}`,
          },
    projecao:
      aRealizar === null || previsto === null
        ? null
        : {
            a_receber_cent: aRealizar.a_receber_cent,
            a_pagar_cent: aRealizar.a_pagar_cent,
            saldoProjetado: previsto,
          },
    serie,
    projecaoDoRio,
    semMovimento: serie !== null && serie.every((p) => p.entradas === 0 && p.saidas === 0),
  };
}
```

`app/src/features/empresa/components/painel/resumosDoPainel.ts` — duas mudanças:
- em `chaveDoBloco`, no `case 'resultado_caixa':`, troque `return d.modelo.saldo.texto;` por `return d.modelo.lider.texto;`;
- em `textoDoResumo`, troque o bloco do `case 'resultado_caixa'` por:

```ts
    case 'resultado_caixa': {
      const m = d.modelo;
      //  Mes FUTURO: nada realizado e o lider e o previsto -- o resumo abre com ele (a
      // chave que viaja e a PRIMEIRA ocorrencia, §5.6) e nao o repete no fim.
      if (m.liderEhPrevisto) return [`Previsto ${m.lider.texto}`, `entradas ${m.entradas.texto}`, `saídas ${m.saidas.texto}`].join(' · ');
      const partes = [`Saldo ${m.saldo.texto}`, `entradas ${m.entradas.texto}`, `saídas ${m.saidas.texto}`];
      if (m.projecao !== null) partes.push(`previsto ${m.projecao.saldoProjetado.texto}`);
      return partes.join(' · ');
    }
```

`app/src/features/empresa/components/painel/CorpoResultadoCaixa.tsx` (D-P2 — o único chamador do modelo troca a fonte):
- import: `import { useFluxoDeCaixaDoPainel, useHojeDoEspaco } from '../../../../lib/hooks';`
- docblock: troque o comentário que abre o componente por `/** Bloco 1 (spec §6.2): lê fluxo_de_caixa_do_painel (0074, caixa REALIZADO); o Resultado segue em totais_do_painel. */`
- no comentário "Fix round 1 (achado do revisor)", troque `"projetado p/ fim do mês" exige` por `"Previsto no fim do mês" exige`;
- `const consulta = useTotaisDoPainel(competencia);` → `const consulta = useFluxoDeCaixaDoPainel(competencia);`.

- [ ] **Step 4: Fixtures do B2 e o mock**

`app/tests/helpers/painelB2.ts`:
- no `import type { ... } from '../../src/lib/painel/tipos'`, acrescente `FluxoDeCaixaDoPainel,` (antes de `ItemDoHoje,`);
- no comentário do topo, troque a frase que vai de «tem UMA so mes em totais_do_painel: …» até «… (os do hero do B2).» por: «le o hero em fluxo_de_caixa_do_painel (caixa realizado) e o bloco Resultado em totais_do_painel; os dois usam aqui os numeros do hero do B2.»;
- **depois** de `totaisDoB2()` (e antes de `orcadoDoB2`), acrescente:

```ts
/**
 * O hero do B2 (caixa REALIZADO de setembro, ate 26/09) no formato de
 * `fluxo_de_caixa_do_painel`: os mesmos numeros de `totaisDoB2`, e o a realizar
 * (R$ 31.200,00 a receber, R$ 38.610,40 a pagar) leva o saldo de R$ 8.952,31 ao
 * previsto de R$ 1.541,91 -- o numero que `totaisDoB2().projecao` tinha.
 */
export function fluxoDoB2(): FluxoDeCaixaDoPainel {
  const [, entSet, saiSet] = CAIXA[5];
  // Fixture comparativa ate 26/08; a serie de agosto segue fechada (CAIXA[4]).
  const entAgo = 39_000;
  const saiAgo = 33_000;
  return {
    competencia: COMPETENCIA_DO_B2,
    hoje: HOJE_DO_B2,
    mes: { entradas_cent: cent(entSet), saidas_cent: cent(saiSet), saldo_cent: cent(entSet - saiSet) },
    comparacao: {
      de: '2026-09-01', ate: '2026-09-26', anterior_de: '2026-08-01', anterior_ate: '2026-08-26',
      atual: { entradas_cent: cent(entSet), saidas_cent: cent(saiSet), saldo_cent: cent(entSet - saiSet) },
      anterior: { entradas_cent: cent(entAgo), saidas_cent: cent(saiAgo), saldo_cent: cent(entAgo - saiAgo) },
    },
    ano: { entradas_cent: cent(ACUM_ENT), saidas_cent: cent(ACUM_SAI), saldo_cent: cent(ACUM_ENT - ACUM_SAI) },
    serie: CAIXA.map(([mes_ref, e, s]) => ({ mes_ref, entradas_cent: cent(e), saidas_cent: cent(s) })),
    a_realizar: { a_receber_cent: cent(31200), a_pagar_cent: cent(38610.4), previsto_cent: cent(1541.91) },
  };
}

```
- em `respostasDoB2()`, troque o comentário `/** As respostas das 8 RPCs, ... */` por `9 RPCs` e acrescente `fluxo_de_caixa_do_painel: fluxoDoB2(),` logo depois de `totais_do_painel: totaisDoB2(),`.

`app/tests/helpers/mockPainel.ts`:
- no import de `'./painelRespostas'`, acrescente `fluxoExemplo,` (primeiro item);
- em `RPCS_DO_PAINEL`, acrescente `'fluxo_de_caixa_do_painel',` logo depois de `'totais_do_painel',`;
- em `PADRAO`, acrescente `fluxo_de_caixa_do_painel: fluxoExemplo,` logo depois de `totais_do_painel: totaisExemplo,`.

- [ ] **Step 5: Verde e portão leve**

Run: `npx playwright test --project=unit tests/painel-modelos.spec.ts tests/painel-leitores.spec.ts tests/painel-resumos.spec.ts tests/painel-vistas-caixa.spec.ts tests/painel-hoje-ou-mes.spec.ts tests/painel-sem-soma-de-lista.spec.ts`
Expected: **0 failed** (o baseline era 44 passed nos quatro primeiros; agora são os 44 + 2 do modelo + 1 do resumo + os 2 do leitor da Task 3). `painel-sem-soma-de-lista` confirma que o modelo novo não usou `.reduce(`.
Run: `npm run lint` e `npx tsc -b` (este último prova que `CorpoResultadoCaixa` e o novo modelo fecham).

- [ ] **Step 6: Commit**

```bash
git add app/src/features/empresa/components/painel/modelosDosBlocos.ts app/src/features/empresa/components/painel/resumosDoPainel.ts app/src/features/empresa/components/painel/CorpoResultadoCaixa.tsx app/tests/helpers/painelB2.ts app/tests/helpers/mockPainel.ts app/tests/painel-modelos.spec.ts app/tests/painel-resumos.spec.ts app/tests/painel-vistas-caixa.spec.ts
git commit -m "feat(painel): modelo do hero sobre o caixa realizado, lider previsto no mes futuro, fixtures"
```

---

### Task 5: Vista, subtítulos, comentário e a fumaça de browser

**Files:**
- Modify: `app/src/features/empresa/components/painel/vistas/VistaResultadoCaixa.tsx`
- Modify: `app/src/features/empresa/components/painel/subtitulosDoPainel.ts`
- Modify: `app/src/features/empresa/components/painel/CorpoResultadoCaixa.tsx` (passa `modelo?.projecaoDoRio` ao subtítulo)
- Modify: `app/src/lib/fitaCaixa.ts:9` (só o comentário)
- Create: `app/tests/painel-subtitulos.spec.ts`
- Modify: `app/tests/painel-vistas-caixa.spec.ts`
- Modify (browser): `app/tests/visual-empresa/painel-novo-fumaca.spec.ts` (**a fumaça**), `app/tests/visual-empresa/painel-hub.spec.ts`, `app/tests/visual-empresa/painel-acumulado-ano.spec.ts`, `app/tests/visual-empresa/recorte-visivel.spec.ts`, `app/tests/visual/empresa-vistas.spec.ts`

**Interfaces:**
- Consumes: `ModeloResultadoCaixa.lider` / `.liderEhPrevisto` / `.projecao.saldoProjetado` / `.projecaoDoRio` (Task 4), `fluxoExemplo()` e `mockarPainel` com `fluxo_de_caixa_do_painel` (Tasks 3 e 4).
- Produces: o hero com o número-líder em `m.lider`, o rótulo **"Previsto do mês"** quando `liderEhPrevisto` (senão "Saldo do mês"), a linha d **"Previsto no fim do mês"** com `data-testid="painel-previsto"`, a legenda "Previsto" do rio; `subtituloDoHero(hoje: string | null, ano: number, mes: number, projecaoDoRio: ModeloResultadoCaixa['projecaoDoRio']): string` e `SUBTITULO_DO_BLOCO.resultado` honestos. A frase do 7º ponto só aparece com `projecaoDoRio` definido (a realizar não nulo, série com último ponto e valores a realizar não zerados). `registroDeBlocos.ts` **não muda**.

- [ ] **Step 1: Testes unit (vermelhos) — rótulos e subtítulos**

`app/tests/painel-vistas-caixa.spec.ts`:
- no teste `6.2: bloco 1 pronto ...`, troque `expect(html).toContain('Projeção fim do mês');` por:

```ts
  expect(html).toContain('Previsto no fim do mês');
  // ANCORA do rotulo antigo: ele nao existe mais, e o do lider segue "Saldo do mês" no mes corrente.
  expect(html).not.toContain('Projeção fim do mês');
  expect(html).toContain('Saldo do mês');
  expect(html).not.toContain('Previsto do mês');
```
- troque **todas** as ocorrências de `data-testid="painel-projetado"` por `data-testid="painel-previsto"` (são três: no teste `fix round 2`, no array do `for (const marcador of [...])` do teste `9.1` e na asserção `semVerbo` do mesmo teste);
- no teste `9.4/6.2`, troque a linha `expect(html).not.toContain('projetado p/ fim do mês');` por:

```ts
  expect(html).not.toContain('Previsto no fim do mês');
  // ANCORA: o MESMO modelo, com verContas, tem a linha -- a ausencia acima e do verbo, nao do texto.
  const comContas = renderizar(createElement(VistaResultadoCaixa, {
    ...base, verContas: true, estado: PRONTO, modelo: modeloResultadoCaixa(fluxoExemplo()), rotuloDoMes: 'Setembro de 2026', mostrarLancar: false,
  }));
  expect(comContas).toContain('Previsto no fim do mês');
```
- **acrescente** ao fim do arquivo:

```ts
test('M5 (0074): no mes futuro o lider e o PREVISTO e o rotulo diz "Previsto do mês"; no mes corrente segue "Saldo do mês"', () => {
  const zero = { entradas_cent: 0, saidas_cent: 0, saldo_cent: 0 };
  const futuro = modeloResultadoCaixa({
    ...fluxoExemplo(), competencia: '2026-10-01', comparacao: null, mes: zero,
    a_realizar: { a_receber_cent: 1_200_000, a_pagar_cent: 500_000, previsto_cent: 700_000 },
  });
  const html = renderizar(createElement(VistaResultadoCaixa, {
    ...base, estado: PRONTO, modelo: futuro, rotuloDoMes: 'Outubro de 2026', mostrarLancar: false,
  }));
  expect(html).toContain('Previsto do mês');
  // O numero grande e o previsto (R$ 7.000,00), nao o saldo realizado (zero).
  expect(html).toContain(`<span class="sr-only" data-testid="painel-saldo-mes">${formatarCentavos(700_000)}</span>`);
  // ANCORA: o mes corrente, do mesmo helper, nao usa o rotulo de previsto.
  const corrente = renderizar(createElement(VistaResultadoCaixa, {
    ...base, estado: PRONTO, modelo: modeloResultadoCaixa(fluxoExemplo()), rotuloDoMes: 'Setembro de 2026', mostrarLancar: false,
  }));
  expect(corrente).not.toContain('Previsto do mês');
});
```

Crie `app/tests/painel-subtitulos.spec.ts`:

```ts
/**
 * Os subtitulos do hero e do Resultado (spec 2026-10-02-painel-caixa-realizado
 * 6 e 3.2 M5): o hero diz "realizado" onde e caixa e "previsto" onde e previsao;
 * o Resultado diz "por vencimento" ate a Entrega 2 trazer a competencia.
 */
import { expect, test } from 'playwright/test';
import { SUBTITULO_DO_BLOCO, subtituloDoHero } from '../src/features/empresa/components/painel/subtitulosDoPainel';
import { modeloResultadoCaixa } from '../src/features/empresa/components/painel/modelosDosBlocos';
import { fluxoExemplo } from './helpers/painelRespostas';

const projecao = modeloResultadoCaixa(fluxoExemplo()).projecaoDoRio;

test('6.2 (0074): mes corrente -- "realizado ate <dia da semana> dd/mm" e o 7o ponto do rio e o previsto', () => {
  expect(projecao).toEqual({ entradas: 58_000, saidas: 28_000 }); // ANCORA: ha 7o ponto real no modelo.
  // O dia da semana sai do calendario: 02/10/2026 e sexta-feira, 27/09/2026 e domingo.
  expect(subtituloDoHero('2026-10-02', 2026, 10, projecao)).toBe(
    'regime de caixa · realizado até sex 02/10 · o 7º ponto do rio é o previsto até 31/10',
  );
  expect(subtituloDoHero('2026-09-27', 2026, 9, projecao)).toBe(
    'regime de caixa · realizado até dom 27/09 · o 7º ponto do rio é o previsto até 30/09',
  );
  // O fim do mes vem do calendario: fevereiro bissexto.
  expect(subtituloDoHero('2028-02-10', 2028, 2, projecao)).toContain('previsto até 29/02');
});

test('M4 (0074): sem a_realizar ou sem serie, o subtitulo nao anuncia o 7o ponto', () => {
  for (const f of [
    { ...fluxoExemplo(), a_realizar: null },
    { ...fluxoExemplo(), serie: null },
    { ...fluxoExemplo(), serie: [] },
    { ...fluxoExemplo(), a_realizar: { a_receber_cent: 0, a_pagar_cent: 0, previsto_cent: 2_500_000 } },
  ]) {
    const m = modeloResultadoCaixa(f);
    expect(m.saldo.valor).toBe(2_500_000); // ANCORA: hero com realizado presente, mesmo sem 7o ponto.
    const texto = subtituloDoHero(f.hoje, 2026, 9, m.projecaoDoRio);
    expect(texto).toBe('regime de caixa · realizado até dom 27/09');
    expect(texto).not.toContain('7º ponto');
  }
  expect(subtituloDoHero('2026-09-27', 2026, 9, projecao)).toContain('o 7º ponto do rio é o previsto até 30/09');
});

test('6.2 (0074): mes passado diz quando fechou, mes futuro diz que e previsto, vinculo em voo so "regime de caixa"', () => {
  expect(subtituloDoHero('2026-10-02', 2026, 9, projecao)).toBe('regime de caixa · mês fechado em 30/09');
  expect(subtituloDoHero('2026-10-02', 2026, 11, projecao)).toBe('previsto · mês ainda por vir');
  expect(subtituloDoHero(null, 2026, 10, projecao)).toBe('regime de caixa');
});

test('2.3 (0074): o Resultado diz "por vencimento", nunca "por competencia"', () => {
  expect(SUBTITULO_DO_BLOCO.resultado).toBe('DRE gerencial por vencimento e gasto por setor');
  // ANCORA: o teste enxerga a lista toda -- a palavra falsa nao esta em nenhum subtitulo fixo.
  expect(Object.keys(SUBTITULO_DO_BLOCO)).toContain('resultado');
  expect(Object.values(SUBTITULO_DO_BLOCO).some((t) => t.includes('competência'))).toBe(false);
});
```

- [ ] **Step 2: Migrar a fumaça e os specs de browser que travam o hero**

A **fumaça** é `app/tests/visual-empresa/painel-novo-fumaca.spec.ts`. As duas respostas do hero e do Resultado passam a **diferir de propósito**, para que só a leitura certa de cada bloco passe.

`painel-novo-fumaca.spec.ts`:
- acrescente, depois do import de `mockPainel`: `import { totaisExemplo } from '../helpers/painelRespostas';`
- no **passo 1**, troque `const rede = await mockarPainel(page);` (a que vem logo antes de `await mockarVinculoDoDono(page, UID);` e `let quantosChamados = 1;`) por:

```ts
  // 0074: o hero le o CAIXA REALIZADO (fluxo_de_caixa_do_painel, R$ 25.000,00 de saldo) e o
  // Resultado segue em totais_do_painel -- aqui com saldo DIFERENTE (R$ 777,00), para que
  // so a leitura certa de cada bloco passe.
  const rede = await mockarPainel(page, {
    respostas: { totais_do_painel: { ...totaisExemplo(), mes: { receita_cent: 100_000, despesa_cent: 22_300, saldo_cent: 77_700, quantidade: 3 } } },
  });
```
- no passo 1, **depois** da linha `expect(await fitas.evaluateAll(...)).toBe(true);`, acrescente:

```ts

  // 0074: o numero-lider acima e o do FLUXO (ancora: o Resultado, que le totais, mostra o outro).
  await expect(page.getByTestId('painel-resultado')).toHaveText(formatarCentavos(77_700));
  const hero = page.locator('[data-bloco-painel="resultado_caixa"]');
  await expect(hero.locator('.b-sub')).toContainText(
    'regime de caixa · realizado até dom 27/09 · o 7º ponto do rio é o previsto até 30/09',
  );
  await expect(hero.getByText('Previsto no fim do mês')).toBeVisible();
  await expect(hero.getByTestId('painel-previsto')).toContainText(formatarCentavos(3_000_000));
  expect(rede.chamadas.filter((n) => n === 'fluxo_de_caixa_do_painel')).toHaveLength(1);
```
- no **passo 4**, troque `const rede = await mockarPainel(page);` por (acrescente `fluxoExemplo` ao import de `painelRespostas` da fumaça):

```ts
  const rede = await mockarPainel(page, {
    respostas: { fluxo_de_caixa_do_painel: { ...fluxoExemplo(), ano: null, serie: null, a_realizar: null } },
  });
```

- no **passo 4**, troque `await expect.poll(() => rede.chamadas.filter((n) => n === 'totais_do_painel').length).toBeGreaterThan(0);` por:

```ts
  await expect.poll(() => rede.chamadas.filter((n) => n === 'fluxo_de_caixa_do_painel').length).toBeGreaterThan(0);
  // 0074 (M4): sem `ver_contas` o hero CONTINUA -- o numero-lider aparece (ancora) -- e a linha de previsto NAO.
  await expect(page.getByTestId('painel-saldo-mes')).toHaveText(formatarCentavos(2_500_000));
  await expect(page.getByTestId('painel-previsto')).toHaveCount(0);
  const hero = page.locator('[data-bloco-painel="resultado_caixa"]');
  await expect(hero.locator('.b-sub')).toHaveText('regime de caixa · realizado até dom 27/09');
  await expect(hero.locator('.b-sub')).not.toContainText('7º ponto');
```

`painel-hub.spec.ts`:
- import: `import { fluxoExemplo, orcadoExemplo, totaisExemplo } from '../helpers/painelRespostas';`
- acrescente `import { AGORA_DO_B2, fluxoDoB2 } from '../helpers/painelB2';`;
- substitua o teste existente `12.5: o bloco 1 mostra "projetado p/ fim do mes" ...` por (mantém a prova do rio e passa a travar o recorte do mesmo período):

```ts
test('12.5: B2 mostra "Previsto no fim do mês", 7o ponto e recorte 1–26/09 vs 1–26/08', async ({ page }) => {
  await page.clock.setFixedTime(AGORA_DO_B2);
  await mockarPainel(page, { respostas: { fluxo_de_caixa_do_painel: fluxoDoB2() } });
  await page.goto('/__preview/empresa');
  const bloco = page.locator('[data-bloco-painel="resultado_caixa"]');
  // ANCORA: realizado de setembro e previsto distintos; o recorte vem da mesma janela da fixture.
  await expect(bloco.getByTestId('painel-saldo-mes')).toHaveText(formatarCentavos(895_231));
  await expect(bloco.getByTestId('painel-previsto')).toContainText(formatarCentavos(154_191));
  await expect(bloco).toContainText('1–26/09 vs 1–26/08');
  await expect(bloco).toContainText('49,2%');
  await expect(bloco.locator('svg path.rlEp, svg path.rlSp')).toHaveCount(2);
  await expect(bloco.locator('table[aria-label^="Fluxo de caixa mensal"] tbody tr')).toHaveCount(7);
});
```
- no teste seguinte, troque o `respostas` por `respostas: { fluxo_de_caixa_do_painel: { ...fluxoExemplo(), a_realizar: { a_receber_cent: 0, a_pagar_cent: 0, previsto_cent: 2_500_000 } } },` e o `getByTestId('painel-projetado')` por `getByTestId('painel-previsto')` (o comentário "a linha de projetado continua" vira "a linha de previsto continua");

`painel-acumulado-ano.spec.ts`:
- no docblock, onde se lê totais_do_painel.ano, passe a ler fluxo_de_caixa_do_painel.ano;
- no teste `9.2: totais em erro ...`: título `9.2: fluxo de caixa em erro -- o bloco diz o erro e nao fabrica "R$ 0,00" nem o acumulado` e `falhas: { totais_do_painel: 500 }` → `falhas: { fluxo_de_caixa_do_painel: 500 }`;

`recorte-visivel.spec.ts`:
- import: `import { fluxoExemplo, totaisExemplo } from '../helpers/painelRespostas';`
- no teste `Gasto por setor: cargos falhando ...`, o hero agora sai do fluxo: troque `respostas: { totais_do_painel: totaisComSetores([{ setorId: SETOR_COMERCIAL.id, valor: 500 }], -50_000) },` por:

```ts
    respostas: {
      totais_do_painel: totaisComSetores([{ setorId: SETOR_COMERCIAL.id, valor: 500 }], -50_000),
      // O hero (incondicional, D2) le o fluxo: o saldo negativo que a ancora do teste confere.
      fluxo_de_caixa_do_painel: {
        ...fluxoExemplo(), competencia: '2026-08-01', hoje: '2026-08-15', comparacao: null,
        mes: { entradas_cent: 0, saidas_cent: 50_000, saldo_cent: -50_000 },
      },
    },
```

`app/tests/visual/empresa-vistas.spec.ts`:
- no teste `Painel: enquanto os totais carregam ...`: título `Painel: enquanto o fluxo de caixa carrega, o bloco 1 mostra esqueleto -- nao dado fabricado (12.5)` e `seguras: { totais_do_painel: liberado }` → `seguras: { fluxo_de_caixa_do_painel: liberado }`;
- no teste `Painel em erro de carga ...`, acrescente `fluxo_de_caixa_do_painel: 500,` ao objeto `falhas` (junto de `totais_do_painel: 500`).

- [ ] **Step 3: Rodar e colar o vermelho**

Run (um comando de cada vez): 
`npx playwright test --project=unit tests/painel-vistas-caixa.spec.ts tests/painel-subtitulos.spec.ts`
`npx playwright test --project=visual-empresa tests/visual-empresa/painel-novo-fumaca.spec.ts --workers=1`
Expected: **vermelhos** — rótulo "Previsto…" ausente, `painel-previsto` inexistente, subtítulo antigo, o hero ainda sem o rótulo e o subtítulo novos. Cole a saída.

- [ ] **Step 4: A vista, os subtítulos e o comentário**

`app/src/features/empresa/components/painel/vistas/VistaResultadoCaixa.tsx` — quatro mudanças:

(a) no `<NumeroLider ...>` do saldo, troque estas três props (o resto fica):

```tsx
            valor={m?.lider.valor ?? 0}
```
```tsx
            tom={m !== null && m.lider.valor < 0 ? 'neg' : 'pos'}
            rotulo={m?.liderEhPrevisto ? 'Previsto do mês' : 'Saldo do mês'}
```
(`valor` era `m?.saldo.valor ?? 0`; `tom` usava `m.saldo.valor`; `rotulo` era `"Saldo do mês"`. `metrica`, `testId="painel-saldo-mes"` e a `LinhaDeVariacao` ficam.)

(b) na linha d, troque:

```tsx
                rotulo="Previsto no fim do mês"
                testId="painel-previsto"
```
(eram `rotulo="Projeção fim do mês"` e `testId="painel-projetado"`; o `valor`, a `metrica="saldo_projetado"` e a `nota` **ficam** — D-P7).

(c) na legenda do rio, troque o texto `Projeção` (o último `<span>` da `.rio-leg`, depois de `<i className="lg lg-p" />`) por `Previsto`.

(d) no docblock da função, troque `(d) projeção do fim do mês` por `(d) previsto do fim do mês`.

`app/src/features/empresa/components/painel/subtitulosDoPainel.ts`:
- `resultado: 'DRE gerencial por competência e gasto por setor',` → `resultado: 'DRE gerencial por vencimento e gasto por setor',`
- acrescente `import type { ModeloResultadoCaixa } from './modelosDosBlocos';`;
- substitua a função e o docblock por:

```ts
/** No mes corrente anuncia o 7o ponto apenas quando ele existe no modelo; passado fecha, futuro preve. */
export function subtituloDoHero(
  hoje: string | null,
  ano: number,
  mes: number,
  projecaoDoRio: ModeloResultadoCaixa['projecaoDoRio'],
): string {
  const fim = fimDoMesDdMm(ano, mes);
  if (hoje === null) return 'regime de caixa';
  const h = partes(hoje);
  const corrente = h.ano * 12 + h.mes;
  const ativo = ano * 12 + mes;
  if (ativo === corrente) {
    const dow = DIAS[new Date(Date.UTC(h.ano, h.mes - 1, h.dia)).getUTCDay()] ?? '';
    const realizado = `regime de caixa · realizado até ${dow} ${String(h.dia).padStart(2, '0')}/${String(h.mes).padStart(2, '0')}`;
    return projecaoDoRio === undefined ? realizado : `${realizado} · o 7º ponto do rio é o previsto até ${fim}`;
  }
  if (ativo < corrente) return `regime de caixa · mês fechado em ${fim}`;
  return 'previsto · mês ainda por vir';
}
```

`app/src/features/empresa/components/painel/CorpoResultadoCaixa.tsx` — na mesma Task 5, troque a chamada por:

```tsx
      subtitulo={subtituloDoHero(hoje, ano, mes, modelo?.projecaoDoRio)}
```

`app/src/lib/fitaCaixa.ts:9` — só o comentário: no trecho entre parênteses depois de `data`, troque «a competência» por «o vencimento».

- [ ] **Step 5: Verde (unit e fumaça), depois os outros specs de browser**

Run: `npx playwright test --project=unit tests/painel-vistas-caixa.spec.ts tests/painel-subtitulos.spec.ts tests/painel-modelos.spec.ts tests/painel-resumos.spec.ts tests/painel-leitores.spec.ts tests/painel-registro.spec.ts`
Expected: **0 failed** (`painel-registro` prova que `resultado_caixa` segue `modulo: null`).
Run, **um arquivo por vez**, cada um `--workers=1`:
- `npx playwright test --project=visual-empresa tests/visual-empresa/painel-novo-fumaca.spec.ts --workers=1`
- `npx playwright test --project=visual-empresa tests/visual-empresa/painel-hub.spec.ts --workers=1`
- `npx playwright test --project=visual-empresa tests/visual-empresa/painel-acumulado-ano.spec.ts --workers=1`
- `npx playwright test --project=visual-empresa tests/visual-empresa/recorte-visivel.spec.ts --workers=1`
- `npx playwright test --project=visual tests/visual/empresa-vistas.spec.ts --workers=1`

Expected: **0 failed** em todos. Se um spec **de outro assunto** que usa `mockarPainel` (`contas-tela-unica`, `contraste-tokens`, `eixo-saida-entrada`, `fita-caixa`, `linguagem-terminal`, `painel-titulos-revalida`, `recolhivel-contas`) falhar por causa do hero, o conserto é migrar a asserção dele para o fluxo (como acima) — registre no relatório; se for falha que já existia no baseline do worktree (`RETOMAR-AQUI.md` cita duas), registre e siga.

- [ ] **Step 6: Portão leve e commit**

Run: `npm run lint` e `npx tsc -b`.

```bash
git add app/src/features/empresa/components/painel/vistas/VistaResultadoCaixa.tsx app/src/features/empresa/components/painel/subtitulosDoPainel.ts app/src/features/empresa/components/painel/CorpoResultadoCaixa.tsx app/src/lib/fitaCaixa.ts app/tests/painel-subtitulos.spec.ts app/tests/painel-vistas-caixa.spec.ts app/tests/visual-empresa/painel-novo-fumaca.spec.ts app/tests/visual-empresa/painel-hub.spec.ts app/tests/visual-empresa/painel-acumulado-ano.spec.ts app/tests/visual-empresa/recorte-visivel.spec.ts app/tests/visual/empresa-vistas.spec.ts
git commit -m "feat(painel): hero le o fluxo de caixa, rotulos Previsto e subtitulos honestos"
```

---

### Task 6: Fecho documental e portão da fase

**Files:**
- Modify: `docs/ROADMAP-EMPRESA.md` (nova seção no FIM do arquivo)
- Modify: `docs/PENDENTE-DO-DONO.md` (item 89 novo; item 88 ganha o passo 6)
- Modify: `RETOMAR-AQUI.md`

**Interfaces:**
- Consumes: tudo das Tasks 1 a 5.
- Produces: a seção "Da fase Painel novo — caixa realizado (Entrega 1)", as dívidas **330 a 334**, o item **89** (aplicar a `0074`, só com a palavra do dono), o passo **6** do roteiro do item 88, e o ponteiro em `RETOMAR-AQUI.md`. **Sem push e sem migration em produção.**

- [ ] **Step 1: A seção do `ROADMAP-EMPRESA.md`**

Run (garante a linha em branco antes): `printf '\n' >> docs/ROADMAP-EMPRESA.md` e acrescente **ao fim** do arquivo (use a ferramenta de edição ou `cat >> docs/ROADMAP-EMPRESA.md <<'FIM'` … `FIM`):

```markdown
## Da fase Painel novo — caixa realizado (Entrega 1 da Parte B, 02/10)

**Spec:** `docs/superpowers/specs/2026-10-02-painel-caixa-realizado-design.md`. **Plano:** `docs/superpowers/plans/2026-10-02-painel-caixa-realizado.md` (6 tarefas). **Migration:** `0074_fluxo_de_caixa_do_painel.sql` (+ `rollback/0074_down.sql`) — **escrita e testada no PGlite; NÃO aplicada em produção** (Pendente, item 89). A Entrega 2 (data de competência em todo lançamento) tem spec própria e não começou.

### O que entrou

- **O defeito fechado:** o hero somava `transacoes` por `data` (o **vencimento**), sem filtrar `efetivada`, e o subtítulo dizia "regime de caixa · efetivado até" — falso nos dois pontos. Filtrar `efetivada` na soma antiga não consertava (baixa parcial deixa `efetivada=false` com dinheiro já movido; título pago entrava pelo valor de face na data do vencimento).
- **Banco:** `fluxo_de_caixa_do_painel(p_espaco, p_competencia) returns jsonb` (`stable security definer`, `search_path` vazio). Soma o **mesmo movimento** de `saldo_efetivado_da_conta` — perna A (efetivado sem baixa, por `data`, valor de face) + perna B (baixas por `data_baixa`, principal + juros + multa; o desconto não move dinheiro) — no conjunto de caixa (contas do espaço com `incluir_no_saldo_geral`, não arquivadas, que não são cartão). Devolve `mes`, `comparacao` (mesmo período, D20), `ano`, `serie` (6 meses) e `a_realizar` com o `previsto_cent`. Bloco `do $$` de auto-verificação (M1–M6) que segmenta CADA leitura de `transacoes` (qualquer alias) e exige o vínculo + as quatro pernas no seu próprio trecho.
- **Invariante provado por teste (PGlite):** `mes.saldo_cent == Σ saldo_efetivado_da_conta(c, fim) − Σ saldo_efetivado_da_conta(c, início−1)` no mês corrente (corte em hoje) e no mês fechado, para o dono **e** para cargo de setor e de escopo próprio, e para quem enxerga só uma perna de transferência interna.
- **Cliente:** leitor que recusa forma errada, `useFluxoDeCaixaDoPainel` (chave `[...CHAVE_PAINEL, espacoId, 'fluxo', competencia, hoje]`), `modeloResultadoCaixa(FluxoDeCaixaDoPainel)` com `lider`/`liderEhPrevisto` (no mês futuro o número grande é o previsto), resumo recolhido que diz "previsto".
- **Texto honesto:** linha d "Previsto no fim do mês" (`data-testid="painel-previsto"`), rótulo do número "Previsto do mês" no mês futuro, legenda do rio "Previsto"; subtítulo do hero "regime de caixa · realizado até <dia> dd/mm", acrescido de "· o 7º ponto do rio é o previsto até <fim>" somente quando `modelo.projecaoDoRio` existe; subtítulo do Resultado "DRE gerencial por vencimento e gasto por setor" (hoje diz "por competência", também falso).
- **Não mudou:** `totais_do_painel` (segue servindo Resultado, a contagem da barra e os Últimos lançamentos), `registroDeBlocos.ts` (`resultado_caixa` segue `modulo: null`), `PainelPage.tsx`, `CorpoResultado.tsx`, `CorpoUltimosLancamentos.tsx`, `RioFluxo`.

### Decisões (spec §3)

| # | Decisão |
|---|---|
| D1–D3 | (dono) Compra no cartão não mexe no caixa, o pagamento da fatura é a saída; o número-líder é o saldo **realizado** do mês; a Entrega 1 é só caixa. |
| M1 | Conjunto de caixa = o de `projecao_de_caixa` (`0071:1038-1043`). |
| M2 | Transferência **interna** (as duas pernas em contas do conjunto **e visíveis ao usuário**) sai da soma; a que cruza a fronteira (pagamento de fatura) conta como saída; quem enxerga só uma perna a soma. |
| M3 | Escopo = o do bloco Caixa (as quatro pernas de `transacoes_select`): cargo de setor vê o caixa dos lançamentos que enxerga. |
| M4 | A permissão não muda: qualquer vinculado vê `mes` e `comparacao`; `ver_dre_analises` abre `ano` e `serie`; `ver_contas` abre `a_realizar`; sem o verbo a chave vale `null`. |
| M5 | Mês corrente: realizado até hoje. Passado: mês inteiro, sem a realizar. Futuro: realizado zero e o líder é o previsto. |
| M6 | Sem linha nova no layout do B2: "Projeção" vira "Previsto" e o a realizar mora na nota dela. |
| M7 | `totais_do_painel` não é alterada. |

### Dívidas 330 a 334 — as que a Entrega 1 abre

| # | Dívida |
|---|---|
| 330 | **`totais_do_painel.serie`, `.ano` e `.projecao` ficaram sem consumidor** (o hero passou a ler o fluxo; M7). Remover na Entrega 2, junto com a mudança do Resultado |
| 331 | **Hero e bloco Caixa podem divergir:** `resumo_de_contas` soma `efetivado_cent` por `entra_no_total` (= `incluir_no_saldo_geral`), que **inclui cartão** se a conta de cartão estiver marcada (`0073:520-524`); o hero exclui cartão (`tipo <> 'cartao'`, como `projecao_de_caixa`). **Medido em produção (02/10, leitura):** a única conta de cartão do banco tem `incluir_no_saldo_geral = false` — hoje não diverge. Vira dívida de produto, não conserto desta fase |
| 332 | **O Resultado (DRE) segue por `data` = vencimento** e agora diz "por vencimento". A categoria da compra no cartão só aparece nele (o caixa mostra o pagamento da fatura como uma saída só). A competência de verdade é a Entrega 2 |
| 333 | **`RioFluxo` ainda diz "(projetado)"** no texto acessível do 7º ponto (`RioFluxo.tsx:113,116,341,368`), enquanto o hero agora diz "previsto". Componente compartilhado — fora desta fase |
| 334 | **A fita "Últimos lançamentos" continua por `data` (vencimento)**: é lista de lançamentos, não caixa; não muda |

### O que sobra

- **Aplicar a `0074` em produção e publicar** — só com a palavra do dono, pelo roteiro de toda migration do projeto: Pendente, item 89 (migration primeiro, deploy depois). O passo 6 do roteiro do item 88 valida a olho que o saldo do hero bate com a variação do caixa das Contas.
- A Entrega 2 (competência) — spec e plano próprios.
```

(Se algum número de linha citado em 331/333 tiver mudado, confira com `grep -n` antes de gravar; o texto é o que importa.)

- [ ] **Step 2: O `PENDENTE-DO-DONO.md`**

(a) **Item 89, novo.** Logo **depois** do parágrafo do item 87 que começa em «**Detalhe:** spec 2026-09-26-painel-novo-design.md §7.3» (e antes do `---` que abre "Roteiros manuais"), acrescente:

```markdown

### 89. 🔴 Aplicar a `0074` em produção e publicar o hero de caixa realizado

**O que fazer:** autorizar, **na hora e naquela conversa**, a aplicação da `0074` pelo roteiro de toda migration deste projeto — **pré-voo só leitura**, **ensaio a seco** (listar as instruções do arquivo e conferir contra ele; **esperado: 6** — `begin`, `create or replace function`, `revoke`, `grant`, `do $$ … $$` e `commit`; o `do $$` vem logo depois de um comentário, que é exatamente o desenho que o separador já engoliu em silêncio na `0019`, então conte), **pooler `aws-1-sa-east-1` em sessão** (porta 5432, usuário `postgres.<ref>`), **instrução por instrução com `rowCount`**, as asserções M1–M6 rodando contra o banco real, **foto de depois** e **prova por comportamento** em transação com `rollback` — e **só então** o push que publica o front. A ordem é **migration primeiro, deploy depois**: a `0074` só acrescenta uma função, o Painel atual segue intacto no intervalo; o contrário (front antes da função) deixaria o hero em erro.

🔴 **Pré-requisito a conferir no pré-voo:** a `0074` **chama** `public.em_centavos`, `public.periodo_de_comparacao` e `public.hoje_no_espaco`, que vêm da `0072`/`0073`. Se o pré-voo mostrar que elas **não** estão em produção, o item 87 vem antes (a `0074` não aplica sozinha).

🔴 **Prova por comportamento (em transação, com `rollback`):** como o dono de uma empresa real, chame `fluxo_de_caixa_do_painel` no mês corrente e compare `mes.saldo_cent` com `Σ saldo_efetivado_da_conta(c, hoje) − Σ saldo_efetivado_da_conta(c, início do mês − 1)` sobre as contas do caixa (`incluir_no_saldo_geral`, não arquivadas, que não são cartão). Medido em 02/10: produção tem 478 transações, 0 com `transferencia_id` e nenhuma baixa — o hero hoje só enxerga a perna A.

**Por que só você:** exige autorização explícita na hora; nenhum plano deste repo autoriza aplicação sozinho.

**Custo de não fazer:** o hero continua somando por vencimento e chamando isso de "regime de caixa".

**Detalhe:** spec `2026-10-02-painel-caixa-realizado-design.md` §5 e §10; plano `2026-10-02-painel-caixa-realizado.md`; `docs/ROADMAP-EMPRESA.md`, seção "Da fase Painel novo — caixa realizado".
```

(b) **Item 88.** Troque o título `### 88. Roteiro do Painel novo (5 passos) — depois do item 87` por `### 88. Roteiro do Painel novo (6 passos) — depois dos itens 87 e 89`. No parágrafo "Antes do passo 1, o orquestrador…", **depois** de `**esse é o oráculo do saldo**, não o Painel antigo.` acrescente: ` **Depois da `0074` (item 89)** esse oráculo vale só para o bloco **Resultado** (DRE por vencimento); o oráculo do saldo do **hero** passa a ser a variação do caixa das Contas (passo 6).` E, **antes** da linha `**Detalhe:** spec §10.5.`, acrescente o passo 6:

```markdown
6. **O saldo do hero é o caixa das Contas** (depois do item 89). Em Contas, anote o saldo total das contas do caixa (as que entram no saldo geral, sem cartão) **hoje** e no **último dia do mês passado**: a diferença é o saldo do hero do mês corrente. Pague **hoje** um título que venceu no mês passado: ele aparece como entrada/saída **neste** mês no hero, não no mês passado. Navegue para um mês futuro: o número grande vira **"Previsto do mês"** e o realizado fica em zero. 🔴 **PARE** se o saldo do hero diferir da variação do caixa das Contas, ou se o título pago hoje aparecer no mês do vencimento.
```

- [ ] **Step 3: O `RETOMAR-AQUI.md`**

Omita o hash de HEAD: o próprio commit de fecho mudaria esse valor. Registre apenas worktree e branch, que continuam verdadeiros depois do commit. **Antes** da linha `## ⏳ IMPLEMENTADA, NÃO PUBLICADA — Painel novo (parada em 28/09 para reiniciar o PC)` (a primeira seção do arquivo), acrescente:

```markdown
## IMPLEMENTADA, NÃO APLICADA — Painel, Entrega 1 da Parte B: o hero vira caixa realizado (02/10)

O número grande do hero passa a ser o **saldo realizado do mês** (lançamento pago + baixas de título pela data da baixa), igual à variação do caixa que o extrato das Contas mostra; o rótulo vira "Previsto" onde é previsão. Spec: `docs/superpowers/specs/2026-10-02-painel-caixa-realizado-design.md` · plano: `docs/superpowers/plans/2026-10-02-painel-caixa-realizado.md` (6 tarefas) · worktree `contas`, branch `worktree-contas`. **A migration `0074` está escrita e testada no PGlite e NÃO foi aplicada em produção; nada foi publicado e nenhum push foi feito.**

**Para retomar:** (1) aplicar a `0074` e publicar é **só com a palavra do dono** — `docs/PENDENTE-DO-DONO.md`, item 89 (migration primeiro, deploy depois); (2) o dono valida o hero no ar com o passo 6 do roteiro do item 88; (3) a Entrega 2 (data de competência em todo lançamento) tem brainstorm e spec próprios e não começou; (4) dívidas 330 a 334 em `docs/ROADMAP-EMPRESA.md`.

**Atenção:** a seção do Painel novo logo abaixo foi escrita em 28/09 e pode estar desatualizada — a spec desta entrega registra as migrations `0072`/`0073` como já em produção, mas o item 87 do pendente ainda as lista como "a aplicar". O pré-voo do item 89 confere isso antes de qualquer ação.

---

```

- [ ] **Step 4: O portão completo da fase — cada comando sozinho, em primeiro plano, `timeout: 600000`**

No Git Bash: itens 1–4 de `app/`; volte à raiz do worktree para os itens 5–7 e o commit.

1. `npm run lint` — exit 0 e **49 avisos** (nenhum novo).
2. `npm run build` — verde (roda `check:csp`, `tsc -b` e `vite build`; **nunca junto de Playwright**).
3. `npx playwright test --project=unit` — verde. Se passar de 10 minutos (o hook corta), fatie **por glob de arquivo**, cada fatia num comando próprio: `tests/migration-0064.spec.ts` **sozinho** (leva ~7 min); depois `tests/migration-0*.spec.ts` sem o 0064 (liste com `ls tests/migration-0*.spec.ts` e quebre ao meio se precisar); depois `tests/painel-*.spec.ts tests/rio-do-painel.spec.ts`; depois todo o resto (`ls tests/*.spec.ts`, em blocos que cabem na janela). Anote o placar de cada fatia. Falha **nova** = a que não está no baseline; as demais do worktree estão listadas no `RETOMAR-AQUI.md`.
4. Browser do Painel, **um projeto por vez e nunca juntos**: primeiro `npx playwright test --project=visual-empresa tests/visual-empresa/painel-*.spec.ts tests/visual-empresa/recorte-visivel.spec.ts --workers=1`; depois `npx playwright test --project=visual tests/visual/empresa-vistas.spec.ts --workers=1`. Por fim, os specs que só **usam** o mock do Painel, em comando separado: `npx playwright test --project=visual-empresa tests/visual-empresa/contas-tela-unica.spec.ts tests/visual-empresa/contraste-tokens.spec.ts tests/visual-empresa/eixo-saida-entrada.spec.ts tests/visual-empresa/fita-caixa.spec.ts tests/visual-empresa/linguagem-terminal.spec.ts tests/visual-empresa/recolhivel-contas.spec.ts --workers=1`.
5. **Sonda de compilação** (`docs/HARNESS.md` §4): `BASE=$(git log --format=%h -1 -- docs/superpowers/plans/2026-10-02-painel-caixa-realizado.md)`; `git diff $BASE..HEAD -- app/src | grep -n "^+.* as "`. **Esperado:** nenhuma linha acrescentada com `as unknown as` nem com `as <Tipo>` sobre retorno de `supabase.rpc` (só `as const`, se houver). **Âncora positiva:** `git diff $BASE..HEAD -- app/src/lib/services/painel.ts` mostra `lerFluxoDeCaixaDoPainel(data)` — o retorno passa pelo leitor.
6. **Zero pendência órfã** (HARNESS §5, regra 5): `git diff $BASE..HEAD | grep -n "^+.*\(TODO\|FIXME\)"` — esperado: vazio.
7. `git status --short` só com os três docs da Task 6 modificados (`docs/ROADMAP-EMPRESA.md`, `docs/PENDENTE-DO-DONO.md`, `RETOMAR-AQUI.md`) e os `.impeccable/` preexistentes; `git rev-list --count "$BASE..HEAD"` deve dar **5** e `git log --oneline "$BASE..HEAD"` mostrar os cinco commits das Tasks 1–5. Depois do commit do Step 5: status limpo (fora `.impeccable/`) e **6 commits** desde a base.

Cole o placar de cada comando no relatório. Se algo falhar, conserte (se couber em 5 minutos e for da fase) ou registre — **não** emende outra fase.

- [ ] **Step 5: Commit**

```bash
git add docs/ROADMAP-EMPRESA.md docs/PENDENTE-DO-DONO.md RETOMAR-AQUI.md
git commit -m "docs(painel): fecho da Entrega 1 do caixa realizado, roadmap, dividas 330 a 334, item 89 e retomar"
```

**Fim do plano.** Sem push, sem migration em produção: o próximo passo é do dono (Pendente, item 89).

---

## Self-review

**1. Cobertura da spec** (cada seção, e a tarefa que a implementa):

| Spec | Onde |
|---|---|
| §1 intenção e critério de sucesso | Goal; Task 1 (invariante) e Task 5 (subtítulos) |
| §2 o defeito (soma por vencimento, "regime de caixa" falso) | Task 1 (função), Task 5 (subtítulo), Task 6 (roadmap) |
| §3.1 D1–D3 | Task 1 (itens 4 e 5 do banco), Task 4 (`lider`) |
| §3.2 M1 conjunto de caixa | Task 1 (CTE `conjunto`; itens 5 e 6) |
| M2 transferência interna e fronteira | Task 1 (`not exists ... o`; item 4) e Task 2 (item 12) |
| M3 escopo | Task 1 (vínculo + quatro pernas em cada leitura) e Task 2 (item 10: corrente/fechado por cargo e sem_setor; M5 segmentado) |
| M4 permissão não muda | Task 1 (gates `v_ve_dre`/`v_ve_contas`), Task 2 (item 11), Task 5 (fumaça passo 4; D-P3) |
| M5 mês corrente/passado/futuro | Task 1 (item 7), Task 4 (modelo), Task 5 (rótulo "Previsto do mês") |
| M6 sem linha nova | Task 5 (rótulos; D-P6/D-P7) |
| M7 `totais_do_painel` intacta | Global Constraints; Task 6 (dívida 330) |
| §4 a regra do dinheiro | Task 1 (perna A, perna B, exclusão, pendente) |
| §5 banco: forma, guardas, janelas, a realizar, self-check, rollback | Tasks 1 e 2 |
| §6 front (service, tipos, leitor, hook, modelo, Corpo, Vista, subtítulos, resumos, fitaCaixa, database.ts) | Tasks 3, 4 e 5 |
| §7 provas: invariante; casos 1–12; unit (inclui invalidação); UMA fumaça; specs a migrar | Tasks 1 a 5 |
| §8 fora do escopo e dívidas | Task 6 (330–334) |
| §9 riscos R1–R4 | R1 → Tasks 1–2 (M5 por trecho de leitura, mutações e item 10); R2 → item 4; R3 → item 88 passo 6; R4 → D-P3 |
| §10 critério de pronto | Task 6 (portão) e item 89 |

**2. Varredura de placeholder:** nenhum "TBD", "TODO", "implementar depois" ou "similar à Task N" — cada passo traz o código ou o texto. As únicas coisas lidas em tempo de execução são valores que só existem na hora (o hash do commit do plano para a sonda), e o passo diz como obtê-los.

**3. Consistência de tipos e nomes** (conferida contra o texto das tarefas): `FluxoDoMes` / `FluxoDeCaixaDoPainel` (Task 3) são os que `lerFluxoDeCaixaDoPainel`, `buscarFluxoDeCaixaDoPainel`, `useFluxoDeCaixaDoPainel`, `fluxoExemplo`, `fluxoDoB2` e `modeloResultadoCaixa(f)` usam; as chaves são `entradas_cent`/`saidas_cent`/`saldo_cent`, `a_receber_cent`/`a_pagar_cent`/`previsto_cent`, `mes_ref`, `a_realizar`, `comparacao`, `ano`, `serie` — as mesmas do SQL da Task 1. `ModeloResultadoCaixa.projecao.saldoProjetado` (nome mantido) carrega o `previsto_cent`; `lider`/`liderEhPrevisto` são os que `chaveDoBloco`, `textoDoResumo` e `VistaResultadoCaixa` leem. O `data-testid` é `painel-previsto` em todas as tarefas e specs.

**4. Review Focus:** as cinco linhas têm teste na tarefa dona (seção "Review Focus"); Task 2 cobre dia 1/fim do mês determinísticos, mês fechado por setor/próprios e as duas pernas de `sem_setor`. Task 3 cobre invalidação com e sem meta. Task 5 passa `modelo?.projecaoDoRio` à assinatura nova do subtítulo e prova a frase condicional; Task 4 e o browser da Task 5 travam `1–26/09 vs 1–26/08`. O portão anterior ao fecho vê cinco commits e os três docs pendentes; após o fecho são seis.
