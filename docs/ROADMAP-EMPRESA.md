# Roadmap — Modo Empresa do Volt

> **Este é o documento que governa a trilha de empresa.** Estado, ordem de
> trabalho e as regras de como trabalhar. Reescrito em **2026-08-21** a pedido
> do dono, depois de um dia em que vários erros meus custaram tempo dele.
>
> `RETOMAR-AQUI.md` na raiz é só o ponteiro para cá. `ROADMAP.md` da raiz cobre
> o projeto inteiro; esta trilha mora aqui.
>
> **Meta: app funcional até 25/08/2026.** Prioridade, palavras do dono:
> *"hierarquia e o login"*. **O login fechou.** Falta a hierarquia.

---

## 📐 A fonte de domínio: `docs/MAPA-DE-PROCESSOS.md`

Os 4 diagramas da Torres Consultoria (`~/Desktop/processos`) decompõem **17
setores em ~110 microprocessos**, com numeração `setor.microprocesso` que o
próprio diagrama chama de *chave de rastreabilidade entre processo, requisito,
módulo do ERP e caso de teste*.

**Instrução do dono (22/08): usar no desenvolvimento das abas e em todo o
resto do projeto.** Antes de construir qualquer aba, leia a linha dela na
tabela do mapa — ela dá o vocabulário do cliente e a "saída principal" que a
tela precisa entregar. Cite a numeração no docblock e no nome do teste.

A fase 2B que acabou não foi desvio: `3.1` matriz de alçadas, `3.5` controle de
acessos e `14.2` cadastro e cargo são exatamente o que ela entregou.

---

# PARTE 1 — COMO EU TRABALHO

Cada regra saiu de um erro **medido**, não de teoria. A causa está junto porque
regra sem causa é a primeira a ser racionalizada.

## 1.1 O portão, e quando ele NÃO se aplica

`master` é **auto-deploy para produção**. Portão completo antes de todo push
para `master`: `lint` · `build` · `unit` · `visual-empresa` · `visual`.

**Mas:** se o pedido é *"salve para eu limpar o contexto"*, salvar é `git commit`
+ push para a branch **lateral** (`wip-empresa-2a`) — 30 segundos. Rodar 15
minutos de portão ali é não atender o que foi pedido.
*(Erro de 21/08: rodei o portão inteiro quando ele pediu só para salvar.)*

## 1.2 Nunca `git checkout --` num arquivo com trabalho não commitado

Para desfazer uma mutação de teste, use o `sed` inverso ou reescreva a linha.
`checkout --` não distingue "minha mutação" de "linha que um agente escreveu
depois do último commit" — apaga as duas.
*(Erro de 21/08: apaguei uma linha do agente; quem denunciou foi o build, por
import não usado. Nenhum teste teria pego.)*

## 1.3 Skills não são opcionais — a régua do `CLAUDE.md`

| Situação | Skill |
|---|---|
| Ideia ainda aberta ("vamos fazer X") | `superpowers:brainstorming` → spec |
| Spec pronto, falta o passo a passo | `superpowers:writing-plans` |
| Plano pronto, hora de executar | `superpowers:subagent-driven-development` |
| Bug, comportamento estranho | `superpowers:systematic-debugging` |
| Revisar código | `superpowers:requesting-code-review` |
| Toda UI nova ou reformulada | `frontend-design` |
| Antes de dizer "está pronto" | `superpowers:verification-before-completion` |

Os scripts do SDD ficam **na skill**, não no repositório:
`~/.claude/plugins/cache/claude-plugins-official/superpowers/6.2.0/skills/subagent-driven-development/scripts/`
— `sdd-workspace`, `task-brief`, `review-package`.

*(Erro de 21/08: procurei no repo, não achei, e chamei de defeito do projeto. E
parei de usar as skills no meio do dia — resultado medido: **três briefs meus**
saíram com defeito no mesmo dia.)*

## 1.4 Modelo por papel, sempre declarado

| Papel | Modelo |
|---|---|
| Implementador a partir de prosa | **Sonnet** (piso) |
| Implementador transcrevendo código pronto do plano | Haiku |
| Revisor | Sonnet; **Opus** quando toca autorização, RLS ou dado de produção |
| Revisão ampla final da branch | **o mais capaz** |
| Brainstorm, spec, plano | **Opus+** (política do dono, 30/07) |

**Modelo barato demais custa mais**: gasta 2–3× mais turnos em trabalho
multi-etapa. **Omitir o modelo herda o da sessão** — quase sempre o mais caro.
*(Erro de 21/08: pus tudo em Opus, contra a política que o próprio ledger
registra.)*

## 1.5 Contexto é o recurso escasso — passe ARQUIVO, não texto

Tudo que se cola num despacho e tudo que um subagente devolve **fica residente
no contexto do controlador e é relido a cada turno**. Com muitas telas pela
frente, é isso que faz a sessão ficar lenta e cara.

Brief, diff e relatório vão por **caminho de arquivo**. `review-package` existe
exatamente para isso.

## 1.6 O brief é responsabilidade minha

Um implementador que segue um brief errado à risca **não é o culpado**. Antes de
despachar: reler a tabela de correções da auditoria, conferir a lista de arquivos
do `git add`, e checar se o estado que o brief supõe ainda é o estado real.

*(Erro de 21/08, três vezes: `git add` sem o `types/database.ts`; um teste que a
auditoria já mandara trocar; e uma lista de exceção com 1 verbo quando eram 3 —
essa teria reprovado a task no próprio portão.)*

## 1.7 Medição velha não vale

Remedir **no momento de agir**, não confiar na medição de horas atrás.
*(Em 21/08 a população de produção mudou entre a minha medição e a aplicação das
migrations: 9 → 11 usuários, 0 → 1 empresa. Foi remedir que tornou seguro.)*

## 1.8 Prova por mutação: se não matou, o teste é que não alcança

A primeira hipótese **nunca** é "mutante equivalente".
*(Dois casos em 21/08: um teste só matou depois de atrasar a resposta do logout
em 1,5 s — o mock instantâneo fechava a janela temporal; e um mutante era mesmo
equivalente, porque uma regra global de `:focus-visible` entregava o anel.)*

## 1.9 Agentes caem — mande commitar em etapas

**Cinco caíram nesta fase**, sempre `ECONNRESET`, sempre no meio do trabalho.
Trabalho commitado não se perde; relatório não commitado, sim.

## 1.9b Cortes que o dono AUTORIZOU — e os três que ele não cortou

Autorizados em 21/08, para ganhar tempo até o prazo:

| Cortado | Ganho |
|---|---|
| Suíte inteira a cada tarefa → **1× por onda** | ~30 min/dia |
| Piso de UI das 9 categorias → **só o que a tela nova toca** | ~1h/tarefa de tela |
| Task 9 (entrevista de primeiro login) — **cortada** | meio dia |
| Testes de cadastro (setor/cargo CRUD) → **um sentido só** | ~30 min/tarefa |

⛔ **O que ele NÃO cortou, e o dado que sustenta:** três dos quatro críticos de
20/08 passaram com a suíte **verde**; quem pegou foi revisor medindo contra o
banco. Então continuam obrigatórios:

- **Prova por mutação em policy de permissão** — foi o único mecanismo que pegou
  o roubo de autoria, que sobreviveu a **três** versões da policy.
- **RLS provada nos DOIS sentidos** — testar só quem pode é não testar.
- **Revisão entre tarefas** — achou 3 dos 4 críticos, e é mais barata que teste.

## 1.10 Não mexer no harness sem medir o custo no Windows

`refreshInterval` na statusline abre um `powershell.exe` a cada N segundos e roda
`git` duas vezes dentro. **Travou o terminal do dono.**

---

# PARTE 2 — ESTADO MEDIDO

## Fase Empresa 3 — identidade e completude, fechada em 24/08

Medido no fecho da Task 12 (`.superpowers/sdd/2026-08-24-empresa3-identidade-e-completude/`),
HEAD `598ed23` na branch `worktree-empresa-2a` (ainda não mesclada em `master`).
As 12 tasks do plano fecharam: tokens v4 do protótipo, contexto de mês +
topbar + menu do avatar, **Pendências absorve A pagar/A receber/Conferência**
(a navegação caiu de 9 para **7 abas**), Painel virou dashboard (rio de fluxo,
agenda de vencimentos, fita de caixa, card do Consultor), cascata na DRE,
barras-bala no Orçamento, editar lançamento passou a trocar tipo e pendência
(ordem do dono de 24/08), e a paleta de comandos Ctrl+K.

**As 7 abas do Volt Empresa, hoje:** Painel · Lançamentos · Pendências · DRE ·
Orçamento · Consultor · Hierarquia.

**Portão final medido (Task 12, `598ed23`, portão completo em série):**

| Suíte | Resultado |
|---|---|
| `lint` | 0 erro · **37 warnings** |
| `build` | limpo |
| `unit` | **580 passed** |
| `visual-empresa` | **87 passed** |
| `visual` (`--workers=1`) | **210 passed · 2 skipped · 0 failed** |

Bate os pisos do plano (`unit ≥ 571` · `visual 206+2 skipped` · `visual-empresa
≥ 80` · `lint` 0 erro · `build` limpo) — os 37 warnings de lint são os mesmos
37 medidos ANTES desta task (não é regressão desta fase; a baseline do plano
de ≤36 já estava desatualizada quando a Task 12 começou).

⚠️ O estado de **2026-08-21** abaixo é histórico: fala de "9 abas" e cita
"A pagar"/"Conferência" como telas próprias — essa estrutura **não existe
mais**, foi substituída pela fusão em `PendenciasPage` (Task 3/4 desta fase).
Mantido para rastreabilidade do que já foi medido antes.

---

Medido em **2026-08-21**. HEAD `8bc2bfb` em `origin/master`, no ar.

## Portão no commit publicado

| Suíte | |
|---|---|
| `unit` | **478 passed** |
| `visual-empresa` | **67 passed** |
| `visual` | **156 testes** no total (`--list`); a corrida publicada deu 153 passed / 2 skipped / 1 falha de carga |
| lint | 37 warnings (baseline), 0 erro, **0 `jsx-a11y`** |

**Flakiness sob carga.** `app/playwright.config.ts:20-22` documenta só o
`mare.spec.ts`. A lista completa medida está em
`docs/superpowers/rel-fixwave.md:196-202`: `mare.spec.ts` (`:279` e `:305`),
`fluxo-visual.spec.ts:159` e `ditado-voz.spec.ts:80`. Uma auditoria de 21/08
viu também **`nota-fiscal.spec.ts:188`** falhar sob carga — ele mede intervalos
de ~127/255/261 ms entre cliques, mesma família. ✅ **RECONFIRMADO em 22/08
23h50:** durante a fase das abas, uma corrida concorrente acusou 4 falhas em
`mare.spec.ts` e `nota-fiscal.spec.ts`; a re-rodada isolada com `--workers=1`
deu **27 passed / 2 skipped / 0 failed** nos 29 testes dos dois arquivos. É
timing sob carga, não defeito — a pendência "ainda não reconfirmado isolado"
está **fechada**. Re-rode com `--workers=1` antes de reportar qualquer uma como
falha.

⚠️ Esta citação já esteve errada: ao parametrizar as portas em 21/08 eu inseri
um bloco no topo do `playwright.config.ts` e empurrei o comentário de 5-7 para
20-22, sem atualizar a referência. **Citação de arquivo:linha envelhece — confira
antes de confiar.**

## Produção

| | |
|---|---|
| Migrations | **0001 → 0034** aplicadas (a **0034**, rede do primeiro setor, entrou em 22/08 16:56). A **0035** está escrita e provada, **não aplicada** |
| Usuários | 11 · **10 membros, todos `dono`** |
| Espaços | 9 pessoais + **1 empresa** |
| Perfis | 9 `pessoal` + 2 `trabalho` |
| Cargos e setores criados | **0** — o motor existe, sem tela ainda |
| Domínios | `gastoss-pi.vercel.app` (pessoal) · `volt-empresa.vercel.app` (empresa) |
| Edge Functions | 6 ACTIVE, `verify_jwt: true` |

## Entregue e no ar

- **Duas portas por hostname.** Conta pessoal expulsa da porta de empresa agora
  **lê o porquê** — era um formulário mudo, e foi o Crítico da revisão.
- **Recepção**: login e cadastro em dois passos, com o fluxo do CNPJ inteiro.
- **Cadastro sem redigitação**: os 5 campos viajam no `user_metadata` e a empresa
  nasce sozinha no primeiro login.
- **"A primeira pessoa"**: a cerimônia do admin master, uma vez na vida da conta.
- **Provisionar funcionário** com senha na tela e zero e-mail.
- **Task 4**: camada `lib`, os 7 verbos, com teste de **ponto de aplicação**.
- **Task 5**: funcionário com setor e cargo — ⚠️ **no ar SEM revisão**.

---

# PARTE 3 — A ORDEM DE TRABALHO

## 1. Revisar a Task 5 — É A PRÓXIMA COISA

Commitada e **em produção sem revisão** (parei o workflow no meio para o dono
limpar o contexto). Range: **`8e5fb24..9b4f05e`**.

Entrar por `superpowers:subagent-driven-development`. Revisor em **Opus**: a
`criar-funcionario` roda sob `service_role` e a mudança mexe em **autorização**
(passou a aceitar dono **ou** `gerir_pessoas`).

## 2. Task 7 — a aba Hierarquia

Seção do plano extraída em
`.superpowers/sdd/2026-08-20-empresa2b-cargos-e-permissoes/task-7-secao.md`.

`frontend-design` **obrigatória** — o `gate-frontend-design.sh` tem matcher só
`Write` e é cego para UI nova em arquivo existente, que é o caso da `PessoasPage`.

### 🔴 O backfill de `transacoes.setor_id` — NÃO ESQUEÇA DE NOVO

**A Task 7 é onde setores passam a ser criáveis pela primeira vez.** No instante
em que a primeira empresa criar o primeiro setor, todo lançamento antigo com
`setor_id` nulo **some da visão** de quem tem escopo `setor` ou `proprios`.

Quem ia cobrir isso era a Task 9 (entrevista de primeiro login), **cortada pelo
dono** — mas o risco técnico não foi cortado junto. Está medido no ledger
(`progress.md`, "DEPENDÊNCIA PARA A ONDA 2") e era o item 8 das dívidas da
versão anterior deste roadmap.

**Eu perdi essa dívida ao reescrever este documento em 21/08, e uma auditoria a
recuperou.** É o motivo de ela estar aqui, na Task que a dispara, e não só na
lista de dívidas.

**Dois defeitos nos testes que o próprio plano traz — não copie:**

- `if (caixa) expect(...)` **pula justamente o alvo colapsado** que deveria
  reprovar. Use `medirAlvosTocaveis` de `app/tests/visual/helpers/piso.ts`, e
  **abra o `EditorDeCargo` antes de medir**.
- Os três `toHaveCount(0)` de "não promete aprovação/DRE/conciliação" **passam
  numa página em branco**. Ponha âncora positiva antes.

## 3. Task 6 (migration 0034) e Task 8 (0035)

Trocar cargo de quem já está dentro; desligar e religar membro. Migrations não
paralelizam — numeração sequencial e aplicação serializada.

## 4. Revisão ampla da branch — NÃO CORTE ESTA

No modelo mais capaz. **A T9b foi publicada sem ela e tinha 1 Crítico + 11
Importantes já no ar.** Cortar revisão de tarefa economiza minutos; cortar esta
custa uma sexta-feira.

## 5. As telas novas do app de empresa

O dono define **depois** que a hierarquia fechar. **O login já fechou**, então
essa conversa está liberada — entrar por `superpowers:brainstorming`.

---

# PARTE 4 — DECISÕES DO DONO QUE O PLANO NÃO TEM

## A coluna "Vê" sai da tabela

Ele apontou, e está certo: **escopo é propriedade do CARGO**, não do membro — uma
coluna "Vê" ao lado de "Cargo" escreve o mesmo dado duas vezes.

Mas não é apagar: **dobrar dentro da célula do cargo**.

```
Analista · vê só o setor dela
Gerente · vê a empresa toda
Dono · vê e faz tudo
```

⚠️ **A linha do dono nunca terá cargo** — ele passa por cima de todas as regras,
então `cargo_id` fica nulo para sempre. Hoje mostra "—", que lê como "faltou
preencher". **Foi a primeira coisa que ele estranhou ao entrar no app.**

## Colunas vazias ficam quietas até o motor ter tela

## Migrations: aplicar conforme forem necessárias

Decisão dele, textual: *"elas são necessárias para criarmos as coisas, mantenha
aplicando elas"*.

---

# PARTE 5 — ARMADILHAS QUE CUSTAM CARO

## 5.1 O portão que fica vermelho DE PROPÓSITO

`app/tests/permissoes.spec.ts` varre `supabase/migrations`, `supabase/functions`
e `app/src/lib` procurando **ponto de aplicação** de cada um dos 7 verbos. Os que
não têm mecanismo vivem em duas listas: `INERTE_POR_DECISAO` (`anexar_nota`,
permanente, decisão do spec D6) e `MOTOR_PENDENTE` (temporária, cada entrada
nomeando a Task que traz o motor).

Há uma asserção **invertida**: quando um verbo dessas listas ganha mecanismo, o
teste fica **VERMELHO** até a entrada ser removida. **Isso é o mecanismo
funcionando** — o conserto é tirar da lista, **nunca** afrouxar o teste.

A varredura ignora `app/src/features` de propósito: o texto de uma tela citando
um verbo não é mecanismo.

⚠️ **Divergência conhecida:** a entrada de `usar_consultor` em `MOTOR_PENDENTE`
diz que o motor chega na "Task 6", mas a Task 6 real é sobre trocar cargo na
`PessoasPage` e **não toca a `consultor-ia`**. Quem terminar a Task 6 como
descrita vai encontrar `usar_consultor` preso na lista sem entender por quê —
ou o verbo ganha mecanismo em outra task, ou a entrada precisa nomear a task
certa. Decidir antes de fechar a Task 6.

## 5.2 Ordem de deploy: frontend primeiro, migration depois

Duas razões diferentes, mesmo lado. Migration que apaga RPC quebra o app
publicado; migration que vira flag expulsa quem está com cliente antigo.

## 5.3 `cn()` não usa tailwind-merge

A classe da base do componente **vence** a que você passa. `hidden lg:flex` num
`<Button>` não esconde nada. Para provar estilo, meça `getComputedStyle` —
**nunca** compare `className`.

## 5.4 Asserção fora de `comoUsuario` roda como superusuário

Bypassa RLS. Setup fora é o padrão; **asserção** fora é defeito.

## 5.5 Instrução que não lê coluna não passa pela policy de SELECT

`update`/`delete` cegos. E a policy de SELECT **também** se aplica quando um
UPDATE/DELETE lê a linha pelo `WHERE` — isso **falsifica prova por mutação**,
porque o teste fica vermelho pela razão errada.

## 5.6 A pergunta certa na varredura de permissão

*"Outro verbo consegue fabricar a precondição que este verbo confere?"* — e não
só *"existe forma cega deste verbo?"*. Foi o que deixou um roubo de autoria
sobreviver a **três** versões da policy.

## 5.7 Portas do Playwright

Parametrizadas em `VOLT_PORTA` e `VOLT_PORTA_EMPRESA` (padrões 5183/5184). Duas
frentes rodando teste na mesma porta colidem, mesmo em worktrees diferentes.

## 5.8 Nunca criar usuário real em produção

Nem em teste, nem para verificar. `page.route` + `route.fulfill`; **nunca**
`route.continue()`. `.env.local` aponta para produção.

---

# PARTE 6 — DÍVIDAS REGISTRADAS

1. **`auth.users` tem FK de 8 tabelas, 7 em `ON DELETE CASCADE`.** Apagar um
   usuário destrói perfis, conversas, mensagens, ativos e vínculos. Só
   `transacoes` é `SET NULL`.
2. **Apagar o dono deixa a empresa com 0 membros e 0 donos** — e a 0032 tornou
   `contas_delete` exclusivo do dono. Empresa inadministrável.
3. **Regerar senha provisória não existe.** Senha perdida hoje = conta
   inutilizável.
4. **Escrita em `categorias`, `orcamentos`, `metas` e `aportes` segue aberta** a
   qualquer membro ativo.
5. **`espaco_membros` é protegida por AUSÊNCIA DE GRANT no UPDATE**, não por
   policy — evapora se um grant em massa rodar de novo.
6. **SMTP embutido: 2 e-mails/hora no projeto inteiro.** O admin master depende
   dele para confirmar o próprio cadastro.
7. **`gate-frontend-design.sh` tem matcher só `Write`** — cego para UI nova em
   arquivo existente. Escreva a skill no brief; não confie no hook.
8. **Testes não passam por type-check no portão:** `tsconfig.app.json` inclui só
   `src`.
9. **Backfill de `transacoes.setor_id`** ao criar o primeiro setor — ver a Task 7
   na PARTE 3, onde ele é disparado.
10. **`setores`/`cargos` UPDATE e DELETE sem prova de comportamento.** As policies
    existem; ninguém provou que barram.
11. **`text[] || 'literal com parênteses'` em plpgsql resolve para `array_cat`**,
    não `array_append`. Está na **0029, já em produção**, e nas checagens
    originais da 0033. Não afeta o caminho feliz — degrada exatamente a mensagem
    de erro de quando ela mais importa ("malformed array literal" no lugar do
    texto claro).

---

12. **Um membro tem UM setor — não existe diretor de vários setores.**
    `espaco_membros.setor_id` é singular, e a decisão 3 de 22/08 (o não-dono
    outorga dentro do próprio setor) foi construída em cima desse singular.
    Decisão do dono, textual: *"existem funcionários q são diretores de vários
    setores sem necessariamente serem o dono da empresa, mas como estamos sem
    tempo, vamos evitar muito trabalho e focar em vender o produto, e no futuro
    caso o produto seja aceito, nós implementamos essa evolução necessária"*.
    Ou seja: **não é omissão, é adiamento com razão de negócio.** Quando voltar,
    o custo é tabela de gerência-por-setor + policies + a UI de atribuição — e a
    guarda de outorga da `criar-funcionario` passa a comparar contra um
    CONJUNTO de setores, não contra um `setor_id` só.

13. **A Edge Function `criar-funcionario` nao passa por type-check nenhum, e tem
    4 erros de tipo.** `tsconfig.app.json` cobre so `app/src`, e os testes leem
    `index.ts` como TEXTO (tripwires), nunca o compilam. Medido em 22/08 com
    `npx deno check`: **4 erros, e os MESMOS 4 no commit anterior a onda 4+5**
    (`3c23293`) -- sao pre-existentes, nao regressao. Causa de tres deles:
    `createClient` sem o generico `Database` (`index.ts:119`, `:181`, `:294`),
    entao `rpc` infere `undefined` e as tabelas viram `never`. O quarto
    (`:234`): o join `espaco:espacos!inner(pessoal)` e tipado como ARRAY, mas o
    PostgREST devolve OBJETO -- o codigo esta certo (`autorizacao.ts:89`) e a
    tipagem e que mente; a funcao roda em producao com isso desde 20/08.
    **Nenhuma task do plano atual conserta isto** -- a Task 7 e UI em
    `app/src`, nao encosta na function. O conserto e passar `Database` nos tres
    `createClient` e tipar o join. Enquanto nao for feito, rodar
    `npx deno check supabase/functions/criar-funcionario/index.ts` a mao antes
    de todo deploy da function e a unica rede que existe.

14. **O gerente CRIA com cargo, mas nao TROCA cargo — assimetria de autoridade.**
    A `criar-funcionario` (v2, no ar desde 22/08) aceita dono **ou** nao-dono com
    `gerir_pessoas`, outorgando "dentro do que ele ja tem" (setor igual ao dele,
    cargo com `permissoes` ⊆ as dele e `escopo` ≤ o dele). Ja a funcao
    `definir_cargo_do_membro` (migration 0035) exige **dono**. Efeito pratico: um
    gerente com `gerir_pessoas` cadastra a pessoa ja com cargo e depois **nao
    consegue corrigir** — nem um erro dele mesmo.

    **NAO e bug, e capacidade ausente.** A tela e honesta: `PessoasPage.tsx:408`
    faz `podeEditar={souDono && membro.papel !== 'dono'}`, entao o gerente nunca
    ve o controle de troca. Nada promete o que o banco recusa.

    **O que custaria fechar (medido em 22/08):** reimplementar a regra de outorga
    em plpgsql — dono passa direto; nao-dono com `gerir_pessoas` so troca dentro
    do que tem, com `permissoes` ⊆ (operador `<@`) e rank de escopo —, mais teste
    nos dois sentidos, prova por mutacao sobre a guarda, e a UI passando a mostrar
    o seletor recortado ao gerente (o filtro `cargoNaoMaiorQue` ja existe em
    `HierarquiaPage.tsx:196-202`). **Estimativa: 2h a 3h30**, familia da Task 3
    (que levou 5h18 com 4 rodadas). A logica ja existe em TypeScript
    (`podeOutorgarCargoOuSetor`, `criar-funcionario/autorizacao.ts`) para espelhar.

    **Adiado em 22/08 pelo prazo de 25/08**, com alternativa para a demonstracao:
    mostrar o gerente **cadastrando** alguem (a Edge Function ja aceita, e o
    seletor dele ja vem recortado desde a Task 7) em vez de **trocando** cargo.
    O recorte de permissao aparece igual e a promessa fica provada do mesmo jeito.

    ⚠️ Se for fechar: a 0035 pode ser emendada enquanto NAO estiver aplicada em
    producao — mais limpo que criar uma migration nova. Conferir antes:
    `select to_regprocedure('public.definir_cargo_do_membro(uuid,uuid,uuid,uuid)')`.

15. **A gestao de membros da EMPRESA mora numa tela do app PESSOAL — com um
    remover irreversivel que a aba Hierarquia deliberadamente nao oferece.**
    Achado do dono em 22/08, medido depois: `EspacosCard.tsx:119` renderiza
    `<SecaoMembros>` sob a condicao `!ehPessoal` — ou seja, **so para espaco de
    empresa** —, e `EspacosCard` vive em `AjustesPage.tsx:281`, que esta em
    `router.tsx:307` sob o `AppLayout` do app pessoal. O `AppShellEmpresa` tem 7
    abas e nenhuma e Ajustes, entao quem entra pela porta de empresa nunca chega
    la; mas uma conta com espaco pessoal QUE TAMBEM e membro da empresa entra
    pelo app pessoal, troca o espaco ativo, e recebe a lista de membros da
    empresa com botao de **remover**.

    **Por que importa:** (a) remover e irreversivel e apaga o vinculo, enquanto a
    Task 8 entregou **desligar**, que preserva autoria (spec D5) e se desfaz;
    (b) esse caminho **nao checa `gerir_pessoas` nem nada** — e a fase inteira foi
    gasta fazendo a tela nao oferecer o que o servidor recusa; (c) contradiz a
    separacao de apps que o produto promete ("duas portas por hostname").

    **Palavras do dono:** *"pq o APP PESSOAL tem algo de remover membro, se o app
    pessoal e de uso unico e totalmente separado do app de empresa? a conta do
    funcionario loga para a area da empresa, e o admin master e quem tiver
    permissao de tal ato, deve poder criar e deletar contas, e o obvio"*.

    **Lacuna irma, do outro lado:** o admin master **nao tem** como deletar conta
    na tela dele. Hoje ele cria (Hierarquia), troca cargo/setor, desliga e religa
    — mas encerrar de vez so existe pelo caminho errado acima. Deletar de verdade
    esbarra na divida 1: `auth.users` tem FK de 8 tabelas, **7 em ON DELETE
    CASCADE**; apagar o usuario destroi perfis, conversas, mensagens, ativos e
    vinculos, e so `transacoes` e SET NULL. Foi por isso que "desligar" nasceu
    antes de "deletar".

    **DECIDIDO pelo dono em 22/08: resolver colocando NO LOCAL CERTO.** Palavras
    dele: *"o correto e resolvermos colocando no local certo"* — ou seja, a gestao
    de membros da empresa sai da Ajustes do app pessoal e passa a viver na aba
    Hierarquia, sob permissao. Falta implementar. E, separadamente, se o admin deve
    ganhar "encerrar conta" e com que semantica (soft delete vs. cascade real).

16. **A Hierarquia funciona, mas a usabilidade e o design precisam de polimento
    — achado do DONO usando a tela, em 22/08, depois de publicada.** Palavras
    dele: *"eu testei a parte da hierarquia, precisaremos polir muita coisa de
    usabilidade e de design"*.

    **Não é bug e não é regressão:** a tela passa no portão inteiro (67 testes de
    `visual-empresa` verdes, piso de alvo tocável, foco visível, movimento
    reduzido). O que falta é o degrau acima do piso — a diferença entre "passa nas
    réguas" e "é bom de usar". Nenhum teste automatizado pega isso; só o dono
    usando pega.

    **Por que está aqui e não numa task:** o escopo ainda não foi levantado item a
    item. Ele pediu para registrar e **seguir com as abas**, não para parar e
    detalhar agora.

    ⚠️ **COBRANÇA — instrução explícita dele: "me cobre futuramente".** Não é uma
    dívida passiva à espera de alguém tropeçar nela. O momento de cobrar é a
    **vistoria de design D13** (PARTE 7, item 3), que já é portão da Task 10 e já
    põe as telas do Volt pessoal lado a lado com as do Volt Empresa. Levar a
    Hierarquia junto na comparação e levantar o polimento **item a item, com ele
    clicando** — ele decide design sentindo a interação, não lendo descrição.

    Se ele lembrar de itens específicos antes disso, anexá-los aqui na hora — o
    que ele viu com a tela aberta vale mais que o que eu deduzir do código depois.

    **E ao construir as abas, não repetir a causa:** `frontend-design` é
    obrigatória em toda UI nova ou reformulada e **vai escrita no brief** (o
    `gate-frontend-design.sh` tem matcher só `Write` e é cego para UI em arquivo
    existente). Ele reforçou isso no mesmo pedido.


17. **`aportes` ficou FORA do recorte por setor — o recorte de `metas` e, na
    pratica, PARCIAL.** Achado da revisao da Task 10 (0038), em 23/08.

    `aportes` referencia `metas` e carrega `valor`, `data` e `observacao`
    (`0003_tables.sql:122-131`), mas as policies dela continuam a forma antiga
    `espaco_id in (select espacos_meus())` (`0024_rechave_espacos.sql:371-389`).
    Depois da 0038, **um funcionario de escopo `proprios` NAO enxerga a meta
    Comercial, mas le, insere, edita e apaga todo aporte dela.**

    **Nao e regressao:** antes da 0038 tudo era visivel a todo membro do espaco.
    A 0038 nao piorou nada; ela recortou a mae e deixou a filha aberta. E a 0037
    nao tem analogo — `orcamentos` nao tem tabela-filha.

    **Por que e divida e nao task:** o dono decidiu em 23/08, com a fase a dois
    dias da demo. Palavras dele: *"vira divida, me cobre na D13"*.

    ⚠️ **COBRANCA — instrucao explicita dele.** Cobrar na **vistoria de design
    D13** (PARTE 7, item 3), junto da divida 16. A pergunta para ele nao e de
    design, e de modelo: *aporte deve herdar o recorte da meta, ou aporte e
    registro de caixa que todo mundo do espaco ve?* As duas respostas sao
    defensaveis e a escolha muda o desenho das policies.

    **Custo estimado se ele escolher recortar:** migration nova espelhando a
    0038 sobre `aportes`, com as quatro pernas de escrita e a suite de RLS nos
    dois sentidos — o mesmo formato da 0037/0038, entao ~3h a 4h com revisao.

18. **O nulo de `metas.setor_id` e chamado de "meta da empresa inteira", mas
    NAO tem visibilidade ampla.** Achado da mesma revisao.

    A 0034 fez backfill do primeiro setor em toda empresa, entao
    `espacos_sem_setor()` volta **vazio** para elas. Consequencia: toda meta que
    ja existe nasce com `setor_id` nulo e passa a ser vista **so por dono e
    escopo `tudo`** — nao por quem tem escopo `setor`.

    **E consistente com a 0037** (orcamento tem o mesmo comportamento), entao
    nao e defeito de codigo. O problema e o cabecalho da 0038 (`:20-21`) chamar
    esse nulo de "meta da empresa inteira", o que **sugere visibilidade ampla
    que nao existe** — e comentario que engana e a familia de defeito que ja
    gerou o CRITICO da 0037.

    ⚠️ **Cobrar na D13 junto da 17**, porque a resposta e a mesma conversa: se
    "empresa inteira" deve mesmo ser visivel a todos, e perna de policy nova; se
    nao deve, e o comentario que muda. Enquanto ele nao decide, **nao reescrever
    o cabecalho** — o texto errado e o marcador da pergunta em aberto.

19. **Nenhum caminho de UI grava `efetivada: false` — "A pagar" e "A receber"
    NÃO TÊM PRODUTOR, e não é só a segunda.** Achado ao escrever o roteiro da
    demo (Task 12, 23/08).

    Já estava registrado que "A receber" não tem produtor porque `Lançamentos`
    só cria `tipo: 'saida'` (`useGastosData.ts:120`, dentro de `adicionarGasto`
    -- `:65` era JSDoc, referencia errada; corrigido aqui). Medindo mais fundo: a
    criação em si — `useGastosData.ts:126` (Lançamentos) e
    `CompartilharPage.tsx:178` (compartilhar boleto) — grava
    **`efetivada: true` sempre, sem exceção**. Não existe HOJE nenhuma tela
    que grave `efetivada: false`. `ConferenciaPage.tsx` só converte
    `false → true` ("Conferir"); não há caminho na direção contrária.

    Consequência: **"A pagar", "A receber" e a lista de pendências da
    "Conferência" ficam vazias mesmo com transações lançadas** — o problema
    não é falta de dado no espaço, é que nenhum dado nasce no estado que
    essas três telas filtram (`efetivada: false`).

    ⚠️ **Cobrar na D13 junto da lista do mapa de processos** (item já
    existente sobre "A receber", `12.2`/`12.6`): a pergunta agora cobre as
    duas abas, não uma. O `docs/ROTEIRO-DEMO-2508.md` (Task 12) já trata as
    duas do mesmo jeito — não demonstrar com dado ao vivo.

    **ADENDO DO CONTROLADOR — remedi e o alcance é maior em dois pontos.** O
    achado acima está certo; estes dois fatos o reforçam e não estavam nele:

    1. **São QUATRO caminhos de criação, não dois, e os quatro fixam `true`:**
       `useGastosData.ts:126` (Lançamentos), `CompartilharPage.tsx:178`,
       `useCarteiraData.ts:91` e `useConsultor.ts:295`. **E o banco concorda:**
       `transacoes.efetivada` é `boolean not null default true`
       (`0003_tables.sql:79`) — mesmo um cliente que omitisse o campo criaria
       lançamento já liquidado. Não há brecha acidental por onde um `false`
       possa nascer.
    2. **O Painel também é atingido, e isso não estava registrado.**
       `PainelPage.tsx:76-77` lê `useTransacoes({ tipo, efetivada: false })`
       para os cartões "a pagar" e "a receber" — os dois vão mostrar **zero
       permanentemente**, mesmo com a empresa cheia de lançamentos.

    **Alcance total medido: 3 das 8 abas** (A pagar, A receber, Conferência)
    **mais 2 cartões do Painel.** Metade das seis abas novas depende de um
    estado que nada no produto sabe criar.

    ➡️ **Isto reenquadra a pergunta da D13.** Não é "a aba A receber está oca";
    é **"o eixo pendente × liquidado do produto não tem produtor"**. A saída
    mais barata provavelmente é um checkbox "já foi pago/recebido?" no
    formulário de Lançamentos — uma linha no `useGastosData.criarGasto` e um
    campo na tela —, o que acenderia as três abas e os dois cartões de uma vez.
    **Não implementei:** é escopo novo a dois dias da demo, e a decisão é dele.

20. **O Volt Empresa cobre 4 dos 17 setores do mapa do cliente — e os setores
    4 a 9, a cadeia de valor inteira, NUNCA foram planejados.** Registrado em
    23/08 a pedido do dono, depois de ele perguntar quando o plano os marcava.

    **Medido: o plano nunca os marcou.** Nenhum plano ou spec do repositorio
    escopa CRM, vendas, contratos, operacoes, suporte ou CS. O que existe no
    `ROADMAP.md:102` e a linha `E2+ | Papeis diferenciados, e o resto das 12
    notas — o dono escolhe, fase a fase | 🔮` — um marcador nao priorizado, nao
    um compromisso. **O mapa de processos chegou em 22/08, DEPOIS de as fases
    terem sido planejadas.**

    **O que o Volt encosta hoje, dos 17 setores:**

    | Setor | Cobertura |
    |---|---|
    | **1 Direcao** | parcial — `1.2` metas e budget |
    | **2 Controladoria** | boa parte — `2.1` orcamento por centro, `2.3` DRE, `2.6` orcado x realizado. Faltam `2.2` rateio, `2.4` rentabilidade por contrato, `2.5` forecast |
    | **3 Governanca** | `3.1` matriz de alcadas (a fase 2B inteira), `3.5` parcial |
    | **12 Financeiro** | na leitura: `12.3`/`12.1` sem o conceito de titulo, `12.4` sem extrato, `12.5` completo. Faltam `12.2` regua de cobranca e `12.6` inadimplencia |
    | **13 Contabilidade** | `13.1` parcial (escrituracao sem plano de contas) |
    | **14 Pessoas** | so `14.2` cadastro e cargo, mais `14.6` desligamento |
    | **4 a 9** | **NADA.** Comercial, Vendas, Contratos, Operacoes, Suporte, Renovacao/CS |
    | **10 Faturamento, 11 Fiscal, 15 Compras, 16 TI, 17 Juridico** | **NADA** |

    **Isto NAO e defeito — e o recorte do produto**, e o proprio mapa diz isso
    (`MAPA-DE-PROCESSOS.md`, secao "O que o mapa mostra que o Volt NAO cobre"):
    *"Isto nao e uma lacuna a corrigir — e o recorte do produto."*

    ⚠️ **Por que virou divida mesmo assim:** o cliente da demo **quer revender**.
    Os setores 4 a 9 sao ~42 microprocessos com entidades novas (lead, pedido,
    contrato, OS, ticket, health score), fluxos com etapas e prazos, e
    integracoes. **Nao e uma fase — e outro produto.** Construi-los faz o Volt
    virar concorrente de ERP, o que e decisao de negocio, nao de cronograma.

    ➡️ **A pergunta para a D13 nao e "quando fazemos os setores 4 a 9".
    E: o revendedor vende o Volt como CONTROLADORIA FINANCEIRA — que e o que
    ele e, e faz bem — ou ele espera vender um ERP?** A resposta muda o discurso
    da demo, o preco, e o proximo ano de roadmap.

    **Uso na demonstracao, e isto o mapa tambem prescreve:** apontar a cobertura
    pela numeracao do cliente e mais forte que deixa-lo descobrir sozinho. Dizer
    *"cobrimos o setor 3 inteiro e o 2 em boa parte"* posiciona o produto; deixar
    ele clicar procurando o 4 nao.

21. **Integrar com o CRM/ERP que o cliente ja tem, em vez de construir os
    setores 4 a 9.** Ideia levantada pelo controlador na entrevista de
    posicionamento de 23/08; **o dono achou interessante e adiou**, com a razao
    dele: *"vai gerar MUITO trabalho em um momento apertado"*.

    **A ideia:** em vez de o Volt virar ERP (divida 20), ele le os eventos dos
    sistemas que o cliente ja usa. O pedido de venda continua no CRM dele; o
    Volt importa o titulo a receber que o pedido gerou. Muda o roadmap de
    "construir ~42 microprocessos" para "construir importadores" — e **cada
    integracao abre um mercado inteiro em vez de uma feature**.

    ⚠️ **Por que NAO fazer um "pezinho" agora, e isto e recomendacao do
    controlador, nao preguica:** a tentacao seria criar uma tabela `integracoes`
    ou um campo `origem_externa` "para depois". **Um gancho construido sem o
    primeiro caso de uso real quase sempre esta errado** — o formato certo se
    descobre integrando, nao prevendo. E integracao nao e uma feature: e
    compromisso operacional permanente, porque cada conector quebra quando o
    outro lado muda.

    ✅ **O pezinho que JA EXISTE e e de graca:** `transacoes` tem `origem` e
    `origem_metadata` (usados hoje pela nota fiscal, ver `useGastosData`). E
    exatamente onde um importador gravaria de onde o dado veio. **Nao falta
    estrutura — falta decidir com o que integrar.**

    ➡️ **Quando reabrir:** quando houver um cliente real dizendo qual sistema
    ele usa. Integrar "com CRMs" e projeto; integrar "com o Pipedrive do cliente
    X" e uma semana. **A diferenca e ter o nome do sistema.**

22. **Dívida 22 — categorias por setor.** Registrada como fora de escopo da fase
    Empresa 3 (spec `docs/superpowers/specs/2026-08-24-empresa3-identidade-e-completude-design.md`
    §7). Palavras do dono em 24/08: categorias presas ao setor, básicas
    pré-criadas, admin master cria/edita/remove; nem todo setor tem o mesmo
    gasto. Exige migration + RLS + UI de gestão. Condicional: entra nesta fase
    só com sobra de token e nova palavra do dono — **não entrou**.

    **Dívidas condicionais irmãs, registradas no mesmo §7:**

    - Mini-Ajustes da empresa (versão menor e dividida). Condicional.
    - Opções de conta no menu do avatar. Condicional.
    - 2FA — **não fazer, decisão de 24/08** (não é uma dívida a cobrar depois;
      é recusa explícita do dono).
    - Análises da empresa, Carteira/Contas múltiplas, bottom nav mobile glass,
      busca server-side e export CSV — continuam registradas no
      `LEITURA-COMPLETUDE-2408.md`, fora desta fase.

# PARTE 7 — PENDENTE DO DONO

1. **1 conta `trabalho` órfã em produção** (11 usuários, 10 vínculos, 2 perfis
   `trabalho`, 1 empresa) — conta de empresa sem empresa nenhuma. Se foi teste
   abandonado, ele decide se apaga: apagar usuário tem cascade para 7 tabelas.
2. **Definir as telas novas do app de empresa** — liberado, o login fechou.
3. **Vistoria de design ao fim da fase (D13)** — exigência dele: telas do Volt
   pessoal lado a lado com as do Volt Empresa, e a pergunta é *"virou genérico?"*,
   não *"está bonito?"*.

   ⚠️ **Cobrar também as dívidas 17 e 18 aqui** — as duas saíram da revisão da
   0038 em 23/08 e ele mandou textualmente *"vira divida, me cobre na D13"*. A
   17 é o `aportes` fora do recorte por setor; a 18 é o nulo que o cabeçalho
   chama de "empresa inteira" sem ter visibilidade ampla. **As duas se resolvem
   na MESMA pergunta de modelo**, então trazer juntas.

   ⚠️ **Cobrar a pergunta do Ruling 12:** *"Orçamento merece aba própria ou fica
   na DRE?"* Decidi pela DRE de madrugada, sem ele, porque criar uma nona aba é
   decisão de produto sobre navegação que ele já aprovou. É reversível — é mover
   um bloco de tela.

   ⚠️ **Levar a lista do mapa de processos** (Ruling 15). Das 7 abas
   construídas, cinco não citam microprocesso nenhum. A auditoria contra o mapa
   vai render DOIS tipos de achado, e ele já foi avisado: vocabulário (barato,
   é polimento) e **capacidade ausente** (caro, vira dívida ou fase). O caso
   óbvio é "A receber", que o mapa manda atender `12.2 régua de cobrança` e
   `12.6 inadimplência` — funcionalidade que não existe, e que casa com o
   defeito já conhecido de a aba não ter produtor.

   ⚠️ **Levar a Hierarquia junto, e cobrar a dívida 16 nesta vistoria.** Ele usou
   a tela em 22/08 e pediu polimento de usabilidade e design, com a instrução
   textual *"me cobre futuramente"*. Levantar item a item, com ele clicando.
