# Roadmap — Modo Empresa do Volt

> ## 🎯 PLANO ACORDADO COM O DONO — 2026-08-21. LEIA ESTA SEÇÃO PRIMEIRO.
>
> **Meta: app funcional até 25/08** (não 26 — ele antecipou). "Funcional" =
> algumas funcionalidades funcionando de ponta a ponta, não tudo.
>
> **Prioridade, palavras dele:** *"hierarquia e o login, que agora é o mais
> crítico"*. As funcionalidades novas do app de empresa ele define **depois**
> que essas duas fecharem.
>
> ### Cortes autorizados (para ganhar tempo)
>
> | Cortado | Ganho |
> |---|---|
> | Suíte inteira a cada tarefa → **1× por onda** | ~30 min/dia |
> | Piso de UI das 9 categorias → **só o que a tela nova toca** | ~1h/tarefa de tela |
> | **Task 9 (entrevista de primeiro login) — CORTADA** | meio dia |
> | Testes de cadastro (setor/cargo CRUD) → **um sentido só** | ~30 min/tarefa |
>
> ### ⛔ NÃO cortar — foi o que pegou os 4 críticos
>
> - **Prova por mutação em policy de permissão.** Foi a única coisa que pegou o
>   roubo de autoria, que sobreviveu a **três versões** da policy.
> - **RLS provada nos DOIS sentidos.** Testar só quem pode é não testar.
> - **Revisão entre tarefas.** Achou 3 dos 4 críticos — e é mais barata que teste.
>   (Dado medido em 20/08: três dos quatro críticos passaram com a suíte VERDE.
>   Quem pegou foi revisor medindo contra o banco.)
>
> ### Migrations: CONTINUAR APLICANDO
>
> Decisão dele, textual: *"elas são necessárias para criarmos as coisas,
> mantenha aplicando elas"*. Eu tinha proposto segurar as 0030–0032 até o dia 26
> para tirar risco do caminho; **proposta recusada, e a decisão é dele.**
>
> ### Ordem de trabalho
>
> ~~`T9b (Recepção)`~~ ✅ → **`Task 4`** ← aqui → `Task 5` → `Task 6` → `Task 7` →
> `Task 8` → fim. A Task 9 saiu. A Task 10 (fechamento) vira o que couber no dia 25.

> Fonte da verdade da trilha D (Modo Empresa). O `ROADMAP.md` da raiz cobre o
> projeto inteiro; este arquivo detalha só a empresa, porque ela já tem três
> fases encadeadas e um estado de produção que diverge da branch.
>
> **Prazo do projeto: 26/08/2026.** Última medição deste arquivo: **2026-08-21,
> depois da revisão em 3 lentes da T9b**.

---

## 1. Estado de PRODUÇÃO — medido, não presumido

Tudo abaixo foi lido da Management API do Supabase e da Vercel em 2026-08-20,
**após o push e as migrations**. Cada linha foi confirmada por releitura de
catálogo, não pelo "COMMIT ok" (lição da 0018).

### Releitura do banco em 2026-08-21

Contagens lidas hoje, para não presumir nada a partir da medição de ontem:

| | |
|---|---|
| `espaco_membros` | **9 linhas, todas `dono`** |
| `espacos` | **9, todos pessoais** — nenhuma empresa criada ainda |
| `perfis` | **9, todos `tipo_conta = 'pessoal'`** |
| `transacoes` | 33 |
| `0030`–`0032` | **continuam NÃO aplicadas** (a 2B segue pausada na Task 4) |

**O dono ainda não criou a empresa de teste** (item 1 e 2 da seção 7). Enquanto
isso não acontece, tudo o que a fase de empresa entregou está provado por suíte
e por releitura de catálogo — nunca por uso real. É a distância que falta.

### 🚀 A Fase Empresa 2A ESTÁ NO AR desde 2026-08-20

Push `3f522e5..9e0de57`, 68 commits, fast-forward. Deploy da Vercel **READY**,
com o bundle de produção contendo `empresaPainel` — verificado baixando o JS,
não pelo status do deploy.

### Banco

| | |
|---|---|
| Migrations aplicadas | **0001 → 0029 + 0033** (a numeração pula 0030–0032, que são da 2B, pausada) |
| `convites`, `criar_convite`, `aceitar_convite` | **APAGADOS** (0027) — zero linhas perdidas, contagem medida antes |
| `criar_espaco_empresa` | **promove `tipo_conta`** (0033), uma função só, `anon` sem execute |
| `papel_espaco` | 7 valores (os 6 originais + `membro`) |
| `perfis` | `tipo_conta` e `senha_provisoria`; **os 9 usuários continuam `pessoal`** |
| `espaco_membros` | **sem** `cargo_id`/`setor_id`/`ativo` — isso é a 0031, da 2B, **não aplicada** |
| Espaços de empresa | **0** (nenhuma empresa criada ainda) |

**As 0030–0032 NÃO foram aplicadas, de propósito.** São o motor de cargos da
2B, que ainda não tem UI que as use. Aplicá-las hoje somaria risco sem entregar
nada.

⚠️ **`supabase/README.md` foi corrigido para dizer isso** — ele mandava "rodar
em ordem numérica", o que levaria um operador a aplicar as 0030–0032 (trabalho
pausado) antes da 0033.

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

**No ar: a Fase Empresa 2A completa + a Onda 1 da 2B** (só migrations, sem UI).
Suíte fechou em **595 passed / 2 skipped** antes do push.

O que passou a funcionar em produção:
- **Duas portas de verdade**, decididas por hostname.
- **Conta de funcionário criada pelo admin**, com senha provisória na tela e
  **nenhum e-mail enviado** — é o que dispensa o SMTP no caso de volume.
- **Troca obrigatória de senha no primeiro acesso**, barrada no banco e no cliente.
- **Quem cria a empresa não é mais expulso dela** (era o crítico da T9a).
- **A porta pessoal pergunta "tem espaço pessoal?"**, não mais "o flag diz
  pessoal?" — ver a decisão de desenho na seção 4.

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

### 3.1 — T9a: a fiação do modo ✅ ENTREGUE E EM PRODUÇÃO (2026-08-20)

Commits `ea5b31b` → `bdba2df` → `ddfad56` → `9e0de57`. Duas rodadas de correção.

**Tabela-verdade das portas, medida nos dois servidores reais:**

| conta | espaço pessoal? | porta pessoal | porta empresa |
|---|---|---|---|
| `pessoal` | sim | **entra** | barra |
| `trabalho` puro (funcionário) | não | **barra** | **entra** |
| `trabalho` promovido (criou empresa) | sim | **entra** | **entra** |

⭐ **O achado que explica a fase inteira:** `lib/modo.ts` usava
`import.meta?.env` — com optional chaining. Isso **derrota a injeção de env do
Vite** (verificado na fonte: o parser lê 4 caracteres após `import.meta` e
compara com `".env"`; com `?.` ele lê `?.en`). **`VITE_MODO` nunca funcionou, em
sessão nenhuma.** A auditoria de 19/08 concluiu que a variável "não existia";
a verdade é que existia e estava morta por uma interrogação — e foi isso que
deixou quatro defeitos da porta sobreviverem sem nenhum teste vermelho.

**Os cinco itens originais, todos fechados:**
1. ✅ quem cria a empresa não é mais expulso (migration 0033)
2. ✅ `AppShellEmpresa` resolve o espaço de EMPRESA, não o default pessoal
3. ✅ `raizDoModo` num lugar só, aplicado a login, índice e catch-all
4. ✅ filtro de modo em `/empresa/*`, em `router.tsx` (`RequerModoEmpresa`)
5. ✅ `VITE_MODO` funcionando + projeto Playwright `visual-empresa` (14 testes)

### 3.2 — Publicar ✅ FEITO em 2026-08-20

Merge → deploy confirmado no ar → **0027** → **0033**. Nessa ordem, e a ordem
tinha duas razões diferentes que apontavam para o mesmo lado:
- a **0027** apaga RPCs que o app publicado ainda chamava;
- a **0033** vira o flag que a porta pessoal usa, e um cliente **antigo**
  expulsaria quem criasse empresa, com `signOut` irreversível.

### 3.3 — T9b, as telas da Recepção ✅ ENTREGUE E EM PRODUÇÃO (2026-08-21)

`LoginEmpresaPage`, `CadastroEmpresaPage`, `PainelRecepcao`. Direção visual
"Recepção" (D12), escolhida pelo dono em mockup clicável. Cadastro em **dois
passos** (a empresa, depois o responsável) — o "paredão de seis campos" que o
mockup mata.

**Preparo** (workflow de 13 agentes em 19/08): `task-9-preparo-codigo.md`
(assinaturas reais, componentes a reusar) e `task-9-preparo-piso.md` (crítica
dos 4 testes do brief original e as 9 categorias A–I que ele não cobria).

#### A revisão em 3 lentes — DEPOIS de já estar em produção

Commits `4e60e31`, `1543618`, `c4b41e9`, `7165f9a`. **1 Crítico + 11
Importantes**, todos corrigidos e no ar. A suíte foi de **621 para 635 testes**.

O número importa menos que o padrão: **a T9b passou com a suíte verde e foi
publicada, e a revisão achou doze coisas depois.** É o mesmo dado de 20/08 — três
dos quatro críticos da fase passaram com a suíte verde, e quem pegou foi revisor
medindo contra o comportamento real, não teste.

**O Crítico:** `LoginEmpresaPage` nasceu sem ler a mensagem de porta errada e sem
abrir a exceção na guarda de sessão. Quem era expulso da porta pessoal chegava na
de empresa e encontrava **um formulário mudo** — nenhuma explicação do porquê da
expulsão, e a guarda o mandava de volta antes de ele poder fazer qualquer coisa.
A tela pessoal (`LoginPage`) já fazia as duas coisas; a de empresa foi escrita do
zero e não herdou nenhuma.

**O beco sem saída do admin master (B-I2b), fechado.** Encadeamento: a Recepção
grava a marca `volt.onboarding`, mas ela vale 24h e é **presa à origem**, e o link
de confirmação do Supabase aterrissa **sempre** em `gastoss-pi.vercel.app` (o Site
URL é fixo). Confirmar no celular já bastava para perdê-la. Conta `'trabalho'` não
tem espaço pessoal (0026), então a porta pessoal a expulsava — e a de empresa não
tinha nada para essa pessoa. Agora `EstadoEmpresaPorCriar` reabre o onboarding à
mão, com botão.

#### O cadastro deixou de pedir os cinco campos duas vezes (2026-08-21)

O dono testou o app e apontou. Com confirmação de e-mail ativa — o caso de
produção — o `signUp` volta **sem sessão**, e sem `auth.uid()` a RPC
`criar_espaco_empresa` não pode ser chamada. O app jogava fora tudo o que a
Recepção coletou e o `OnboardingPage` recoletava `nome, cpf, nascimento, empresa,
cnpj`: **100% do formulário, digitado duas vezes.**

Os dados passaram a atravessar pelo `options.data` do `signUp`, que vira
`raw_user_meta_data` **no servidor**, preso à conta — sobrevive a troca de
aparelho e de navegador, coisa que a marca de `localStorage` não faz. No primeiro
login, `useCadastroPendente` conclui sozinho.

Três decisões que não são detalhe:
- **Falha FECHADO.** Metadado ausente, incompleto ou com documento que não fecha
  o dígito verificador → nada é criado e a pessoa cai no formulário manual.
  Completar pela metade criaria uma empresa com dado torto e CNPJ tomado no
  índice único da 0029, sem ninguém para consertar.
- **Trava de execução única fechada ANTES do `await`.**
  `criar_espaco_empresa` não é idempotente: duas chamadas criam dois espaços e a
  segunda consome o teto de contas da 0029.
- **`user_metadata` é escrito pelo cliente** e por isso nunca decide permissão —
  ele só carrega os dados da própria pessoa até as RPCs, que seguem validando
  tudo no servidor.

Rede: 9 testes `unit` (o contrato entre quem escreve e quem lê o metadado, provado
como **ida e volta** — nada no TypeScript liga os dois lados, e renomear uma chave
num lado só compila e passa no lint) e 7 em `visual-empresa` (asserindo o corpo
que sai pelo fio, e a contagem da RPC em `toBe(1)`).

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
| **A porta pessoal pergunta "tem espaço pessoal?", não "o flag diz pessoal?"** | Decisão tomada em 2026-08-20 ao consertar o C1 da T9a. Promover `tipo_conta` trancava quem já tinha os dois lados; não promover reinstalava o bug original. A spec D2 já dizia que *"quem protege é o vazio do outro lado"* — o flag era um proxy, e ele quebra na conta que legitimamente pertence às duas portas. Conta de trabalho pura continua barrada porque não tem espaço pessoal |
| **0030–0032 fora do deploy** | São o motor de cargos da 2B, sem UI que as use. Aplicá-las somaria risco sem entregar nada |
| **A coluna "Vê" SAI da tabela de pessoas; o escopo passa a viver DENTRO da célula do Cargo** | Decisão do dono em 2026-08-21, depois de testar: *"essa coluna de vê é desnecessária, pq ela é atrelada ao cargo"*. Ele está certo — `escopo` é propriedade do CARGO, não do membro, e a coluna escrevia o mesmo dado duas vezes. Mas não é apagar: a pergunta *"quem vê o dinheiro da empresa inteira?"* é de segurança e o nome do cargo não a responde. Vira `Analista · vê só o setor dela`. E a **linha do dono passa a dizer "Dono · vê e faz tudo"** — ela nunca terá cargo (por desenho), mostrava "—" nas três colunas, e isso lia como "faltou preencher". Registrada em `.superpowers/sdd/2026-08-20-empresa2b-cargos-e-permissoes/correcoes-por-task.md` |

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

## 6b. Dívidas de harness — adiadas para depois do deploy, por decisão do dono

1. **`gate-frontend-design.sh` é cego para UI nova em arquivo existente.** Ele
   está ativo e alcançável (vive no `settings.json` global, com `$HOME` — não
   sofre do buraco que matou os 4 hooks de projeto), mas o matcher é **só
   `Write`**. O `EstadoSemEmpresa` da T9a nasceu **editando** o
   `AppShellEmpresa.tsx`, e o gate nunca disparou. O autoteste dele usa fixture
   `.tsx` NOVA, então a lacuna nunca apareceu na prova.
   **Conserto (~10 min):** acrescentar `Edit|MultiEdit` ao matcher e um caso de
   autoteste com UI nova em arquivo existente.
2. **`EstadoSemEmpresa` foi entregue sem passar pela `frontend-design`.**
   Passar junto com a T9b.
3. **`text[] || 'literal com parênteses'` em plpgsql** resolve o `||` para
   `array_cat` em vez de `array_append`, e uma checagem que FALHE devolve
   "malformed array literal" em vez da mensagem clara. Está na **0029 (já em
   produção)** e nas quatro checagens originais da 0033. Não afeta o caminho
   feliz — degrada exatamente a mensagem de erro de quando ela mais importa.
4. **Os testes não passam por type-check no portão:** `tsconfig.app.json`
   inclui só `src`. Um erro de tipo em `app/tests/**` passa pelo `npm run build`.

---

## 7. O que só o dono pode fazer

1. **Criar uma conta de teste pelo app** — ⏳ **ainda pendente, e agora dá para
   fazer**. A 0026 republicou `handle_new_user()`, a função que quase derrubou
   todo o cadastro na 0024. Foi verificada a **estrutura**, não o
   **comportamento** — provar comportamento exigiria criar usuário real em
   produção, e essa é a única regra que não se move.
2. **Testar a porta de empresa** em `volt-empresa.vercel.app`: criar empresa e
   confirmar que não é expulso; criar funcionário e ver a senha provisória;
   entrar como o funcionário e ser obrigado a trocar a senha.
2. **Decidir sobre o SMTP próprio** (dívida 7).
3. **Vistoria de design ao fim da fase (D13)** — exigência dele mesmo: telas do
   Volt pessoal lado a lado com as do Volt Empresa, e a pergunta é *"virou
   genérico?"*, não *"está bonito?"*.
