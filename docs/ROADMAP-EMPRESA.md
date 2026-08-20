# Roadmap — Modo Empresa do Volt

> Fonte da verdade da trilha D (Modo Empresa). O `ROADMAP.md` da raiz cobre o
> projeto inteiro; este arquivo detalha só a empresa, porque ela já tem três
> fases encadeadas e um estado de produção que diverge da branch.
>
> **Prazo do projeto: 26/08/2026.** Última medição deste arquivo: **2026-08-20**.

---

## 1. Estado de PRODUÇÃO — medido, não presumido

Tudo abaixo foi lido da Management API do Supabase e da Vercel em 2026-08-20.
**Não confie no `ROADMAP.md` para isto** — a entrada 21 dele afirma que três
Edge Functions não subiram, e elas estão no ar desde 2026-08-07.

### Banco

| | |
|---|---|
| Migrations aplicadas | **0001 → 0029**, exceto a **0027** |
| `papel_espaco` | 7 valores (os 6 originais + `membro`) |
| `perfis` | tem `tipo_conta` e `senha_provisoria` |
| `espaco_membros` | **sem** `cargo_id`/`setor_id`/`ativo` (isso é a 0031, não aplicada) |
| Tabelas de teto | `espacos_empresa_criados`, `funcionarios_provisionados` |
| Membros | **9, todos `dono`** |
| Espaços de empresa | **0** |

**A 0027 não foi aplicada de propósito.** Ela apaga `convites`, `criar_convite`
e `aceitar_convite`, e o frontend que está no ar ainda os chama em 8 arquivos.
Ela vai **junto com o deploy do frontend**, nunca antes.

### Edge Functions — todas ACTIVE, `verify_jwt: true`

`consultar-cnpj` v1 · `verificar-cpf` v1 · `consultor-ia` v12 · `cotacoes` v1 ·
`ler-nota` v3 · **`criar-funcionario` v1** (publicada em 2026-08-20).

### Vercel

| Domínio | Modo | Estado |
|---|---|---|
| `gastoss-pi.vercel.app` | pessoal | no ar |
| **`volt-empresa.vercel.app`** | **empresa** | **criado em 2026-08-20**, verificado, HTTP 200 |

Um projeto (`meus-gastos`), dois domínios, branch de produção `master`. O modo é
decidido por hostname em runtime (`lib/modo.ts`), que reconhece
`volt-empresa.vercel.app`, `empresa.volt.app.br` e os previews
`volt-empresa-*.vercel.app`.

### Frontend

**O que está no ar é `origin/master` — ou seja, só a Fase Empresa 1.** A branch
`worktree-empresa-2a` tem 60+ commits não pushados. **Consequência prática: hoje
os dois domínios servem o mesmo app pessoal**, porque o código que usa o modo
ainda não foi publicado.

---

## 2. O que já está ENTREGUE

### Fase Empresa 1 — tenancy e identidade ✅ em produção

Migrations 0020–0025. `espacos` + `espaco_membros` + re-chave
`usuario_id → espaco_id` em 6 tabelas. Identidade PF/PJ (`perfis.cpf`,
`espacos.cnpj`). RPC `membros_do_espaco` (`security definer`, devolve 4 campos —
RLS é por LINHA, liberar a linha do colega exporia CPF e nascimento).

### Fase Empresa 2A — portas e provisionamento (T0–T8) ✅ na branch

- **Duas portas** — `lib/modo.ts`, gate em `ProtectedRoute`, mensagem de porta errada.
- **`perfis.tipo_conta`** (0026) — `'pessoal' | 'trabalho'`, decidido pelo gatilho
  `handle_new_user()`. Conta de trabalho **não recebe espaço pessoal nem seed**:
  a porta errada é barrada por mensagem, mas **quem protege é o vazio do outro lado**.
- **Convite removido** (0027) — com a conta nascendo pela mão do admin, o convite
  virou caminho redundante.
- **CNPJ obrigatório + teto de contas** (0029) — fecha o abuso que a publicação
  da `criar-funcionario` abriria.
- **Edge Function `criar-funcionario`** — cria a conta sob `service_role` com
  `email_confirm: true` (**nenhum e-mail sai**), devolve senha provisória mostrada
  uma vez. É ela que dispensa o SMTP no caso de volume.
- **Troca obrigatória de senha no primeiro acesso** (T8) — barrada nos dois
  lados: no banco (`perfis.senha_provisoria`, marca que só cai por gatilho quando
  o hash muda de verdade) e no cliente.

### Fase Empresa 2B — motor de permissão (Tasks 1–3) ✅ na branch

- **0030** — enums `escopo_cargo` (`tudo|setor|proprios`) e `permissao_cargo`
  (7 verbos), tabelas `setores` e `cargos` por espaço, com RLS. Cargo novo nasce
  com **menor privilégio**.
- **0031** — `espaco_membros` += `cargo_id`/`setor_id`/`ativo`, `transacoes` +=
  `setor_id`, **FKs compostas** (senão a Acme vincula alguém a um cargo da
  concorrente), gatilho de preenchimento e backfill.
- **0032** — 3 funções `STABLE` **não correlacionadas** + `meu_setor_no` (a única
  correlacionada, e só em `WITH CHECK`), as 4 policies de `transacoes` reescritas,
  `contas_delete` restrita ao dono, `ativo` em `espacos_meus()`, e o gatilho
  `autoria_e_imutavel()`.

---

## 3. O que FALTA, em ordem

A ordem abaixo não é preferência: cada item depende do anterior.

### 3.1 — T9a: a fiação do modo ⏳ EM CURSO

**Por que primeiro.** Em 2026-08-20 o dono abriu o app e perguntou por que o
login ainda manda para o garfo de 3 opções. Medido: `modo` é consumido em
**dois** lugares e **nunca** alimenta navegação, espaço ativo ou rota. O
`OnboardingPage` nem importa `useModo`.

Cinco itens, da auditoria de 2026-08-19:

1. 🔴 quem **cria** a empresa é expulso dela — `criar_espaco_empresa` não promove
   `perfis.tipo_conta` para `'trabalho'` (migration **0033**).
2. `PessoasPage` manda o espaço **pessoal** para a Edge Function → admin recebe
   403 acusando-o de não ser admin.
3. login e rota-índice vão para `/gastos` fixo → funcionário nunca volta ao painel.
4. `paths.ts:44` promete que `/empresa/*` só é alcançável pela porta de empresa;
   o router não implementa.
5. **`VITE_MODO` + o projeto Playwright `visual-empresa`** — é a explicação dos
   outros quatro: a porta nunca abria fora de produção, então nada ficava vermelho.

### 3.2 — Publicar: merge + 0027

Só depois da T9a, porque é ela que faz a porta funcionar. Nesta ordem:
merge → deploy do frontend → **então** a 0027.

### 3.3 — T9b: as telas da Recepção

`LoginEmpresaPage`, `CadastroEmpresaPage`, `PainelRecepcao`. Direção visual
"Recepção" (D12), escolhida pelo dono em mockup clicável. Preparo pronto em
`task-9-preparo-codigo.md` e `task-9-preparo-piso.md`.

Sem elas, a porta de empresa **funciona** mas mostra o login pessoal.

### 3.4 — 2B Onda 1, Tasks 4–6

Camada `lib/` (os 7 verbos) · `criar-funcionario` e o diálogo aceitando setor e
cargo · `PessoasPage` mostrando **e trocando** setor/cargo (a RPC
`definir_cargo_do_membro`, sem a qual ninguém consegue dar cargo a quem já existe).

### 3.5 — 2B Onda 2, Tasks 7–10

Aba Hierarquia · desligar/religar membro · entrevista de primeiro login ·
fechamento (regenerar `schema.sql`, vistoria de design).

**Cortável.** Se o dia 24 chegar apertado, o corte limpo é a **Task 9
(entrevista)** — o spec já declara todos os passos puláveis.

---

## 4. Decisões tomadas, com o motivo

| Decisão | Motivo |
|---|---|
| **7 verbos, não os 10 do mockup** | `aprovar pagamento`, `ver DRE` e `conciliar banco` não têm mecanismo, e o spec põe DRE fora de escopo. Checkbox que não governa nada é promessa falsa — pior ainda num controle de acesso |
| **`anexar_nota` entra sem efeito, declarado** | O spec D6 o nomeia; cortá-lo seria divergência maior. Fica escrito que ele não impede ninguém hoje |
| **Motor no banco, não no JWT** | Permissão no JWT só revoga no refresh do token — até uma hora de atraso. Atraso na revogação é o que não se explica a um cliente |
| **Funções de CONJUNTO, não `pode(espaco, ...)`** | A forma correlacionada é o caso de **178 s** medido e proibido no cabeçalho da 0024 |
| **Motor (D) antes das telas (C)** | Se a Onda 2 cair, o que estiver no ar já significa algo. Na ordem do spec, cortar entregaria cargo na tela sem efeito no banco |
| **T9 antes das Tasks 4–6** | Decisão do dono em 2026-08-20. Sem a porta, o motor é carro sem porta |
| **`volt-empresa.vercel.app`, não domínio próprio** | `empresa.volt.app.br` não existe. O hostname da Vercel já é reconhecido por `modo.ts` e custa zero |

---

## 5. Dívidas registradas — nenhuma some por esquecimento

1. **`auth.users` tem FK de 8 tabelas, e 7 são `ON DELETE CASCADE`.** Apagar um
   usuário destrói `perfis`, `conversas`, `mensagens`, `fatos_usuario`,
   `consultor_insights`, `ativos` e `espaco_membros`. Só `transacoes` é
   `SET NULL`. **Nenhum teste da suíte jamais apagou um usuário** — foi essa
   lacuna que deixou uma quebra do app pessoal passar com a suíte verde.
2. **Apagar o dono deixa a empresa com 0 membros e 0 donos**, e a 0032 tornou
   `contas_delete` exclusivo do dono: empresa inadministrável.
3. **Regerar senha provisória não existe** (o spec D5 promete). Senha perdida
   hoje = conta inutilizável: `removerMembro` só apaga o vínculo, o usuário de
   auth continua e o e-mail fica ocupado.
4. **Escrita em `categorias`, `orcamentos`, `metas` e `aportes` segue aberta** a
   qualquer membro ativo. A 0032 fechou só o DELETE de `contas`, e por um motivo
   específico: é a única com cascade para `transacoes`.
5. **`espaco_membros` é protegida por AUSÊNCIA DE GRANT no UPDATE**, não por
   policy — família 0016 × 0021 que o `CLAUDE.md` já registra.
6. **`setores`/`cargos` update e delete sem prova de comportamento.**
7. **SMTP próprio** — com o embutido (2 e-mails/hora no projeto inteiro), o
   admin master ainda depende dele para confirmar o próprio cadastro.
8. **A entrevista (Task 9) precisa fazer backfill de `transacoes.setor_id`** ao
   criar o primeiro setor, senão o histórico anterior some para escopo `setor`.

---

## 6. Três armadilhas de RLS aprendidas aqui — medidas, não teóricas

1. **Instrução que não lê coluna não passa pela policy de SELECT.** `update`/
   `delete` sem `where` e sem `returning`. É por isso que `transacoes_delete` e
   `transacoes_update` precisam de recorte no próprio `USING`.
2. **Policy de SELECT TAMBÉM se aplica quando UPDATE/DELETE lê a linha pelo
   `WHERE`** — e isso **falsifica prova por mutação**: o teste fica vermelho
   porque o ator perdeu visibilidade, não porque a perna sob teste caiu.
3. **Perguntar "outro verbo consegue fabricar a precondição que este verbo
   confere?"** — não só "existe forma cega deste verbo?". Foi o que deixou um
   roubo de autoria sobreviver a três versões da policy.

---

## 7. O que só o dono pode fazer

1. **Criar uma conta de teste pelo app.** A 0026 republicou `handle_new_user()`,
   a função que quase derrubou todo o cadastro na 0024. Foi verificada a
   **estrutura**, não o **comportamento** — provar comportamento exigiria criar
   usuário real em produção, e essa é a única regra que não se move.
2. **Decidir sobre o SMTP próprio** (dívida 7).
3. **Vistoria de design ao fim da fase (D13)** — exigência dele mesmo: telas do
   Volt pessoal lado a lado com as do Volt Empresa, e a pergunta é *"virou
   genérico?"*, não *"está bonito?"*.
