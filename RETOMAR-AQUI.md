# RETOMAR AQUI — Volt, modo empresa

> ## ⏸️ PARADA em 2026-08-21 (bateria do dono). LEIA ESTA SEÇÃO PRIMEIRO — o resto do arquivo é de ANTES da revisão da T9b.

## Onde exatamente parou

**HEAD = `1543618`** (WIP, parcial). **`4e60e31` está PUSHADO e NO AR**, deploy
confirmado baixando o bundle (`index-DBhBhGAh.js`).

### ✅ Fechado e publicado hoje

A **T9b passou por revisão em 3 lentes** (comportamento · testes · design/a11y,
todas em opus) — e a revisão rodou **depois** de o código já estar em produção,
porque a T9b tinha sido pushada antes. Resultado: **1 Crítico + 11 Importantes**,
consolidados em `.superpowers/sdd/2026-08-15-empresa2a-portas-e-provisionamento/task-9b-revisao.md`
(git-ignored, mas é o contrato da rodada 2 — **leia antes de continuar**).

Rodada 1 (`4e60e31`, no ar): **C1** (porta errada devolvia formulário mudo +
ricochete), **B-I2a** (`/cadastro-empresa` servida na porta pessoal),
**B-I2b** (beco sem saída do admin master), **M7** (comentários citando um
relatório que não existe). Mais **9 testes novos** e **5 provas por mutação**.
Suíte: **628 passed / 2 skipped / 630**.

### 🔄 Rodada 2 — PARCIAL, é aqui que se retoma

Feito em `1543618`: **D-I2 parcial** (a `FaixaRecepcaoCompacta`, o painel
comprimido para o celular — ligada **só na `LoginEmpresaPage`**), **D-I3**
(contraste do rodapé, `.42` → `.62`), e o `<aside>` → `<div>`.

**Falta, em ordem:**

1. **Ligar a `FaixaRecepcaoCompacta` na `CadastroEmpresaPage`** (`:279`, junto
   do `<PainelRecepcao variante="cadastro" passoAtivo={passo} />`). É uma linha
   mais o import.
2. **D-I1 — o foco não se move do passo 1 para o passo 2** (`:176-179` e `:484`).
   O botão que tinha o foco é desmontado e o foco cai em `document.body`:
   silêncio total no leitor de tela, e o Tab recomeça do topo. Plano acordado:
   `h1` com `tabIndex={-1}` recebendo foco no `useEffect([passo])`, mais uma
   linha "Passo N de 2" **visível no celular e `lg:sr-only` no desktop** (lá o
   painel já mostra a trilha) — um elemento, um trabalho, correto nos dois
   tamanhos.
3. **D-I4 — a trava da razão social** (`:343`). `bg-surface-strong` colide com o
   `bg-surface` da base do `Input` e **`cn()` não mescla**: o campo travado fica
   *mais claro* que os editáveis e idêntico ao `focus:` deles. O mockup manda
   `#f5f6fa`, mais **escuro**. Provar por `getComputedStyle`, não por classe.
4. **D-I5 — o sucesso do CNPJ é mudo** (`:308-312`): a falha tem `role="status"`,
   o bloqueio tem `role="alert"`, o sucesso não tem nada.
5. **D-I6 — "Continuar" nasce `disabled`** (`:356`) no ramo `nao-verificado`, que
   é o caminho provável em produção — e `disabled` sai do tour de Tab.
6. **T-I2** — o handoff pós-signup (`marcarOnboarding('criar-empresa')`, `:264`)
   é executado e **não é asserido** em `recepcao.spec.ts` (G3). Apagar essa linha
   deixa a suíte verde e a empresa nunca é criada, em silêncio. **Mutação obrigatória.**
7. **T-I4** — a asserção de anel de foco (`recepcao.spec.ts:167`) é **inerte para
   o botão primário**: aceita qualquer `box-shadow` com dígito, e o `Button`
   primary tem `shadow-accent-glow` em repouso. Medir o **delta**. **Mutação obrigatória.**
8. **T-I5** — `**/functions/v1/**` fora da rede de contenção do `beforeEach`.
9. Menores: **M8** (o aviso que NÃO bloqueia é pintado com tokens `negative`),
   **M7** em `CadastroEmpresaPage.tsx:79`, e os de fidelidade ao mockup.

### ⚠️ Quatro agentes caíram por erro de API nesta fase

Sempre `ECONNRESET`/`Connection closed mid-response`, sempre no meio do
trabalho. **Dois deles perderam o relatório; um perdeu tudo.** Se for despachar
implementador, mande **commitar em etapas**, não segurar tudo para o fim.

### ⭐ A lição de mutação desta rodada, que vale mais que o conserto

A primeira versão do teste do Crítico **não matou o mutante**: com o logout
respondendo instantaneamente, a janela do ricochete fecha antes de a tela
montar. Só **atrasando a resposta do logout em 1,5 s** o mutante morreu. Está
escrito dentro do teste — **não remova o atraso achando que é lentidão à toa.**
Regra geral: se a mutação não matar, a primeira hipótese não é "mutante
equivalente", é "meu teste não alcança o mecanismo".

### Pendente do dono (ele já pode testar)

`gastoss-pi.vercel.app` e `volt-empresa.vercel.app` estão no ar com tudo da
rodada 1. **No celular a porta de empresa ainda vai parecer genérica no
cadastro** (a faixa só foi ligada no login) — é o item 1 acima.

---


> Escrito em **2026-08-21**, antes de um `/clear`. Leia isto, depois
> `docs/ROADMAP-EMPRESA.md` (a seção "PLANO ACORDADO" no topo).
> **Meta: app funcional até 25/08.**

## ✅ T9b COMMITADA (`a418772`) — mas SEM RELATÓRIO, e isso muda a revisão

O agente **caiu duas vezes por erro de API** (`Connection closed mid-response`)
— nas duas, **depois** de commitar. O código está salvo; o
`task-9b-report.md` **não existe**.

**Consequência para quem revisar:** não há relatório do implementador para
confrontar. **A mensagem de commit de `a418772` é excepcionalmente completa** e
faz esse papel — ela documenta as decisões de desenho. Aponte o revisor para o
**diff + a mensagem de commit**, e diga explicitamente que o relatório não
existe por queda de API, para ele não tratar a ausência como omissão.

**Três coisas que eu ia cobrar no relatório e que a revisão deve verificar:**

1. **`app/src/features/auth/erroAuth.ts`** — nasceu sem estar no brief. Extração
   legítima de algo que já existia espalhado, ou escopo inventado?
2. **A remoção do garfo** — quais testes foram reescritos e quais removidos.
   Teste apagado sem justificativa é achado. O commit diz que o ramo
   `criar-empresa` do `OnboardingPage` **ficou**, fechado ao público (alcançável
   só pela marca que o `CadastroEmpresaPage` grava quando o signup volta sem
   sessão) — **confirmar que está mesmo fechado.**
3. **Quais das nove categorias de piso (A–I)** os testes cobrem. O dono cortou o
   piso completo para ganhar tempo, então o que ficou de fora é decisão
   registrada, não falha — mas precisa estar escrito.

**Pacote da revisão:** `scripts/review-package <plano-2A> 61b32aa a418772`

## 📌 PRIMEIRA COISA AO VOLTAR DO `/clear` — o dono vai trazer a lista de abas

Ele avisou em 2026-08-21, logo antes de limpar o contexto:

> *"vou dar o clear e te passar a lista das abas para fazermos um brainstorm"*

**Então:** quando ele mandar a lista, **invocar `superpowers:brainstorming`**
(é a regra do `CLAUDE.md` para ideia ainda aberta) e terminar num spec em
`docs/superpowers/specs/`. Não sair codando.

### As três perguntas por aba — a segunda é a que decide tudo

1. **O que ela mostra** (ex.: "contas a pagar do mês, agrupadas por fornecedor")
2. **Quem pode ver** — todo mundo? só um cargo? só o setor da pessoa?
3. **De onde vem o dado** — tabela que já existe, ou tabela nova?

👉 **A nº 2 decide se a aba pode ser construída AGORA ou precisa esperar.** O
motor de permissão (setores/cargos) só fica pronto nas Tasks 4–6. Aba que
depende de cargo, construída antes, é construída duas vezes.

### O paralelo foi discutido e tem uma regra

Ele perguntou se dá para construir as abas em paralelo com a hierarquia.
**Dá — com worktree isolado por frente — mas com uma regra:**

- O trabalho paralelo entrega **módulos fechados** (página + service + hooks +
  testes) e **NÃO encosta na fiação**: `router.tsx`, `paths.ts`,
  `AppShellEmpresa.tsx`. Eu ligo tudo no fim, numa passada só.
- **O custo do paralelo não é construir, é juntar.** Com 4 dias, no máximo
  **2 ou 3 frentes** — mais que isso e o dia 25 vira dia de merge, não de app
  funcionando.
- Migrations não paralelizam: numeração sequencial e aplicação serializada.

---

## O estado em uma tela

**Em produção** (`gastoss-pi.vercel.app` pessoal · `volt-empresa.vercel.app` empresa):
duas portas por hostname · criar funcionário com senha na tela e zero e-mail ·
troca obrigatória de senha no 1º acesso · quem cria empresa mantém as duas
portas · tela Pessoas · CNPJ/CPF · o app pessoal inteiro.
Migrations **0001→0029 + 0033**. 6 Edge Functions ACTIVE.

**Na branch, não aplicado:** migrations **0030–0032** (setores, cargos, motor de
permissão). **Aplicar** — decisão do dono em 21/08.

**Em construção agora:** T9b, as telas da Recepção (login e cadastro da empresa).

## O que falta, na ordem acordada

1. **T9b** — telas da Recepção · em voo · brief: `task-9b-brief.md`
   ⚠️ Inclui **matar o garfo de escolha de caminho** do cadastro pessoal
   (`LoginPage.tsx:219` e `OnboardingPage.tsx:226`). Mantém o
   `CriarEmpresaDialog` de Ajustes — é outro fluxo.
2. **Task 4** — camada `lib` + os 7 verbos · brief já gerado
3. **Task 5** — criar funcionário com setor e cargo
4. **Task 6** — trocar cargo de quem já está dentro (migration 0034)
5. **Task 7** — aba Hierarquia (UI · `frontend-design` obrigatória)
6. **Task 8** — desligar/religar (migration 0035)
7. ~~Task 9 (entrevista)~~ — **CORTADA** pelo dono

## Onde está tudo

| | |
|---|---|
| Roadmap da trilha | `docs/ROADMAP-EMPRESA.md` |
| Plano da 2B | `docs/superpowers/plans/2026-08-20-empresa2b-cargos-e-permissoes.md` |
| Ledger da 2B | `.superpowers/sdd/2026-08-20-empresa2b-cargos-e-permissoes/progress.md` |
| Ledger da T9 | `.superpowers/sdd/2026-08-15-empresa2a-portas-e-provisionamento/progress-t9.md` |
| **Correções que o brief NÃO carrega** | `.superpowers/sdd/2026-08-20-empresa2b-cargos-e-permissoes/correcoes-por-task.md` |
| Aplicador de migration | `scratchpad/aplicador.mjs` (duas contagens como portão) |
| Publicador de Edge Function | `scratchpad/publicar-funcao.mjs` (força `verify_jwt`) |

## As cinco coisas que custam caro se forem esquecidas

1. **O `task-brief` não carrega o plano inteiro.** Ele extrai só a seção da
   tarefa; a tabela de correções da auditoria fica de fora. **Colar os itens da
   Task N no despacho** — ver `correcoes-por-task.md`. Uma tarefa já foi
   reprovada por 4 requisitos que o implementador nunca viu.
2. **Asserção fora de `comoUsuario` roda como superusuário e bypassa RLS.**
   Setup fora é o padrão; asserção fora é defeito. Três revisões rejeitaram isso.
3. **Instrução que não lê coluna não passa pela policy de SELECT** (`update`/
   `delete` cegos). E a policy de SELECT **também** se aplica quando um
   UPDATE/DELETE lê a linha pelo `WHERE` — isso **falsifica prova por mutação**,
   porque o teste fica vermelho pela razão errada.
4. **Perguntar "outro verbo consegue fabricar a precondição que este verbo
   confere?"** — não só "existe forma cega deste verbo?". Foi o que deixou um
   roubo de autoria sobreviver a três versões da policy.
5. **`gate-frontend-design.sh` só casa `Write`** — é cego para UI nova dentro de
   arquivo existente. **Escrever a skill no brief**, não confiar no hook.

## Ordem de deploy — as duas razões apontam para o mesmo lado

**Frontend primeiro, migrations depois.** Sempre.
Para as próximas: aplicar 0030→0031→0032 **depois** de o cliente que as usa
estar no ar. O cabeçalho de cada uma manda; a 0033 tem o bloco explicando por quê.

## Pendente do dono

1. **Criar uma conta de teste pelo app** — fecha o elo de comportamento do
   `handle_new_user()` republicado pela 0026. Não posso fazer: a regra de não
   criar usuário real em produção não se move.
2. **Definir as funcionalidades novas do app de empresa** — ele disse que
   define depois que hierarquia e login fecharem.
