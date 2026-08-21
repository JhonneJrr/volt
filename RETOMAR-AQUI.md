# RETOMAR AQUI — Volt, modo empresa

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
