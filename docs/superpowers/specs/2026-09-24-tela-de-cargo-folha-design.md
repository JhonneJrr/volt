# Tela de permissões do cargo — a folha que sobe e a matriz da proposta B

**Aprovado pelo dono em 24/09/2026**, seção por seção, na sessão que retomou a
campanha aberta de manhã. Substitui como fonte de decisão o documento de estado
`2026-09-24-tela-de-cargo-gaveta-inferior.md` (que continua valendo pelo que
MEDIU no código e pela pesquisa de mercado — ver §2).

**Base:** `worktree-hierarquia`, HEAD `d807291` (= `origin/master` `dc5e4f0` +
1 commit de documentos). Nenhuma linha de código mudou desde a medição de
manhã.

---

## 1. O que o dono pediu e decidiu

Gatilho: *"o front ficou horrivel, vamos usar o gemini para melhorar esse front
de marcar as cosias do cargo"*. Pedido de fundo: **fluxo rápido** — marcar as
permissões de um cargo em poucos segundos, sem reler a grade.

| # | Decisão | Palavra do dono |
|---|---|---|
| D1 | Proposta **B** ("uma linha por módulo, a ação aparece quando precisa") | *"gostei da proposta B, ficou muito mais legivel"* |
| D2 | Trazer o **resumo** da proposta A para a B | *"se assim como o A, ele tiver um resumo doq ja pode fazer"* |
| D3 | Referência de acabamento: **`proposta-B-aprovada.html`** (não a refinada) | idem D2 — aprovou a recomendada, condicionada ao resumo |
| D4 | A gaveta vira **folha que sobe de baixo, mais larga** | *"em vez de abrir pela direita, abre por baixo, com uma animação fluida de subida"* |
| D5 | **Teste só no painel de cargo**; escalar para o resto do app depois, se aprovado | *"vamos testar primeiro no painel de agora, se aprovado podemos pensar em escalar para o resto do app"* |
| D6 | Altura **quase inteira, fixa** (sem arrasto) | escolheu a opção recomendada |
| D7 | No desktop, a folha **sobe larga** (opção A), mesmo contra o padrão de mercado (§2.2) | escolheu a opção recomendada |
| D8 | Descida animada ao fechar; conteúdo B com os três afastamentos da §5; regras e testes da §6 | "sim" a cada uma das três seções do desenho |

**Não reabrir:** controle de três estados por módulo (nenhum/ver/agir) — a
pesquisa não achou produto real que o use (documento de estado, §3).

---

## 2. Evidência de mercado

### 2.1 A tela de permissões (pesquisa da manhã, com fonte)

`docs/superpowers/mockups/2026-09-24-tela-de-cargo/referencias-pesquisa.md`.
Os padrões que esta spec usa: **frase-resumo junto do controle**
([saasui.design](https://www.saasui.design/blog/saas-permissions-roles-ux-patterns)),
**revelar a ação só depois do "Ver"** ([Vercel](https://vercel.com/docs/rbac/managing-team-members)),
**caixa-mãe com terceiro estado** ([NN/g](https://www.nngroup.com/articles/checkboxes-design-guidelines/)),
**copiar de um papel existente** ([Power Platform](https://learn.microsoft.com/en-us/power-platform/admin/copy-security-role)).

### 2.2 A folha inferior no desktop (pesquisa desta sessão)

- **Material Components (Android):** folha inferior com **largura máxima padrão
  de 640dp** — [BottomSheet.md](https://github.com/material-components/material-components-android/blob/master/docs/components/BottomSheet.md).
  Orientação do M3 para telas grandes: trocar por folha lateral
  ([m3.material.io](https://m3.material.io/components/bottom-sheets/guidelines) —
  obtido por resumo de busca; a página não abriu por fetch).
- **Primer (GitHub):** `position={{narrow: 'bottom', regular: 'center'}}` —
  folha inferior só no estreito, diálogo centrado no largo; largura máxima
  `xlarge` = 640px — [primer.style](https://primer.style/product/components/dialog/).
- **NN/g:** *"We don't recommend using a bottom sheet when users will likely
  spend significant time reviewing the information (or options) displayed
  inside it."* O artigo trata só de celular —
  [nngroup.com](https://www.nngroup.com/articles/bottom-sheet/). Também:
  *"We recommend providing a clear Close button (...) at the top of bottom
  sheets rather than relying exclusively on the grab handle."*
- **Movimento (M3):** folha inferior **entra com desaceleração enfática, em
  350–400ms**, e **sai com aceleração**, mais curta que a entrada —
  [m3.material.io](https://m3.material.io/styles/motion/easing-and-duration)
  (resumo de busca).

**🔴 Desvio de mercado ASSUMIDO (D7):** uma folha de 1120px subindo de baixo no
desktop não é padrão — o mercado limita a 640px ou troca por lateral/centro. O
dono escolheu com essa evidência na mesa, **como teste** (D5). O que atenua:
modal, altura quase cheia (é superfície de tarefa, não espiada), "Fechar" com
texto no topo (a recomendação da NN/g), `Esc` e véu.

**Caminho de volta, se o teste reprovar:** o padrão Primer — folha só abaixo de
1024px, diálogo largo centrado acima disso. A troca fica toda em
`PainelHierarquia` (§4.1).

---

## 3. Escopo

**Entra:**
- A moldura "folha" no `PainelHierarquia`, **só para seleção de cargo** (§4).
- A matriz da proposta B + o resumo da A em `CamposDeCargo`, valendo nos **três
  lugares** que desenham a matriz hoje (§5.6).
- O resumo também na visão só-leitura do cargo (§5.2).
- "Copiar permissões de outro cargo" (§5.3).

**Não entra (e por quê):**
- Setor e pessoa continuam na gaveta lateral; `DrawerDetalhes` (Lançamentos,
  nav, AppShell) não é tocado — D5. Escalar é decisão do dono depois do teste.
- Alça de arrastar — altura é fixa (D6); alça que não arrasta é controle que
  mente (§4.3).
- Rodada extra do Gemini — o documento de estado a previa porque a gaveta
  tinha 384px e o mockup 1120px; a folha agora tem os 1120px da B.
- Os três elementos da B descartados na §5.5.
- Qualquer mudança de banco (§6.1).

---

## 4. A moldura — a folha que sobe

### 4.1 Onde a forma é decidida

`PainelHierarquia` continua **um componente só**. Ele ganha uma forma derivada
de `selecao.tipo`: `cargo → 'folha'`; `setor`, `pessoa → 'lateral'` (a de
hoje). O que já existe fica compartilhado entre as duas formas e **não ganha
segunda cópia**: foco preso, cessão de teclado ao diálogo mais interno (achado
I1), `Esc`, clique no véu, retorno do foco a quem abriu, trava de rolagem do
`body`.

Escalar para setor/pessoa depois = mudar o mapeamento tipo → forma.

O diálogo carrega `data-forma="folha" | "lateral"`; os testes afirmam a forma
pelo atributo, não por pixel.

### 4.2 Geometria

- Contêiner `fixed inset-0`, ancorado **embaixo e centrado** (`items-end
  justify-center`) na forma folha.
- Largura: `w-full` até **1120px** (a largura para a qual a B foi desenhada).
- Altura **fixa**: `100svh − 48px`. A faixa de 48px no topo mostra a
  Hierarquia sob o véu; clicar nela fecha (é o véu).
- Cantos arredondados só em cima; borda superior; mesma sombra de vidro de hoje.

### 4.3 Os três andares dentro da folha

1. **Topo fixo:** título "Cargo" e o botão **"Fechar" com texto** (já existe).
2. **Miolo que rola** por dentro (`overflow-y-auto`).
3. **Rodapé fixo** de `EditorDeCargo` (Salvar alterações, Duplicar, Apagar) —
   já é `sticky bottom-0`, continua.

**Sem alça de arrastar:** a altura é fixa (D6), e uma alça que não arrasta
parece ter comportamento e não tem — o mesmo princípio pelo qual Lançamentos
não tem caixa "Ver" desabilitada (`CamposDeCargo.tsx:306-310`).

### 4.4 Movimento

| | Transformação | Duração | Curva |
|---|---|---|---|
| Subida | `translateY(100%) → 0` | **400ms** — token novo `--duration-folha` | `--ease-glass` (desaceleração forte, família da M3) |
| Descida | `0 → translateY(100%)` | **200ms** | curva de aceleração (token novo) |
| Véu | opacidade | acompanha | — |

- `--duration-slow` (240ms) continua servindo a forma lateral.
- **A descida é mudança de comportamento:** hoje o painel desmonta na hora
  (`if (!selecao) return null`). Na forma folha ele fica montado durante a
  descida e só então chama `aoFechar`; um tempo-limite de segurança cobre o caso
  de o `transitionend` não chegar.
- **`prefers-reduced-motion`:** a folha aparece e some **sem deslocamento** — já
  nasce na posição final; no máximo o véu esmaece.

---

## 5. O conteúdo — a matriz B com o resumo da A

### 5.1 A ordem, de cima para baixo

1. **Nome e grau** — os campos de hoje (`Input` e `StepperDeGrau`). Lado a lado
   quando o contêiner tem largura; empilhados quando não tem.
2. **Resumo do cargo** (§5.2).
3. **Barra de massa** (§5.3).
4. **Os 12 módulos** (§5.4).
5. **Rodapé fixo** (§4.3).

### 5.2 O resumo do cargo (o bloco da proposta A)

Bloco com o ícone num quadrado de acento, rótulo **"Resumo do cargo"** e a
**frase viva**, reescrita a cada clique. (A borda grossa de acento à esquerda,
que a proposta A tinha, SAIU na execução: o hook do `impeccable` a acusou como
"o sinal mais reconhecível de interface gerada por IA", e o dono pediu o
conteúdo do resumo, não a faixa.)

> *"Este cargo vê Lançamentos, Contas, Contratos e Faturamento. Pode dar baixa
> em título a pagar ou a receber e emitir faturas. Vê só os lançamentos do
> setor dela."*

(A frase acima é exatamente o que a regra abaixo produz para
`setor` + `ver_contas`, `baixar_titulo`, `ver_contratos`, `ver_faturamento`,
`faturar` — corrigida depois da auditoria externa de 24/09, que pegou o exemplo
antigo violando a própria regra.)

- **A regra que monta a frase**, sem exceção escrita à mão:
  - **"vê …"** lista Lançamentos (sempre) e todo módulo cujo verbo de entrada
    começa com `ver_` e está ligado;
  - **"pode …"** lista, em minúscula e na ordem de `MODULOS`, os rótulos de
    `ROTULO_PERMISSAO` de toda ação marcada **e** dos verbos de entrada que já
    são ação (`parametrizar_fiscal`, `usar_consultor`, `gerir_pessoas` — os que
    não começam com `ver_`);
  - a última frase é o `ROTULO_ESCOPO` do escopo escolhido.
- Os nomes de módulo da parte **"vê"** aparecem como etiquetas. Fiscal,
  Consultor e Equipe, quando ligados, aparecem em "pode", como ação — não como
  etiqueta.
- Abaixo, dois contadores: **"N módulos com acesso · M ações"** — N conta
  Lançamentos mais os módulos ligados (de 1 a 12); M conta o número de itens de
  **"pode"** — toda ação marcada, inclusive o verbo de entrada que já é ação
  (`parametrizar_fiscal`, `usar_consultor`, `gerir_pessoas`).
- A terceira etiqueta da A ("ajustes manuais sobre o modelo") **não entra** — ela
  depende de cargo-modelo, que é a proposta descartada.
- A frase sai de uma **função pura** nova, `lib/resumoDoCargo.ts`, a partir de
  `escopo` + `permissoes`, lendo `MODULOS` e `ROTULO_PERMISSAO` de
  `lib/permissoes.ts` — nenhum rótulo reescrito à mão.
- Casos que a função resolve e o teste cobra: cargo que só vê Lançamentos;
  Fiscal (o verbo `parametrizar_fiscal` é ver e agir ao mesmo tempo — pela regra
  acima ele cai em "pode", nunca em "vê Fiscal"); os três escopos; a exceção
  `gerir_categorias` sem `gerir_pessoas`.
- **Não é `aria-live`**: anunciar um parágrafo a cada clique atrapalha quem usa
  leitor de tela. Os anúncios pontuais continuam em `role="status"` (§6.3).
- **A visão só-leitura** (`DetalheCargoSomenteLeitura`, em `PainelDeCargo.tsx`)
  também ganha o bloco: o resumo é exatamente o que quem não pode editar
  precisa.

### 5.3 A barra de massa (da proposta B)

- **Caixa-mãe "Ver todos os módulos"**, com terceiro estado (parcial) e o
  contador **"(3 de 8 ligados)"** — só os 8 módulos de leitura pura, ver D-P2
  no adendo 8b. Marcar liga **só o "Ver"** de cada módulo,
  nunca as ações — menor privilégio. Desmarcar desliga os "Ver", e as ações caem
  pela cascata (`desmarcarModulo`). **Clicar no estado parcial liga todos**
  (o comportamento padrão da caixa-mãe; um segundo clique desliga). Checkbox
  nativo com a propriedade `indeterminate`.
- **"Copiar permissões de outro cargo…"** — abre um diálogo com a lista dos
  cargos que quem olha enxerga (menos o próprio, na edição). Escolher um
  **substitui escopo e permissões na tela, sem salvar, sem mexer em nome e
  grau**. Salvar continua sendo o Salvar do rodapé.
- As regras de alcance das duas ferramentas estão na §6.2.

### 5.4 Os 12 módulos

- **Lançamentos vem primeiro, como o "chão":** sem caixa "Ver" (todo cargo o
  vê), e **carrega o escopo** — as três opções de `ESCOPOS`, com o peso que a B
  lhe deu —, mais as cinco ações. O `CampoDeEscopo` separado de hoje deixa de
  existir como bloco próprio; os rádios e o espelho da 0047 vão para dentro
  desta linha.
- **Os outros 11 começam compactos**, só com o "Ver" (rótulo de
  `ROTULO_PERMISSAO`, nunca `Ver ${modulo.rotulo}` — `CamposDeCargo.tsx:313-319`).
- **Ligar o "Ver" revela as ações na própria linha**, com animação curta
  (`--duration-base`); desligar recolhe. Com movimento reduzido, aparecem e somem
  sem animação.
- **Os dois avisos ficam colados na ação deles**, com o texto atual literal:
  `AVISO_ANEXAR_NOTA` junto de "Anexar nota fiscal" e `AVISO_FATURAR_CONTRATOS`
  junto de "Emitir faturas".
- **Módulo sem ação**, quando ligado, mostra *"Nada mais a marcar neste
  módulo"*. Troca o "Acesso de leitura ativo" da B, que mentiria no Fiscal (onde
  o verbo é *definir* parâmetros).
- 🔴 **A exceção do Equipe:** "Criar e apagar categorias do setor"
  (`gerir_categorias`, único item de `ACOES_SEM_VER`) **fica visível mesmo com o
  "Ver" do Equipe desligado**. Se ela se escondesse junto com as outras ações,
  sumiria da tela um verbo que o cargo pode ter.
- O aviso de cascata que já existe (*"As ações deste módulo foram desmarcadas
  junto."*, `role="status"`) continua.

### 5.5 Onde esta spec se afasta da B-aprovada, e por quê

| Elemento da B | Decisão | Motivo |
|---|---|---|
| "Ligar tudo · Desligar tudo" | **Sai** | Repete a caixa-mãe; a própria diretriz da NN/g citada pela pesquisa põe essa função na caixa-mãe |
| Linha "Setor · Alçada · 4 colaboradores" | **Não entra** | Cargo não tem setor nem "alçada" no modelo — o dado foi inventado pelo mockup |
| "Descartar" | **Não entra** | Fechar a folha já descarta (o editor desmonta) |
| "Salvar permissões" no cabeçalho | **Fica no rodapé fixo** | Aprovado na seção 1 do desenho; o rodapé já existe e é `sticky` |
| "Acesso de leitura ativo" | **Vira "Nada mais a marcar neste módulo"** | Mentiria no Fiscal |

### 5.6 Os três lugares que desenham a matriz

| Lugar | Largura disponível | Arquivo |
|---|---|---|
| Folha do cargo (grade/lista) | até 1120px | `PainelDeCargo` → `EditorDeCargo` |
| Editor lado a lado (visão "Abas") | `flex-1` num `GlassCard` | `HierarquiaPage.tsx:868-902` → `EditorDeCargo` |
| Diálogo "Criar cargo" | 512px (`largura="lg"`) | `DialogoCriarCargo` |

Os três continuam consumindo **o mesmo** `CamposDeCargo` — o docblock dele
(linhas 5-16) explica por que: duas cópias da régua de outorga já renderam um
Critical na Fase 6. Para caber nas três larguras, a linha se ajusta pela
**largura do contêiner** (container query do Tailwind 4.3, já instalado): ações
na mesma linha quando cabe, empilhadas embaixo do "Ver" quando não cabe — os dois
desenhos que a B já fez (1120px e 390px).

---

## 6. Regras que a tela não pode quebrar

### 6.1 Banco: nada muda

Nenhuma migration, nenhuma policy. Salvar continua por `atualizarCargo`/
`criarCargo`, sob as mesmas travas: 0045 (grau e verbos ao alcance), 0047
(escopo ao alcance) e o gatilho `trg_cargos_coerencia_de_modulo` (0071 BLOCO F).
A tela só **espelha** o que o servidor já decide.

### 6.2 Alcance de quem edita por delegação

`permissoesPermitidas`/`escoposPermitidos` (`null` = dono, sem restrição)
continuam calculados uma vez em `HierarquiaPage`. As peças novas os respeitam
assim:

- **Caixa-mãe:** age só sobre os "Ver" **ao alcance**. O terceiro estado e o
  contador consideram só esses ("3 de 9 ao seu alcance"). Sem isso, um delegado
  sem `ver_fiscal` clicaria "todos" e a caixa nunca sairia de "parcial". Sem
  nenhum "Ver" ao alcance, a caixa fica desabilitada.
- **Copiar de outro cargo = permissões da origem ∩ `permissoesPermitidas`.** O
  que fica de fora é **dito na tela**, em `role="status"`: *"Ficaram de fora 2
  itens fora do seu alcance: Emitir faturas, Ver contratos."* O escopo da origem
  só é copiado se estiver em `escoposPermitidos`; se não estiver, o atual fica e
  o aviso diz isso.
- **Coerência da cópia:** a interseção de dois conjuntos coerentes é coerente
  (se a ação `a` está nos dois, o `ver(a)` também está nos dois). Os dois lados
  são linhas de `cargos` — a origem, e o cargo de quem edita (de onde vem
  `permissoesPermitidas`). Linha escrita depois da 0071 é coerente pelo gatilho;
  linha anterior a ela é coerente pela concessão D5 da própria 0071 (todo cargo
  existente recebeu os oito `ver_`, `usar_consultor` e `gerir_pessoas`,
  `0071_ver_por_modulo.sql:1650+`; Fiscal não tem ação, então não entra na
  conta). O teste unitário prova a interseção
  para todo `MODULOS`, e a cópia **não** chama `fecharCoerencia` depois — que
  poderia acender um "Ver" fora do alcance.
- Controles fora do alcance continuam desabilitados com o `title` atual ("Fora
  do seu alcance: …").

### 6.3 Acessibilidade (piso)

- Cada módulo vira um **`<fieldset>` com o nome do módulo na `<legend>`**, no
  lugar da `<table>` de hoje — o leitor de tela anuncia "Faturamento, grupo".
- Caixas e rádios **nativos** (`sr-only` + desenho), alvo de 44px, foco visível.
  A cor do texto continua no `<label>` (os medidores de contraste dependem disso,
  `CamposDeCargo.tsx:88-94`).
- Ações de módulo desligado **não são renderizadas** — o Tab não para em controle
  invisível. Exceção: `gerir_categorias` (§5.4).
- `role="status"`: o aviso de cascata (existente) e o aviso de cópia (novo).
- Contraste AA com os tokens do produto; operável só com Tab e Espaço.

---

## 7. Testes

A suíte inteira roda **uma vez por onda** (cortes autorizados em 21/08); a prova
por mutação fica, por tocar espelho de permissão.

**`unit` (Node):**
- `resumoDoCargo`: frase e contadores, incluindo os casos da §5.2.
- Estado da caixa-mãe com e sem alcance restrito.
- Cópia: interseção, lista do que ficou de fora, escopo fora do alcance, e
  **coerência provada para todo `MODULOS`**.
- **Prova por mutação:** tirar a interseção da cópia tem de deixar o teste
  vermelho.

**`visual-empresa` (Chromium, rede mockada):**
- **Folha:** cargo abre com `data-forma="folha"`, presa embaixo, topo em ~48px,
  centrada e com no máximo 1120px; setor e pessoa abrem com `data-forma="lateral"`;
  `Esc`, "Fechar" e véu fecham e o foco volta a quem abriu; com
  `prefers-reduced-motion` não há deslocamento.
- **Conteúdo:** "Ver" revela e recolhe as ações; a exceção do Equipe; os dois
  avisos no lugar; caixa-mãe nos três estados; cópia como dono e como delegado;
  o resumo muda a cada clique.
- **Os três lugares** da §5.6: folha a 1120px, diálogo de criação a 512px
  (ações empilhadas), visão "Abas".

**Ajustados** (dependem da forma de hoje): `visual/hierarquia.spec.ts` e
`visual-empresa/criar-cargo-uma-etapa.spec.ts` (buscam `rowheader`),
`matriz-de-cargo.spec.ts`, `painel-cargo.spec.ts`, `painel-hierarquia.spec.ts` e
`contraste-tokens.spec.ts` (estendido às peças novas: resumo, etiquetas, caixa-mãe).

---

## 8. Arquivos

| Arquivo | O que muda |
|---|---|
| `features/empresa/hierarquia/PainelHierarquia.tsx` | forma por tipo, geometria da folha, descida montada |
| `index.css` | `--duration-folha` e a curva de saída |
| `features/empresa/components/CamposDeCargo.tsx` | linhas por módulo, escopo dentro de Lançamentos, caixa-mãe, gatilho da cópia |
| `features/empresa/components/EditorDeCargo.tsx` | nova ordem, resumo, lista de cargos para a cópia |
| `features/empresa/hierarquia/PainelDeCargo.tsx` | resumo na só-leitura; repassa a lista |
| `features/empresa/hierarquia/DialogoCriarCargo.tsx` | a matriz nova a 512px; lista para a cópia |
| `features/empresa/pages/HierarquiaPage.tsx` | repassa a lista de cargos visíveis |
| **novo** `lib/resumoDoCargo.ts` | a frase e os contadores (função pura) |
| **novo** `features/empresa/components/DialogoCopiarPermissoes.tsx` | a lista de cargos; aplica a interseção (a função pura da interseção mora em `lib/permissoes.ts`, ao lado de `fecharCoerencia`) |

---

## 8b. Adendo do plano — o que o código real mudou nesta spec

Descoberto ao escrever `docs/superpowers/plans/2026-09-24-tela-de-cargo-folha.md`,
lendo o código. Cada item vale sobre o texto acima.

| # | Muda | Por quê (medido) |
|---|---|---|
| D-P1 | §5.3: "Copiar de outro cargo" abre uma **lista na própria barra**, não um diálogo | `features/gastos/components/Dialog.tsx:76-80` fecha no `Esc` sem ceder a diálogo mais interno; aninhado em "Criar cargo", um `Esc` fecharia os dois |
| D-P2 | §5.3/§6.2: a caixa-mãe alcança só os **8** módulos `ver_*`; o contador é "de 8" | Em Fiscal, Consultor e Equipe o verbo de entrada já é ação; "Ver todos" concederia gerir pessoas — o contrário do menor privilégio prometido |
| D-P3 | §6.2: para delegado, o aviso "ficaram de fora" não aparece com os dados de hoje | A lista de origem (`cargosVisiveis`) usa `cargoNaoMaiorQue`, a mesma régua do alcance; a interseção fica como defesa em profundidade, provada em unit |
| D-P4 | §6.3: módulo é `role="group"` + `aria-labelledby`, não `<fieldset>`/`<legend>` | `<legend>` tem renderização especial que briga com grid; o nome acessível é o mesmo |
| D-P5 | §4.4: a descida anima só quando a folha fecha pelos próprios controles | Quando o pai fecha (apagar o cargo), a folha some na hora — é o pai que desmonta |
| A1 | §5.2: "M ações" conta o número de itens de "pode" (toda ação marcada, inclusive o verbo de entrada que já é ação) | Achado da revisão final: o contador antigo só somava `modulo.acoes` e contradizia a própria frase — com só `gerir_pessoas` marcado, a tela dizia "Pode gerir pessoas e cargos." ao lado de "0 ações" |

---

## 9. Critério de sucesso e onde o dono testa

- **O dono marca as permissões de um cargo sem reler a grade** — o resumo diz o
  que o cargo pode, e a linha só cresce onde ele ligou.
- A folha sobe fluida, ocupa quase a tela, e não perde a Hierarquia de vista.
- Nenhuma regra de outorga ou coerência passa a ser oferecida pela tela e
  recusada pelo banco (§6).

**Onde:** depois do portão, publicado em `master` e avaliado **no ar** — é
mudança só de tela; se reprovar, `git revert`. Se aprovar, a decisão seguinte é
do dono: escalar a folha para setor e pessoa (e, se ele quiser, para
`DrawerDetalhes`).
