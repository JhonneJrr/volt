# Contraste AA do tema Empresa — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Levar os três tokens de texto do `.tema-empresa` que reprovam contraste
AA para ≥ 4,5:1 sobre as superfícies em que eles **realmente aparecem**, provar
isso com um teste-âncora que reprova antes e passa depois, e recuperar a
consistência de token da grade da Hierarquia, que hoje está quebrada de
propósito.

**Architecture:** O conserto é de **token**, não de tela: três valores em
`app/src/index.css` mais uma ponte `@theme` que hoje falta. Nenhum componente
muda de cor por conta própria — as ~10 telas afetadas herdam a correção. A única
mudança de componente é a **reversão** da grade da Hierarquia para o token
compartilhado, que só se torna segura depois do conserto.

**Requisitos (a fonte dos números):**
`.superpowers/varredura-contraste-tema-empresa.md` — varredura de medição feita
em 28/08, com a matriz completa, os usos reais classificados como informativo ou
decorativo, e a conta de cada valor proposto. ⚠️ **`.superpowers/` é
git-ignored** — se o arquivo não existir, PARE: o plano não se sustenta sem ele.

**Contexto:** este defeito foi achado no fecho do plano A1 da campanha de UI/UX
(`docs/superpowers/plans/2026-08-27-hierarquia-a1-a-grade.md`). Não é regressão
daquela campanha — é dívida antiga, medida pela primeira vez. Os números que
circulavam antes vinham do `:root` do tema **Pessoal**, que passa; ninguém tinha
medido o `.tema-empresa`.

**Tech Stack:** Tailwind v4 com tokens em `app/src/index.css` + runner do
`playwright` (`from 'playwright/test'`, **não** `@playwright/test`).

---

## Global Constraints

- **Comandos de qualidade rodam de dentro de `app/`:** `npm run lint` (oxlint,
  **zero avisos `jsx-a11y`**), `npm run build` (`check:csp && tsc -b && vite
  build`, TypeScript strict), e os testes.
- **⚠️ NUNCA rode `npm test` inteiro para tirar veredito.** Ele roda os três
  projetos juntos e isso é contenção suficiente para falso positivo neste
  projeto — medido em 28/08. Rode **projeto por projeto**
  (`npx playwright test --project=<nome>`), um comando de cada vez.
- **⚠️ `npm test | tail` sai com código 0 mesmo com teste vermelho** — o código é
  o do `tail`. Leia a linha `N failed`; não confie no status.
- **Import de teste é `from 'playwright/test'`.** `@playwright/test` não está
  instalado.
- **`cn()` deste projeto é `join(' ')` puro** (`app/src/components/ui/utils.ts`)
  — sem `tailwind-merge`. Classe da base do componente vence a que você passa,
  em silêncio.
- **Medir, nunca estimar.** O spec da campanha (A6) diz "contraste AA conferido
  por medição, nunca por estimativa" e que não se negocia. Todo número que
  entrar em relatório tem de vir de execução, não de cálculo mental.
- **Use `corDoTextoPintadoDe`, não `corDoTextoDe`.** A antiga
  (`app/tests/visual/helpers/contraste.ts`) **ignora `opacity`** — foi o ponto
  cego que deixou este defeito passar por seis revisões.
- **Nenhuma dependência nova. Nenhuma mudança de layout.** Este plano muda
  cor, e só.
- **Não mexer em `--text-primary` nem em `--text-secondary`.** Eles passam. A
  hierarquia visual primário > secundário > muted precisa sobreviver, e a
  varredura já provou que sobrevive com os valores propostos.
- **Não mexer nos tokens `-soft`** (`--positive-soft`, `--alerta-soft`): são
  fundo de crachá, e a correção é na cor do texto que fica em cima.
- **Não mexer no tema Pessoal** (`:root` e `.dark`). O escopo é `.tema-empresa`
  e `.dark .tema-empresa`.
- **Commits:** `tipo(escopo): descricao` em português, **sem acento na primeira
  linha**, terminando com `Co-Authored-By:`.
- **NADA de merge. NADA de push.** O dono reservou essa palavra; a autorização
  que ele deu em 28/08 foi do plano A1 e não se estende a este.

---

## Estrutura de arquivos

| Arquivo | Responsabilidade | Tarefa |
|---|---|---|
| `app/tests/visual-empresa/contraste-tokens.spec.ts` (novo) | O teste-âncora: mede os tokens nas superfícies reais, nos dois temas, e reprova abaixo do piso. | 1 |
| `app/src/index.css` (modificar) | Os três valores + a ponte `@theme` que falta para `--alerta`. | 2 |
| `app/src/features/empresa/hierarquia/GradeHierarquia.tsx` (modificar) | Reverter os 5 pontos para `text-text-muted` e corrigir o comentário que explica por que não eram. | 3 |
| `app/tests/visual-empresa/grade-hierarquia.spec.ts` (modificar) | Dois seletores acoplados a `text-text-secondary` precisam acompanhar a reversão. | 3 |

---

## Os números medidos (a referência rápida)

| Token | Tema | Hoje | Pior superfície real | Hoje | Proposto | Depois |
|---|---|---|---|---|---|---|
| `--text-muted` | claro | `#918dab` | `--bg-base` `#f1eefb` | 2,78:1 | `#605d71` | 5,56:1 |
| `--text-muted` | claro | — | crachá da grade (`accent-soft` sobre `bg-base` = `#dfdbf9`) | — | `#605d71` | **4,73:1** ← o piso mais duro do app |
| `--text-muted` | escuro | `#7d7996` | `--glass-bg-hover` `#262338` | 3,13:1 | `#9691b4` | 5,08:1 |
| `--positive` | claro | `#0e8a55` | crachá `positive-soft`/`glass-bg` | 3,82:1 | `#0c7447` | 4,77:1 |
| `--alerta` | claro | `#e79a1f` | crachá `alerta-soft`/`glass-bg` | **2,08:1** | `#8b5c13` | 5,18:1 |

`--negative`, `--warning`, `--accent` e `--accent-strong` passam em todo uso real
encontrado — **não os toque**.

---

## Task 1: o teste-âncora, escrito ANTES do conserto

**Objetivo:** um teste que **reprova hoje** e passa depois, provando o conserto
sem que ninguém precise acreditar em ninguém. Este é o teste que o projeto não
tinha e cuja ausência deixou o defeito atravessar seis revisões.

O piso de 44px já é teste-âncora em `app/tests/visual/hierarquia.spec.ts:134-152`
— **leia-o primeiro**: este teste é o irmão dele, e deve seguir a mesma forma.

- [ ] **Step 1 — leia o instrumento.** `app/tests/visual/helpers/contraste.ts`.
      Entenda `corDeFundoDe`, `corDoTextoPintadoDe` e `razaoDeContraste`. Veja
      como `app/tests/visual/mare.spec.ts` os usa (o teste "contraste AA nos
      dois temas") — é o padrão de uso a seguir.
      ⚠️ Use `corDoTextoPintadoDe`, **não** `corDoTextoDe`: a antiga ignora
      `opacity` e aprovaria texto esmaecido que reprova.
- [ ] **Step 2 — leia os usos reais.** Seção 3 da varredura
      (`.superpowers/varredura-contraste-tema-empresa.md`). Ela lista, com
      `arquivo:linha`, cada uso dos três tokens, classificado como
      **informativo** (conta) ou **decorativo/`aria-hidden`** (isento).
      **Cubra os informativos.** Não cubra os decorativos — um teste que
      reprova decoração vira ruído e alguém o desliga.
- [ ] **Step 3 — escolha as telas.** Prefira poucas telas que concentrem muitos
      usos a uma varredura de todas as 10. As candidatas mais densas, segundo a
      varredura: **Painel** (o `Eyebrow` sobre `bg-base`, que é o pior caso do
      `--text-muted`, mais o valor de "Entradas do mês" em `--positive`),
      **Pendências** (crachá `positive` e a faixa de aging em `--alerta`) e
      **Lançamentos** (valor da linha e crachá "entrada"). Justifique a escolha
      num comentário no arquivo.
- [ ] **Step 4 — os dois temas, sempre.** Todo alvo é medido no claro E no
      escuro. Metade dos defeitos desta varredura só existe num dos dois; um
      teste de um tema só teria passado verde com o app quebrado.
- [ ] **Step 5 — o piso correto por alvo.** 4,5:1 para texto normal; 3:1 para
      texto grande (≥ 18,66px **e** peso ≥ 700 — cuidado: `text-lg
      font-semibold` é 18px/600 e **não** se qualifica) e para elemento não
      textual. Quando aplicar 3:1, diga por quê num comentário na própria
      asserção.
- [ ] **Step 6 — a mensagem de erro precisa ensinar.** Quando reprovar, a saída
      tem de dizer qual token, qual superfície, qual razão medida e qual o piso.
      Um `expect(x).toBeGreaterThan(4.5)` cru manda o próximo a caçar às cegas.
- [ ] **Step 7 — RODE E MOSTRE REPROVANDO.** Este é o critério de sucesso da
      tarefa. Rode `npx playwright test --project=visual-empresa
      tests/visual-empresa/contraste-tokens.spec.ts` **sozinho** e cole a saída
      vermelha no relatório, com os números medidos. Se ele passar de primeira,
      **o teste está errado** — ele tem de reprovar contra os tokens atuais.
- [ ] **Step 8 — commit** com o teste vermelho. É legítimo e é a prova: o
      próximo commit é que o torna verde.

**Critério de sucesso:** o teste reprova, e os números que ele imprime batem com
a tabela "Os números medidos" acima. Se divergirem, **pare e reporte** — ou a
varredura errou, ou o teste está medindo outra coisa, e as duas hipóteses
importam.

**Não faça:** não conserte nenhum token nesta tarefa.

---

## Task 2: os três tokens, mais a ponte que falta

**Objetivo:** tornar o teste da Tarefa 1 verde mudando só `app/src/index.css`.

Âncoras medidas no arquivo (confirme, não confie nos números de linha):
`.tema-empresa` começa em `209`, com `--text-muted` em `226` e `--positive` em
`233`; o bloco de ponte do tema começa por volta de `279`. `.dark .tema-empresa`
começa em `328`, com `--text-muted` em `345` e `--positive` em `352`, ponte por
volta de `381`. O `@theme` começa em `406`, e `--color-alerta` está em `474`.

- [ ] **Step 1 — `--text-muted`, os dois temas.**
      Em `.tema-empresa`: `#918dab` → `#605d71`.
      Em `.dark .tema-empresa`: `#7d7996` → `#9691b4`.
- [ ] **Step 2 — `--positive`, só no claro.**
      Em `.tema-empresa`: `#0e8a55` → `#0c7447`.
      **Não toque no escuro** (`#5eeab5` passa com folga) nem em
      `--positive-soft`.
- [ ] **Step 3 — `--alerta`: a armadilha da ponte.**
      Hoje `.tema-empresa` **não define** `--alerta` — ele é herdado do `:root`
      do tema Pessoal (`#e79a1f`, linha 77) — e a ponte `--color-alerta:
      var(--alerta)` existe **só** no `@theme` (474), não sendo repetida nem em
      `.tema-empresa` nem em `.dark .tema-empresa`, ao contrário de todos os
      outros tokens semânticos.
      **Consequência: definir `--alerta` dentro de `.tema-empresa` sem também
      repetir a ponte lá NÃO TEM EFEITO NENHUM.** A utilitária `text-alerta`
      continuaria lendo o valor resolvido no `:root`.
      Leia o comentário extenso de `index.css` por volta das linhas `255-269` —
      ele existe para explicar exatamente essa mecânica.
      Faça: definir `--alerta: #8b5c13` em `.tema-empresa` **e** acrescentar
      `--color-alerta: var(--alerta)` ao bloco de ponte do mesmo seletor.
- [ ] **Step 4 — decida o escuro do `--alerta` MEDINDO, não raciocinando.**
      A varredura diz que o escuro passa hoje (herdando `#f0b254` do `.dark`).
      Mas acrescentar a ponte em `.tema-empresa` muda a resolução, e a cascata de
      custom property com dois seletores que casam o mesmo elemento é sutil
      demais para se confiar em raciocínio. **Meça o valor computado de
      `--color-alerta` no tema escuro depois da mudança** e reporte-o. Se ele
      passar a resolver para `#8b5c13` no escuro (que reprovaria contra fundo
      escuro), acrescente também a ponte e o valor certos em `.dark
      .tema-empresa`. **Não deixe isso para o teste descobrir**: meça e reporte
      o número.
- [ ] **Step 5 — comente o porquê, com o número.** Cada valor novo leva um
      comentário curto dizendo a razão medida e contra qual superfície. Daqui a
      seis meses, alguém vai querer "clarear um pouquinho" — o comentário é o
      que segura.
- [ ] **Step 6 — o teste-âncora fica VERDE.** Rode-o sozinho e cole a saída.
- [ ] **Step 7 — nada mais quebrou.** Rode, **um comando de cada vez**:
      `npx playwright test --project=visual-empresa`, depois
      `npx playwright test --project=visual`, depois `npm run lint`, depois
      `npm run build`. Cole a linha de resumo e o exit code de cada um.
      ⚠️ Se algum acusar falha em massa, **re-rode sozinho antes de investigar**.

**Critério de sucesso:** o teste-âncora vira verde, e nenhum outro teste muda de
resultado.

⚠️ **Espere regressão de teste visual.** Se algum teste existente asseverar uma
cor literal dos tokens mudados, ele vai falhar — e isso é **achado, não
obstáculo**: reporte qual, e **não o edite** sem me dizer. Editar teste alheio
para acomodar mudança de cor é como se apaga uma proteção sem querer.

---

## Task 3: a grade da Hierarquia volta ao token compartilhado

**Objetivo:** desfazer a inconsistência deliberada. A grade usa
`text-text-secondary` onde o resto do Volt Empresa usa `text-text-muted`, porque
o token estava quebrado quando ela foi construída. Consertado o token, a exceção
perde a razão de existir.

**Depende da Tarefa 2.** Não comece antes.

- [ ] **Step 1 — reverta os cinco pontos.** Em
      `app/src/features/empresa/hierarquia/GradeHierarquia.tsx`, as linhas
      `85`, `97`, `100`, `125` e `210` (confirme — os números são de antes da
      Tarefa 2): `text-text-secondary` → `text-text-muted`.
      A varredura mediu os cinco com o valor novo: 5,56 / 5,56 / 5,56 / 6,36 e
      **4,73** — o último é o crachá de cargo, a superfície mais dura do app
      inteiro, e foi ele que calibrou o valor de `--text-muted`.
- [ ] **Step 2 — corrija o comentário do arquivo.** As linhas `30-37` de
      `GradeHierarquia.tsx` explicam por que a grade usa o token diferente e
      dizem que ela VOLTARIA ao `text-text-muted` se o token fosse consertado.
      Agora foi. O comentário tem de contar a história certa — inclusive que o
      pior caso é o crachá a 4,73:1, para que ninguém clareie o token depois sem
      medir.
- [ ] **Step 3 — os dois seletores do teste da grade precisam acompanhar.**
      `app/tests/visual-empresa/grade-hierarquia.spec.ts`, por volta das linhas
      `398` e `406`, usa `span.text-text-secondary` como seletor. Depois da
      reversão esses seletores **perdem o alvo** e o teste reprova por motivo
      errado ("não achei o elemento"), não por contraste.
      **Esta é a única edição de teste que este plano autoriza**, e ela é
      obrigatória. Ao mexer, prefira um seletor **estrutural** (o papel ou a
      posição do elemento) em vez de trocar uma classe por outra — acoplar o
      teste à classe sob teste é justamente o defeito que a revisão anterior
      registrou nele.
- [ ] **Step 4 — prove por mutação.** Reverta mentalmente? Não: **de verdade.**
      Quebre o valor de `--text-muted` (clareie-o de volta para `#918dab`),
      rode o teste-âncora e o da grade, **mostre a saída falhando**, desfaça,
      rode de novo e mostre verde. Cole as duas saídas.
- [ ] **Step 5 — o portão.** `npx playwright test --project=visual-empresa`,
      depois `--project=visual`, depois `npm run lint`, depois `npm run build`.
      Um comando de cada vez, com resumo e exit code de cada.

**Critério de sucesso:** a grade usa o mesmo token do resto do Empresa, os cinco
pontos passam medidos, e a prova de mutação mostra o teste morrendo quando o
token regride.

---

## O que este plano NÃO faz

- **Não desenha um `--alerta` novo do zero para o Empresa.** O valor proposto
  (`#8b5c13`) é o `#e79a1f` do Pessoal escurecido até passar, e é o ajuste de
  maior salto perceptual dos três — âmbar vivo vira âmbar escuro. A causa raiz é
  que esse token **nunca foi desenhado para esta paleta**, só herdado. Desenhar
  um próprio é decisão de design do dono, não cálculo; fica registrado como
  dívida.
- **Não conserta o `mare.spec.ts`**, que é sensível a carga por usar
  `waitForTimeout` fixo. É teste do app Pessoal, fora deste escopo.
- **Não mexe nos ~15 botões mudos da grade.** O dono decidiu em 28/08 que eles
  ficam até o A2, que é quem liga os handlers.
