# Hierarquia A3a — a lista, a criação e o corte das abas — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fechar a Hierarquia como produto: uma **visão em lista** que funciona no
celular, os **três pontos de criação** que hoje só existem nas abas, e então
**aposentar as abas** — nessa ordem, para o produto nunca ficar quebrado.

**Architecture:** A ordem é a arquitetura. As abas só caem depois que existir
substituto para tudo que elas fazem: a lista substitui a grade em 390px, e os
três gatilhos substituem a criação. O corte é a **última** tarefa e começa por um
portão que enumera capacidade por **diff estrutural**, não por busca.

**Tech Stack:** React 19 + Tailwind v4 (tokens em `app/src/index.css`) +
`@tanstack/react-query` + `lucide-react` + runner do `playwright`
(`from 'playwright/test'`, **não** `@playwright/test`).

**Spec:** `docs/superpowers/specs/2026-08-27-reestruturacao-ui-ux-empresa-design.md`
— Parte A (transversais) e Parte B, com **B5** (lista), **B7** (estados) e a
decisão transversal **A3** (criar é onde você clica) no centro. **Em conflito, o
spec vence.**

---

## De onde este plano vem

O plano A2 fechou com **cinco** tarefas. A sexta — cortar as abas — **não foi
executada**: o portão de cobertura disparou e mostrou que cortar apagaria **três**
caminhos de criação, com a grade tendo zero. Ela migrou para cá.

⚠️ **A redação importa, e é deliberada:** o que migrou são **os TRÊS gatilhos**,
não "criar funcionário". O spec B5 fala em hospedar criação de **pessoa** na
lista — se este plano fosse escrito só com o de pessoa, cargo e setor seriam
esquecidos de novo.

## Decisões do dono, tomadas em 28/08 ao abrir esta fase

1. **Cada eixo cria o seu** — setor na **coluna fantasma** à direita do
   cabeçalho; cargo no **fim da faixa** do grau; pessoa **dentro da célula**.
   Escolhido vendo o desenho. É o que o spec A3 pede: o contexto já vem
   preenchido, e criar pessoa numa célula já sabe o setor **e** o cargo.
2. **A fase foi fatiada:** este plano (A3a) é lista + criação + corte. O
   **arrastar** (B6, com `dnd-kit`) vira o **A3b**, fase própria — é refinamento
   e traz dependência nova.

## Global Constraints

- **Comandos de qualidade rodam de dentro de `app/`:** `npm run lint` (oxlint,
  **zero avisos `jsx-a11y`**), `npm run build` (`check:csp && tsc -b && vite
  build`, TypeScript strict).
- **⚡ O portão por tarefa é o reduzido** (decisão do dono, 28/08, após conselho):
  `npx playwright test --project=visual-empresa` (inteiro) ·
  `npx playwright test --project=visual tests/visual/hierarquia.spec.ts` ·
  os 6 specs de `unit` da área (`agregacao`, `cor-do-setor`, `montar-matriz`,
  `setor-servico`, `permissoes`, `modo`) · o que a tarefa editou · `npm run lint`
  · `npx tsc -b`. **Um comando de cada vez.**
  **No fecho da fase, antes do push:** as três suítes inteiras, isoladas.
- **⚠️ Durante a iteração, rode UM ARQUIVO SÓ** — o spec que você está editando.
  Era aí que o tempo ia.
- **⚠️ `npm test | tail` sai com código 0 mesmo com teste vermelho.** Leia a
  linha `N failed`.
- ⚠️ **Dois flakes conhecidos:** `visual/mare.spec.ts` (tempo fixo) e
  `visual-empresa/contraste-tokens.spec.ts` (causa **desconhecida**). Se
  falharem, re-rode isolado e reporte — **não conserte**, e **não dê retry** no
  de contraste: com causa desconhecida, retry vira **verde falso**.
- **⚠️ NÃO encerre o turno esperando notificação de teste em background** — dois
  subagentes travaram assim. Cheque o resultado você mesmo e siga.
- **Import de teste é `from 'playwright/test'`.** `@playwright/test` NÃO está
  instalado.
- **`cn()` deste projeto é `join(' ')` puro** — sem `tailwind-merge`. Classe da
  base do componente vence a que você passa, **em silêncio**. Nenhuma string de
  classe copiada de template.
- **Piso de 44px em todo alvo focável dentro de `[data-hierarquia]`** —
  `app/tests/visual/hierarquia.spec.ts:134-152` reprova o que estiver abaixo.
- **`data-hierarquia` continua na raiz da página.**
- **Contraste AA por medição**, com `corDoTextoPintadoDe` de
  `app/tests/visual/helpers/contraste.ts` — ⚠️ **NÃO** `corDoTextoDe`, que ignora
  `opacity`. Texto novo entra em `contraste-tokens.spec.ts`, **nos dois temas**.
- **Foco visível em tudo alcançável por `Tab`.**
- **`prefers-reduced-motion` respeitado.**
- **A tela nunca é a defesa.** Todo controle é espelho de uma policy real.
- **`lib/` é a única porta para o backend.**
- **NENHUMA DEPENDÊNCIA NOVA.** `dnd-kit` é do A3b.
- **Commits:** `tipo(escopo): descricao` em português, **sem acento na primeira
  linha**, terminando com `Co-Authored-By:`.
- **NADA de merge nem push por subagente.** A publicação é do controlador, no
  fecho da fase.

## ⚠️ As travas de autoridade que os pontos de criação novos TÊM de carregar

As abas de hoje já restringem quem cria, e os pontos novos não podem afrouxar:

| Criar | Trava hoje | Onde |
|---|---|---|
| **Cargo** | `podeCriar` | `HierarquiaPage.tsx:721` |
| **Setor** | `souDono` — privilégio do dono, policy `setores_insert` da `0030` | `HierarquiaPage.tsx:849` |
| **Pessoa** | `possoCriarFuncionario` (`souDono \|\| temVerbo(meuCargo, 'gerir_pessoas')`) | `PessoasPage.tsx` |

**A UI não pode oferecer o que o servidor vai negar** — foi o Critical da Fase 6,
Task 7. Se o usuário não pode, o gatilho **não aparece**.

E o corolário medido do spec A3: **um "+" sem rótulo não é descoberto** — o dono
literalmente não achou um. **Todo gatilho leva rótulo em texto.**

---

## Estrutura de arquivos

| Arquivo | Responsabilidade | Tarefa |
|---|---|---|
| `app/src/features/empresa/hierarquia/ListaHierarquia.tsx` (novo) | A visão em lista: mesmas pessoas, mesmas ações, agrupada por setor e ordenada por grau. | 1 |
| `app/src/features/empresa/pages/HierarquiaPage.tsx` (modificar) | Alternador ganha "Lista"; lembra a escolha; lista é o padrão no celular. | 1, 4 |
| `app/src/features/empresa/hierarquia/GradeHierarquia.tsx` (modificar) | Coluna fantasma "Novo setor", gatilho "Novo cargo" na faixa, "Nova pessoa" na célula. | 2 |
| `app/src/features/empresa/hierarquia/ListaHierarquia.tsx` (modificar) | Os mesmos três gatilhos, na gramática da lista. | 3 |
| `app/src/features/empresa/hierarquia/EstadosDaHierarquia.tsx` (novo) | Primeiro uso da empresa recém-criada; o vazio que convida a criar. | 3 |

---

## Task 1: a visão em lista

**Files:**
- Create: `app/src/features/empresa/hierarquia/ListaHierarquia.tsx`
- Modify: `app/src/features/empresa/pages/HierarquiaPage.tsx`
- Test: `app/tests/visual-empresa/lista-hierarquia.spec.ts` (novo)

**Interfaces:**
- Consumes: `useMatrizDaHierarquia(espacoId)` — a matriz já montada; `PainelHierarquia` e os três painéis do A2; `recortePorQuemOlha`.
- Produces: `ListaHierarquia({ matriz, aoAbrirSetor, aoAbrirCargo, aoAbrirPessoa, ... })`.

**O que o spec B5 exige, verbatim:** alternância grade/lista no topo com a escolha
**lembrada**; **lista é o padrão no celular**, grade a partir do tablet; a lista
mostra **as mesmas pessoas com as mesmas ações**, ordenada por grau e agrupada por
setor, e **abre os mesmos três painéis**.

- [ ] **Step 1: leia `GradeHierarquia.tsx` e `useMatrizDaHierarquia.ts`.** A
      lista consome a **mesma** matriz — não monte estrutura nova, não duplique
      recorte. Se a matriz não servir à lista sem alteração, **pare e reporte**:
      isso muda o tamanho da tarefa.
- [ ] **Step 2: a lista.** Agrupada por setor, ordenada por grau dentro de cada
      grupo. Cada pessoa abre o painel de Pessoa; o cabeçalho do grupo abre o
      painel de Setor; o rótulo do cargo abre o painel de Cargo. **Os mesmos três
      painéis do A2 — não construa painel nenhum.**
- [ ] **Step 3: o alternador ganha "Lista".** Hoje ele é Abas/Grade
      (`HierarquiaPage.tsx`); passa a ter três opções. **As abas continuam** —
      quem as corta é a Tarefa 4.
- [ ] **Step 4: a escolha é lembrada.** Leia como o projeto persiste preferência
      (procure por `localStorage` no `features/empresa/`) e **siga o padrão que
      existir**. Se não existir, use `localStorage` com chave nomeada e explique
      no docblock.
- [ ] **Step 5: lista é o padrão no celular.** A partir de qual largura, e como
      isso convive com a escolha lembrada — decida e **documente o critério**:
      escolha explícita do usuário vence o padrão por largura, ou não?
- [ ] **Step 6: testes** em `lista-hierarquia.spec.ts`: a lista mostra as mesmas
      pessoas que a grade (mesmo recorte); abre os três painéis; a escolha
      persiste entre recargas; em 390px a lista é o padrão. **Prove por mutação**
      o recorte e a persistência.
- [ ] **Step 7: contraste** de todo texto novo, dois temas, com
      `corDoTextoPintadoDe`.
- [ ] **Step 8: portão reduzido**, um comando de cada vez, com exit code.

**Critério de sucesso:** em 390px a Hierarquia fica utilizável — que é a condição
que faltava para as abas poderem cair.

---

## Task 2: os três pontos de criação na grade

**Files:**
- Modify: `app/src/features/empresa/hierarquia/GradeHierarquia.tsx`
- Modify: `app/src/features/empresa/pages/HierarquiaPage.tsx`
- Test: `app/tests/visual-empresa/criacao-na-grade.spec.ts` (novo)

**Interfaces:**
- Consumes: `CriacaoInline` (`components/CriacaoInline.tsx`) e `DialogoCriarFuncionario` (`components/DialogoCriarFuncionario.tsx`) — **reaproveite os dois**, não reescreva.

**O desenho que o dono escolheu, vendo:**

```
 Grau · Setor │ Vendas │ Operações │ + Novo setor
──────────────┼────────┼───────────┼──────────────
 Grau 1       │  Ana   │           │
  ▸ Diretora  │        │           │
  + Novo cargo neste grau          │
──────────────┼────────┼───────────┼──────────────
 Grau 2       │ Bruno  │   Caio    │
  ▸ Gerente   │+ Pessoa│           │
```

- [ ] **Step 1: leia `CriacaoInline.tsx` e `DialogoCriarFuncionario.tsx`**, e
      veja como `HierarquiaPage.tsx:721` e `:849` os acionam hoje — inclusive as
      travas de autoridade. **Você reaproveita os dois componentes.**
- [ ] **Step 2: a coluna fantasma "Novo setor"**, à direita do cabeçalho (B2).
      Só para quem é **dono** (`souDono`, mesma trava de `:849`).
- [ ] **Step 3: "Novo cargo neste grau"**, no fim da faixa. Só com `podeCriar`
      (mesma trava de `:721`). ⚠️ **O grau já vem preenchido** — é o ponto da
      decisão A3: criar ali já sabe o nível.
- [ ] **Step 4: "Nova pessoa" na célula**, abrindo o `DialogoCriarFuncionario`
      **com setor e cargo já preenchidos** pela posição. Só com
      `possoCriarFuncionario`.
      ⚠️ Se o diálogo não aceitar setor/cargo pré-preenchidos sem ser
      remodelado, **pare e reporte** — não o reescreva.
- [ ] **Step 5: rótulo em texto em todos os três.** O spec A3 registra que um
      "+" sem rótulo **não é descoberto** — medido com o próprio dono.
- [ ] **Step 6: piso de 44px** em cada gatilho novo.
- [ ] **Step 7: testes** — cada gatilho aparece só para quem pode; o contexto vem
      preenchido (o cargo criado na faixa 2 nasce com nível 2; a pessoa criada na
      célula nasce com aquele setor e aquele cargo). **Prove por mutação as três
      travas de autoridade** — é o que impede repetir o Critical da Fase 6.
- [ ] **Step 8: contraste** e **portão reduzido**.

---

## Task 3: a criação na lista, e os estados do B7

**Files:**
- Modify: `app/src/features/empresa/hierarquia/ListaHierarquia.tsx`
- Create: `app/src/features/empresa/hierarquia/EstadosDaHierarquia.tsx`
- Test: `app/tests/visual-empresa/estados-hierarquia.spec.ts` (novo)

**Interfaces:**
- Consumes: os gatilhos e travas da Tarefa 2 — **mesma lógica, gramática diferente**. Se a lógica couber num helper compartilhado, extraia; se não, diga por quê.

- [ ] **Step 1: os três gatilhos na lista.** Setor no fim da lista de grupos;
      cargo dentro do grupo; pessoa dentro do grupo do setor. Mesmas travas.
- [ ] **Step 2: o primeiro uso** (B7.1). Empresa recém-criada (1 setor, 2
      pessoas) hoje mostra uma grade quase vazia que **parece quebrada**. Precisa
      de um estado que **convide a criar setor e cargo**, em vez de mostrar
      estrutura oca.
- [ ] **Step 3: a empresa grande** (B7.2). 9+ setores: rolagem horizontal com o
      **cabeçalho de faixa fixo à esquerda**. ⚠️ Verifique se a grade do A1 já
      resolve isso — se sim, diga e não refaça.
- [ ] **Step 4: erro e carregando** (B7.3) coerentes com o resto do Empresa —
      use `EstadosDaTela.tsx`, que o A2 extraiu. **Não crie um quarto idioma.**
- [ ] **Step 5: testes** dos quatro estados, com fixtures que os produzam de
      verdade (empresa com 1 setor; empresa com 9). **Prove por mutação** o
      primeiro uso.
- [ ] **Step 6: contraste** e **portão reduzido**.

---

## Task 4: cortar as abas — o portão primeiro, por DIFF ESTRUTURAL

**Files:**
- Modify: `app/src/features/empresa/pages/HierarquiaPage.tsx` (remove ~400 linhas)
- Modify: `app/src/routes/router.tsx`, se o corte mudar rota
- Test: os testes existentes que fixam a tela velha

⚠️ **Esta é a tarefa que pode regredir o produto. O portão vem antes do corte.**

- [ ] **Step 1: O PORTÃO — e faça por DIFF ESTRUTURAL, não por busca.**
      No A2 o inventário achou **um de três** caminhos de criação, porque
      perguntou "onde o componente X é renderizado" — pergunta que já pressupõe o
      risco. Os outros dois escaparam porque `CriacaoInline` é usado **inline**.

      **O método que funciona:** liste os componentes JSX renderizados dentro das
      abas e os renderizados pela grade + lista + painéis, e **compare os dois
      conjuntos**. Algo como:
      ```
      grep -ohE "<[A-Z][A-Za-z]+" <arquivos das abas>   | sort -u
      grep -ohE "<[A-Z][A-Za-z]+" <arquivos da grade/lista/painéis> | sort -u
      ```
      Para **cada** componente que aparece só do lado das abas, diga onde a
      capacidade dele vive agora — ou que ela morre.

      **Se qualquer capacidade cair em "morre", PARE e reporte. Não corte.**
      Reportar aqui não é falha — é o portão funcionando, e já funcionou uma vez
      nesta campanha.
- [ ] **Step 2: remova** `BarraDeAbas`, `AbaCargos`, `ListaCargos`,
      `DetalheCargoSomenteLeitura`, `AbaSetores`, e o estado `aba`.
- [ ] **Step 3: o alternador vira Grade/Lista.**
- [ ] **Step 4: `PessoasPage`** — decida e **reporte**: vira rota própria, ou é
      apagada porque o conteúdo migrou? Se apagada, o diff tem de mostrar que
      nada mais a importa.
- [ ] **Step 5: os testes que fixam a tela velha vão falhar, e isso é esperado.**
      ⚠️ **Esta é a única tarefa deste plano autorizada a editar teste
      pré-existente**, e só os que asseveram o contrato das abas. Para **cada**
      teste editado ou removido, escreva no relatório: **o que ele protegia, e
      onde essa proteção vive agora.** Teste apagado sem sucessor é proteção
      perdida — reporte como concern, não como limpeza.
- [ ] **Step 6: `data-hierarquia` continua na raiz**, e o piso de 44px continua.
- [ ] **Step 7: portão reduzido**, e depois as três suítes inteiras — este é o
      fecho da fase.

---

## O que este plano NÃO faz

- **Arrastar (B6) e `dnd-kit`** — é o **A3b**, fase própria por decisão do dono.
- **Coluna fantasma de outros eixos**, organograma com chefia, pessoa em mais de
  um setor, cor por cargo, reordenar cargos arrastando — fora da campanha (B8).
- **O e-mail no painel de Pessoa** — a RPC `membros_do_espaco` o omite por PII, e
  o dono ainda não decidiu entre aceitar a lacuna ou pedir RPC nova.
- **A rampa de texto do tema claro** e **o `--alerta` próprio do Empresa** — duas
  decisões de design esperando o dono.
- **O portal do `Dialog.tsx`** — o backdrop confinado é dívida registrada, e o
  conserto mexe em componente compartilhado do app inteiro.
