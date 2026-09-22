# RETOMAR AQUI

**O estado de hoje, 22/09 (PAUSA a pedido do dono para uma melhoria urgente fora desta frente).**

## ✅ FASE CONTAS (setor 12) — FECHADA, APLICADA E PUBLICADA (18–21/09)

Migrations `0066`–`0069` **em produção** (`0069` aplicada 21/09: as travas de dinheiro que só
existiam no app foram para o banco). `origin/master` @ `e954eb3` (docs) sobre `fcdb130`.
Revisão final do branch + segunda opinião do Codex feitas. O que sobra é decisão de
produto do dono, tudo em `docs/PENDENTE-DO-DONO.md` (itens 69, 70, 71, 73, 75–78).

## 🟡 RECOLHER/EXPANDIR BLOCOS DA EMPRESA — FASE 1 PRONTA LOCAL, NÃO PUBLICADA

O dono pediu (21/09): blocos que recolhem para ganhar espaço, só no lado Empresa,
lembrando o estado por tela e bloco. Aprovou o desenho e disse **"considere tudo aceito,
apenas sem dar merge"**. Spec: `docs/superpowers/specs/2026-09-21-recolher-expandir-design.md`.
Plano (7 tarefas): `docs/superpowers/plans/2026-09-21-recolher-expandir-fase1.md`.

**Estado:** 21 commits locais em `worktree-contas`, `ab49eeb`..`97ef69c` (mais este commit de
documentação). As 7 tarefas executadas e revisadas; portão completo VERDE em `de108e4` (unit 1543,
visual 220, visual-empresa 702, zero falha). Depois disso, revisão externa do **Codex** sobre
`app/src` achou **3 críticos** (resumo divergindo do corpo aberto em erro/severidade ARIA; semana
com saldo exatamente zero chamada de "positiva"), todos confirmados no código e consertados em
`f07711a`, `8f007f3`, `340868d`, mais um 4º da mesma família em `97ef69c`.

🔴 **SEM PUSH, SEM MERGE** — ordem do dono. 🔴 Nenhuma migration tocada nesta frente.

⚠️ **Atualização (22/09, ainda na pausa): o passo 1 abaixo JÁ FOI FEITO.** A re-revisão do Codex foi lida e conferida no código: achados 1, 3 e 4 fechados; o conserto do achado 2 tirou o alerta falso mas criou um **carregando eterno** — com a aba ativa ok e só a faixa da aba inativa em erro, o resumo fica em "apurando…" para sempre enquanto o corpo aberto mostra "indisponível" (TitulosPorFaixa.tsx, resumo por volta da linha 232; resumoDosTitulos exige as duas faixas). O teste desse achado codifica o bug (exige "apurando…"). **Novo passo 1: uma rodada Sonnet consertando isso** (resumo mostra os números da aba ativa e "indisponível" para a outra, sem alert e sem carregando eterno; teste passa a exigir "indisponível"), re-revisão escopada pelo Codex, e só então o portão.

**Para retomar, nesta ordem:**
1. Ler a saída da re-revisão do Codex sobre os 4 consertos, que ficou rodando em background:
   `~/.claude/scripts/saidas/codex-recolher-fix-rereview.md` (log ao lado, `.log`). Conferir cada
   achado NO CÓDIGO antes de agir — todo achado dele é hipótese, não veredito.
2. Se "achado nenhum" ou só menores: rodar o portão completo no HEAD com o executor retomável
   `scratchpad/portao/portao.mjs` (lista de arquivos por `playwright test --list`, browser um
   arquivo por fatia com `--workers=1`, nunca dois Playwright ao mesmo tempo). Se crítico real:
   uma rodada de conserto em Sonnet e re-revisão.
3. Portão verde → perguntar ao dono se publica (push do `worktree-contas` para `master`).
4. **Dívida 258 é decisão dele:** a tela tem SETE seções recolhíveis, não seis (`#bloco-contas`
   empilha `CadastroDeContas` e `CartaoDeCredito`) — confirmar ou mandar fundir.
5. Fase 2 (Painel, DRE, Lançamentos, Faturamento, Fiscal, Hierarquia…) ainda SEM plano (dívida 260).

**Ledger completo (todos os rulings, achados e verdes falsos):**
`.superpowers/sdd/2026-09-16-contas-fase1/progress.md` (git-ignored; confie nele e no `git log`).

**Modelos:** política normal restaurada em 22/09 (opus para spec/plano/revisão final, sonnet
para mecânico). Fable liberado como orquestrador — **Fable só orquestra**, execução/teste/portão
em Agent sonnet/opus, nunca fork. Codex/Gemini seguem como revisores de segunda opinião
(molde do Codex por fase: `~/.claude/scripts/moldes/codex-revisao-branch-recolher.txt`).

---

# (histórico) RETOMAR AQUI — estado de 15/09

**O estado de hoje, 15/09:** a fase **Fiscal está NO AR** — `0061`/`0062`
aplicadas em produção e publicadas no `master` em 14/09. A fase **Suporte 1
está PRONTA e NÃO PUBLICADA** — `0063`/`0064` não aplicadas, código só neste
worktree. 🔴 **Sem push do Suporte até a publicação**, que exige a palavra do
dono na hora.

## ✅ FASE SUPORTE 1 FECHADA — IMPLEMENTADA, sem publicar e sem aplicar (15/09)

Fecha o setor **8 — Suporte**: `8.1`–`8.6` cobertos (abertura, classificação e
SLA, triagem e atribuição, atendimento N1–N3, solução e homologação, consumo
do pacote de horas); `8.7` (encerramento e CSAT) marcado **fase 2**; e-mail
de entrada/notificação **NÃO COBERTO**, mesmo motivo do `10.6`
(`docs/MAPA-DE-PROCESSOS.md:65-69`). Treze tarefas, do `13e2cd0` ao `ac54a9c`.

🔴 🔴 🔴 **A `0063` E A `0064` NÃO ESTÃO APLICADAS EM PRODUÇÃO. NADA DESTA
FASE FOI PUBLICADO NO `master`.** 🔴 **SEM PUSH.** 🔴 **MIGRATION PRIMEIRO,
DEPLOY DEPOIS** — e a janela entre a `0064` aplicada e o front no ar tem de
ser curta: entre elas, `emitir_fatura`/`previa_de_fatura` já aceitam os
parâmetros de horas, mas nenhuma tela os manda ainda com o front antigo no
ar (a fatura de sempre continua funcionando — é o mesmo cuidado do T7 do
plano, `emitirFatura`/`previaDeFatura` só incluem os parâmetros novos
quando a lista não é vazia).

### As treze tarefas, do `13e2cd0` ao `ac54a9c`

| | Tarefa | Commits |
|---|---|---|
| ✅ | T1 as puras de suporte + o espelho do relógio de SLA | `13e2cd0`, `60a850c` |
| ✅ | T2 migration `0063` — os dois verbos sozinhos (`55P04`) | `321d09b` |
| ✅ | T3 `0064` parte 1 — pré-voo, enums, configuração, contatos, colunas/grants de `contratos`/`cargos`, seed+gatilho, migração de `sla_horas`, concessão retroativa | `a0710f0` |
| ✅ | T4 `0064` parte 2 — `chamados`, snapshot de SLA, a fórmula única de vencimento, as dez RPCs do ciclo, a view `chamados_com_sla` | `20cc045` |
| ✅ | T5 `0064` parte 3 — apontamentos, fechamentos, lotes FIFO, eventos, `horas_a_faturar`, `cancelar_chamado` | `c3e416f`, `2274119` |
| ✅ | T6 `0064` parte 4 — as CINCO republicações com `drop` de quatro, excedente e tempo e material virando item de fatura | `28c72cf`, `7a77e0a` |
| ✅ | T7 tipos (`database.ts`) + `services/suporte.ts` + alterações em `clientes`/`contratos`/`faturamento` | `6b9669d` |
| ✅ | T8 hooks (`useSuporte.ts`) | `bb80d49` |
| ✅ | T9 `/empresa/perfil/suporte` — expediente, feriados, política de SLA, hora avulsa, prévia | `7f4ad77` |
| ✅ | T10 aba Suporte — fila, ficha, "Abrir chamado", "Pegar o próximo", nav 13→14 | `2005304`, `d5b2510`, `a058933`, `ac54a9c` |
| ✅ | T11 ficha do chamado + apontamento | `12b4847`, `37d150a` |
| ✅ | T12 Contatos no cliente + Pacote de horas/Fechamentos no contrato + horas na emissão | `317f987` |
| ✅ | T13 o smoke de browser | `dacc199` |
| ✅ | T14 este fecho | commit deste turno |
| 🔒 | T15 aplicar `0063`/`0064` em produção — **exige a palavra do dono na hora e janela fora do expediente** | — |

⚠️ **O commit `ac54a9c`** não é uma tarefa nova — é o fix round 2 da T10,
despachado pelo **portão do fecho** (T14) depois de achar uma regressão real:
a nav lateral com 14 itens estourava 800px em viewport baixa
(`altura-fixa-hierarquia:156` 848>800, `:201` 816>800;
`barra-de-rolagem:152` claro/escuro). Conserto: `sticky` + `h-svh` +
`overflow-y-auto` no nav `Aberto`, mesmo mecanismo já usado na Gaveta.
Re-revisado, sem quebra nova.

### O portão do fecho (rodado pelo orquestrador, em foreground, 14–15/09)

| Suíte | Resultado |
|---|---|
| `unit` | **1104 passaram** (3 falhas simultâneas por tempo esgotado aos 14,9 min — `0060` caso 7, `0062` caso 9, `0064` C4 — rerodadas isoladas: **3 passed em 17s**, contenção, não regressão) |
| `visual-empresa` | primeira rodada: 498 passed / 5 failed (4 REGRESSÃO real da nav, consertada em `ac54a9c`); depois do conserto: **502 passaram**, 1 falha — `eixo-saida-entrada.spec.ts:155`, **pré-existente conhecida** |
| `visual` | **218 passaram**, 2 pulados, 1 falha — `mare.spec.ts:279`, **flake conhecido**, passou **14/14 isolado** |

`lint` e `build` limpos, zero avisos `jsx-a11y` novos.

Detalhe completo, com a sonda de compilação e os quatro `grep` de ausência:
`.superpowers/sdd/2026-09-14-suporte-fase1/task-14-report.md` e
`docs/ROADMAP-EMPRESA.md`, seção "Da fase Suporte 1".

### ⚠️ As quatro lacunas DECLARADAS que nenhum teste desta fase vê

1. **A tela da configuração** (`/empresa/perfil/suporte`) — o portão é
   `tsc` (compila) mais o **passo 1 do roteiro manual** (a prévia de
   vencimento tem de bater com o calendário/feriados cadastrados).
2. **Os seis formulários da ficha do chamado** (registrar resposta, nota
   interna, mudar status, mudar prioridade, atribuir, apontar horas) —
   cobertos pelos **passos 4 a 7 do roteiro manual**, não por teste
   automatizado de interação.
3. **A concessão retroativa dos dois verbos aos cargos nível 1
   protegidos** — só produção prova (M9 vacua no PGlite); quem confere é o
   **T15 Passo 9**.
4. **O escopo `setor` NA TELA** (um usuário de outro setor não pode ver o
   chamado) — coberto pelo **passo 9 do roteiro manual**. 🔴 **PARE A FASE**
   se ele conseguir ver.

⚠️ **São lacunas declaradas, não esquecimento** — mesma disciplina da fase
Fiscal.

### O que o dono ainda não decidiu

`docs/superpowers/specs/2026-09-14-suporte-fase1-design.md`, §15 — cinco
perguntas, copiadas em `docs/PENDENTE-DO-DONO.md`: os feriados municipais e
o expediente real (§15.1), o valor da hora avulsa (§15.2), se o excedente é
cobrado sempre ou com tolerância (§15.3), domínio + provedor de e-mail
(§15.4) e qual setor é o de Suporte (§15.5).

### O roteiro manual do dono — 12 passos (§16 da spec)

Copiado em `docs/PENDENTE-DO-DONO.md`, item 54. Frases de parada literais:
prazo pulando o fim de semana errado (passo 1); os dois prazos não batendo
com a política (passo 3); "aguardando cliente" antes de responder **tem de
recusar** (passo 4); o prazo mudando ao editar a política de SLA (passo 7);
🔴 **um usuário de escopo `setor` de outro setor vendo o chamado** (passo 9
— PARE A FASE); corrigir apontamento fechado deixando (passo 10); reabrir e
fechar de novo não deixando (passo 10); reabrir um fechamento já emitido
deixando (passo 10).

### 🔴 A dívida que mais alcança o futuro: a numeração `0063`/`0064` × Controladoria

**Dívida 242.** A próxima migration que a campanha Controladoria criar a
partir de `origin/master` colide em número com `0063`/`0064` — combinar a
ordem **antes** de escrever a primeira migration daquela campanha
(`docs/PENDENTE-DO-DONO.md`, item 52).

### O ledger

`.superpowers/sdd/2026-09-14-suporte-fase1/progress.md` tem os rulings
completos e os minors diferidos por tarefa — **é o mapa de recuperação se o
contexto se perder.**

---

## ✅ FASE FISCAL FECHADA, APLICADA E PUBLICADA — 14/09

Fecha o setor **11 — Fiscal**: `11.1`–`11.3` cobertos (parametrização, cálculo
de tributos, retenções na fonte); `11.4`–`11.6` marcados **NÃO COBERTO**, com
motivo (`docs/MAPA-DE-PROCESSOS.md:75`). Catorze tarefas, do `f84202f` ao
`06682bc`, mais a T14 (aplicação e publicação).

✅ **A `0061` e a `0062` ESTÃO APLICADAS EM PRODUÇÃO, e a fase ESTÁ PUBLICADA
NO `master`** (14/09, autorizada pelo dono na hora, em horário comercial — o
pré-voo mediu que `contratos` estava vazia em produção). `0061` aplicada com
COMMIT às 11:58:43 (o enum `permissao_cargo` foi de 13 para 15 valores);
`0062` rodou as 106 instruções num único `BEGIN`/`COMMIT`, sem erro, COMMIT às
11:59:10. Antes da aplicação o projeto Supabase estava PAUSADO (`INACTIVE`) e
foi reativado pela Management API (`POST /v1/projects/<ref>/restore`), levando
cerca de 5 minutos até `ACTIVE_HEALTHY`. Push `5b2ff93..81aaae4` para
`master`, deploy da Vercel com sucesso. Relatório completo do pré-voo e da
aplicação: `.superpowers/sdd/2026-09-08-fiscal/task-14-preflight.md`.

**A foto de depois, limpa:** `emitir_fatura` com 1 assinatura só; o marcador
`-- 0062 ` presente nas 4 funções; `parametrizar_fiscal` e `gerir_clientes`
nos 3 Admins; as 3 tabelas novas só com `SELECT` para `authenticated`
(`anon` ausente); 1 policy em `faturas`, 4 em `clientes`.

🔴 **O que continua pendente do dono:**
1. **Parametrizar o fiscal de cada espaço antes de faturar** — sem parâmetro
   a fatura é recusada (fail-closed, §13.2 da spec; é o comportamento
   pedido, não efeito colateral, e é o bloqueio que a `0062` cria no minuto
   seguinte à aplicação para todo espaço com contrato vivo).
2. **Marcar os dois verbos novos** (`parametrizar_fiscal`, `gerir_clientes`)
   nos cargos que não são Admin — item 38 do `PENDENTE-DO-DONO.md`.
   `gerir_clientes` é urgente: sem ele o operador não preenche o CNPJ do
   tomador e a emissão de fatura recusa.
3. **Rodar o roteiro manual de 10 passos** abaixo — agora é possível, o
   código está no ar.

⚠️ **A próxima fase já foi feita:** o setor **8 — Suporte**, fase 1, fechada
em 15/09 no worktree `suporte` e **ainda não publicada** — o bloco no topo
deste arquivo tem o detalhe.

### As catorze tarefas

| | Tarefa | Commits |
|---|---|---|
| ✅ | T1 as nove puras (oito de fiscal + a nona em `lib/vendas.ts`) | `f84202f` |
| ✅ | T2 migration `0061` — os dois verbos | `b75966e` |
| ✅ | T3 `0062` parte 1 | `aa8d979`, `6e2251d`, `e21753c` |
| ✅ | T4 `0062` parte 2 | `c7493c2`, `e478a07` |
| ✅ | T5 `0062` parte 3 | `661d0df`, `c2e56fa` |
| ✅ | T6 `0062` parte 4 — a `0062` fecha: 11 funções, 43 casos verdes | `517cad6`, `598ae8f`, `2f4d030` |
| ✅ | T7 tipos e `services/fiscal.ts` | `22eeae3`, `382b203` |
| ✅ | T8 hooks (`useFiscal.ts`) | `05fa02b` |
| ✅ | T9 as cinco chaves novas + o sexto fato (ficha do contrato) | `d3a0ea8`, `c4460e2`, `1a53301` |
| ✅ | T10 a tela `/empresa/perfil › Fiscal` | `a2976ca`, `ead3fd5`, `66e75b4` |
| ✅ | T11 o quadro "Tributos e retenções" | `54e5e7b`, `8d71075` |
| ✅ | T12 o smoke de browser | `5f690aa` |
| ✅ | T13 este fecho | commit deste turno |
| ✅ | T14 aplicar `0061`/`0062` em produção e publicar — autorizada pelo dono na hora, horário comercial | `0061`/`0062` + push `5b2ff93..81aaae4` |

### O portão do fecho (rodado pelo orquestrador, em foreground, 14/09)

| Suíte | Resultado |
|---|---|
| `unit` | **1015 passaram** (1 falha achada e já consertada, `06682bc`) |
| `visual-empresa` | **499 passaram**, 3 falhas: 1 de contenção + **2 pré-existentes PROVADAS** (`eixo-saida-entrada.spec.ts:155`, já documentada; `gasto-por-setor-grafico.spec.ts:37`, nova — dívida `228-D`) |
| `visual` | **217 passaram**, 2 falhas, **as duas de contenção** (19/19 e 45/45 isoladas) |

Detalhe completo, com a sonda de compilação e os quatro `grep` de ausência:
`docs/ROADMAP-EMPRESA.md`, seção "Da fase Fiscal".

### 🔴 As quatro decisões (rulings) que mudaram o DESENHO, e que um plano lido sozinho não explica

1. 🔴 **A escrita do documento do cliente passa por RPC `security definer`**
   (`gravar_documento_de_cliente`, T3, commit `6e2251d`). Pelo PostgREST, o
   operador com `gerir_clientes` e sem escopo `tudo` **cria e não substitui**
   documento — `update ... where` afeta zero linhas mesmo com o verbo, porque
   comando que lê coluna aplica as policies de `select`. A RPC escolhe a
   mensagem de colisão pelo alcance de leitura de quem chamou: o `23505` cru
   não chega ao operador cego. **Dívidas 229/230 nascem FECHADAS; a 231**
   (gravação sem autoria) **nasce ABERTA.**
2. 🔴 **No Simples Nacional, CBS/IBS/IRRF/CSRF ficam VISÍVEIS no formulário,
   nunca desabilitados** (T10, Ruling 10, revisão). Não há `check` nem policy
   que os torne ilegais lá — a semântica é "o motor ignora em 2026", não "o
   valor é ilegal". Campo desabilitado teria escondido um beco real: sem
   isso, uma vigência do Simples a partir de 2027 **não gravava**, e
   "Duplicar" perdia CBS/IBS em silêncio. **Quem mexer em `FiscalPage.tsx`
   depois precisa saber que esconder um fieldset por regime é o erro que
   esta ruling já cometeu e desfez.**
3. 🔴 **O front tolera a `0062` ausente, de propósito** (T9, Ruling 9).
   `previaDeFatura`/`emitirFatura`/`emitirCreditoDeFatura` degradam (`??
   []`, chaves opcionais) em vez de lançar `TypeError` quando o servidor
   ainda não tem as cinco chaves novas — porque a `0062` **não está em
   produção** e a regra "migration primeiro, deploy depois" protege recurso
   **novo**, não autoriza matar a emissão que já existe. **Essa degradação
   só faz sentido enquanto a `0062` não estiver aplicada — depois da T14,
   ela vira código morto que pode sair.**
4. ⚠️ **A doutrina do nulo do `CLAUDE.md` tinha o MECANISMO errado, e já foi
   corrigida lá** (T4/T6, Ruling 6). Medido: `x in (subselect VAZIO)` é
   **`false`**, não NULL; o NULL de `posso_no_setor` vem de **argumento
   nulo**. O `coalesce(..., false)` continua obrigatório — só a explicação
   mudou. Já está em `CLAUDE.md`; citado aqui porque é a família de bug mais
   cara do repo (fail-open de permissão) e a próxima fase pode reabrir a
   dúvida.

⚠️ **As outras doze rulings do ledger são mais táticas** (formato de teste,
escopo de arquivo de rollback, qual tarefa consertava o quê) — mudam COMO a
fase foi construída, não o que ela **significa** para quem for mexer depois.
Ficam só no ledger: `.superpowers/sdd/2026-09-08-fiscal/progress.md`.

### 🔴 O que o dono ainda não decidiu

`docs/superpowers/specs/2026-09-07-fiscal-design.md`, §14 — sete perguntas,
copiadas com a ordem certa em `docs/PENDENTE-DO-DONO.md`. 🔴 **A pergunta 2
primeiro: a janela de opção do Simples pelo regime regular de IBS/CBS fecha
em 30/09/2026** (Resolução CGSN 186/2026) — é do contador do dono, não do
Volt, e tem prazo. Logo depois, a 1 (regime da empresa + ISS, sem a qual a
fase nem pode ser demonstrada).

### O roteiro manual do dono — 10 passos (§15 da spec)

1. **Os parâmetros em mãos** — regime, ISS, município, item da LC 116,
   PIS/COFINS (ou RBT12/folha no Simples). 🔴 **PARE se faltar qualquer um.**
2. **O pré-voo** (§10.2). 🔴 **PARE se algum espaço com contrato vivo não
   tiver os parâmetros.**
3. **A foto de antes** (§10.3), guardada. 🔴 **PARE se `emitir_fatura` já
   tiver 2 assinaturas.**
4. **Aplicar, fora do expediente** — `0061` numa transação, `0062` noutra,
   instrução por instrução, ensaio a seco antes. 🔴 **PARE se o ensaio a
   seco listar menos instruções que o arquivo tem.**
5. **A foto de depois, comparada.** 🔴 **PARE se o `execute` de qualquer RPC
   para `authenticated` virar 0, ou se `PUBLIC`/`anon` ganhar `execute`.**
6. **Deploy do front, imediatamente depois.** 🔴 **PARE de faturar entre o
   passo 4 e este.**
7. **Os checkboxes dos dois verbos novos** (dívida 213) — `/empresa/cargos`.
   🔴 **PARE e volte a este passo se alguém disser "salvei o CNPJ e não
   mudou nada"** — é RLS filtrando update sem verbo, zero linhas e sucesso
   silencioso. E confira: com `gerir_clientes`, "Salvar documento" aparece;
   🔴 **"Remover documento" NÃO PODE aparecer** para esse usuário.
8. 🔴 **A prova de que o documento NÃO vazou** — usuário de escopo `setor`
   com `gerir_clientes` salva o CPF de um cliente PF e **não pode vê-lo em
   lugar nenhum**; o dono vê. 🔴 **PARE A FASE se o CPF aparecer** — é a
   dívida 78 reaberta.
9. **O primeiro faturamento de verdade** — Simular antes de gravar a
   vigência (ela não se edita depois), conferir o quadro antes de emitir,
   emitir, e checar em Lançamentos: **um** título de receita com o **bruto**
   e **um** título de despesa de retenção. 🔴 **PARE se o título de receita
   nascer com o líquido.** ⚠️ Confira que a despesa não caiu no setor
   pessoal do emissor. 🔴 **Fatura de dois setores: PARE se sair sem
   retenção nenhuma** por cada setor ter sido testado sozinho contra os
   R$ 10,00 — no mundo isso só aparece quando o cliente paga a menos.
10. **O mês seguinte, a pergunta do contador** — "o que o Volt calculou bate
    com o que os clientes retiveram e você compensou?" 🔴 **PARE e registre
    se a resposta for "não"** — é a única prova real de que a conta está
    certa; nenhum teste de PGlite a substitui.

### 🔴 As quatro lacunas que NENHUM teste desta fase vê — declaradas, não esquecidas

1. **A tela da parametrização** (§9.5 da spec — é formulário) — coberta pelo
   **passo 9** do roteiro.
2. **O gate dos verbos nos botões** — coberto pelo **passo 7**: pergunta
   explicitamente se "Salvar documento" aparece e "Remover documento" NÃO,
   para o não-dono com `gerir_clientes`.
3. **O documento visível ou não NA TELA** para quem tem o verbo e não tem
   escopo `tudo` — coberto pelo **passo 8**. O caso 36 de teste prova a
   **policy**, não a **tela**.
4. **A conferência com o contador** — coberta pelo **passo 10**, e é a
   **única prova real** de que a conta está certa.

⚠️ **São lacunas DECLARADAS, não esquecimento** — foi assim que um item
quase ficou de fora numa fase anterior, marcado "silêncio deliberado" quando
era esquecimento de verdade.

### O ledger

`.superpowers/sdd/2026-09-08-fiscal/progress.md` tem as 16 rulings completas
e os 25 minors diferidos por tarefa. **É o mapa de recuperação se o contexto
se perder.**

---

## ✅ FASE FATURAMENTO FECHADA, APLICADA E PUBLICADA — 07/09

Fecha o setor **10** do mapa: `10.1` a `10.5` cobertos, `10.6` (envio ao
cliente) **NÃO COBERTO** por decisão do dono. Onze tarefas, do `597df30` ao
`c0d3adb`.

**AS DUAS MIGRATIONS ESTÃO EM PRODUÇÃO** (07/09, 20h, fora do expediente — a
`0060` faz `alter table` em `pedido_parcelas`, que é tabela viva). `0059` em
transação própria (2 instruções, uma por verbo — mais que isso levanta
`55P04`), depois `0060` com **84 de 84**.

**As provas, com a foto de antes ao lado:** o enum `permissao_cargo` foi de
**11 para 13**; a instrução da concessão afetou **3 linhas**, que são exatamente
os 3 cargos nível 1 protegidos que a foto contou antes; RLS ligada nas três
tabelas com uma policy de leitura cada e **nenhuma de escrita**; `authenticated`
com `SELECT` e nada mais, `anon` ausente; 🔴 **`montar_linhas_de_fatura` é a
única função SEM `EXECUTE` para `authenticated`**, como desenhado; e 🔴 **zero
pernas proibidas** na policy de `fatura_itens` — a recursão `42P17` que
derrubaria toda a leitura de faturamento não existe. Pelo PostgREST, as três
tabelas e as quatro RPCs respondem `42501` a `anon`: conhecer e negar, não
`PGRST205`.

⚠️ **A ordem que foi respeitada, e que vale de novo:** migration **antes** do
deploy. O embed `fatura_substituta:faturas(numero)` de `services/pedidos.ts` faz
a **lista de Vendas** depender da tabela `faturas`, e publicar o front antes
derrubaria a lista inteira com `PGRST200`, código que `ehTabelaAusente` **não**
trata.

Spec: `docs/superpowers/specs/2026-09-06-faturamento-design.md` ·
Plano: `docs/superpowers/plans/2026-09-07-faturamento.md`.

### Onze tarefas, do `597df30` ao `c0d3adb`

| Tarefa | O quê | Commit |
|---|---|---|
| — | as seis decisões de mercado na spec | `597df30` |
| — | a regra "tudo segue o modelo de mercado" no `CLAUDE.md` | `a840dc3` |
| — | as três auditorias da spec reescrita (22 achados) | `d587212`, `b57f1a2`, `7963447` |
| — | o plano e os sete achados da auditoria dele | `af917c2`, `d2232d9` |
| T1 | as oito puras | `21c7483` |
| T2 | migration `0059` — os dois verbos, 8 arquivos de teste derrubados pelo fato | `4e2e3cf` |
| T3 | `0060` parte 1 — três tabelas seladas, RLS por setor, grants, Bloco J2 | `30205a6` |
| T4 | `0060` parte 2 — as quatro RPCs, 10 casos PGlite, Bloco K completo | `e684e6b` |
| T5 | tipos e serviços | `061a6c5` |
| — | conserto: faltava o serviço de cobranças faturáveis | `c53dbca` |
| T6 | os hooks | `536ec4a` |
| T7 | as três mudanças de fase anterior que o compilador não denuncia | `464faf3` |
| T8 | a aba `/empresa/faturamento` + 22 contagens de nav em 9 arquivos | `36cf18e` |
| T9 | a seção 6 da ficha do contrato | `bbabda1` |
| — | conserto: aviso de valor planejado × valor em vigor (§7.1) | `6053a72` |
| T10 | o smoke | `690dd68` |
| — | os dois agent files paravam de mandar a skill banida | `df8b056` |
| — | conserto do enum de permissões (11 vira PREFIXO, não 11→13) | `c0d3adb` |
| T11 | este fecho | commit deste turno |

### O portão do fecho (rodado pelo orquestrador, em foreground)

| Suíte | Resultado |
|---|---|
| `unit` | **951 passaram** (10,7 min) |
| `visual` | **215 passaram, 2 pulados, 4 falhas** |
| `visual-empresa` | **499 passaram, 2 falhas** |

Seis falhas, nenhuma regressão:

1. `tests/visual-empresa/eixo-saida-entrada.spec.ts:155` — pré-existente já
   catalogada; não é desta fase.
2. `tests/visual/mare.spec.ts:279` e `:305`, `tests/visual/nota-fiscal.spec.ts:317`,
   `tests/visual/onboarding.spec.ts:182`, `tests/visual-empresa/contraste-tokens.spec.ts:787`
   — quatro instáveis sob carga, **todas VERDES isoladas**. Nenhum arquivo do
   app pessoal foi tocado nesta fase. Registrado como dívida de teste
   instável, junto da `186-A`.

### 🔴 Achados desta fase

- 🔴 **Uma regressão real, já consertada** (`c0d3adb`): `migration-0057.spec.ts:433`
  cravava `toHaveLength(11)` no enum de permissões; a `0059` levou a 13. O
  conserto **não** foi trocar o número — passou a conferir os onze da época
  como **prefixo** da lista literal (`valores.slice(0, 11)`), porque contagem
  fixa quebraria em toda fase futura que acrescentasse verbo.
- 🔴 **Um FAIL-OPEN de permissão**, achado por sonda: `posso_no_setor` é
  `language sql` e devolve NULL quando o setor não casa; `if not NULL then
  raise` não entra no ramo, e a guarda de alçada não rodava. Conserto:
  `coalesce(..., false)` nas sete chamadas. Já no `CLAUDE.md`.
- **PGlite é PG 18.3, produção é 17.6** — já no `CLAUDE.md`.
- A lista de arquivos afetados nasceu curta **seis vezes** nesta fase; o
  `grep`/build obrigatório pegou todas.

### O que o dono ainda não decidiu

`docs/superpowers/specs/2026-09-06-faturamento-design.md`, §14 — dez
perguntas assumidas. Na ordem que a §15 manda revisar primeiro: a **3** (o
título agrupado por vencimento **e setor** — a colisão de N4 com N5), a **4**
(o crédito que EXIGE escolher o título, em vez de distribuir) e a **6** (as
duas RPCs de escrita e a prévia devolvem `jsonb`, não `integer` — mais barata
de reverter hoje, mais cara depois). ⚠️ **As quatro perguntas que ele já
respondeu (06/09) não voltam** — viraram N1, N2, N3 e N5.

### Roteiro manual do dono — 8 passos (§15 da spec)

Copiado em `docs/PENDENTE-DO-DONO.md`, item 25. 🔴 **Condição de parada geral:
qualquer dado que apareça para quem não deveria ver.** As quatro condições
mais duras: **passo 3** — uma parcela **recebida** sumindo ou mudando de
valor (a D3 é irreversível); **passo 4** — o **plano mudando sozinho** depois
do pro rata; **passo 5c** — uma fatura **recebida** conseguindo ser anulada;
🔴 e **o alarme falso do passo 5f** — um título **creditado** aparecendo como
*"removido do caixa"* em vez de *"creditado — a nota de crédito N zerou este
título"*.

🔴 **Quatro lacunas de tela que NENHUM teste desta fase vê — declaradas, não
esquecimento:**
1. O gate dos verbos nos botões (Emitir/Anular/Creditar) — passo 7 do roteiro.
2. Os quatro avisos de `efeito` da nota de crédito — passo 5.
3. O `#N` do embed `fatura_substituta` em Vendas — passo 3.
4. A tela da prévia (o `useMutation` que mostra parcelas a substituir e
   pro rata antes de confirmar) — passo 3.

---

## ✅ FASE 2 DE CONTRATOS FECHADA E PUBLICADA — 06/09

**A `0058` ESTÁ APLICADA EM PRODUÇÃO** (06/09, 20h30, domingo — fora do
expediente, como a janela do `drop function` exige). 40 de 40 instruções, uma
transação, provada por catálogo. Fecha o setor **6** do mapa: `6.5` aditivos e
`6.6` plano de cobrança.

**A prova que só esta fase tem:** `encerrar_contrato` fotografada **antes**
devolvendo `void` e **depois** devolvendo `integer` — sem a foto de antes, o
"integer" não provaria que o `drop` + `create` aconteceu.

Provado também: RLS ligada nas duas tabelas, uma policy em cada, `contratos`
ainda com quatro, enum `status_contrato` ainda com seis valores, as nove
funções com `EXECUTE` só para `authenticated` (e `contrato_congelado`, que é de
gatilho, **sem `EXECUTE` para ninguém**), as duas tabelas seladas com `SELECT` e
nada mais para `authenticated` e `anon` ausente, e pelo PostgREST as duas
tabelas e as duas RPCs respondendo `42501` a `anon` — que é conhecer e negar,
não `PGRST205`, que seria não conhecer.

Spec: `docs/superpowers/specs/2026-09-05-contratos-fase2-design.md` ·
Plano: `docs/superpowers/plans/2026-09-05-contratos-fase2.md`.

### Dez tarefas, do `81f5408` ao `e6d645c`

| Tarefa | O quê | Commit |
|---|---|---|
| — | os sete achados da auditoria do plano | `0f3baa0` |
| — | `CLAUDE.md`: exceção de RLS (tabela selada dá `42501`, o grant decide antes da policy) | `81f5408` |
| T1 | as cinco puras | `c6e3627` |
| T2 | migration `0058` (40 instruções), dois rollbacks, 7 casos PGlite | `2e3464a` |
| T3 | tipos e serviços, `count` embutido, `resumoDoPedidoDeOrigem`, 14 chaves de `TEXTOS_22023` | `61d334b` |
| T4 | os cinco hooks | `19d9b7e` |
| T5 | os três degraus do retorno de `encerrar_contrato` | `a8764dc` |
| T6 | plano de cobrança na ficha + o selo "sem plano" da lista | `410b545` |
| T7 | aditivos, escopo vigente, os três estados do botão | `ffc1a08` |
| T8 | a prévia do desfecho | `b8842dc` |
| T9 | o smoke estendido | `e6d645c` |
| T10 | este fecho | commit deste turno |

### O portão do fecho (rodado pelo orquestrador, em foreground)

| Suíte | Resultado |
|---|---|
| `unit` | **930 passaram, zero falhas** (10,4 min) |
| `visual` | **218 passaram, 2 pulados, 1 falha** |
| `visual-empresa` | **499 passaram, 1 falha** |

Duas falhas, nenhuma regressão:

1. `tests/visual/mare.spec.ts:305` — instabilidade sob carga da suíte cheia
   (`.boia-balanco span.text-xs.text-text-muted` sem caixa visível); **verde
   isolado em 20,2s** (`14 passed`). Registrado como dívida **186-A**.
2. `tests/visual-empresa/eixo-saida-entrada.spec.ts:155` — falha **pré-existente
   já catalogada** (dois links "Venda de setembro" na Agenda); não é desta
   fase.

### 🔴 O que ficou pendente

- ✅ **T11 — a `0058` foi aplicada em 06/09**, com autorização do dono naquela
  conversa. A ordem foi respeitada: **migration primeiro, deploy depois** — o
  `count` embutido `cobrancas:contrato_cobrancas(count)` em `COLUNAS` faz a
  **lista de contratos inteira** depender de `contrato_cobrancas`, e o
  PostgREST responderia `PGRST200`, código que `ehTabelaAusente` **não**
  reconhece. Publicar antes teria sumido com a lista, não só com o selo.
- 🔴 **O roteiro manual de 5 passos continua com o dono** (item 11 do
  `PENDENTE-DO-DONO.md`), e ele tem condição de parada: **no passo 5, se sobrar
  cobrança vencida ativa no contrato natimorto cancelado, PARE A FASE.**
  Nenhuma suíte prova isso — é o achado que sumiu no corte de 05/09.

### O que o dono ainda não decidiu

`docs/superpowers/specs/2026-09-05-contratos-fase2-design.md`, §13 — nove
perguntas assumidas, revisão dele. Na ordem que a §14 manda, as quatro
primeiras: **1** (aditivo exige contrato em curso, não só `'vigente'`), **4**
(o plano de cobrança não aparece no financeiro), **3** (a lista sem coluna de
total previsto) e **6** (`faturada_em` é coluna sem escritor — a mais barata de
reverter hoje e a mais cara depois de Faturamento existir).

### Roteiro manual do dono — 5 passos (§14 da spec)

Copiado em `docs/PENDENTE-DO-DONO.md`, item 11. Frases de parada literais:
**treze cobranças em vez de doze** (passo 2, que também abre a ficha de um
contrato `'unica'`); **as cobranças mudando sozinhas depois do reajuste** ou **o
`Objeto` sendo substituído** (passo 3); **as vencidas sumindo no encerramento**
ou **um botão aparecendo na ficha do encerrado** (passo 4); e 🔴 **uma cobrança
vencida ativa sobrando no contrato natimorto cancelado** (passo 5).

---

## Decisões tomadas sem o dono

A fase Vendas foi decidida em conjunto com o dono (spec
`docs/superpowers/specs/2026-09-04-vendas-fase1-design.md`, §2 — D1 a D4
**fechadas por ele**, na hora, com o risco na mão). Uma única decisão ficou
**assumida na ausência dele**, e é a que mais merece revisão:

1. **D5 — o setor da receita.** O pedido ganhou **coluna própria de setor**
   (`pedidos.setor_id`), escolhida por quem cria o rascunho (com o setor do
   autor como sugestão), travada no `WITH CHECK` das policies de escrita. A
   receita que a aprovação lança na DRE vem **dessa coluna**, não do setor de
   quem aprovou. O dono levantou a consequência original (um gerente de outro
   setor não veria a venda que ele mesmo puxou), mandou resolvê-la e
   **autorizou escolher a opção completa** — mas o *desenho* (coluna + trava +
   sugestão) é meu, não dele. ⚠️ **Marcar para ele revisar na volta.** Borda
   aceita: pedido sem setor (autor sem setor, ninguém escolhendo) some da
   visão de todo escopo `setor` na DRE — o pedido e as parcelas continuam
   visíveis a qualquer membro ativo; só a linha da DRE some.

As demais decisões que a spec deixou **assumidas, revisar** (quem escreve um
pedido em rascunho, desconto percentual vs. valor absoluto, onde a aba mora, a
numeração do pedido, o botão de duplicar, o grupo do verbo no editor de cargo,
quantos pedidos por oportunidade, quem cancela) estão na §13 da spec —
reversíveis a custo baixo ou médio, exceto a D5 acima, cujo custo de reverter
**depois** de haver dado real em `transacoes` é alto.

**Roteiro de validação manual da aba Vendas (spec §14), 6 passos:**
1. Numa oportunidade `ganho` do Comercial, clicar **"Gerar pedido"** — a aba
   Vendas abre com cliente e oportunidade já preenchidos e travados.
2. Montar o pedido: dois itens, uma conta de recebimento, condição **"30/60"**,
   desconto **0%** — conferir a prévia das parcelas (duas linhas, hoje+30 e
   hoje+60, somando o total exato).
3. Aprovar sem desconto: o pedido ganha número, vira "aprovado", e duas linhas
   pendentes aparecem em Lançamentos, nas datas certas.
4. 🔴 **A prova da alçada (gating, não a recusa do banco — essa é o caso 2 de
   §8.2, provada pela API):** com a conta de funcionário (`Empresa Teste QA`),
   criar um pedido dele com 0% de desconto — o botão **"Aprovar pedido"
   aparece e funciona** (âncora positiva). No mesmo pedido de um colega, ou com
   10% de desconto, o botão **tem de sumir**. Com o dono (ou cargo com
   "Aprovar pedido com desconto"), o mesmo pedido de 10%: o botão **aparece e
   passa**. **Se o funcionário sem o verbo vir o botão num pedido de 10%, pare
   a fase.**
5. Cancelar, e a alçada de cancelar: com a conta de funcionário **sem** o
   verbo, tentar cancelar o pedido de 10% que a gerência aprovou — tem de ser
   **recusado**, as duas linhas continuam em Lançamentos. Com quem tem a
   alçada, cancelar o mesmo pedido e conferir que as duas linhas **sumiram**.
6. A recusa que protege dado: marcar uma parcela como recebida (efetivar a
   transação em Lançamentos) e tentar cancelar o pedido — tem de ser
   **recusado**, nomeando a parcela, e nenhuma das duas linhas some.

---

**✅ FECHADA (04/09) — fase 1 de Vendas: pedido de venda com itens, desconto
por alçada e parcelas a receber (`5.1`/`5.3`/`5.4`).** Spec
`docs/superpowers/specs/2026-09-04-vendas-fase1-design.md`, plano
`docs/superpowers/plans/2026-09-04-vendas-fase1.md`. Abre o setor 5 do mapa —
**a primeira fase de setor que escreve em `transacoes`**. Commits de
implementação (branch `worktree-empresa-polimento`, T1-T11, **12** commits):
`fda926e` (T1 — migration `0053`, verbo `aprovar_desconto` sozinho no enum,
`55P04`), `c0ce2d6` (T3 — funções puras de vendas: subtotal, desconto e rateio
de parcelas em centavos com resto na primeira), `a5298ad` (T2 — migration
`0054`, pedidos/itens/parcelas com RLS, gatilhos de imutabilidade,
`aprovar_pedido`/`cancelar_pedido`, provadas em PGlite), `0370182` (T4 — tipos
das três tabelas e o serviço de pedidos, select aninhado das parcelas, as duas
RPCs), `1b284de` (T5 — hooks de vendas, CRUD de rascunho com avisos, aprovar/
cancelar sem otimismo), `bdfa9f1` (T8 — aba Vendas ao fim do grupo operação,
rota, preview, sub-aba Pedidos), `8d9e5a9` (T10 — nav de 10 para 11 itens,
editor de cargo de 9 para 10 verbos), `50a31f0` (T6 — diálogo de pedido com
itens, condição comercial, prévia ao vivo das parcelas), `ce006cb` (T7 — lista
de pedidos com quem aprovou, ficha de parcelas com os cinco estados,
duplicar pedido cancelado), `886df67` (fix — asserção de "não promete
aprovação" escopada ao rótulo real do verbo novo), `d9366d6` (T9 — ação
"Gerar pedido" na oportunidade ganha), `a65e921` (T11 — fumaça da aba Vendas +
costura com o smoke do Comercial).

**Consertos da revisão externa (04/09), um commit por item — 5 commits:**
`8f2bdbc` (alinha o gating de aprovar com o alcance de setor do banco),
`5cd424c` (oferece cancelar pedido aprovado, corrige a fala do diálogo de
aprovar), `ba78799` (trava o campo Cliente também na edição do pedido),
`74a23a8` (prova a presença do botão de cancelar, e sua ausência fora do
aprovado — dívida 117), `4e1fcc1` (limpa `?novo=` da URL quando o diálogo de
criação fecha). **Re-revisão depois dos 5 consertos: nenhum achado, veredito
de pronto para fechar.**

**Sonda de compilação:** rodou sobre os 34 arquivos da fase e não achou nenhum
cast sobre resultado de consulta. Provada por contraste: quebrar a declaração
de relacionamento fez o compilador gritar em seis pontos do serviço de
pedidos, e restaurar deixou o repositório sem diferença — âncora positiva de
que a sonda de fato rodou.

**Portão (projeto por projeto, 04/09):**
- `unit` **883 passed / 0 failed**.
- `visual-empresa` **497 passed / 1 failed conhecido, NÃO desta fase** —
  `eixo-saida-entrada.spec.ts:155`, strict-mode violation por dois links
  homônimos, dívida pré-existente já registrada antes desta fase. A rodada
  precisou de **cinco tentativas** para vir limpa — arquivos diferentes
  falhando a cada vez, todos passando isolados: contenção de processador já
  documentada no `CLAUDE.md`, mas o custo em tempo por fase está crescendo
  (dívida 118).
- `visual` **219 passed / 0 failed**.

## ✅ TUDO PUBLICADO EM 04/09 — este bloco corrige o que está escrito acima

O parágrafo original dizia que as migrations não estavam aplicadas e que o push
seguia retido. **Ele foi escrito ANTES da publicação, no mesmo dia, e está
superado.** O que de fato aconteceu, em ordem:

1. **`0053` e `0054` APLICADAS em produção** (ref `ngqebrprfnxbkrcbptns`), com
   ensaio a seco (1 instrução na `0053`, **83** na `0054`) e prova pelo
   catálogo, não pelo "COMMIT ok". A `0053` foi sozinha e primeiro, por causa
   do `55P04`. Depois, `notify pgrst, 'reload schema'`.
2. **Prova por contraste na API**: `pedidos`, `pedido_itens` e `pedido_parcelas`
   respondem **401 / `42501`** (permissão negada) ao anônimo, enquanto uma
   tabela inexistente responde **404 / `PGRST205`**. Isso prova as duas coisas
   ao mesmo tempo: as tabelas existem e o anônimo não alcança.
3. **PUSH FEITO**: `b05dec3 → 1831712`, **74 commits**, publicando **cinco
   fases** de uma vez — FitaCaixa, Metas de receita, Projetos, Comercial e
   Vendas — mais a documentação do harness. O site publicado responde.
4. Os três cargos Admin dos espaços de empresa receberam o verbo novo; a
   auto-verificação da própria `0054` devolve zero cargos protegidos sem ele.

**Achado da publicação, já analisado e ainda NÃO corrigido:** `pedido_parcelas`
ficou com escrita para `authenticated`, apesar de a `0054` conceder só leitura.
A causa é um `alter default privileges` da `0016` que dá DML a toda tabela nova.
**Não é brecha hoje** — a proteção real é a ausência de policy de escrita, e ela
está intacta —, mas o mecanismo é frágil. A análise completa, com o SQL proposto,
está em `docs/superpowers/analises/2026-09-04-privilegios-padrao-e-pedido-parcelas.md`.
**Por ordem do dono, a correção entra na fase 2 de Vendas**, não numa migration
avulsa.

**Pendente do dono:**
- Revisar a **D5** (setor da receita) — ver "Decisões tomadas sem o dono".
- Revisar a **base de cálculo da comissão** da fase 2 (assumida: valor do pedido
  DEPOIS do desconto; a lei presume o bruto, a prática aceita o líquido).
- Rodar o roteiro manual de 6 passos acima — **agora é possível**, as migrations
  estão aplicadas e o código está no ar.
- Dar `editar_alheio` a um cargo (pendência antiga, PARTE 7 do ROADMAP, não
  desta fase).

**Fila que vem a seguir (ROADMAP `docs/ROADMAP-EMPRESA.md`, §5.1):** setor `6`
Contratos (vigência e SLA) — sem brainstorm feito ainda. Depois: `10`
Faturamento, `11` Fiscal, `8` Suporte, `9` Renovação e CS. ⚠️ **O setor 5
(Vendas) só fecha de verdade com a fase 2** (`5.2` teto de desconto, `5.5`
cadastro definitivo do cliente, `5.6` comissão, `5.7` handoff para operações).

Dívidas 100–119 (as 100–116 da spec + três achadas na execução: smoke sem
cobrir cancelar, `visual-empresa` em cinco rodadas, lista de verbos do cargo
administrativo em três lugares do teste de migração) na PARTE 6 do
`docs/ROADMAP-EMPRESA.md`.

---

## Decisões tomadas sem o dono (fase Comercial, 03/09)

A fase Comercial foi escrita e implementada com o dono AUSENTE (spec
`docs/superpowers/specs/2026-09-03-comercial-fase1-design.md`, §13, formato
entrevista — 9 decisões, todas `assumida, revisar na volta dele`). As duas que
mais merecem 5 minutos dele antes de qualquer coisa:

1. **Escrita só do dono, sem verbo `gerir_comercial`** (§13.6) — é a decisão da
   spec com **maior chance de ele reverter**: um projeto se cadastra por
   trimestre, uma oportunidade um vendedor mexe **todo dia**. Se a empresa tiver
   equipe comercial de verdade, "só o dono edita" é inviável na semana 1.
   Reverter custa UMA migration reescrevendo três policies — nenhum dado migra.
2. **`documento` (CPF/CNPJ) ficou fora da fase 1** (§13.2) — decisão de
   privacidade (RLS é por linha; o CPF do cliente ficaria legível por todo
   membro), não falta de tempo. A pergunta junto é a difícil: quem pode ver CPF
   de cliente, quando a fase 2 trouxer a coluna.

As outras sete (cliente é tabela própria, nome não é único, `on delete
restrict` no `23001`, nada automático ao ganhar, onde a aba mora, `data_fechamento`
sem check acoplado, os dois ajustes da auto-revisão) estão detalhadas na §13 da
spec — reversíveis a custo baixo, exceto a primeira da lista acima.

**Roteiro de validação manual da aba Comercial (spec §14), 5 passos:**
1. Cadastrar um cliente.
2. Tentar cadastrar outro com o MESMO nome e ver o **aviso** de colisão
   (`AddClienteDialog`) — não o bloqueio; o botão de salvar continua habilitado.
3. Criar uma oportunidade e movê-la de estágio **abrindo a oportunidade pelo
   título e trocando o `<select>` de Estágio dentro do diálogo** (a spec §7.2/
   §14 descrevia um `<select>` na própria linha da tabela; a implementação usa o
   diálogo — dívida 86 no ROADMAP).
4. Conferir o rodapé "pipeline: R$ X em N oportunidades abertas" mudando quando
   ela vira `ganho` (some da conta) ou `perdido` (idem).
5. Tentar apagar o cliente com a oportunidade ainda viva e ver a frase
   "Este cliente tem oportunidades registradas — encerre-as antes de apagar."
   (tradução do `23001`); apagar a oportunidade primeiro e repetir — agora
   sucede.

---

**✅ FECHADA (03/09) — fase 1 de Comercial: carteira de clientes (`4.1`) +
funil de oportunidades agrupado por estágio (`4.2`/`4.7`).** Spec
`docs/superpowers/specs/2026-09-03-comercial-fase1-design.md`, plano
`docs/superpowers/plans/2026-09-03-comercial-fase1.md`. Abre o setor 4 do mapa,
que não tinha cobertura nenhuma. Commits de implementação (branch
`worktree-empresa-polimento`, T1-T13, **13** commits): `ec132f7` (T1 — migration
`0052`, `clientes`/`oportunidades`, FK composta `restrict`, RLS lê-todos/
escreve-dono, provada em PGlite), `c5e5633` (T2 — funções puras do funil em
`lib/comercial.ts`: agrupar por estágio com grupos vazios, total das abertas em
centavos), `41994d3` (T3 — `ehTabelaAusente` extraída para módulo próprio, com
re-export em `lib/projetos.ts`), `190edb4` (T4 — `mensagemDoBanco` traduz
`23001`/`23503` da FK, guardada pelo nome da constraint), `903f42d` (T5 —
services de clientes/oportunidades, update parcial, join do nome do cliente),
`fae31e5` (T6 — `useComercial.ts` com `criarHooksCrud({ avisos })`, otimista
com rollback), `34f4e5d` (T7 — `AddClienteDialog` com o aviso de nome repetido
que não bloqueia), `8bb8f81` (T8 — `AddOportunidadeDialog` com estágio, cliente
obrigatório, motivo da perda condicional), `580ae34` (T9 — `ClientesDoEspaco`,
coluna "Em aberto", degradação honesta), `bedf1bc` (T10 — `OportunidadesDoEspaco`,
tabela agrupada por estágio, subtotal por grupo, rodapé do pipeline), `b5d77f6`
(T11 — a 10ª aba: rota, preview, item de navegação), `97bb863` (T12 — as 13
asserções de contagem de nav, 9→10 e 8→9), `ce57291` (T13 — smoke de fumaça da
fase).

**Consertos da revisão de código (03/09), um commit por item — 5 commits:**
`b06e781` (tipar a relação FK de `oportunidades` e tirar casts do service),
`9e084c4` (erro de salvar cliente/oportunidade não duplica mais em toast —
inline E toast ao mesmo tempo), `c131b40` (atualiza o número de itens de nav em
5 testes que ainda citavam a contagem antiga), `ff47833` (aplica
`text-positive`/`text-negative` aos subtotais de ganho e perdido no funil),
`e7c0bcf` (`motivo_perda` não é mais apagado ao trocar de estágio — regra 4 do
docblock de `AddOportunidadeDialog.tsx`).

*(Nota de contagem: o brief desta sessão citava "14 commits de implementação";
o `git log` confere 13 — T1 a T13, um por tarefa do plano. Registrado aqui em
vez de silenciado.)*

**Portão (projeto por projeto, 03/09):**
- `lint`/`build` limpos (pre-commit rodou os dois em cada commit acima).
- `unit` **869 passed / 0 failed** (piso da fase era ≥868: 4 da migration `0052`
  + 5 das puras de `comercial.ts` + 1 de `ehTabelaAusente` + 1 de
  `mensagemDoBanco`).
- `visual-empresa` **495 passed / 1 failed conhecido, NÃO desta fase** —
  `eixo-saida-entrada.spec.ts:155`, strict-mode violation por dois links
  homônimos no Painel, dívida pré-existente já registrada antes desta fase.
- `visual` **217 passed / 2 skipped / 2 failed** na rodada cheia — as duas
  falhas caíram em `tests/visual/mare.spec.ts` (o flake documentado no
  CLAUDE.md, `waitForTimeout` fixo sob CPU disputada); isolado (`mare.spec.ts`
  sozinho) rodou **14/14 limpo**, confirmando não-regressão. Piso da fase:
  218 passed + 2 skip — batido (217 limpos + 2 confirmados flake = 219 reais).

**✅ As migrations `0051` (Projetos) e `0052` (Comercial) FORAM APLICADAS EM
PRODUÇÃO em 03/09/2026**, com autorização explícita do dono na hora, provadas
pelo catálogo (as tabelas `projetos`, `clientes` e `oportunidades` existem no
banco de produção), e o cache do PostgREST foi recarregado depois. O ensaio a
seco da `0051` listou **18** instruções — não 16, como uma sessão anterior
tinha registrado; a lista foi conferida contra o arquivo antes de aplicar.

**⚠️ PUSH CONTINUA RETIDO** — mesma ordem do dono ("não faz deploy de nada"),
ainda vigente. O banco de produção já tem as quatro fases (FitaCaixa, Metas de
receita, Perfil, Ajustes pós-teste — publicadas antes — mais Projetos e
Comercial, cujas migrations foram aplicadas mas cujo CÓDIGO só existe no
worktree). `origin/master` não muda até o dono autorizar. Enquanto o código não
sobe, as tabelas `projetos`/`clientes`/`oportunidades` existem em produção sem
nenhuma tela que as use — inofensivo (nenhuma FK de tabela existente aponta pra
elas), mas é o estado real.

**Pendente do dono:**
- Autorizar o push das quatro fases pendentes (FitaCaixa+Metas já estavam
  prontas; Perfil e os Ajustes pós-teste já foram publicados — ver histórico
  abaixo; **Projetos e Comercial são as duas que faltam subir**).
- Dar `editar_alheio` a um cargo, se quiser que funcionários confiram
  lançamentos de colegas (pendência antiga, PARTE 7 do ROADMAP, não desta
  fase).
- As duas decisões de maior risco de reversão da fase Comercial (ver "Decisões
  tomadas sem o dono", acima).

**Fila que vem a seguir (ROADMAP `docs/ROADMAP-EMPRESA.md`, §5.1):** setor `5`
Vendas (pedido e comissão) — sem brainstorm feito ainda. Depois: `6` Contratos,
`10` Faturamento, `11` Fiscal, `8` Suporte, `9` Renovação e CS.

Dívidas 86–99 (revisão de branch inteiro + re-revisão dos consertos + auditoria
externa da spec) na PARTE 6 do `docs/ROADMAP-EMPRESA.md`.

---

**✅ FECHADA (03/09) — fase 1 de Projetos: ficha de investimento × retorno,
sub-aba nova do Orçamento.** Spec `docs/superpowers/specs/2026-09-03-projetos-fase1-design.md`,
plano `docs/superpowers/plans/2026-09-03-projetos-fase1.md`. Commits (branch
`worktree-empresa-polimento`): T1 `1868aa4` (migration 0051 -- tabela
`projetos`, RLS lê-todos/escreve-dono, provada em PGlite), T2 `02adb10`
(`resultadoDoProjeto`/`resultadoDaCarteira`, centavos inteiros, margem `null`
sem receita), T3 `0ce782b` (service -- listar/criar/atualizar
parcial/apagar, sem checagem de permissão no cliente), T4 `9d00599`
(`useProjetos`, chave por espaço, toasts nas três mutações) + `921684a`
(ajuste do dono: migration-0051 com 3 casos, não 5), T5 `acbb2fc` (diálogo
com linha viva de saldo/margem a cada tecla), T6 `71d07df` (painel com ficha
por linha, selo de encerrado, rodapé da carteira), T7 `ee00dcd` (Orçamento em
três sub-abas, estado na URL), T8 `d0a5ae5` (smoke de metas de receita
ancorado no cartão de gasto), T9 `9af3dd0` (smoke de Projetos -- saldo,
margem, selo na linha certa).

**Consertos da revisão de código (03/09), um commit por item:** `dfc9bea`
(excluir projeto NUNCA era direto no clique -- agora só ABRE um
`ConfirmDialog`, mesmo padrão de `CategoriasDoSetor`/`GastosPage`; RED
confirmado antes do conserto, GREEN depois, provado em
`projetos.spec.ts`), `ace2f27` (`apagarProjeto` ficava mudo quando a RLS
recusava o DELETE -- zero linhas sem erro viravam toast de sucesso falso;
agora `.select('id')` + `throw` quando vem vazio, e `useApagarProjeto`
ganhou `onError`), `d6028d9` (`isPending` → `isLoading` no esqueleto --
com `enabled: espacoId !== null` o React Query v5 fica `pending` para
sempre sem espaço), `8a87803` (docblock de `migration-0051.spec.ts` mentia
que `rls-invariante.spec.ts` cobria isolamento entre espaços para
`projetos` -- reescrito como dívida honesta, item 69 do ROADMAP), `b4e7570`
(`mensagemDoBanco(PGRST116)` dizia "este lançamento" mesmo quando quem
falhava era `atualizarProjeto` -- frase neutra "este registro"), `5b36e95`
+ `000809a` (minors: refetch falho não apaga mais tabela boa, classe `num
font-dado` redundante tirada dos arquivos novos -- o `aria-hidden` do `<td>`
vazio foi DEVOLVIDO num segundo commit depois que o lint acusou o aviso
`jsx-a11y` que ele existia pra evitar).

**Portão (projeto por projeto, 03/09):**
- `lint`/`build` limpos (pre-commit rodou os dois em cada commit acima).
- `unit` **857 passed / 0 failed** (piso, sem unit novo nesta rodada de
  consertos -- os itens 2 e 4 ficaram cobertos por build + smoke, ver
  relatório da sessão).
- `visual-empresa` **494 passed / 1 failed conhecido, NÃO desta fase** --
  `eixo-saida-entrada.spec.ts:155`, strict-mode violation por dois links
  batendo no mesmo nome acessível "Venda de setembro" no Painel. Dívida
  pré-existente, já registrada antes desta fase. `projetos.spec.ts` ganhou
  uma asserção nova (excluir abre confirmação, não some a linha) sem virar
  arquivo novo -- por isso o total de testes não muda, só o conteúdo.
- `visual` **218 passed / 2 skipped** (piso) -- a rodada cheia acusou 1
  falha em `mare.spec.ts` (`toBeGreaterThan(0)` após `waitForTimeout(400)`
  fixo, o flake já documentado no CLAUDE.md), isolado rodou **14/14**
  limpo -- confirmado não-regressão.

**✅ ATUALIZADO em 03/09: a migration `0051` FOI aplicada em produção** — a
tabela `projetos` existe no banco, autorização explícita do dono na hora,
catálogo conferido, cache do PostgREST recarregado (ver o bloco da fase
Comercial no topo deste arquivo, que aplicou a `0051` e a `0052` juntas). A
frase abaixo (histórico do fecho de 03/09, antes da aplicação) fica riscada de
propósito, para quem ler esta seção isolada não repetir o erro:
~~a migration `0051` NÃO está aplicada em produção — a tabela `projetos` não
existe lá~~. O que **continua** verdade: o **código** que lê `projetos` só
existe no worktree.

**⚠️ PUSH RETIDO** -- mesma ordem do dono de 02/09 ("não faz deploy de
nada"), ainda vigente. Trabalho commitado localmente em
`worktree-empresa-polimento`; `origin/master` não muda até autorização.

**Roteiro pra validar à mão a aba Projetos, depois que o push for
autorizado (a migration já está aplicada):**
1. Abrir **Orçamento**, trocar para a sub-aba **Projetos** (ao lado de Gasto
   e Receita) e clicar **Novo projeto** -- digitar um nome e os dois
   valores, olhando a **linha viva** recalcular saldo e margem a cada tecla.
2. Salvar e conferir a linha na ficha: investido, receita prevista, saldo,
   margem e o toast "Projeto criado".
3. Editar o projeto, pôr uma **data de fim no passado**, salvar, e ver o
   selo **encerrado** aparecer sem a linha sair do lugar.
4. Clicar no projeto, depois **"Excluir projeto"** -- confirmar que aparece
   uma CONFIRMAÇÃO antes de qualquer coisa sumir, e que cancelar deixa a
   linha intacta; só então confirmar de verdade e ver a linha sumir com o
   toast "Projeto apagado".
5. Cadastrar um segundo projeto e conferir o **rodapé "carteira"**:
   investido, previsto, saldo e margem da carteira inteira.

---

**✅ FECHADAS, commitadas no branch `worktree-empresa-polimento`, PUSH RETIDO
por ordem do dono (02/09, apresentação ao vivo em produção) — duas fases:
FitaCaixa + Metas de receita.**

- **FitaCaixa** (Painel) — `03ff29d`. Arrastar a fita de lançamentos do mês
  ativo nos dois sentidos (mouse), mostrar a data de cada lançamento, e o
  clique numa linha leva até ela em Lançamentos.
- **Metas de receita** (Orçamento) — `3cd99f1`. O orçamento por centro de
  custo ganha um segundo cartão, "Metas de receita", ao lado do "Tetos de
  gasto" de sempre — mesma granularidade (categoria + setor + mês), zero
  mudança de banco. `agregarOrcadoPorCentro` (`lib/agregacao.ts`) ganhou o
  3º parâmetro `categorias` e separa cada orçamento pelo tipo (despesa =
  teto, receita = meta); `OrcadoXRealizado.tsx` ganhou a prop `lado`
  (`gasto`/`receita`); `OrcadoCompacto.tsx` (Painel) ganhou a linha "Meta de
  receita" no rodapé; `OrcamentoPage.tsx` renderiza os dois cartões.
  Spec: `docs/superpowers/specs/2026-09-02-metas-de-receita.md`.

**Portão (projeto por projeto, 02/09):**
- `lint`/`build` limpos (pre-commit rodou os dois no commit `3cd99f1`).
- `unit` **847 passed / 0 failed** (845 de piso + o novo unit de
  `dre-agregacao.spec.ts`).
- `visual-empresa` **493 passed** (piso) **+ 1 novo** (`metas-de-receita.spec.ts`,
  fumaça única: meta batida aparece no cartão) **/ 1 failed conhecido, NÃO
  desta fase** — `eixo-saida-entrada.spec.ts:155` (`"+ Entrada"` grava…),
  strict-mode violation por dois links batendo no mesmo nome acessível
  "Venda de setembro" no Painel. Confirmado **pré-existente**: falha do
  mesmo jeito rodada isolada e rodada com `git stash` voltando ao `03ff29d`
  puro, sem nenhuma mudança desta sessão — não é flake de contenção (é
  determinístico), mas também não é regressão de FitaCaixa nem de Metas de
  receita. Fica registrado como dívida nova a investigar; não consertado
  aqui (fora do escopo das duas fases).
- `visual` **218 passed / 2 skipped** (piso) — a primeira rodada acusou 1
  falha em `mare.spec.ts` (o flake documentado no CLAUDE.md, item 2 das
  "Armadilhas conhecidas"); isolado rodou **14/14** limpo.

**⚠️ PUSH NÃO FEITO — ordem explícita do dono (02/09): "não faz deploy de
nada", o app em produção está numa apresentação ao vivo.** Trabalho
commitado localmente em `worktree-empresa-polimento`, `origin/master`
continua no que já estava publicado antes desta sessão. Quando o dono
autorizar: `git push origin worktree-empresa-polimento:master` — o portão
já está verde (com a única falha pré-existente documentada acima).

**Roteiro pra validar à mão em `volt-empresa.vercel.app` (só depois do
push):**

*FitaCaixa (Painel):*
1. Abrir o Painel do mês ativo, achar a fita de lançamentos (visual de fita
   de caixa registradora, bordas tracejadas).
2. Arrastar a fita com o mouse pros dois lados — deve rolar suave, sem
   travar numa ponta.
3. Conferir que cada cartão da fita mostra a data do lançamento.
4. Clicar num cartão da fita — deve levar para a linha certa em
   Lançamentos (não só abrir a aba, a linha específica).

*Metas de receita (Orçamento):*
1. Abrir a aba Orçamento — devem aparecer DOIS cartões: "Tetos de gasto"
   (o de sempre) em cima, "Metas de receita" embaixo.
2. Clicar "Definir meta" no cartão de baixo, escolher uma categoria de
   RECEITA, um centro de custo (ou "Sem centro definido") e um valor —
   salvar.
3. Lançar uma entrada (receita) nessa categoria/centro que ultrapasse a
   meta — o bloco deve virar verde com "meta batida — R$ X acima".
4. Lançar uma entrada abaixo da meta — texto deve ser "X% da meta — faltam
   R$ Y", sem alerta (a menos que o dia do mês já esteja ≥ 20 e abaixo de
   50%).
5. No Painel, conferir a linha "Meta de receita" no rodapé do cartão
   compacto — some quando não há nenhuma meta no mês.

---

**✅ FECHADA (02/09, noite) — fase "Perfil": a página `/empresa/perfil`
substituiu o `PerfilDialog`.** Spec
`docs/superpowers/specs/2026-09-02-perfil-design.md`, plano
`docs/superpowers/plans/2026-09-02-perfil.md`. Zero backend. Commits (branch
`worktree-empresa-polimento`): T1 `11ce579` (`lib/nomes.ts` + `<Avatar>`,
Grade/Lista param de duplicar `iniciais`), T2 `91e8da2`
(`FormularioNovaSenha` extraído de `TrocarSenhaPage`), T3 `d11f092` (a página,
`descreverCargo` puro, rota/lazy/topbar, `criado_em` no select de vínculos,
`cnpj`/`razao_social` no select de espaços), T4+T5 `177ee79` (menu do avatar
navega e mostra iniciais; `PerfilDialog` apagado; `perfil.spec.ts`).
Conserto do portão `2ceb335`: as iniciais da topbar vinham de `useMembros`
sempre ligado — a RPC `membros_do_espaco` em toda tela quebrou
`nav-por-permissao.spec.ts` (usa essa RPC como prova de que a Hierarquia não
montou) e `onboarding-c1b` (`.find` sobre mock não-array). Agora o nome vem
de `perfis.nome` pela MESMA leitura do gate de acesso (`obterPerfilAcesso`),
zero query nova; `espacos.spec.ts` (auditoria de privacidade de `perfis`)
passou a aceitar `nome` da PRÓPRIA linha — `id=eq.<uid>`, CPF/nascimento/
e-mail continuam proibidos.
Decisões do dono no caminho: sem foto (iniciais), e-mail adiado, gráfico da
DRE vira dívida 66. Dívidas 63–67 na PARTE 6 do ROADMAP.
**Portão (projeto por projeto, 02/09):** lint/build limpos (pre-commit em
todo commit); `unit` **845 passed** (841 + 4); `visual-empresa` **492
passed / 0 failed** (493 − 3 testes do diálogo antigo + 1 `perfil.spec` + 1
migrado no `menu-avatar-foco`); `visual` **218 passed / 2 skipped / 1
failed** → a falha era a auditoria de `perfis` acima, consertada e re-rodada
isolada **19/19**. Publicada em `origin/master` (ver o hash do push no log).
Fila que o dono já pediu (brainstorm ainda por fazer): **FitaCaixa** do
Painel (arrastar nos dois sentidos, mostrar o dia, clique leva ao lançamento)
e **metas de receita** no Orçamento (spec já rascunhada em
`docs/superpowers/specs/2026-09-02-metas-de-receita.md`).

---

**✅ FECHADA e PUBLICADA (02/09, noite) — "Ajustes pós-teste em produção", os
4 itens da spec `docs/superpowers/specs/2026-09-02-ajustes-pos-teste-producao.md`
implementados, um commit por item, push em `origin/master`:**
- **A** `de2d3c2` — senha mínima 12→6 no cliente (`senhaPolitica.ts`) E no
  Supabase Auth (`PATCH password_min_length=6`, relido com GET; caracteres
  obrigatórios mantidos).
- **B** `d0d08a6` — `mensagemDoBanco` traduz `PGRST116`; `podeEditarTransacao`
  (`lib/permissoes.ts`) é o espelho de exibição da policy `transacoes_update`;
  `ListaDeLancamentos` ganhou `podeEditar` (linha não editável = só leitura:
  sem "Conferir", sem inline, sem clipe); Pendências e Lançamentos passam o
  predicado, **fail-closed** enquanto o vínculo não resolve. Isso derrubou 20
  testes que não mockavam `espaco_membros` — todos consertados com o helper
  novo `tests/helpers/vinculoDoDono.ts` (11 arquivos). ⚠️ O dono ainda precisa
  dar `editar_alheio` ao cargo pela tela de Cargo para o funcionário conferir.
- **C** `52862af` — `compararPeriodos` em `lib/agregacao.ts`; selo do medidor
  Resultado e da linha Resultado do Demonstrativo mostram "SAIU/ENTROU NO
  VERMELHO" quando o sinal inverte. **Decisão nova do dono (02/09):** o rótulo
  "Resultado do período" virou **"Resultado do mês"** — ele leu "período" como a
  janela 3/6/12, que governa só a série. Os 4 medidores continuam sendo o mês
  ativo; "medidores seguem a janela" foi oferecido e recusado por agora.
- **D** `a91bd37` — bloco "Acumulado em {ano} (jan–{mês})" no hero do Painel,
  quinta query (`1º/jan → fim do mês ativo`), gate isPending/isError → "—",
  `data-testid="painel-acumulado-ano"`.

**Portão (projeto por projeto, 02/09):** `lint`/`build` limpos; `unit` **841
passed** (832 + 9 novos); `visual-empresa` **492 passed / 1 failed** →
`arrastar-hierarquia.spec.ts` (teclado no dnd, arquivo não tocado) passou
**20/20 isolado** = 493 (488 + 5 novos); `visual` **218 passed / 2 skipped /
1 failed** → `mare.spec.ts` (o flake documentado no CLAUDE.md) passou **14/14
isolado**. Achado de harness repetido: a rodada de `unit` que estourou o timeout
do harness continuou VIVA (4 workers + 2 dev servers) e teve de ser morta à mão
antes de re-rodar — lição 3 abaixo segue valendo.

Dados de teste do dia (orçamento R$ 500; funcionário "Teste Toast QA") ficam
até o dono decidir. Não usar o MCP do Chrome (pedido do dono: gasta token).

---

**02/09 — fase Avisos (toast de sucesso/erro nas gravações do Volt Empresa)
FECHADA de verdade no branch `worktree-empresa-polimento`.** Spec
`docs/superpowers/specs/2026-09-01-avisos-feedback-de-gravacao-design.md`,
plano `docs/superpowers/plans/2026-09-01-avisos-feedback-de-gravacao.md`, 5
tarefas (+ Task 6, achado real da Task 5) + **Task 7 (correções da revisão
final de branch inteiro, sobre os 8 commits `6619a2d..35e83ed`)**. Store puro
(`lib/avisos.ts`), renderer só no `AppShellEmpresa`, `criarHooksCrud({ avisos
})` nas 4 entidades da empresa, sucesso nos hooks da Hierarquia; erro em
formulário aberto continua inline (regra §3.4).

**Task 7 fechou os 3 achados Important da revisão final (nenhum Critical):**
1. **Categorias mostrava erro duas vezes** (inline + toast) —
   `CategoriasDoSetor.tsx` (`salvarEdicao`/`confirmarExclusao`) parou de
   tratar erro por conta própria; o hook já passa por `criarHooksCrud({
   avisos })`, que já disparava o toast sozinho. O `useState` de erro/o `<p
   role="alert">` inline saíram (nenhum uso sobrando, conferido com grep).
2. **Confirmação de sucesso sumia para leitor de tela** dentro dos painéis
   modais — a Task 6 removeu "Setor salvo."/"Cargo salvo." confiando no
   toast, mas o toast vive FORA do `role="dialog" aria-modal="true"`, que
   leitor de tela tipicamente suprime. Voltou como `<p role="status"
   className="sr-only">` DENTRO de `PainelDeSetor.tsx`/`EditorDeCargo.tsx` —
   sem caixa visível, sem redundância para quem enxerga (decisão do dono).
3. **A pausa da expiração podia travar em `true` para sempre** — em
   `lib/avisos.ts`, se o elemento com foco fosse removido do DOM (o botão ×
   se apagando a si mesmo), o Chrome não dispara `blur`, `pausado` ficava
   travado e avisos seguintes nunca expiravam sozinhos. `dispensar()` e
   `limpar()` agora zeram `pausado` sempre que a fila esvazia (bug mecânico,
   sem precisar perguntar ao dono).

Dívidas 58–61 na PARTE 6 do ROADMAP; a dívida 62 (redundância toast/inline)
está resolvida. **Portão real da Task 7 (as três suítes rodadas por inteiro,
síncronas):** `lint`/`tsc -b` limpos (zero `jsx-a11y` novo), `unit` **832
passed** (830 + 2 novos, o teste de regressão do achado 3), `visual-empresa`
**488 passed/0 failed** (testes editados, nenhum novo — a primeira rodada
mostrou 3 falhas isoladas de contenção pelo dev server, confirmadas como
flake numa segunda rodada limpa, mesmo padrão já documentado no CLAUDE.md),
`visual` **219 passed/2 skipped/0 failed** (inalterado).
⚠️ Merge/push: autorização permanente do dono (28/08) vale — publicar só com o
portão verde projeto por projeto.

**Publicada em 02/09** — `git push origin worktree-empresa-polimento:master`,
fast-forward `d3f5d00..30f7ce5`, sem conflito. `origin/master` está em
`30f7ce5`; a Vercel faz auto-deploy dela. Não há decisão de merge pendente.

📍 **`docs/ROADMAP-EMPRESA.md` é a fonte da verdade.** Este arquivo é ponteiro.

---

## O que está em produção

| | |
|---|---|
| **Plano A1** · fundação + grade | `origin/master`, 27 commits |
| **Fase de contraste AA** · 3 tokens, 10 telas | `origin/master` |
| **Plano A2** · os três painéis | `origin/master`, 11 commits |
| **A3a + REDESIGN da Hierarquia** | `origin/master`, `b283f67..fe17105`, 33 commits (29/08) |
| **A3b · arrastar** | `origin/master`, `27e1d54..72a8eca`, 9 commits (30/08) — **fecha a Fase A** |
| **Migrations `0048`, `0049`, `0050`** | aplicadas e **provadas por comportamento** |
| **Fase B · DRE** | `origin/master`, `b55de76..1f2f865`, 19 commits (30/08) — **fechada e publicada** |
| **Fase C · Análises + Painel** | fechada em 31/08, 8 commits (`0283ebc..f777500`) — código commitado, portão verde, `consultor-ia` **publicada em produção**; ⚠️ `git push origin master` ainda pendente |

A Hierarquia hoje é a tela redesenhada, com arrastar-e-soltar completo: mover
pessoa por mouse ou teclado, na Grade e na Lista, com pergunta de cargo quando
o grau tem mais de um, desfazer, e recusa visível quando a RLS não permitiria.

⚠️ **Merge e push estão autorizados de forma permanente** pelo dono (28/08). A
disciplina que fica: publicar só **fase fechada e medida**, com a suíte rodada
**projeto por projeto**.

⚠️ **A `consultor-ia` publicada na Fase C corta o chat de 2 membros.** O verbo
`usar_consultor` ganhou motor de verdade nesta fase; medido em produção antes
de perguntar, **2 membros ativos não-donos** não têm o verbo em nenhum cargo e
perdem acesso ao chat do Consultor. O dono foi perguntado com o número em mãos
e decidiu publicar aceitando o corte — reversível a qualquer momento dando o
verbo ao cargo deles. Detalhe completo: PARTE 3 e PARTE 4 do
`docs/ROADMAP-EMPRESA.md`.

---

## ⚠️ Estado do banco — a 0050 ESTÁ aplicada

**A migration do cargo Admin foi aplicada em produção em 29/08** e provada por
comportamento (o gatilho recusa com `55000`, os 3 donos ganharam cargo Admin
`nivel 1` / `escopo tudo` / `protegido`, donos sem cargo foram de 3 para 0).

**Consequência viva, e é dívida que o dono aceitou:** o bug da `0041` deixou de
ser inócuo. Ela impede alterar o cargo do dono testando **só o alvo**, sem
exceção para ele mesmo — então **o dono agora fica preso ao próprio cargo**.
Renomear funciona; trocar, não. ⚠️ E o comentário em `0041:108-111` **afirma o
oposto do que o código faz**. Conserto é uma migration nova de uma linha
(`and v_uid is distinct from p_usuario`), e é a hora de corrigir o comentário.

---

## Onde a campanha está

```
CAMPANHA (4 telas) — ✅ FECHADA em 31/08
├── Fase A · Hierarquia                    ✅ FECHADA em 30/08
│   ├── A1 · fundação + grade               ✅ publicado
│   ├── A2 · os três painéis                ✅ publicado
│   ├── A3a + REDESIGN                      ✅ publicado 29/08
│   └── A3b · arrastar (dnd-kit)            ✅ publicado 30/08
├── Fase B · DRE                            ✅ FECHADA em 30/08 — publicada
└── Fase C · Análises + Painel              ✅ FECHADA em 31/08 — push pendente
```

A campanha inteira (A + B + C) está fechada. O que resta não é trabalho de
produto: é publicar os 8 commits da Fase C em `origin/master` (ver aviso no
topo deste arquivo).

Canvas do A3b (referência): https://claude.ai/code/artifact/1f9b54eb-751c-44c2-9cb6-9aff02380b73
Canvas da Fase B (DRE, aprovado depois de 4 rodadas de gráfico reprovadas — a
lição: quando o dono reprova um CONCEITO, pare de iterar a execução e peça a
referência dele): https://claude.ai/code/artifact/4f820cca-efbe-4e3d-bf36-09353bafb492
Canvas da Fase C (Análises/DRE/Painel, três quadros num artifact só):
https://claude.ai/code/artifact/aa114c2e-2a8f-414f-9ff2-8d9bb4470120

---

## ⭐ As lições que a Fase A comprou caro

### 1. O portão enxuto não enxerga o que ninguém nomeia

O portão por tarefa rodava só os specs dos arquivos tocados. **Três levas de
teste órfão** apareceram depois do corte das abas no A3a — 9, 9 e 10 —, cada
uma achada só ao rodar **mais** que a anterior. Nenhuma seria pega pelo portão
enxuto, porque moravam em arquivos que ninguém tocou. **Não foi descuido de
implementador: foi o desenho do portão.** No A3b o portão de fecho (T7) rodou
os projetos **inteiros**, não escopados por tarefa — e a matemática de
contagem de teste (baseline + testes novos = total medido) provou que nenhum
arquivo novo ficou fora do alcance.

### 2. Cinco verdes falsos, e nenhuma contagem de "N passed" os denunciaria

- **`.some()` sobre storage vazio é sempre `false`** — o teste de *"a senha
  provisória não vaza"* **nunca poderia falhar**
- dois de categorias passavam com `toHaveCount(0)` contra tela que **não
  renderizava nada**
- o de CPF casava só o `<label>`
- **`test.use({ reducedMotion })` não existe como opção de topo** no Playwright
  1.61.1 — aceita e **ignorada em silêncio**

**Todo `expect` negativo precisa de âncora positiva na mesma prova.**

### 3. Um processo "completed" pode continuar vivo (achado do A3b, 30/08)

Ao fechar o portão do A3b, seis rodadas do projeto `visual` deram entre 2 e 17
falhas, sempre espalhadas em arquivos que o A3b nunca tocou — a assinatura
clássica de contenção. A causa real: entre 12 processos `node.exe` residuais,
um era `playwright test --project=visual-empresa`, **vivo e respondendo**,
apesar de o harness já ter marcado aquela rodada como "completed" várias
tentativas antes. Uma suíte inteira rodando escondida durante toda a
"isolação". **"Completed" na notificação do harness não é garantia de que o
processo morreu** — confira `tasklist`/`Get-Process` antes de concluir que uma
rodada isolada está de fato sozinha, se os números não baterem com o
histórico.

### 4. Uma ruling do próprio controlador pode estar errada, e só o código prova

No A3b, a Ruling 2 do pre-flight scan ("não passe `accessibility.announcements`
ao `DndContext`") parecia proteção contra duplicar a voz do anúncio — mas
`@dnd-kit/core` cai em `defaultAnnouncements` (INGLÊS, com UUID cru)
exatamente quando a prop está **ausente**, não quando preenchida. O app
anunciava *"Picked up draggable item u-carla"* até a rodada de conserto da
Task 2 corrigir. Rulings de pre-flight são hipótese, não fato — confirmar
contra o código da biblioteca, não só contra a intuição.

---

## Como trabalhar

Entrar por **`superpowers:subagent-driven-development`**, usando os templates dela
verbatim. As regras de higiene estão na **PARTE 1** e **PARTE 5** do
`docs/ROADMAP-EMPRESA.md`.

### ⚠️ O canvas de design é git-ignored SÓ até a Fase A3a

`scratchpad/design-hierarquia/*.dc.html` e
`.superpowers/brainstorm/87005-1787842641/content/matriz-v2.html` — esses
morrem com a máquina. **A partir do A3b, o canvas vira Artifact publicado**
(sobrevive), mas os arquivos de trabalho locais (`.dc.html`) continuam
git-ignored — se sumirem, o link publicado é a única referência que resta.
**Todo brief que desenha UI carrega o link do canvas** — e carrega no **arquivo
do brief**, não no despacho: o `task-brief` extrai só a seção da tarefa, então
complete a mão depois do script.

### Armadilhas de harness que custaram caro

1. **Subagente que espera notificação de teste em background trava para sempre.**
2. **`npm test | tail` sai com código 0 mesmo com teste vermelho.**
3. **Rodar os três projetos juntos dá falso positivo** por contenção.
4. **Nunca dois implementadores no mesmo arquivo** — já varreu trabalho aqui.
5. **A guarda `sem-convite.spec.ts` proíbe a palavra "convite" em `src/`.**
6. **Um agente pode parar sem seguir o contrato de status** ("vou esperar os
   testes terminar" e encerrar o turno) — cobre por `SendMessage` pedindo o
   status real antes de aceitar qualquer coisa como fechado.
7. **Um processo "completed" pode continuar vivo** — ver lição 3 acima. Achado
   de novo na Fase B: um `TaskStop` marcou uma tarefa como parada, mas o par
   node/vite na porta 5184 sobreviveu e só morreu com `Stop-Process -Force`.
8. **Quando o dono reprova um CONCEITO, pare de iterar a execução dele.**
   Custou 4 rodadas na Fase B: 2 gráficos reprovados por execução ruim de um
   conceito já aceito, mas as 2 seguintes ("rio que drena", waterfall em
   degraus) foram reprovações do CONCEITO — e cada uma foi respondida com mais
   uma versão do MESMO conceito, mais arrumada. O que destravou foi parar de
   desenhar e pedir a referência visual do dono.
9. **Revisão fatiada (por tarefa/lote) não vê integração entre as peças.** A
   revisão final de branch inteiro da Fase B achou 6 defeitos que as 3
   revisões por lote, cada uma vendo só a própria fatia, não tinham como ver:
   um sentinela `null` sobrecarregado com dois significados em módulos
   diferentes, uma regressão de `overflow-x-auto` que um lote perdeu e outro
   (construído depois) já tinha corrigido do lado, um botão de export ativo
   durante erro. Portão por tarefa não substitui a revisão do conjunto.

### Dívidas abertas

Lista completa na PARTE 6 do `ROADMAP-EMPRESA.md`. As que mais mordem: o **código
das abas dormente** (vivo por `localStorage`, com **três contratos de criação de
cargo** convivendo), o **deep link `?aba=setores` inerte**, **mover no toque +
a Lista no celular** (desenho pronto no canvas do A3b, página 2), o **flake
do `mare.spec.ts`/`nota-fiscal.spec.ts`** — ambiental, dependente de CPU
disputada, documentado e não uma regressão —, e as duas novas da Fase B: **o
DRE no celular (46)** e **o seletor de comparação de período (47)**.

✅ **O achado residual da Fase B foi consertado e publicado** (`b240f8c` +
`1f2f865`): a query da janela de 6 meses da DRE agora tem seu próprio gate de
erro, igual ao que a coluna de período anterior já tinha. Detalhe completo:
`.superpowers/sdd/2026-08-30-dre-fase-b/progress.md`.
