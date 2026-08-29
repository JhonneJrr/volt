# Hierarquia A2 — os painéis e o corte das abas — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fazer a grade da Hierarquia **editar** — três painéis numa região só,
abertos pelos elementos que já são botões — e então aposentar as três abas.

**Architecture:** Os painéis **não são editores novos**. `EditorDeCargo` (351
linhas, com a matriz de permissões) e `CategoriasDoSetor` (398 linhas) já
existem e já funcionam; este plano muda **onde eles moram**, não o que fazem. A
mesma leitura vale ao contrário: cortar as abas **remove** ~400 linhas de
`HierarquiaPage.tsx` (`AbaCargos`, `ListaCargos`, `AbaSetores`, `BarraDeAbas`),
não acrescenta. O risco desta fase não está em construir — está em **não perder
nada** no caminho.

**Tech Stack:** React 19 + Tailwind v4 (tokens em `app/src/index.css`) +
`@tanstack/react-query` + `lucide-react` + runner do `playwright`
(`from 'playwright/test'`, **não** `@playwright/test`).

**Spec:** `docs/superpowers/specs/2026-08-27-reestruturacao-ui-ux-empresa-design.md`
— Parte A (transversais) e Parte B (Hierarquia), com B4 como o coração desta
fase. **Em conflito, o spec vence.**

---

## Decisões do dono, tomadas em 28/08 ao abrir esta fase

1. **O corte das abas fica no A2**, mesmo sabendo que a visão em lista (B5) só
   chega no A3. Consequência aceita explicitamente por ele: **a Hierarquia fica
   inutilizável em 390px** entre o fecho do A2 e o do A3, porque a grade não cabe
   nessa largura. Ele foi avisado com essas palavras e escolheu assim.
2. **O recorte por quem olha continua o de hoje.** Um gerente delegado vê e
   edita só o próprio setor. É o que a tela já faz, é o que o servidor recusaria
   de qualquer forma, e não alarga exposição.
3. **O gasto do período entra no cabeçalho de coluna** (B2), nesta fase. É só
   exibição e o dado já existe.

## Global Constraints

- **Comandos de qualidade rodam de dentro de `app/`:** `npm run lint` (oxlint,
  **zero avisos `jsx-a11y`**), `npm run build` (`check:csp && tsc -b && vite
  build`, TypeScript strict).
- **⚠️ NUNCA rode `npm test` inteiro para tirar veredito.** Ele roda os três
  projetos juntos e isso é contenção suficiente para falso positivo neste
  projeto — medido em 28/08. Rode **projeto por projeto**
  (`npx playwright test --project=<nome>`), **um comando de cada vez**.
- **⚠️ `npm test | tail` sai com código 0 mesmo com teste vermelho** — o código é
  o do `tail`. Leia a linha `N failed`.
- ⚠️ **`app/tests/visual/mare.spec.ts` é flake conhecido** (usa `waitForTimeout`
  fixo, falha sob CPU disputada). Se falhar, re-rode isolado; **não é regressão
  sua**, e não o conserte.
- **Import de teste é `from 'playwright/test'`.** `@playwright/test` NÃO está
  instalado.
- **`cn()` deste projeto é `join(' ')` puro** (`app/src/components/ui/utils.ts`)
  — sem `tailwind-merge`. Classe da base do componente vence a que você passa,
  **em silêncio**. **Nenhuma string de classe copiada de template pronto**; de
  template se rouba o contrato de interação, nunca as classes.
- **Piso de 44px em todo alvo focável dentro de `[data-hierarquia]`** —
  `app/tests/visual/hierarquia.spec.ts:134-152` reprova o que estiver abaixo.
  Quando o visual pedir algo menor, o **elemento focável** leva `min-h-11` e o
  visual menor vive dentro dele.
- **`data-hierarquia` continua na raiz da página** — âncora de
  `hierarquia.spec.ts:82`.
- **Contraste AA por medição, nunca por estimativa** (spec A6). O instrumento é
  `corDoTextoPintadoDe` de `app/tests/visual/helpers/contraste.ts` — ⚠️ **NÃO**
  use `corDoTextoDe`, que ignora `opacity` e já deixou dois defeitos passarem.
  Todo texto novo desta fase entra em `app/tests/visual-empresa/contraste-tokens.spec.ts`.
- **Foco visível em tudo alcançável por `Tab`**
  (`focus-visible:outline-2 outline-accent outline-offset-2`).
- **`prefers-reduced-motion` respeitado** em qualquer animação de abrir painel.
- **A tela nunca é a defesa.** Todo controle é espelho de exibição de uma policy
  real. Se o servidor recusaria, a UI não pode oferecer.
- **`lib/` é a única porta para o backend.** Telas não importam
  `@supabase/supabase-js`.
- **Nenhuma dependência nova.** `dnd-kit` é do A3.
- **Somas de dinheiro em centavos inteiros** (`Math.round(v * 100)`), para bater
  com o `numeric` do Postgres.
- **`app/src/types/database.ts` entra na lista de arquivos de qualquer tarefa que
  mexa em coluna.** O A1 esqueceu e custou um concern.
- **Commits:** `tipo(escopo): descricao` em português, **sem acento na primeira
  linha**, terminando com `Co-Authored-By:`.
- **NADA de merge. NADA de push.** A palavra é do dono, uma por vez.

---

## Duas notas de método, ditas antes para não parecerem descuido

**1. Este plano aponta para código existente em vez de transcrevê-lo.** A
convenção deste projeto é que o plano traga o código real, e nas Tarefas 3-5 eu
deliberadamente não trago: `EditorDeCargo` e `CategoriasDoSetor` já existem, com
351 e 398 linhas, e transcrever a assinatura deles aqui cria uma segunda fonte da
verdade que envelhece entre a escrita e a execução. **O implementador lê o
arquivo.** Onde o código é novo — os testes, a casca do painel, a validação de
cor — ele está aqui. Se essa troca custar caro, é defeito deste plano, não da
execução.

**2. O estado "sem permissão" do spec B7 já está resolvido pela rota.**
`RotaHierarquia` exige dono **ou** `gerir_pessoas`, então quem chega à tela
sempre administra alguma coisa. O que sobra é o recorte **dentro** dela — um
gerente delegado age só no próprio setor —, e isso é tratado tarefa a tarefa
(Steps de recorte e autoridade nas Tarefas 3, 4 e 5), não como estado de tela
separado. Os outros três estados do B7 (empresa recém-criada, empresa grande,
erro/carregando) são do A3, junto com a visão em lista.

---

## O que já existe e vai ser reaproveitado — leia antes de construir

| Já existe | Onde | Vira o quê |
|---|---|---|
| `EditorDeCargo` | `components/EditorDeCargo.tsx:190` | O corpo do **painel de Cargo** |
| `CategoriasDoSetor` | `components/CategoriasDoSetor.tsx:213` | Metade do **painel de Setor** (B4 diz que é requisito, não extra) |
| `CriacaoInline` | `components/CriacaoInline.tsx` | O ponto de criação dentro dos painéis |
| `EstadoCarregando`/`EstadoErro`/`EstadoVazio` | exportados de `HierarquiaPage.tsx:455-476` | ⚠️ Usados por 4 arquivos fora. **Mover antes de esvaziar a página** |
| `recortePorQuemOlha` | `hierarquia/recortePorQuemOlha.ts` | O recorte dos painéis, igual ao da grade |
| `montarMatriz` / `corDoSetor` | `hierarquia/` | Já servem a grade; não mudam |
| `gastoPorSetor` | `lib/agregacao.ts` | O gasto do período no cabeçalho (Tarefa 3) |

**E o que vai ser aposentado** (Tarefa 6): `BarraDeAbas` (`:425`), `AbaCargos`
(`:477-690`), `ListaCargos` (`:691-756`), `DetalheCargoSomenteLeitura`
(`:757-784`), `AbaSetores` (`:785-874`).

⚠️ **`PessoasPage` NÃO tem rota própria** — ela só existe como a primeira aba.
Cortar as abas a deixa órfã, então a grade mais o painel de Pessoa precisam
cobrir **tudo** que ela faz. É o que a Tarefa 6 mede antes de cortar.

---

## Estrutura de arquivos

| Arquivo | Responsabilidade | Tarefa |
|---|---|---|
| `supabase/migrations/0049_guarda_de_setor_em_uso.sql` (novo) | Trigger `before delete` que recusa apagar setor em uso. | 1 |
| `supabase/migrations/rollback/0049_down.sql` (novo) | Desfaz, documentado. | 1 |
| `app/src/lib/services/hierarquia.ts` (modificar) | Validar `#RRGGBB` antes de gravar cor; `apagarSetor` passa a confiar no servidor. | 1 |
| `app/src/features/empresa/components/EstadosDaTela.tsx` (novo, extraído) | `EstadoCarregando`/`EstadoErro`/`EstadoVazio`, hoje presos ao arquivo de rota. | 2 |
| `app/src/features/empresa/hierarquia/useMatrizDaHierarquia.ts` (novo, extraído) | O `useMemo` de ~50 linhas que monta a matriz. | 2 |
| `app/src/features/empresa/hierarquia/PainelHierarquia.tsx` (novo) | A região única do A4 e o estado de qual painel está aberto. | 2 |
| `app/src/features/empresa/hierarquia/PainelDeSetor.tsx` (novo) | Nome, cor, ícone, gasto, categorias, apagar. | 3 |
| `app/src/features/empresa/hierarquia/PainelDeCargo.tsx` (novo) | Casca em volta do `EditorDeCargo`, mais duplicar e apagar. | 4 |
| `app/src/features/empresa/hierarquia/PainelDePessoa.tsx` (novo) | Setor, cargo, situação, desligar/religar, remover. | 5 |
| `app/src/features/empresa/hierarquia/GradeHierarquia.tsx` (modificar) | Gasto no cabeçalho de coluna; seleção visível. | 3 |
| `app/src/features/empresa/pages/HierarquiaPage.tsx` (modificar) | Perde as abas, ganha a região de painel. | 2, 6 |

---

## Task 1: a guarda de servidor e a validação de cor — os dois pré-requisitos

**Files:**
- Create: `supabase/migrations/0049_guarda_de_setor_em_uso.sql`
- Create: `supabase/migrations/rollback/0049_down.sql`
- Modify: `app/src/lib/services/hierarquia.ts`
- Test: `app/tests/setor-servico.spec.ts`

**Interfaces:**
- Produces: `apagarSetor` com erro de servidor traduzido; `criarSetor`/`atualizarSetor` recusando cor mal formada.
- Consumes: nada de tarefas anteriores.

**Por que isto vem primeiro.** Todo FK de `setor_id` é `on delete set null`.
Apagar um setor em uso **apagaria o centro de custo de todo lançamento histórico
dele, mudando a DRE de meses fechados**. A guarda de hoje é só do cliente, com
janela TOCTOU, e qualquer outro caminho (curl, Edge Function) passa por cima.
Nenhum botão de apagar setor pode existir antes disso — e a Tarefa 3 é quem cria
esse botão.

E a cor: `criarSetor`/`atualizarSetor` gravam `cor` sem validar, a `0048` não tem
CHECK, e `corDoSetor` entrega o valor cru para `style={{ backgroundColor }}`. Um
valor lixo vira setor invisível sem erro nenhum. `lib/` é a única porta ao
backend, então é lá.

- [ ] **Step 1: leia as migrations irmãs.** `0044` a `0048` — convenção de nome,
      formato de cabeçalho, e o carimbo `APLICADA EM PRODUCAO` que as aplicadas
      levam. A sua nasce **sem** o carimbo.
- [ ] **Step 2: escreva a migration.** Um trigger `before delete` em `setores`
      que conta uso nas tabelas que referenciam `setor_id` e levanta exceção se
      houver. ⚠️ **Acentos em migration usam escape Unicode**, nunca o caractere
      (`U&'em uso'` se precisar) — em 2026-07-31 "Alimentação" virou mojibake por
      isso. Prefira mensagem ASCII pura e evite o problema.
- [ ] **Step 3: escreva o rollback**, marcado como destrutivo se for.
- [ ] **Step 4: ensaio a seco.** Liste as instruções não-comentário e conte os
      `;`. ⚠️ **O separador de instruções descarta em silêncio comando precedido
      de comentário na mesma unidade** — em 2026-08-01 reportou 14 quando eram
      24. Imprima a lista e confira contra o arquivo.
- [ ] **Step 5: validação de `#RRGGBB` em `lib/`.** Uma função pura, exportada e
      testável, que recusa o que não casar `/^#[0-9a-fA-F]{6}$/`. Chamada por
      `criarSetor` e `atualizarSetor`.
- [ ] **Step 6: teste da validação** em `app/tests/setor-servico.spec.ts`
      (projeto `unit`), cobrindo: válido, sem `#`, 3 dígitos, 8 dígitos, string
      vazia, `null`. **Prove por mutação**: quebre a regex, mostre o teste
      falhando, desfaça, mostre verde.
- [ ] **Step 7: `apagarSetor` passa a traduzir o erro do servidor.** A contagem
      do cliente continua (é feedback rápido), mas o docblock deixa de dizer que
      ela é a única barreira, porque deixou de ser.
- [ ] **Step 8: portão.** `npx playwright test --project=unit`, depois
      `npm run lint`, depois `npm run build` — um de cada vez, com exit code.
- [ ] **Step 9: PARADA — apresente a migration ao dono e peça autorização
      explícita para aplicar.** É uma das quatro situações em que este processo
      manda parar. **Não aplique sozinho.** O protocolo é o das `0039`-`0048`:
      ensaio a seco, aplicação instrução por instrução conferindo `rowCount`, e
      releitura do catálogo depois.

---

## Task 2: a região única do painel, e a página começa a emagrecer

**Files:**
- Create: `app/src/features/empresa/components/EstadosDaTela.tsx`
- Create: `app/src/features/empresa/hierarquia/useMatrizDaHierarquia.ts`
- Create: `app/src/features/empresa/hierarquia/PainelHierarquia.tsx`
- Modify: `app/src/features/empresa/pages/HierarquiaPage.tsx`
- Modify: os 4 arquivos que importam os estados (ver abaixo)
- Test: `app/tests/visual-empresa/painel-hierarquia.spec.ts` (novo)

**Interfaces:**
- Produces: `type SelecaoDoPainel = { tipo: 'setor'; id: UUID } | { tipo: 'cargo'; id: UUID } | { tipo: 'pessoa'; id: UUID } | null`, e `PainelHierarquia({ selecao, aoFechar, children })`.
- Consumes: `montarMatriz` e `recortePorQuemOlha` do A1, sem mudança.

**⚠️ O movimento perigoso desta tarefa.** `EstadoCarregando`, `EstadoErro` e
`EstadoVazio` estão **exportados de `HierarquiaPage.tsx:455-476`** e importados
por `AppShellEmpresa.tsx`, `EstadoVazioRecorte.tsx`,
`paineis/GastoPorSetor.tsx` e `AnalisesEmpresaPage.tsx`. Se eles não saírem
antes, a Tarefa 6 não consegue esvaziar a página. Mova **primeiro**, com o corpo
byte-a-byte idêntico, e troque os quatro imports.

- [ ] **Step 1: mova os três estados** para `components/EstadosDaTela.tsx`,
      **corpo idêntico**, e atualize os 4 imports. `HierarquiaPage` passa a
      re-exportar? **Não** — importe do lugar novo em todos, inclusive nela.
- [ ] **Step 2: rode a suíte.** O critério deste passo é **nenhum teste
      editado**: se algo quebrar, o movimento não foi puro.
      `npx playwright test --project=visual-empresa`, depois `--project=visual`.
- [ ] **Step 3: commit do movimento**, separado do resto. Se algo der errado
      depois, este commit é revertível sozinho.
- [ ] **Step 4: extraia `useMatrizDaHierarquia(espacoId)`** — o `useMemo` de
      ~50 linhas de `HierarquiaPage`. Ele devolve `{ matriz, carregando, erro }`,
      encapsulando as quatro queries e o recorte. A página fica com o alternador
      e o branch de render.
- [ ] **Step 5: `PainelHierarquia`** — a região única do A4. Ela **não sabe** o
      que mostra: recebe `children`. Responsabilidades dela: ancorar sempre no
      mesmo lugar, ter cabeçalho com título e botão de fechar (com rótulo em
      texto, não só ícone — A3), prender o foco enquanto aberta, fechar no `Esc`,
      devolver o foco a quem a abriu, e respeitar `prefers-reduced-motion` na
      animação de entrada.
- [ ] **Step 6: a página ganha `selecao`** e passa os três `aoAbrir*` de verdade,
      em vez dos `() => {}` de hoje. Nesta tarefa eles abrem o painel com um
      conteúdo mínimo (o nome do que foi clicado) — o conteúdo real são as
      Tarefas 3-5.
      ⚠️ **Isto mata os ~15 botões mudos que estão em produção agora.** Era a
      primeira coisa que o dono queria do A2.
- [ ] **Step 7: teste** em `painel-hierarquia.spec.ts`: clicar em coluna, placa e
      cartão abre o painel; `Esc` fecha; o foco volta para o elemento clicado; o
      painel tem `role` e nome acessível corretos. **Prove por mutação** o
      retorno de foco — é o que mais quebra em silêncio.
- [ ] **Step 8: portão completo**, um comando de cada vez, com exit code.

---

## Task 3: o painel de Setor, e o gasto no cabeçalho

**Files:**
- Create: `app/src/features/empresa/hierarquia/PainelDeSetor.tsx`
- Modify: `app/src/features/empresa/hierarquia/GradeHierarquia.tsx`
- Test: `app/tests/visual-empresa/painel-setor.spec.ts` (novo)

**Interfaces:**
- Consumes: `PainelHierarquia` e `SelecaoDoPainel` da Tarefa 2; `atualizarSetor`/`apagarSetor` e a validação de cor da Tarefa 1.
- Produces: `PainelDeSetor({ setorId, aoFechar })`.

**Conteúdo, do spec B4:** nome, cor, ícone, **gasto do período**, **lista de
categorias do setor (com criar)**, apagar.

⚠️ **As categorias são requisito, não extra.** O spec registra que a primeira
versão do desenho trocou as abas pela matriz e **perdeu silenciosamente** a lista
de categorias que hoje vive em `CategoriasDoSetor.tsx`. Este painel é onde elas
voltam a morar. **Reaproveite o componente**, não reescreva.

- [ ] **Step 1: leia `CategoriasDoSetor.tsx:48` (`CategoriasDoSetorProps`) e
      `:213`**, e monte o painel em volta dele.
- [ ] **Step 2: nome, cor e ícone**, gravando por `atualizarSetor`. A cor passa
      pela validação da Tarefa 1 — teste que uma cor inválida é recusada **antes**
      de ir à rede.
- [ ] **Step 3: o gasto do período** no painel e no **cabeçalho da coluna** da
      grade (B2, decisão do dono). O dado vem de `gastoPorSetor` em
      `lib/agregacao.ts` — leia a assinatura, não invente. ⚠️ **Centavos
      inteiros.**
- [ ] **Step 4: o botão de apagar** — só existe porque a Tarefa 1 pôs a guarda no
      servidor. Ele mostra o que impede, quando impede: "3 lançamentos usam este
      setor" é útil; "não foi possível" não é.
- [ ] **Step 5: teste** — abrir a coluna abre o painel com o nome certo; editar
      cor grava; cor inválida é recusada sem ir à rede; as categorias aparecem;
      apagar setor em uso mostra o motivo. **Prove por mutação** a recusa da cor.
- [ ] **Step 6: contraste.** Todo texto novo entra em
      `contraste-tokens.spec.ts`, medido nos **dois temas**, com
      `corDoTextoPintadoDe`.
- [ ] **Step 7: portão completo**, um comando de cada vez.

---

## Task 4: o painel de Cargo

**Files:**
- Create: `app/src/features/empresa/hierarquia/PainelDeCargo.tsx`
- Test: `app/tests/visual-empresa/painel-cargo.spec.ts` (novo)

**Interfaces:**
- Consumes: `PainelHierarquia` da Tarefa 2; `EditorDeCargo` (`components/EditorDeCargo.tsx:190`).
- Produces: `PainelDeCargo({ cargoId, aoFechar })`.

**Conteúdo, do spec B4:** nome, grau, escopo de visibilidade, matriz de
permissões, duplicar, apagar. **`EditorDeCargo` já faz quase tudo isso** — leia-o
inteiro antes de escrever uma linha. Esta tarefa é a casca, não o editor.

- [ ] **Step 1: leia `EditorDeCargo` inteiro** e anote a assinatura real de
      props. O plano não a transcreve de propósito: ela pode ter mudado, e
      transcrição velha é pior que leitura.
- [ ] **Step 2: monte o painel** em volta dele, sem duplicar nenhuma lógica de
      permissão.
- [ ] **Step 3: duplicar e apagar cargo.** ⚠️ A UI **não pode oferecer o que o
      servidor vai negar** — `pode_outorgar_cargo`/`rank_escopo` governam. Se o
      usuário não pode, o controle não aparece (ou aparece desabilitado com o
      motivo, se a ausência confundir mais). Esse foi o Critical da Fase 6,
      Task 7; não repetir.
- [ ] **Step 4: o recorte.** Um gerente delegado só administra cargo dentro do
      limite dele. O painel respeita `cargosVisiveis` de `recortePorQuemOlha.ts`.
- [ ] **Step 5: teste** — abrir a placa abre o painel do cargo certo; a matriz de
      permissões aparece; um gerente delegado não recebe controle de cargo acima
      do dele. **Prove por mutação** o recorte.
- [ ] **Step 6: contraste** de todo texto novo, dois temas.
- [ ] **Step 7: portão completo.**

---

## Task 5: o painel de Pessoa

**Files:**
- Create: `app/src/features/empresa/hierarquia/PainelDePessoa.tsx`
- Test: `app/tests/visual-empresa/painel-pessoa.spec.ts` (novo)

**Interfaces:**
- Consumes: `PainelHierarquia` da Tarefa 2.
- Produces: `PainelDePessoa({ usuarioId, aoFechar })`.

**Conteúdo, do spec B4:** nome, e-mail, setor, cargo, situação, desligar/religar,
remover.

⚠️ **Esta é a tarefa que decide se a Tarefa 6 pode acontecer.** `PessoasPage`
não tem rota própria; cortar as abas a apaga. Tudo que ela faz e que não estiver
aqui ou na grade **some do produto**.

- [ ] **Step 1: inventarie `PessoasPage.tsx` inteiro** e escreva no relatório a
      lista do que ela faz: cada ação, cada estado, cada atalho. Essa lista é o
      insumo do portão da Tarefa 6 — **sem ela a Tarefa 6 não começa.**
- [ ] **Step 2: monte o painel** com o conteúdo do B4, reaproveitando as
      chamadas de `lib/` que `PessoasPage` já usa (as RPCs
      `definir_cargo_do_membro`/`definir_ativo_do_membro`/`remover_membro_do_espaco`).
- [ ] **Step 3: o recorte de pessoas** — `membrosVisiveis`, igual à grade.
- [ ] **Step 4: a autoridade.** Desligar, religar e remover são governados por
      policy. A UI espelha; não decide. Se o servidor recusaria, o controle não
      aparece.
- [ ] **Step 5: teste** — abrir o cartão abre a pessoa certa; trocar cargo grava;
      desligar reflete na grade; um gerente delegado não age sobre quem não vê.
      **Prove por mutação** a autoridade.
- [ ] **Step 6: contraste** de todo texto novo, dois temas.
- [ ] **Step 7: portão completo.**

---

## ⛔ Task 6: NÃO EXECUTADA — o portão disparou, e ela MIGROU para o A3

**O portão de cobertura do Step 1 fez exatamente o que existia para fazer.** O
inventário da Tarefa 5 (mais um diff estrutural que o controlador rodou depois)
mostrou que cortar as abas hoje apagaria **três** caminhos de criação, não um:

| Capacidade | Onde vive hoje | Existe na grade? |
|---|---|---|
| Criar conta de funcionário | `PessoasPage.tsx:613` | **não** |
| Novo cargo | `HierarquiaPage.tsx:722-736` | **não** |
| Novo setor | `HierarquiaPage.tsx:850-857` | **não** |

`GradeHierarquia.tsx` tem **zero** pontos de criação. `PainelDeCargo.tsx:155`
importa `criarCargoMutation` **só para duplicar** cargo existente, não para criar
do zero; `PainelDeSetor.tsx:142` só menciona `CriacaoInline` num comentário.

**Por que não crescer esta tarefa para incluir os três:** isso é o A3 entrando
pela porta dos fundos. O spec já reserva a decisão transversal **A3 ("criar é
onde você clica", com o corolário de que um "+" sem rótulo não é descoberto)** e
a **coluna fantasma "Novo setor" do B2** para lá. Construir isso sob pressão, sem
o desenho que o A3 traria, é trocar desenho por pressa exatamente onde o B4 já
registra uma perda silenciosa anterior.

**⚠️ A redação que impede o esquecimento:** o que migra é **os TRÊS gatilhos de
criação**, não "criar funcionário". O spec do A3 (B5) menciona hospedar criação
de **pessoa** na lista — não de cargo nem de setor. Se o A3 for escrito só com o
de pessoa, o próximo portão vai pegar cargo ou setor, e alguém vai jurar que isso
já tinha sido resolvido.

**Custo aceito:** abas e grade coexistem por mais uma fase, com edição possível
pelos dois caminhos. Não é risco de dado — os dois escrevem pelos mesmos serviços
de `lib/` e invalidam o mesmo cache — é ruído de UX, e é temporário.

### ⭐ A lição de método, que vale mais que este caso

O inventário original achou **um de três**, porque perguntou *"onde o
`DialogoCriarFuncionario` é renderizado?"* — pergunta que já pressupõe qual é o
risco. Os outros dois escaparam porque `CriacaoInline` é usado **inline**, e
detector que procura componente nomeado com render único não o vê.

**Inventário de capacidade se faz por diff estrutural do que é renderizado, não
por busca do que se suspeita perder.** A busca confirma suspeita; o diff enumera.
Vale para o A3, e para as Fases B e C.

---

<details>
<summary>O texto original da Task 6, preservado para o A3 reaproveitar</summary>

## Task 6: cortar as abas — com portão de cobertura ANTES do corte

**Files:**
- Modify: `app/src/features/empresa/pages/HierarquiaPage.tsx` (remove ~400 linhas)
- Modify: `app/src/routes/router.tsx` (se o corte mudar rota)
- Test: os testes existentes que fixam a tela velha

**Interfaces:**
- Consumes: tudo das Tarefas 2-5.

⚠️ **Esta é a tarefa arriscada da fase, e a única que pode regredir o produto.**

- [ ] **Step 1: O PORTÃO DE COBERTURA.** Pegue a lista do Step 1 da Tarefa 5 (o
      inventário de `PessoasPage`) e some o que `AbaCargos` e `AbaSetores` fazem.
      Para **cada item**, aponte onde ele vive agora: na grade, num painel, ou em
      lugar nenhum.
      **Se qualquer item cair em "lugar nenhum", PARE e reporte.** Não corte.
      O spec é explícito: *"Nada que as três abas fazem hoje pode desaparecer."*
      Reportar aqui não é falha — é o portão funcionando.
- [ ] **Step 2: remova** `BarraDeAbas`, `AbaCargos`, `ListaCargos`,
      `DetalheCargoSomenteLeitura`, `AbaSetores`, e o estado `aba` da página.
- [ ] **Step 3: a grade vira o padrão**, sem alternador de abas.
- [ ] **Step 4: `PessoasPage`** — decida e **reporte**: ela vira rota própria, ou
      é apagada porque o conteúdo migrou? Se apagada, o diff tem de mostrar que
      nada mais a importa.
- [ ] **Step 5: os testes que fixam a tela velha vão falhar, e isso é esperado.**
      ⚠️ **Esta é a única tarefa deste plano autorizada a editar teste
      pré-existente**, e só os que asseveram o contrato das abas. Para **cada
      teste editado ou removido**, escreva no relatório: o que ele protegia, e
      onde essa proteção vive agora. Um teste apagado sem sucessor é uma
      proteção perdida — reporte como concern, não como limpeza.
- [ ] **Step 6: `data-hierarquia` continua na raiz** — âncora de
      `hierarquia.spec.ts:82`, e o piso de 44px continua valendo.
- [ ] **Step 7: portão completo**, um comando de cada vez, com exit code.
- [ ] **Step 8: registre no relatório, em letras grandes**, que a Hierarquia
      passou a ser inutilizável em 390px, e que isso só se resolve no A3 (B5, a
      visão em lista). O dono decidiu isso sabendo, mas quem for decidir o merge
      precisa reler.

---

</details>

---

## O que este plano NÃO faz

- **Visão em lista (B5)** e **arrastar (B6)** — são o A3.
- **`dnd-kit`** — dependência do A3.
- **Coluna fantasma "Novo setor"** (B2) — A3, junto com a lista.
- **Organograma com chefia**, **pessoa em mais de um setor**, **cor por cargo**,
  **reordenar cargos arrastando** — fora da campanha inteira (spec B8).
- **A rampa de texto do tema claro** e **o `--alerta` próprio do Empresa** — duas
  decisões de design esperando o dono, registradas na PARTE 3 do
  `docs/ROADMAP-EMPRESA.md`.
