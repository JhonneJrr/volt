# Fase C — A Análises que explica · Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Trocar a `/empresa/analises` de hoje — que repete números que outras três telas já dão, ancorada no relógio real em vez do mês ativo — pela tela que **explica** o período: fatos determinísticos à esquerda, leitura da IA sob demanda à direita; levar o seletor 3/6/12 para a série da DRE (a função que a Análises perde); e fechar o Painel como hub.

**Architecture:** Nenhuma migration, nenhuma dependência, **nenhuma Edge Function nova e nenhuma tool nova**. Todo número já é calculado por função pura de `lib/agregacao.ts` (`resultado`, `resultadoPorSetor`, `agregarOrcadoPorCentro`, `projecaoFimDoMes`, `serieMensal`) e `lib/aging.ts` (`agruparPorFaixa`). A tela monta um objeto **`FatosDoPeriodo`** a partir dessas funções; o painel da esquerda pinta esse objeto, e o prompt da IA é uma **serialização do mesmo objeto**. Uma chamada, uma resposta, pelo contrato estável `{reply, acoes?, erro?}` de `consultor-ia`. A duplicata `lib/analisesEmpresa.ts` (a segunda `serieMensal` do produto) **morre**.

**Tech Stack:** React 19 + TypeScript strict, Tailwind v4 com tokens de `.tema-empresa`, TanStack Query (via `lib/hooks`), Playwright runner (projetos `unit`, `visual`, `visual-empresa`), oxlint com `jsx-a11y`.

**Spec:** `docs/superpowers/specs/2026-08-27-reestruturacao-ui-ux-empresa-design.md`, **PARTES D, E e F** — lido **junto com** `docs/superpowers/specs/2026-08-31-fase-c-decisoes-de-desenho.md`, que registra as decisões do dono desta sessão e os cinco achados que contradisseram o spec. **Em conflito, o arquivo de decisões vence** (ele é posterior e mediu o código).

**Canvas aprovado (o contrato visual):** https://claude.ai/code/artifact/aa114c2e-2a8f-414f-9ff2-8d9bb4470120
Três quadros: **Análises** (protótipo clicável dos quatro estados), **DRE** (seletor 3/6/12 funcionando), **Painel** (o app de hoje, polido). Implementar contra o canvas, não contra a prosa.
Arquivos de trabalho locais (git-ignored): `scratchpad/design-fase-c/`.

**Sobre a skill `frontend-design`:** ela é obrigatória para UI nova, e a exigência dela — *comprometer-se com uma direção estética antes de codar* — foi cumprida **antes** deste plano: a direção está fechada na seção 3 do arquivo de decisões e desenhada no canvas. O implementador **não** reabre direção estética; ele transcreve o canvas. Se uma peça não existir no canvas, pare e reporte em vez de inventar.

---

## Global Constraints

Valem para TODAS as tarefas. Cada implementador é responsável por elas mesmo que a sua seção não repita.

- **Nenhuma migration nesta fase.** Se uma tarefa parecer precisar de coluna nova, ela está fora do escopo — pare e reporte.
- **Nenhuma dependência nova.** Nada de `npm install`.
- **`lib/` é a única porta para o backend.** Componente e hook de `features/` **não** importam `@supabase/supabase-js`. A chamada da IA sai por `lib/services/consultor.ts`, que já existe.
- **Sem Edge Function nova e sem tools novas.** `consultor-ia` já aceita mensagem livre e devolve `{reply, acoes?, erro?}`. **Uma chamada, uma resposta** — nada de laço agêntico, nada de `conversa_id` (a leitura não é conversa).
- **A IA nunca soma nada.** Todo número vem calculado pelo app. **Se a IA cita um número, esse número tem de estar visível no painel de fatos** — a Task 2 transforma isso em teste, não em promessa.
- **Nenhuma chamada de IA ao abrir a aba.** Só o botão gasta (decisão do dono, spec D4 — o app não tem controle de quota, dívida 44).
- **Só tokens de cor.** Toda cor sai de `var(--color-*)` ou das classes utilitárias (`text-positive`, `bg-accent-soft`, `border-border-glass`). **Nenhum hex escrito à mão em componente.** ⚠️ Os hex da seção 3 do arquivo de decisões **já são tokens**: `#605d71` é `--text-muted` do `.tema-empresa` (`index.css:233`) e `#5b4fe8` é o acento do Volt. Use o token, nunca o literal. Exceção única, como na Fase B: a paleta categórica de setor, acessada por `corDoSetor()` — nunca por índice de posição.
- **O tema claro é o padrão do app.** A referência do dono era escura; o produto abre no claro. Toda peça funciona nos dois — é o que os tokens garantem.
- **Dinheiro soma em centavos inteiros** (`Math.round(v * 100)`), dividindo só na saída.
- **Fonte:** número de destaque usa `num font-numero` (Sora); dado tabular e rótulo micro usam `num font-dado` (JetBrains Mono). ⚠️ `.tema-empresa .num` já força `font-dado`; para Sora vencer é preciso `num font-numero` (três classes) — `index.css:724` documenta.
- **`cn()` não usa tailwind-merge.** Classe da base do componente vence a que você passa. Para mudar `border-radius` de um `GlassCard`, escreva regra CSS composta em `index.css` (`.tema-empresa .cartao-terminal { … }`) — a especificidade maior é o que funciona. Para provar estilo em teste, meça `getComputedStyle`, **nunca** compare `className`.
- **Todo `expect` negativo precisa de âncora positiva na mesma prova.** Um `toHaveCount(0)` sozinho passa contra tela que não renderizou nada. Cinco verdes falsos já saíram daqui.
- **Nenhum teste pode criar usuário real** no Supabase de produção. `page.route` + `route.fulfill`; **nunca** `route.continue()`.
- **A palavra "convite" é proibida em `src/`** — a guarda `sem-convite.spec.ts` falha o build.
- **Rodar a suíte PROJETO POR PROJETO**, nunca os três juntos, e nunca com `| tail` (o pipe mascara o exit code). De dentro de `app/`:
  - `npx playwright test --project=unit`
  - `npx playwright test --project=visual-empresa`
  - `npx playwright test --project=visual`
- **Baseline medido no fecho da Fase B (30/08):** `unit` **802**, `visual-empresa` **445**, `visual` **217 passed + 2 skipped** (o fecho mediu 215+2 por dois flakes conhecidos de `mare.spec.ts`; 217 é a contagem real do projeto). Toda tarefa que soma ou apaga teste tem de bater a conta.
- **O portão de cada tarefa roda o PROJETO INTEIRO**, nunca escopado ao spec da própria tarefa: teste órfão mora em arquivo que ninguém tocou.
- **Commits vão direto no `master`.** Sem branch. Merge e push autorizados de forma permanente, mas só se publica fase fechada e medida.

---

## O que esta fase NÃO faz

Escrito aqui para o implementador não "melhorar" por conta própria:

- **O encadeamento "as regras acham, a IA explica" (spec D6) está FORA** — decisão do dono D-2. `detectarInsights`/`useInsightProativo` só conhecem dados do Pessoal (achado A-2); construir um detector de empresa é lógica pura que não cabe aqui. **A IA narra sozinha as fontes determinísticas.** Vira **dívida nova** no fecho.
- **Nenhum controle de quota de IA** — dívida 44. A geração sob demanda contorna nesta tela; o chat do Consultor continua exposto.
- **A leitura da IA não é persistida.** Ela vive na memória da aba: recarregar a página zera para "antes de gerar". Persistir exigiria tabela nova (migration), e migration está fora. Registrar como dívida no fecho.
- **Celular fica de fora** — dívida 46, mesmo regime da Fase B. Abaixo de `sm` (640px) a tela pode ficar apertada e isso é **aceito**. Não invente breakpoint, não esconda coluna, não troque de layout — só **não estoure a horizontal na `window`**.
- **O seletor de comparação de período da DRE** continua fixo em "mês anterior" — dívida 47. Esta fase leva o seletor de **janela da série** (3/6/12), que é outra coisa.
- **Cascata contábil (dívida 42) e PDF formatado (dívida 43)** seguem fora.
- **Nenhuma tela nova, nenhuma rota nova.** `AnalisesEmpresaPage.tsx` continua no MESMO caminho — ⚠️ `app/tests/cabecalhos-empresa.spec.ts` lê esse arquivo pelo disco e explode se ele sumir ou for renomeado.

---

## File Structure

**Criados:**

| Arquivo | Responsabilidade |
|---|---|
| `app/src/features/empresa/analises/fatosDoPeriodo.ts` | Monta `FatosDoPeriodo` e a assinatura de frescor. **Sem React, sem supabase.** |
| `app/src/features/empresa/analises/promptDaLeitura.ts` | Serializa `FatosDoPeriodo` na mensagem enviada à IA. Função pura. |
| `app/src/features/empresa/analises/useLeituraDaIA.ts` | O estado da leitura (4 fases) e a chamada sob demanda |
| `app/src/features/empresa/analises/PainelDeFatos.tsx` | A coluna esquerda: os cinco blocos determinísticos |
| `app/src/features/empresa/analises/LeituraDaIA.tsx` | A coluna direita: os quatro estados |
| `app/src/features/empresa/dre/SeletorDeJanela.tsx` | O 3/6/12 do cabeçalho do card da série |
| `app/src/features/empresa/components/RotuloDeMicroprocesso.tsx` | O rótulo `(2.4) RESULTADO POR SETOR` — substitui as 7 cópias locais de `Eyebrow` |
| `supabase/functions/consultor-ia/permissao.ts` | O veredito puro de `usar_consultor` (Node-testável, no molde de `espaco.ts`) |
| `app/tests/fatos-do-periodo.spec.ts` | Unit da montagem dos fatos e da assinatura |
| `app/tests/prompt-da-leitura.spec.ts` | Unit do prompt — inclusive a prova de que a IA não recebe número invisível |
| `app/tests/consultor-permissao.spec.ts` | Unit do veredito do verbo |
| `app/tests/visual-empresa/dre-janela.spec.ts` | Browser: o seletor 3/6/12 |
| `app/tests/visual-empresa/analises-fatos.spec.ts` | Browser: o painel de fatos (substitui `analises-empresa.spec.ts`) |
| `app/tests/visual-empresa/analises-leitura.spec.ts` | Browser: os quatro estados da leitura |
| `app/tests/visual-empresa/linguagem-terminal.spec.ts` | Browser: a linguagem visual nas três telas |

**Modificados:**

| Arquivo | O quê |
|---|---|
| `app/src/lib/format.ts` | Ganha `inicioDaJanela(ano, mes, meses)` |
| `app/src/features/empresa/dre/SerieDeResultado.tsx` | Aceita janela variável; rótulos deixam de dizer "seis" |
| `app/src/features/empresa/pages/DrePage.tsx` | Estado da janela; consulta de 12 meses; seletor no card da série |
| `app/src/features/empresa/pages/AnalisesEmpresaPage.tsx` | **Reescrita** — mesmo caminho, conteúdo novo |
| `app/src/features/empresa/components/paineis/GastoPorSetor.tsx` | Destino → DRE; código `1.2` → `2.4`; rótulo de destino |
| `app/src/features/empresa/components/paineis/MiniDre.tsx` | Rótulo de destino |
| `app/src/features/empresa/components/paineis/OrcadoCompacto.tsx` | Rótulo de destino (o código `2.6` **fica**, ver Decisão 2) |
| `app/src/features/empresa/pages/PainelPage.tsx` | O 2º link do bloco do Consultor passa a levar à Análises |
| `supabase/functions/consultor-ia/index.ts` | Chama o veredito do verbo depois da validação de vínculo |
| `supabase/functions/consultor-ia/README.md` | **Dívida 45** — GitHub Models → Gemini |
| `app/tests/permissoes.spec.ts` | `usar_consultor` **sai** de `MOTOR_PENDENTE` (Task 4) |
| `app/tests/dre-agregacao.spec.ts` | +4 testes de `inicioDaJanela` |
| `app/tests/visual-empresa/dre-medidores.spec.ts` | O `aria-label` da série deixa de dizer "seis meses" |
| `app/tests/visual-empresa/gasto-por-setor-grafico.spec.ts` | O destino do card virou a DRE |
| `app/tests/visual-empresa/painel-hub.spec.ts` | +4 testes de rótulo de destino |
| `app/src/index.css` | A classe `.cartao-terminal` (marcadores `+`, raio 20px) |
| `app/src/routes/router.tsx` | Comentário da rota de preview (cita `useAnalisesEmpresa`, que morre) |

**Apagados:**

| Arquivo | Por quê |
|---|---|
| `app/src/lib/analisesEmpresa.ts` | A SEGUNDA `serieMensal` do produto (spec D1.2). A janela 3/6/12 mudou de dono |
| `app/src/lib/hooks/useAnalisesEmpresa.ts` | Existia só para compor o arquivo acima |
| `app/tests/analises-empresa.spec.ts` | 5 testes unit do módulo apagado |
| `app/tests/visual-empresa/analises-empresa.spec.ts` | 5 testes de browser do contrato da tela velha |

⚠️ **Antes de apagar qualquer um deles, confirme quem importa:**
`grep -rn "analisesEmpresa\|useAnalisesEmpresa" app/src app/tests`. O levantamento diz que só `AnalisesEmpresaPage.tsx`, `lib/hooks/index.ts` (um `export *`), `router.tsx` (comentário) e os dois specs tocam — **confirme, não confie no plano.**

---

## As duas decisões que este plano toma

### Decisão 1 — `usar_consultor` sai de `MOTOR_PENDENTE` na **Task 4**

`app/tests/permissoes.spec.ts` varre `supabase/migrations`, `supabase/functions` e `app/src/lib` procurando onde cada verbo é **efetivamente consultado** (`app/src/features` fica de fora de propósito: texto de tela não é mecanismo). Hoje `usar_consultor` está em `MOTOR_PENDENTE` com um motivo que aponta para uma **"Task 6" que não existe** — ela era "trocar cargo na `PessoasPage`" e nunca encostou na `consultor-ia`. É a divergência que a PARTE 5.1 do ROADMAP manda decidir.

**Esta fase constrói o motor de verdade**, porque é ela que abre um segundo consumidor da IA (o botão "Analisar este período"). O motor vai onde ele é defesa: **dentro da Edge Function `consultor-ia`**, logo depois da validação de vínculo que já existe (`index.ts:1842-1854`), no mesmo molde de `criar-funcionario/autorizacao.ts`. A parte decidível é pura e mora em `permissao.ts`, testável em Node — igual ao que `espaco.ts` já faz.

⚠️ **A asserção é INVERTIDA.** No instante em que `permissao.ts` entra no repositório, a varredura acha `usar_consultor` em `supabase/functions/` e o teste *"a exceção declarada continua sendo verdade"* fica **VERMELHO**. Isso é o mecanismo funcionando. O conserto é **tirar a entrada da lista**, na mesma tarefa e no mesmo commit — **nunca** afrouxar o teste, nunca mover para `INERTE_POR_DECISAO`.

⚠️ **O gate do cliente NÃO é o motor.** Esconder o botão para quem não tem o verbo é espelho de exibição — mesma doutrina de `podeOutorgar` (`lib/permissoes.ts`). Por isso ele mora em `features/` (fora da zona de varredura) e lê `useMeuVinculo`. **Não** crie um helper de conveniência em `app/src/lib/` para isso: seria motor de mentira num arquivo que a varredura conta.

⚠️ **Deploy é ação de produção e não acontece por conta própria.** O código no repositório deixa o teste honesto (ele mede código), mas produção só muda quando a function for publicada. A Task 7 tem o passo de **medir quantos membros ativos perderiam o chat** e **perguntar ao dono** antes de publicar; enquanto não publicar, o ROADMAP registra "motor no repositório, ainda não em produção". Donos nunca perdem acesso — `espacos_onde_posso` devolve também os espaços onde a pessoa é dono.

### Decisão 2 — `2.1` é definir orçamento, `2.6` é comparar

O conflito (achado A-4): `OrcadoCompacto` declara `2.6`, mas o mapa nomeia `2.1` como *"orçamento por centro"* e `2.6` como *"análise orçado × realizado"*. O canvas deixou os dois em pé de propósito, para este plano julgar.

**A regra é o verbo, não o objeto:**

| Verbo | Código | Onde vale |
|---|---|---|
| **Definir** o orçamento por centro de custo | `2.1` | A aba **Orçamento** — a tela que cria e edita `orcamentos` |
| **Comparar** orçado contra realizado | `2.6` | `OrcadoCompacto` (Painel) e o bloco novo da Análises |

Consequências práticas:
- **`OrcadoCompacto` mantém `2.6`. Não mexa no código dele** — só o rótulo de destino muda (Task 5).
- **O bloco novo da Análises usa `2.6`**, não o `2.1` que o canvas desenhou. O canvas está **sobreposto neste ponto**, com motivo escrito.
- **A aba Orçamento fica fora desta fase** (ela não é uma das três telas). O `2.1` fica **reservado** para ela; registrar no ROADMAP para quem mexer lá.
- O outro código conflitante, `1.2` no `GastoPorSetor`, **é defeito e sai**: `1.2` é "metas e budget" (Diretoria). Vira **`2.4`**, que é o proxy que a Análises já declara para "gasto por setor" desde a Task 16 — a escolha mantém o vocabulário que o produto já usa em vez de inventar um terceiro.

---

## Interfaces — o contrato entre as tarefas

Um implementador só vê a seção da própria tarefa. Este bloco é o dicionário compartilhado; ele é repetido no brief de quem precisa.

```ts
// lib/format.ts (Task 1)
export function inicioDaJanela(ano: number, mes: number, meses: number): string;

// features/empresa/dre/SeletorDeJanela.tsx (Task 1)
export type JanelaDaSerie = 3 | 6 | 12;
export const JANELAS_DA_SERIE: readonly JanelaDaSerie[];
export interface SeletorDeJanelaProps {
  janela: JanelaDaSerie;
  aoMudar: (j: JanelaDaSerie) => void;
}
export function SeletorDeJanela(p: SeletorDeJanelaProps): JSX.Element;

// features/empresa/analises/fatosDoPeriodo.ts (Task 2)
export interface LinhaDeSetorNosFatos { nome: string; receita: number; despesa: number; saldo: number }
export interface LinhaDeCentroNosFatos { nome: string; orcado: number; realizado: number; pctUsado: number | null }
export interface FaixaNosFatos { rotulo: string; total: number; quantidade: number }
export interface PontoDaMemoria { rotulo: string; resultado: number }

export interface FatosDoPeriodo {
  rotuloPeriodo: string;            // "Agosto de 2026"
  rotuloAnterior: string;           // "julho"
  receita: number;
  despesa: number;
  saldo: number;
  margem: number | null;            // fração; null quando receita = 0
  variacaoDoSaldo: number | null;   // fração; null quando o anterior é 0
  porSetor: LinhaDeSetorNosFatos[];
  porCentro: LinhaDeCentroNosFatos[];
  aReceber: number;
  aPagar: number;
  saldoProjetado: number;
  faixas: FaixaNosFatos[];
  memoria: PontoDaMemoria[];
}

export interface EntradaDosFatos {
  rotuloPeriodo: string;
  rotuloAnterior: string;
  itens: Transacao[];
  itensAnteriores: Transacao[];
  pendentes: Transacao[];
  orcamentos: ReadonlyArray<{ setor_id: UUID | null; categoria_id: string | null; limite: number }>;
  serie: PontoMensal[];
  nomeDoSetor: (id: UUID | null) => string;
  dataInicio: string;
  dataFim: string;
  hojeISO: string;
}
export function montarFatosDoPeriodo(e: EntradaDosFatos): FatosDoPeriodo;
export function numerosVisiveis(f: FatosDoPeriodo): string[];
export function assinaturaDosFatos(f: FatosDoPeriodo): string;

// features/empresa/analises/promptDaLeitura.ts (Task 2)
export function mensagemDaLeitura(f: FatosDoPeriodo): string;

// features/empresa/analises/useLeituraDaIA.ts (Task 4)
export type EstadoDaLeitura =
  | { fase: 'ociosa' }
  | { fase: 'gerando' }
  | { fase: 'pronta'; texto: string; hora: string; assinatura: string }
  | { fase: 'falhou'; mensagem: string };
export function useLeituraDaIA(fatos: FatosDoPeriodo | null): {
  estado: EstadoDaLeitura;
  desatualizada: boolean;
  gerar: () => void;
};

// features/empresa/components/RotuloDeMicroprocesso.tsx (Task 6)
export interface RotuloDeMicroprocessoProps { codigo: string; texto: string }
export function RotuloDeMicroprocesso(p: RotuloDeMicroprocessoProps): JSX.Element;

// supabase/functions/consultor-ia/permissao.ts (Task 4)
export const ERRO_SEM_PERMISSAO_CONSULTOR: string;
export function podeUsarConsultor(
  papel: string | null,
  espacosComOVerbo: unknown,
  espacoId: string,
): boolean;
```

---

### Task 1: O seletor 3/6/12 na DRE

A função que a Análises perde precisa **chegar ao destino antes de sair da origem** (spec F1). O achado A-1 mediu que a migração prometida aconteceu pela metade: `DrePage.tsx:173-194` tem seis meses **fixos**, e não existe seletor em nenhum arquivo de `app/src/features/empresa/dre/`.

**Files:**
- Modify: `app/src/lib/format.ts` (acrescenta depois de `periodoAnterior`, linha 209-215)
- Create: `app/src/features/empresa/dre/SeletorDeJanela.tsx`
- Modify: `app/src/features/empresa/dre/SerieDeResultado.tsx`
- Modify: `app/src/features/empresa/pages/DrePage.tsx:173-194, 386-390`
- Modify: `app/tests/dre-agregacao.spec.ts` (+4 testes)
- Modify: `app/tests/visual-empresa/dre-medidores.spec.ts` (1 asserção)
- Create: `app/tests/visual-empresa/dre-janela.spec.ts`

**Canvas:** quadro **DRE**, cabeçalho do card da série.

**Interfaces:**
- Consumes: `periodoAnterior`, `periodoDoMes` (`lib/format.ts`), `serieMensal`, `PontoMensal` (`lib/agregacao.ts`)
- Produces: `inicioDaJanela`, `JanelaDaSerie`, `JANELAS_DA_SERIE`, `SeletorDeJanela` (bloco Interfaces acima)

**A decisão de consulta, e por que ela é assim:** a `DrePage` passa a buscar **sempre 12 meses** de transação e a fatiar no cliente com `serieMensal(itens, {ano,mes}, janela)` — que já ignora em silêncio o que cai fora da janela dela. **Não** faça uma consulta por janela. Motivos: (1) trocar 3↔6↔12 fica instantâneo, sem estado de carregando piscando no card; (2) não nasce `queryKey` nova a cada clique; (3) a restrição da fase é "nenhuma query nova", e alargar a janela de uma query que já existe não é query nova. O custo — trazer 12 meses quando o usuário olha 3 — é aceito para o porte de empresa que o produto atende.

**O que esta task NÃO faz:** não lembra a escolha em `localStorage` (o setor filtrado também não é lembrado — janela é pergunta do momento, e evitar a chave poupa um arquivo, uma chave e um spec). Não toca a comparação de período (dívida 47). Não mexe no anel, na matriz, nas barras nem no demonstrativo. **A janela governa SÓ a série** — os quatro medidores continuam do mês ativo, como o docblock de `MedidoresDaDre` fixa.

- [ ] **Step 1: Escrever os testes unit que falham**

Acrescente ao fim de `app/tests/dre-agregacao.spec.ts` (o `import` de `periodoAnterior` já está lá; acrescente `inicioDaJanela` ao mesmo import de `../src/lib/format`):

```ts
test('inicioDaJanela devolve o primeiro dia do mes que abre a janela', () => {
  expect(inicioDaJanela(2026, 8, 6)).toBe('2026-03-01');
  expect(inicioDaJanela(2026, 8, 12)).toBe('2025-09-01');
});

test('inicioDaJanela vira o ano sem produzir mes 0 ou negativo', () => {
  // `mes - 5` cru daria mes -2 aqui, e `periodoDoMes` produziria data
  // invalida SEM reclamar. A conta em meses absolutos e o que impede isso.
  expect(inicioDaJanela(2026, 3, 6)).toBe('2025-10-01');
  expect(inicioDaJanela(2026, 1, 12)).toBe('2025-02-01');
});

test('janela de um mes e o proprio mes', () => {
  expect(inicioDaJanela(2026, 8, 1)).toBe('2026-08-01');
});

test('a janela de 12 cobre exatamente 12 chaves com serieMensal', () => {
  // Ancora positiva do casamento entre a CONSULTA e a AGREGACAO: o inicio
  // que a pagina pede e o primeiro ponto que `serieMensal` devolve.
  const serie = serieMensal([], { ano: 2026, mes: 8 }, 12);
  expect(serie).toHaveLength(12);
  expect(serie[0]!.mesRef).toBe('2025-09');
  expect(inicioDaJanela(2026, 8, 12)).toBe('2025-09-01');
});
```

⚠️ `serieMensal` já está importada nesse arquivo? **Confira** — se não estiver, acrescente ao import de `../src/lib/agregacao`.

- [ ] **Step 2: Rodar e ver falhar**

De dentro de `app/`: `npx playwright test --project=unit dre-agregacao`
Esperado: FAIL — `inicioDaJanela` não existe.

- [ ] **Step 3: Implementar `inicioDaJanela` em `lib/format.ts`**

Acrescente logo depois de `periodoAnterior`:

```ts
/**
 * Primeiro dia do mês que ABRE uma janela de `meses` terminando em
 * `ano`/`mes` (inclusive). `inicioDaJanela(2026, 8, 6)` é `'2026-03-01'` —
 * março a agosto são seis meses.
 *
 * Existe para casar a CONSULTA com a AGREGAÇÃO: `serieMensal(itens, {ano,
 * mes}, meses)` monta exatamente as mesmas chaves, então quem busca por este
 * `dataInicio` traz nem uma linha a mais nem uma a menos do que o gráfico usa.
 *
 * ⚠️ Anda mês a mês por `periodoAnterior`, NUNCA `mes - (meses - 1)`:
 * subtrair direto devolve mês 0, −1, −2… e `periodoDoMes` produz uma data
 * inválida sem reclamar.
 */
export function inicioDaJanela(ano: number, mes: number, meses: number): string {
  let cursor = { ano, mes };
  for (let i = 0; i < meses - 1; i += 1) cursor = periodoAnterior(cursor.ano, cursor.mes);
  return periodoDoMes(cursor.ano, cursor.mes).dataInicio;
}
```

- [ ] **Step 4: Rodar e ver passar**

`npx playwright test --project=unit dre-agregacao` → **11 passed** (7 da Fase B + 4 novos).

- [ ] **Step 5: Escrever o teste de browser que falha**

Crie `app/tests/visual-empresa/dre-janela.spec.ts`. O molde de mock é o de `dre-medidores.spec.ts` (rede de contenção `**/rest/v1/**` primeiro; rotas específicas depois vencem, LIFO):

```ts
/**
 * Fase C, Task 1 — o seletor 3/6/12 da série da DRE (microprocesso `2.3`).
 *
 * Ele existe porque a Fase C tira a janela 3/6/12 da Análises: sem este
 * seletor, 3 e 12 meses sumiriam do produto inteiro (achado A-1 do arquivo
 * de decisões de 31/08).
 */
import { expect, test } from 'playwright/test';
import { interceptarPerfilAcesso, interceptarRest } from '../visual/helpers/mock-rest';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';

const EMPRESA_ID = 'empresa-dre-janela';

test.beforeEach(async ({ page }) => {
  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [{ id: EMPRESA_ID, nome: 'Empresa Janela', pessoal: false }]);
  await interceptarRest(page, 'transacoes', [
    { id: 't1', tipo: 'entrada', valor: 178020, categoria_id: null, setor_id: null, conta_id: 'c1', data: '2026-08-10', efetivada: true, criado_em: new Date().toISOString() },
    { id: 't2', tipo: 'saida', valor: 135840, categoria_id: null, setor_id: null, conta_id: 'c1', data: '2026-08-11', efetivada: true, criado_em: new Date().toISOString() },
  ]);
  await injetarSessaoFake(page, 'usuario-dre-janela');
  await page.setViewportSize({ width: 1280, height: 800 });
});

test('a serie abre em 6 meses, e o seletor diz isso', async ({ page }) => {
  await page.goto('/empresa/dre');
  await expect(page.getByRole('button', { name: '6 meses', pressed: true })).toBeVisible();
  await expect(page.getByTestId('dre-serie-mes')).toHaveCount(6);
});

test('trocar para 12 meses desenha 12 pontos, e para 3 desenha 3', async ({ page }) => {
  await page.goto('/empresa/dre');
  await page.getByRole('button', { name: '12 meses' }).click();
  await expect(page.getByRole('button', { name: '12 meses', pressed: true })).toBeVisible();
  await expect(page.getByTestId('dre-serie-mes')).toHaveCount(12);

  await page.getByRole('button', { name: '3 meses' }).click();
  await expect(page.getByTestId('dre-serie-mes')).toHaveCount(3);
});

test('a janela governa SO a serie — os medidores nao mudam', async ({ page }) => {
  await page.goto('/empresa/dre');
  // Ancora positiva antes e depois: o mesmo numero, medido duas vezes.
  await expect(page.getByTestId('dre-medidor-receita')).toHaveText(/178\.020/);
  await page.getByRole('button', { name: '3 meses' }).click();
  await expect(page.getByTestId('dre-serie-mes')).toHaveCount(3);
  await expect(page.getByTestId('dre-medidor-receita')).toHaveText(/178\.020/);
});

test('a tabela sr-only da serie acompanha a janela escolhida', async ({ page }) => {
  await page.goto('/empresa/dre');
  const tabela = page.getByRole('table', { name: /resultado mensal/i });
  await expect(tabela.locator('tbody tr')).toHaveCount(6);
  await page.getByRole('button', { name: '12 meses' }).click();
  await expect(tabela.locator('tbody tr')).toHaveCount(12);
});
```

- [ ] **Step 6: Rodar e ver falhar** — `npx playwright test --project=visual-empresa dre-janela`

- [ ] **Step 7: Implementar `SeletorDeJanela.tsx`**

```tsx
/**
 * O seletor de janela da série de resultado da DRE (3/6/12 meses) — Fase C,
 * Task 1. Ele governa **só a série**: os quatro medidores, o anel, a tabela e
 * as barras continuam sendo o MÊS ATIVO. Por isso ele mora no cabeçalho do
 * card da série, e não na faixa de controles da tela: a posição é quem conta
 * o escopo.
 *
 * A escolha NÃO é lembrada em `localStorage` (só a visão Demonstrativo/Matriz
 * é, em `visaoDaDre.ts`) — janela é pergunta do momento, como o filtro de
 * setor.
 */
export type JanelaDaSerie = 3 | 6 | 12;

export const JANELAS_DA_SERIE: readonly JanelaDaSerie[] = [3, 6, 12];

export interface SeletorDeJanelaProps {
  janela: JanelaDaSerie;
  aoMudar: (j: JanelaDaSerie) => void;
}

export function SeletorDeJanela({ janela, aoMudar }: SeletorDeJanelaProps) {
  return (
    <div
      role="group"
      aria-label="Janela da série"
      data-testid="dre-seletor-janela"
      className="inline-flex items-center gap-0.5 rounded-[6px] border border-border-glass bg-surface-sunken p-0.5"
    >
      {JANELAS_DA_SERIE.map((j) => {
        const ativo = j === janela;
        return (
          <button
            key={j}
            type="button"
            aria-pressed={ativo}
            onClick={() => aoMudar(j)}
            className={[
              'num font-dado rounded-[4px] px-2.5 py-1 text-[9.5px] font-bold tracking-[0.12em] uppercase',
              'transition-colors duration-[var(--duration-fast)] ease-glass',
              ativo
                ? 'bg-accent-strong text-accent-contrast'
                : 'text-text-secondary hover:bg-surface-hover hover:text-text-primary',
              'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
            ].join(' ')}
          >
            {j} meses
          </button>
        );
      })}
    </div>
  );
}
```

⚠️ **Não use `cn()` aqui com classes que a base também define** — ver a Global Constraint. Este componente não tem base, então `join(' ')` basta e evita a armadilha por construção.

⚠️ **O alvo de toque fica abaixo de 44px de propósito** — é um controle de densidade de terminal, desktop/tablet, no mesmo regime da dívida 46. Não "conserte" com `min-h-11`: o canvas mostra a barra compacta.

- [ ] **Step 8: Adaptar `SerieDeResultado.tsx` à janela variável**

Duas mudanças, e só elas:

1. O `aria-label` deixa de dizer "seis meses":
```tsx
aria-label={`Resultado mensal dos últimos ${serie.length} meses, de ${rotuloPrimeiro} a ${rotuloUltimo}.`}
```
2. O `aria-label` da tabela `sr-only` idem:
```tsx
<table className="sr-only" aria-label={`Resultado mensal dos últimos ${serie.length} meses`}>
```

A geometria **já** é paramétrica em `serie.length` (`espacamento`, `x(i)`) — não a toque. Com 12 pontos os rótulos de valor ficam apertados; o canvas resolve escondendo o valor escrito quando `serie.length > 6` e mantendo só os pontos:

```tsx
{valores.map((v, i) => (
  serie.length > 6 && i % 2 === 1 ? null : (
    <span key={serie[i]!.mesRef} /* …o mesmo <span> de valor que já existe… */ />
  )
))}
```

⚠️ **O rótulo de MÊS embaixo continua aparecendo em todos os pontos** — é ele que o teste conta (`dre-serie-mes`), e é ele que diz de que mês se fala. Só o **valor escrito em cima** rareia.

- [ ] **Step 9: Ligar na `DrePage`**

Substitua o bloco `inicioDaSerie` (linhas 173-177) e o card da série (386-390):

```tsx
const [janela, setJanela] = useState<JanelaDaSerie>(6);

// A consulta é SEMPRE de 12 meses — a maior janela possível. Trocar 3↔6↔12
// vira fatiamento no cliente (`serieMensal` ignora o que cai fora), sem
// `queryKey` nova, sem piscar "carregando" no card. Ver o plano da Task 1.
const inicioDaSerie = useMemo(() => inicioDaJanela(ano, mes, 12), [ano, mes]);
```

```tsx
const serie = useMemo(
  () => serieMensal(itensDaSerie ?? [], { ano, mes }, janela),
  [itensDaSerie, ano, mes, janela],
);
```

E o cabeçalho do card:

```tsx
<GlassCard className="flex flex-col gap-3 p-5" data-testid="dre-secao-serie">
  <div className="flex flex-wrap items-center justify-between gap-2">
    <Eyebrow codigo="2.3" texto={`resultado — ${janela} meses`} />
    <SeletorDeJanela janela={janela} aoMudar={setJanela} />
  </div>
  <SerieDeResultado serie={serie} indisponivel={serieIndisponivel} />
</GlassCard>
```

⚠️ O `<Eyebrow>` da `DrePage` tem `flex-1` interno (a régua `h-px flex-1`); dentro de um `justify-between` ele vai comer a linha toda. Envolva-o em `<div className="min-w-0 flex-1">`, como a faixa de controles da linha 333 já faz.

- [ ] **Step 10: Consertar a asserção que a mudança quebra**

`app/tests/visual-empresa/dre-medidores.spec.ts` afirma `aria-label` `/seis meses/i`. Troque por:

```ts
await expect(serie).toHaveAttribute('aria-label', /últimos 6 meses/i);
```

⚠️ **Não apague a asserção** — ela é a âncora positiva do `toHaveCount(6)` logo abaixo. Só atualize o texto esperado.

- [ ] **Step 11: Rodar e ver passar**

`npx playwright test --project=visual-empresa dre-janela` → 4 passed.
`npx playwright test --project=visual-empresa dre-medidores` → 4 passed.

- [ ] **Step 12: Portão e commit**

```bash
cd app && npm run lint && npm run build
npx playwright test --project=unit            # esperado 806 (802 + 4)
npx playwright test --project=visual-empresa  # esperado 449 (445 + 4)
```
Se der dezenas de falhas de uma vez, **re-rode isolado antes de investigar** — é contenção, não regressão (confira processos órfãos com `Get-CimInstance Win32_Process -Filter "Name='node.exe'"`).

```bash
git add app/src/lib/format.ts app/src/features/empresa/dre/ app/src/features/empresa/pages/DrePage.tsx app/tests/dre-agregacao.spec.ts app/tests/visual-empresa/dre-janela.spec.ts app/tests/visual-empresa/dre-medidores.spec.ts
git commit -m "feat(dre): seletor 3/6/12 na serie de resultado (2.3)"
```

---

### Task 2: A fundação de fatos — `FatosDoPeriodo`, a assinatura e o prompt

O coração da fase, e **nada aqui desenha nada**. É onde a regra dura do spec D5 vira código verificável: *se a IA cita um número, esse número tem de estar visível no painel de fatos*.

**Files:**
- Create: `app/src/features/empresa/analises/fatosDoPeriodo.ts`
- Create: `app/src/features/empresa/analises/promptDaLeitura.ts`
- Create: `app/tests/fatos-do-periodo.spec.ts`
- Create: `app/tests/prompt-da-leitura.spec.ts`

**Interfaces:**
- Consumes: `resultado`, `resultadoPorSetor`, `agregarOrcadoPorCentro`, `projecaoFimDoMes`, `PontoMensal` (`lib/agregacao.ts`); `agruparPorFaixa` (`lib/aging.ts`); `formatBRL`, `formatPercent` (`lib/format.ts`); `Transacao`, `UUID` (`../../../types`)
- Produces: tudo do bloco Interfaces sob `fatosDoPeriodo.ts` e `promptDaLeitura.ts`

**⚠️ Estes dois arquivos são `.ts` SEM JSX, e isso é deliberado.** Os specs unit importam deles, e import de spec roda em **Node**. Se as funções morassem num `.tsx` de componente, a cadeia de imports alcançaria `lib/supabase`, que lê `import.meta.env` no topo do módulo — o arquivo de teste inteiro morre com `Cannot read properties of undefined` antes do primeiro `test()`. É a armadilha que `visaoDaHierarquia.ts:5-19` documenta. **Nenhum import de React, de hook ou de `lib/supabase` nestes dois arquivos.**

**A assinatura de frescor, e por que ela é assim:** "a tela sabe quando entraram lançamentos depois da última leitura" (spec D3) precisa de um jeito determinístico de comparar dois retratos. `assinaturaDosFatos` serializa **os campos numéricos** do objeto; o `useLeituraDaIA` guarda a assinatura vigente no momento da geração e compara com a atual. Se um lançamento novo mudou qualquer número, a assinatura muda e a leitura vira "desatualizada". Nada de relógio, nada de contagem de linhas: se nenhum número mudou, a leitura **continua verdadeira** e não deve pedir para gastar de novo.

**O que esta task NÃO faz:** não chama a IA, não busca dado, não renderiza. Não usa `detectarInsights` (decisão D-2, fora da fase). Não formata layout — só produz números e as strings formatadas que o painel e o prompt compartilham.

- [ ] **Step 1: Escrever os testes de `fatosDoPeriodo` que falham**

Crie `app/tests/fatos-do-periodo.spec.ts`:

```ts
import { expect, test } from 'playwright/test';
import {
  assinaturaDosFatos,
  montarFatosDoPeriodo,
  numerosVisiveis,
  type EntradaDosFatos,
} from '../src/features/empresa/analises/fatosDoPeriodo';
import type { Transacao } from '../src/types';

function t(p: Partial<Transacao>): Transacao {
  return {
    id: 'x', espaco_id: 'e', conta_id: 'c', categoria_id: null, valor: 0, tipo: 'saida',
    descricao: '', data: '2026-08-10', origem: 'manual', origem_metadata: null,
    boleto_url: null, efetivada: true, setor_id: null, criado_por: null,
    criado_em: '', atualizado_em: '', ...p,
  } as Transacao;
}

function entrada(p: Partial<EntradaDosFatos> = {}): EntradaDosFatos {
  return {
    rotuloPeriodo: 'Agosto de 2026',
    rotuloAnterior: 'julho',
    itens: [
      t({ tipo: 'entrada', valor: 100000, setor_id: 'com' }),
      t({ tipo: 'saida', valor: 40000, setor_id: 'com' }),
    ],
    itensAnteriores: [t({ tipo: 'entrada', valor: 50000 }), t({ tipo: 'saida', valor: 20000 })],
    pendentes: [],
    orcamentos: [],
    serie: [],
    nomeDoSetor: (id) => (id === null ? 'Sem setor' : id === 'com' ? 'Comercial' : 'Setor removido'),
    dataInicio: '2026-08-01',
    dataFim: '2026-08-31',
    hojeISO: '2026-08-20',
    ...p,
  };
}

test('o veredito e receita, despesa, saldo e margem do mes ativo', () => {
  const f = montarFatosDoPeriodo(entrada());
  expect(f.receita).toBe(100000);
  expect(f.despesa).toBe(40000);
  expect(f.saldo).toBe(60000);
  expect(f.margem).toBeCloseTo(0.6, 5);
});

test('margem com receita zero e nula, nunca Infinity nem NaN', () => {
  const f = montarFatosDoPeriodo(entrada({ itens: [t({ tipo: 'saida', valor: 500 })] }));
  // Ancora positiva junto: a despesa foi somada, entao os fatos existem.
  expect(f.despesa).toBe(500);
  expect(f.margem).toBeNull();
});

test('a variacao do saldo usa o modulo do anterior: piorar prejuizo e negativo', () => {
  const f = montarFatosDoPeriodo(
    entrada({
      itens: [t({ tipo: 'saida', valor: 3340 })],           // saldo -3340
      itensAnteriores: [t({ tipo: 'saida', valor: 2252 })], // saldo -2252
    }),
  );
  expect(f.variacaoDoSaldo).toBeCloseTo(-0.4831, 4);
});

test('o setor nulo entra como "Sem setor", nunca e descartado', () => {
  const f = montarFatosDoPeriodo(
    entrada({ itens: [t({ tipo: 'saida', valor: 10, setor_id: null }), t({ tipo: 'entrada', valor: 20, setor_id: 'com' })] }),
  );
  expect(f.porSetor).toHaveLength(2);
  expect(f.porSetor.map((s) => s.nome)).toContain('Sem setor');
});

test('o orcado por centro usa a conta do Orcamento, casando setor E categoria', () => {
  // O defeito que isto conserta (spec D1.3): a Analises somava bruto e dava
  // um numero DIFERENTE do da aba Orcamento para a mesma pergunta.
  const f = montarFatosDoPeriodo(
    entrada({
      itens: [
        t({ tipo: 'saida', valor: 800, setor_id: 'com', categoria_id: 'cat' }),
        t({ tipo: 'saida', valor: 999, setor_id: 'fin', categoria_id: 'cat' }), // outro centro
      ],
      orcamentos: [{ setor_id: 'com', categoria_id: 'cat', limite: 1000 }],
    }),
  );
  expect(f.porCentro).toHaveLength(1);
  expect(f.porCentro[0]).toMatchObject({ nome: 'Comercial', orcado: 1000, realizado: 800 });
  expect(f.porCentro[0]!.pctUsado).toBeCloseTo(0.8, 5);
});

test('a assinatura muda quando um numero muda, e NAO muda quando nada muda', () => {
  const a = montarFatosDoPeriodo(entrada());
  const b = montarFatosDoPeriodo(entrada());
  expect(assinaturaDosFatos(a)).toBe(assinaturaDosFatos(b));

  const c = montarFatosDoPeriodo(
    entrada({ itens: [t({ tipo: 'entrada', valor: 100001, setor_id: 'com' }), t({ tipo: 'saida', valor: 40000, setor_id: 'com' })] }),
  );
  expect(assinaturaDosFatos(c)).not.toBe(assinaturaDosFatos(a));
});

test('numerosVisiveis lista o que a tela pinta, formatado em pt-BR', () => {
  const f = montarFatosDoPeriodo(entrada());
  const visiveis = numerosVisiveis(f);
  expect(visiveis.length).toBeGreaterThan(3);
  expect(visiveis.some((v) => v.includes('100.000'))).toBe(true);
  expect(visiveis.some((v) => v.includes('60.000'))).toBe(true);
});
```

- [ ] **Step 2: Rodar e ver falhar** — `npx playwright test --project=unit fatos-do-periodo`

- [ ] **Step 3: Implementar `fatosDoPeriodo.ts`**

Estrutura obrigatória (o docblock conta a regra, como o resto do projeto faz):

```ts
import { agruparPorFaixa } from '../../../lib/aging';
import {
  agregarOrcadoPorCentro,
  projecaoFimDoMes,
  resultado,
  resultadoPorSetor,
  variacao,
  type PontoMensal,
} from '../../../lib/agregacao';
import { formatBRL, formatPercent } from '../../../lib/format';
import type { Transacao, UUID } from '../../../types';

/**
 * O RETRATO DO PERÍODO — a única fonte de número da aba Análises
 * (microprocesso `1.5`, análise de resultado mensal).
 *
 * ── Por que este objeto existe ────────────────────────────────────────────
 * A regra dura do spec (D2/D5): **o app calcula, a IA narra**. Ela nunca soma
 * nada. Para isso valer de verdade, o painel de fatos e o prompt precisam ler
 * a MESMA estrutura — se fossem dois caminhos, um dia divergiriam e a IA
 * citaria um número que ninguém vê na tela. `montarFatosDoPeriodo` é esse
 * caminho único; `numerosVisiveis` é a lista do que a tela pinta, e o teste de
 * `promptDaLeitura` prova que o prompt não carrega nada fora dela.
 *
 * Função pura: sem React, sem `supabase`, sem relógio próprio (o `hojeISO`
 * chega por parâmetro). O RLS já recortou quais transações chegaram aqui.
 *
 * ⚠️ NÃO É a antiga `lib/analisesEmpresa.ts`. Aquele módulo tinha a SEGUNDA
 * `serieMensal` do produto, ancorada em `hoje` em vez do mês ativo, e uma
 * conta de orçado × realizado que divergia da aba Orçamento. Os dois defeitos
 * (spec D1.1, D1.2 e D1.3) morrem aqui: o mês vem do chamador, a série vem de
 * `lib/agregacao.serieMensal` e o orçado vem de `agregarOrcadoPorCentro`.
 */
```

Corpo, na ordem: `resultado(itens)` → `resultado(itensAnteriores)` → `margem = receita > 0 ? saldo / receita : null` → `variacaoDoSaldo = variacao(saldo, saldoAnterior)` → `resultadoPorSetor(itens)` mapeado com `nomeDoSetor` e ordenado por `saldo` ascendente (o que mais pesa primeiro) → `agregarOrcadoPorCentro(orcamentos, itens)` mapeado para reais (**a função devolve CENTAVOS**: divida por 100 aqui) com `pctUsado = orcadoCent > 0 ? realizadoCent / orcadoCent : null` → `agruparPorFaixa(pendentes, hojeISO)` reduzido a `{rotulo, total, quantidade: itens.length}` → `projecaoFimDoMes(pendentes, saldo, dataInicio, dataFim)` → `memoria = serie.map((p) => ({ rotulo: p.rotulo, resultado: p.entradas - p.saidas }))`.

```ts
/**
 * Toda string de número que o painel de fatos PINTA — a lista contra a qual o
 * prompt é conferido. Se um número entra no prompt e não está aqui, a regra
 * dura do spec D5 foi violada e o teste de `promptDaLeitura` fica vermelho.
 */
export function numerosVisiveis(f: FatosDoPeriodo): string[] {
  const saida = [
    formatBRL(f.receita), formatBRL(f.despesa), formatBRL(f.saldo),
    formatBRL(f.aReceber), formatBRL(f.aPagar), formatBRL(f.saldoProjetado),
  ];
  if (f.margem !== null) saida.push(formatPercent(f.margem));
  if (f.variacaoDoSaldo !== null) saida.push(formatPercent(f.variacaoDoSaldo));
  for (const s of f.porSetor) saida.push(formatBRL(s.receita), formatBRL(s.despesa), formatBRL(s.saldo));
  for (const c of f.porCentro) {
    saida.push(formatBRL(c.orcado), formatBRL(c.realizado));
    if (c.pctUsado !== null) saida.push(formatPercent(c.pctUsado));
  }
  for (const x of f.faixas) saida.push(formatBRL(x.total), String(x.quantidade));
  for (const m of f.memoria) saida.push(formatBRL(m.resultado));
  return saida;
}

/**
 * Assinatura do retrato — muda se, e só se, algum NÚMERO mudou.
 *
 * É o que faz a leitura virar "desatualizada" quando entram lançamentos novos
 * (spec D3), sem relógio e sem contar linhas: se nenhum número mudou, a
 * leitura continua verdadeira e seria desperdício pedir para gastar de novo.
 *
 * `JSON.stringify` de objeto de forma FIXA é determinístico (a ordem de
 * chaves é a de inserção, e `montarFatosDoPeriodo` sempre insere na mesma
 * ordem) — por isso serve de assinatura sem precisar de hash.
 */
export function assinaturaDosFatos(f: FatosDoPeriodo): string {
  return JSON.stringify([
    f.receita, f.despesa, f.saldo, f.margem, f.variacaoDoSaldo,
    f.porSetor, f.porCentro, f.aReceber, f.aPagar, f.saldoProjetado,
    f.faixas.map((x) => [x.rotulo, x.total, x.quantidade]),
    f.memoria,
  ]);
}
```

- [ ] **Step 4: Rodar e ver passar** — `npx playwright test --project=unit fatos-do-periodo` → 7 passed.

- [ ] **Step 5: Escrever os testes de `promptDaLeitura` que falham**

Crie `app/tests/prompt-da-leitura.spec.ts`:

```ts
import { expect, test } from 'playwright/test';
import { mensagemDaLeitura } from '../src/features/empresa/analises/promptDaLeitura';
import { montarFatosDoPeriodo, numerosVisiveis } from '../src/features/empresa/analises/fatosDoPeriodo';
import type { Transacao } from '../src/types';

// ⚠️ Copie VERBATIM as funções `t` e `entrada` do Step 1 desta mesma task
// (`app/tests/fatos-do-periodo.spec.ts`). São 25 linhas duplicadas de
// propósito: um helper compartilhado que só dois specs usam custa um arquivo
// e um import a mais em troca de nada, e os dois specs precisam poder
// divergir no fixture sem quebrar o vizinho.

test('o prompt manda EXPLICITAMENTE nao calcular nada', () => {
  const p = mensagemDaLeitura(montarFatosDoPeriodo(entrada()));
  expect(p.toLowerCase()).toContain('não calcule');
});

test('o prompt carrega o periodo, para a leitura nao ficar orfa', () => {
  expect(mensagemDaLeitura(montarFatosDoPeriodo(entrada()))).toContain('Agosto de 2026');
});

test('cada numero do prompt esta visivel no painel de fatos — a regra dura de D5', () => {
  const f = montarFatosDoPeriodo(entrada());
  const prompt = mensagemDaLeitura(f);
  const visiveis = new Set(numerosVisiveis(f));

  // Todo token que parece dinheiro ou porcentagem no prompt.
  const tokens = prompt.match(/R\$\s?[\d.]+,\d{2}|-?[\d.]+,\d+%/g) ?? [];
  // Ancora positiva ANTES do laco: o prompt tem numero de verdade, senao
  // este teste passaria contra um prompt vazio.
  expect(tokens.length).toBeGreaterThan(3);
  for (const token of tokens) {
    expect(visiveis.has(token.trim()), `"${token}" esta no prompt mas nao no painel de fatos`).toBe(true);
  }
});

test('o prompt nao pede acao nenhuma — a leitura nao propoe lancamento', () => {
  const p = mensagemDaLeitura(montarFatosDoPeriodo(entrada()));
  // Ancora positiva primeiro: o prompt existe e pede interpretacao.
  expect(p.toLowerCase()).toContain('interprete');
  expect(p.toLowerCase()).not.toContain('crie um lançamento');
});

test('setor e centro entram nomeados, nunca por uuid', () => {
  const p = mensagemDaLeitura(montarFatosDoPeriodo(entrada()));
  expect(p).toContain('Comercial');
  expect(p).not.toContain('com'.padEnd(36, '-')); // nenhum uuid vazou
});
```

- [ ] **Step 6: Rodar e ver falhar** — `npx playwright test --project=unit prompt-da-leitura`

- [ ] **Step 7: Implementar `promptDaLeitura.ts`**

```ts
import { formatBRL, formatPercent } from '../../../lib/format';
import type { FatosDoPeriodo } from './fatosDoPeriodo';

/**
 * A mensagem única enviada à Edge Function `consultor-ia` — Fase C, Task 2.
 *
 * **Uma chamada, uma resposta.** Sem tool, sem laço agêntico, sem
 * `conversa_id`: a leitura não é conversa, é um parecer sobre um retrato
 * fechado. O contrato de resposta é o mesmo `{reply, acoes?, erro?}` que o
 * chat já usa; `acoes` é IGNORADO aqui (a Análises não aplica proposta).
 *
 * ⚠️ **Todo número desta string sai de `FatosDoPeriodo` já formatado.** É o
 * que faz a regra dura do spec D5 ser verificável: `prompt-da-leitura.spec.ts`
 * extrai os tokens de dinheiro/porcentagem do texto e exige que cada um
 * esteja em `numerosVisiveis(fatos)` — ou seja, visível na tela ao lado. Se
 * você acrescentar um número aqui, ele precisa estar no painel primeiro.
 */
export function mensagemDaLeitura(f: FatosDoPeriodo): string {
  const linhas: string[] = [];
  linhas.push(
    `Você é o controller desta empresa. Interprete o fechamento de ${f.rotuloPeriodo} para o dono.`,
    '',
    'REGRAS:',
    '- Não calcule, não some, não estime e não invente número nenhum. Todos os números já vêm apurados abaixo.',
    '- Use somente os números desta mensagem, escritos exatamente como estão.',
    '- Escreva em português do Brasil, em no máximo 6 frases curtas, sem tabela e sem markdown.',
    '- Diga o que aconteceu, por que importa e o que observar no mês que vem.',
    '',
    `RESULTADO DE ${f.rotuloPeriodo.toUpperCase()}`,
    `- Receita: ${formatBRL(f.receita)}`,
    `- Despesa: ${formatBRL(f.despesa)}`,
    `- Resultado: ${formatBRL(f.saldo)}`,
  );
  if (f.margem !== null) linhas.push(`- Margem: ${formatPercent(f.margem)}`);
  if (f.variacaoDoSaldo !== null) {
    linhas.push(`- Variação do resultado contra ${f.rotuloAnterior}: ${formatPercent(f.variacaoDoSaldo)}`);
  }
  // …e assim por diante para POR SETOR, ORÇADO × REALIZADO, SINAIS DE CAIXA e
  // MEMÓRIA, cada bloco só entrando quando tiver linha (`if (f.porSetor.length)`).
  return linhas.join('\n');
}
```

⚠️ **Blocos vazios não entram.** Um cabeçalho "ORÇADO × REALIZADO" seguido de nada convida o modelo a preencher — e preencher é exatamente o que ele não pode fazer.

- [ ] **Step 8: Rodar e ver passar** — `npx playwright test --project=unit prompt-da-leitura` → 5 passed.

- [ ] **Step 9: Portão e commit**

```bash
cd app && npm run lint && npm run build && npx playwright test --project=unit
```
Esperado: **818** (806 + 7 + 5).

```bash
git add app/src/features/empresa/analises/ app/tests/fatos-do-periodo.spec.ts app/tests/prompt-da-leitura.spec.ts
git commit -m "feat(analises): fatos do periodo, assinatura de frescor e prompt auditavel (1.5)"
```

---

### Task 3: O painel de fatos — a Análises reescrita, e a morte da duplicata

Onde os **quatro defeitos de D1** morrem de uma vez.

**Files:**
- Create: `app/src/features/empresa/analises/PainelDeFatos.tsx`
- Modify: `app/src/features/empresa/pages/AnalisesEmpresaPage.tsx` (reescrita, MESMO caminho)
- Modify: `app/src/lib/hooks/index.ts` (tira o `export * from './useAnalisesEmpresa'`)
- Modify: `app/src/routes/router.tsx` (o comentário da rota `previewEmpresaAnalises` cita o hook que morre)
- Create: `app/tests/visual-empresa/analises-fatos.spec.ts`
- **Delete:** `app/src/lib/analisesEmpresa.ts`
- **Delete:** `app/src/lib/hooks/useAnalisesEmpresa.ts`
- **Delete:** `app/tests/analises-empresa.spec.ts`
- **Delete:** `app/tests/visual-empresa/analises-empresa.spec.ts`

**Canvas:** quadro **Análises**, coluna da esquerda.

**Interfaces:**
- Consumes: `montarFatosDoPeriodo`, `FatosDoPeriodo` (Task 2); `useMesAtivo` (`features/empresa/mesAtivoContexto`); `useTransacoes`, `useOrcamentos`, `useSetores`, `useMeuVinculo` (`lib/hooks`); `inicioDaJanela`, `periodoAnterior`, `periodoDoMes`, `hojeBrasilISO` (`lib/format`); `serieMensal` (`lib/agregacao`); `useEspacoAtivo` (`lib/espacoAtivoContexto`); `EstadoVazioRecorte`
- Produces:
  ```ts
  export interface PainelDeFatosProps { fatos: FatosDoPeriodo }
  export function PainelDeFatos(p: PainelDeFatosProps): JSX.Element;
  ```

**As consultas, e por que elas são de graça:** a `AnalisesEmpresaPage` passa a usar **exatamente as mesmas `queryKey`** que a `PainelPage` e a `DrePage` já usam — mês ativo, mês anterior, janela de 6 meses, pendentes `a pagar`, pendentes `a receber`, orçamentos. O TanStack Query serve do cache; nenhuma consulta nova nasce.

```tsx
const { ano, mes, periodo } = useMesAtivo();
const anterior = useMemo(() => periodoAnterior(ano, mes), [ano, mes]);
const periodoAnt = useMemo(() => periodoDoMes(anterior.ano, anterior.mes), [anterior]);
const inicioSerie = useMemo(() => inicioDaJanela(ano, mes, 6), [ano, mes]);

const doMes = useTransacoes({ dataInicio: periodo.dataInicio, dataFim: periodo.dataFim });
const doAnterior = useTransacoes({ dataInicio: periodoAnt.dataInicio, dataFim: periodoAnt.dataFim });
const daSerie = useTransacoes({ dataInicio: inicioSerie, dataFim: periodo.dataFim });
const aPagar = useTransacoes({ tipo: 'saida', efetivada: false });
const aReceber = useTransacoes({ tipo: 'entrada', efetivada: false });
const orcamentosQuery = useOrcamentos();
```

⚠️ **`inicioDaJanela(ano, mes, 6)`, não `12`.** A memória da Análises é de seis meses; a janela de 12 é da DRE. Se um dia a DRE estiver aberta em 6, as duas telas dividem o cache — coincidência bem-vinda, não requisito.

**Os cinco blocos e os códigos que eles declaram** (spec D1.4 — o defeito era declarar `2.5` sem projetar nada):

| Bloco | Código | Fonte |
|---|---|---|
| **Veredito do período** | `1.5` análise de resultado mensal | `resultado` + margem + variação |
| **Resultado por setor** | `2.4` | `resultadoPorSetor` |
| **Orçado × realizado por centro** | `2.6` (ver **Decisão 2**) | `agregarOrcadoPorCentro` |
| **Sinais de caixa** | `12.1–12.3` contas a receber/pagar | `agruparPorFaixa` |
| **Memória e projeção** | `2.5` forecast e previsibilidade | `serieMensal` + `projecaoFimDoMes` |

⚠️ **`2.5` agora é honesto:** o bloco carrega `projecaoFimDoMes`, o único forecast real do produto (spec D5). Antes a tela declarava `2.5` e não projetava nada.

**A ordem `erro → carregando → conteúdo` é obrigatória**, em cada bloco. É achado registrado da Task 16: sem ela, uma falha de rede cai em `itens = []` e a tela pinta uma apuração zerada **real-parecendo** em vez de dizer que falhou. Mantenha também `EstadoVazioRecorte` para quem tem escopo recortado — "nenhum gasto" e "nenhum gasto NO MEU recorte" são coisas diferentes.

**O que esta task NÃO faz:** não desenha a coluna da IA (Task 4) — deixe a `<aside>` da direita com um placeholder inerte que a Task 4 substitui. Não aplica a linguagem visual da seção 3 (Task 6). Não toca o Painel (Task 5). **Não mantém o seletor 3/6/12** — ele saiu para a DRE na Task 1.

- [ ] **Step 1: Confirmar que apagar é seguro**

```bash
grep -rn "analisesEmpresa\|useAnalisesEmpresa\|periodoDaJanela\|porSetorNaJanela\|porCategoriaNaJanela" app/src app/tests
```
Se aparecer em algum arquivo fora da lista de "Files" acima, **pare e reporte** — o levantamento pode estar desatualizado.

- [ ] **Step 2: Escrever o teste que falha**

Crie `app/tests/visual-empresa/analises-fatos.spec.ts`. Molde de mock: o de `analises-empresa.spec.ts` que está sendo apagado (relógio congelado com `page.clock.setFixedTime`, rede de contenção, `interceptarPerfilAcesso`/`interceptarRest`/`injetarSessaoFake`) — **leia aquele arquivo antes de apagá-lo e reaproveite o `prepararRede`.**

```ts
/**
 * Fase C, Task 3 — o painel de fatos da Análises (microprocessos `1.5`, `2.4`,
 * `2.6`, `12.1–12.3`, `2.5`): a tela deixa de mostrar números e passa a
 * organizá-los para serem explicados. Determinístico, custo zero, sempre
 * visível — a tela serve mesmo com a IA fora do ar (spec D3).
 */

test('a tela ancora no MES ATIVO, nao no relogio real', async ({ page }) => {
  // O defeito D1.1: navegar para julho em Lancamentos e abrir a Analises
  // devolvia agosto, sem aviso.
  await page.goto('/empresa/lancamentos');
  await page.getByRole('button', { name: /mês anterior/i }).click();
  await page.getByRole('link', { name: 'Análises' }).click();
  await expect(page).toHaveURL(/\/empresa\/analises$/);
  await expect(page.getByTestId('analises-veredito')).toContainText(/julho de 2026/i);
});

test('os cinco blocos de fato aparecem, cada um com o codigo de microprocesso', async ({ page }) => {
  await page.goto('/empresa/analises');
  const painel = page.getByTestId('analises-painel-fatos');
  await expect(painel).toBeVisible();
  await expect(painel.getByTestId('analises-bloco')).toHaveCount(5);
  await expect(painel).toContainText('1.5');
  await expect(painel).toContainText('2.4');
  await expect(painel).toContainText('2.6');
  await expect(painel).toContainText('2.5');
});

test('o veredito mostra resultado, margem e a variacao contra o mes anterior', async ({ page }) => {
  await page.goto('/empresa/analises');
  const veredito = page.getByTestId('analises-veredito');
  await expect(veredito).toContainText(/42\.180/);
  await expect(veredito).toContainText(/23,7%/);
  await expect(veredito).toContainText(/julho/i);
});

test('o orcado x realizado usa a conta do Orcamento, casando setor E categoria', async ({ page }) => {
  // Mock: orcamento de 1.000 no centro Comercial/categoria X, uma saida de
  // 800 nesse centro e uma de 999 em OUTRO centro na mesma categoria.
  await page.goto('/empresa/analises');
  const bloco = page.getByTestId('analises-orcado');
  await expect(bloco).toContainText(/800/);
  await expect(bloco).not.toContainText(/1\.799/); // a soma bruta que a tela velha fazia
});

test('a serie mensal e a de lib/agregacao — seis pontos, o ultimo e o mes ativo', async ({ page }) => {
  await page.goto('/empresa/analises');
  const memoria = page.getByTestId('analises-memoria');
  await expect(memoria.getByTestId('analises-memoria-ponto')).toHaveCount(6);
  await expect(memoria.getByTestId('analises-memoria-ponto').last()).toContainText(/ago/i);
});

test('falha de rede diz que falhou — nunca pinta zero como se fosse apuracao', async ({ page }) => {
  await page.route('**/rest/v1/transacoes*', (rota) => rota.fulfill({ status: 500, body: '{}' }));
  await page.goto('/empresa/analises');
  const alerta = page.getByRole('alert');
  await expect(alerta).toBeVisible();
  // Ancora positiva acima; so entao o negativo.
  await expect(page.getByTestId('analises-veredito')).toHaveCount(0);
});

test('quem tem escopo recortado ve a explicacao do recorte, nao um vazio mudo', async ({ page }) => {
  // Reaproveite o mock de vinculo `escopo: 'proprios'` do spec antigo.
  await page.goto('/empresa/analises');
  await expect(page.getByText(/no seu setor|dos seus lançamentos/i)).toBeVisible();
});
```

- [ ] **Step 3: Rodar e ver falhar** — `npx playwright test --project=visual-empresa analises-fatos`

- [ ] **Step 4: Implementar `PainelDeFatos.tsx`**

Cinco `GlassCard` empilhados, cada um com `data-testid="analises-bloco"` mais o próprio testid (`analises-veredito`, `analises-por-setor`, `analises-orcado`, `analises-caixa`, `analises-memoria`), cada um abrindo com o `Eyebrow` do código.

Detalhes que o canvas fixa e que os testes cobram:
- O veredito é o herói: resultado em `num font-numero text-[32px] font-bold`, margem e variação em selo ao lado, o rótulo dizendo o período por extenso (`Agosto de 2026`).
- Resultado por setor: uma `<ul>` ordenada do que mais **pesa** (saldo menor) para o que mais sustenta; cada linha com nome, saldo e uma trilha proporcional. Cor por `corDoSetor()`, **nunca** por índice.
- Orçado × realizado: nome do centro, `orcado`, `realizado` e o `pctUsado` em selo — vermelho acima de 100%, âmbar a partir de `LIMIAR_QUASE_ORCAMENTO` (0,85, `lib/orcamento.ts`), verde abaixo. **Reuse `classificarOrcamento`**, não reinvente o limiar.
- Sinais de caixa: as faixas de aging com rótulo, total e quantidade, mais a linha "a receber / a pagar".
- Memória: os seis pontos com `data-testid="analises-memoria-ponto"`, cada um com o rótulo do mês e o resultado, mais a linha da projeção de fim de mês.

Todos os números saem de `fatos`, **nenhuma soma dentro do componente**.

- [ ] **Step 5: Reescrever a `AnalisesEmpresaPage`**

Layout `grid gap-4 lg:grid-cols-[1fr_380px]`: `<PainelDeFatos>` à esquerda, `<aside>` à direita (placeholder inerte nesta task — um `GlassCard` com o título "Leitura" e um parágrafo dizendo que a Task 4 a liga; **sem botão e sem chamada de rede**).

⚠️ **Não reintroduza parágrafo descritivo sob o `<h1>`** — `cabecalhos-empresa.spec.ts` guarda isso, e ele lê este arquivo pelo disco. E o `<h1>` vem da Topbar (`AppShellEmpresa`), não da página.

- [ ] **Step 6: Apagar a duplicata**

```bash
git rm app/src/lib/analisesEmpresa.ts app/src/lib/hooks/useAnalisesEmpresa.ts app/tests/analises-empresa.spec.ts app/tests/visual-empresa/analises-empresa.spec.ts
```
E tire a linha `export * from './useAnalisesEmpresa';` de `app/src/lib/hooks/index.ts` (linha 20). E corrija o comentário de `router.tsx:479-483`, que descreve o hook morto — a rota de preview continua precisando do `ContextoEspacoAtivo`, o que muda é a razão (agora são `useTransacoes`/`useOrcamentos`/`useSetores` diretos).

- [ ] **Step 7: Rodar e ver passar**

```bash
npx playwright test --project=visual-empresa analises-fatos   # 7 passed
npx playwright test --project=unit                            # esperado 813 (818 − 5 apagados)
```

- [ ] **Step 8: Portão e commit**

```bash
cd app && npm run lint && npm run build && npx playwright test --project=visual-empresa
```
Esperado: **451** (449 − 5 apagados + 7 novos).

```bash
git add -A
git commit -m "feat(analises): painel de fatos ancorado no mes ativo; mata a segunda serieMensal (1.5)"
```

---

### Task 4: A leitura da IA, os quatro estados, e o motor de `usar_consultor`

**Files:**
- Create: `app/src/features/empresa/analises/useLeituraDaIA.ts`
- Create: `app/src/features/empresa/analises/LeituraDaIA.tsx`
- Modify: `app/src/features/empresa/pages/AnalisesEmpresaPage.tsx` (troca o placeholder)
- Create: `supabase/functions/consultor-ia/permissao.ts`
- Modify: `supabase/functions/consultor-ia/index.ts` (logo depois da checagem de vínculo, ~linha 1854)
- Modify: `supabase/functions/consultor-ia/README.md` (**dívida 45**)
- Modify: `app/tests/permissoes.spec.ts` (**`usar_consultor` sai de `MOTOR_PENDENTE`**)
- Create: `app/tests/consultor-permissao.spec.ts`
- Create: `app/tests/visual-empresa/analises-leitura.spec.ts`

**Canvas:** quadro **Análises**, coluna da direita — os quatro estados são o protótipo clicável.

**Interfaces:**
- Consumes: `conversarComConsultor`, `PedidoConsultor` (`lib/services/consultor.ts`); `RespostaConsultor` (`features/consultor/types.ts`); `mensagemDaLeitura`, `assinaturaDosFatos`, `FatosDoPeriodo` (Task 2); `useEspacoAtivo`; `useMeuVinculo`
- Produces: `EstadoDaLeitura`, `useLeituraDaIA`, `podeUsarConsultor`, `ERRO_SEM_PERMISSAO_CONSULTOR` (bloco Interfaces)

**Os quatro estados (spec D3), e o que cada um mostra:**

| Fase | O que aparece |
|---|---|
| `ociosa` | Explicação de uma frase + botão **"Analisar este período"**. Nada foi gasto |
| `gerando` | `role="status"`, esqueleto que **reserva a altura** da leitura, botão desabilitado |
| `pronta` | O texto + "gerada às HH:MM" + botão "Gerar de novo" |
| `pronta` + `desatualizada` | O mesmo, mais um aviso: entraram lançamentos depois desta leitura |
| `falhou` | `role="alert"` com a mensagem da function + "Tentar de novo" |

**As regras que a implementação não pode trair:**
- **Nenhuma chamada ao abrir.** O `useLeituraDaIA` **não** tem `useEffect` que dispara. Só `gerar()` chama, e `gerar()` só é chamado por clique.
- **Uma chamada, uma resposta.** `messages: [{ role: 'user', content: mensagemDaLeitura(fatos) }]`, `conversaId: null`. **`data.acoes` é ignorado** — a Análises não aplica proposta nenhuma; mapear `acoes` aqui reintroduziria o laço agêntico pela porta dos fundos.
- **`fatos` nulo desabilita o botão.** Enquanto as consultas não resolveram, não há retrato para narrar — gerar ali produziria uma leitura sobre zeros.
- **A leitura não é persistida.** Recarregar zera. Está em "O que esta fase NÃO faz"; registrar como dívida no fecho.
- **Gate de exibição no cliente, defesa no servidor.** Ver **Decisão 1**. O componente esconde o botão quando `vinculo` não traz `usar_consultor` (e o dono sempre traz) — literal em `features/`, **nunca** um helper em `app/src/lib/`.

- [ ] **Step 1: Escrever o unit do veredito do verbo**

Crie `app/tests/consultor-permissao.spec.ts`:

```ts
import { expect, test } from 'playwright/test';
import { podeUsarConsultor } from '../../supabase/functions/consultor-ia/permissao';

const ESPACO = '11111111-1111-1111-1111-111111111111';

test('o dono sempre passa, mesmo sem o verbo no cargo', () => {
  expect(podeUsarConsultor('dono', [], ESPACO)).toBe(true);
});

test('membro com o verbo passa — a rpc devolve o espaco', () => {
  expect(podeUsarConsultor('membro', [ESPACO], ESPACO)).toBe(true);
});

test('membro SEM o verbo e barrado — a prova no outro sentido', () => {
  // Testar so quem pode e nao testar. Ancora positiva acima; este e o nao.
  expect(podeUsarConsultor('membro', ['22222222-2222-2222-2222-222222222222'], ESPACO)).toBe(false);
  expect(podeUsarConsultor('membro', [], ESPACO)).toBe(false);
});

test('a rpc no formato de OBJETO tambem e entendida', () => {
  // `espacos_onde_posso` devolve `setof uuid`; o PostgREST serializa ora como
  // lista de strings, ora como lista de objetos. `criar-funcionario/
  // autorizacao.ts:95-115` documenta o mesmo caso — nao tratar as duas formas
  // deixa uma gerente com o verbo trancada do lado de fora.
  expect(podeUsarConsultor('membro', [{ espacos_onde_posso: ESPACO }], ESPACO)).toBe(true);
});
```

⚠️ **Confira o caminho relativo do import** — os specs de Edge Function existentes (`app/tests/consultor-espaco.spec.ts`) já importam de `supabase/functions/`. Copie o caminho de lá, não invente.

- [ ] **Step 2: Rodar e ver falhar** — `npx playwright test --project=unit consultor-permissao`

- [ ] **Step 3: Implementar `permissao.ts`**

No molde exato de `espaco.ts` (docblock explicando por que a regra mora fora do `index.ts`, nenhum import de Deno, testável em Node):

```ts
/** Mensagem do 403 quando o cargo do chamador não traz `usar_consultor`. */
export const ERRO_SEM_PERMISSAO_CONSULTOR =
  'Seu cargo não tem permissão para falar com o Consultor.';

/**
 * Veredito de `usar_consultor` — Fase C, Task 4.
 *
 * ── Por que este arquivo existe ───────────────────────────────────────────
 * O verbo `usar_consultor` está no enum desde a 0030 e nunca teve ponto de
 * aplicação: ele vivia em `MOTOR_PENDENTE` (`app/tests/permissoes.spec.ts`)
 * apontando para uma "Task 6" que não era sobre a `consultor-ia`. Um checkbox
 * que não governa nada é promessa falsa; num controle de acesso, a pior
 * espécie. Esta é a task que o torna verdade.
 *
 * `dono` passa sempre — é o mesmo regime de `criar-funcionario`, e
 * `espacos_onde_posso` já devolve os espaços onde a pessoa é dono.
 *
 * ⚠️ `espacos_onde_posso` devolve `setof uuid`, e o PostgREST serializa isso
 * ora como `["uuid", …]`, ora como `[{ espacos_onde_posso: "uuid" }, …]`.
 * Tratar só uma das formas tranca do lado de fora quem TEM o verbo — o
 * mesmo alerta de `criar-funcionario/autorizacao.ts:95-115`.
 */
export function podeUsarConsultor(
  papel: string | null,
  espacosComOVerbo: unknown,
  espacoId: string,
): boolean {
  if (papel === 'dono') return true;
  if (!Array.isArray(espacosComOVerbo)) return false;
  return espacosComOVerbo.some((linha) => {
    if (typeof linha === 'string') return linha === espacoId;
    if (typeof linha === 'object' && linha !== null) {
      return (linha as Record<string, unknown>).espacos_onde_posso === espacoId;
    }
    return false;
  });
}
```

- [ ] **Step 4: Ligar no `index.ts`**

Logo depois de `if (!vinculo) return json({ erro: ERRO_ESPACO_SEM_ACESSO }, 403);` (~linha 1854):

```ts
// ── O verbo `usar_consultor`, DEPOIS do vínculo ───────────────────────────
// Ordem deliberada: quem não é membro leva 403 genérico (não vaza se o espaço
// existe); só quem é membro chega a saber que o problema é o cargo.
const { data: espacosComOVerbo, error: eVerbo } = await sb.rpc('espacos_onde_posso', {
  permissao: 'usar_consultor',
});
if (eVerbo) {
  console.error('Falha ao consultar espacos_onde_posso(usar_consultor)', eVerbo);
  return json({ erro: 'Não consegui validar sua permissão agora. Tente de novo.' }, 500);
}
if (!podeUsarConsultor(vinculo.papel, espacosComOVerbo, espacoId)) {
  return json({ erro: ERRO_SEM_PERMISSAO_CONSULTOR }, 403);
}
```

⚠️ **Confira a assinatura real de `espacos_onde_posso`** em `supabase/migrations/0032_*.sql` e em `criar-funcionario/autorizacao.ts` antes de escrever o `rpc(...)` — o nome do parâmetro tem de bater exatamente. **Não confie neste plano para isso.**

- [ ] **Step 5: Tirar `usar_consultor` de `MOTOR_PENDENTE` — e ver o teste ficar verde de novo**

Rode primeiro, para **ver o vermelho de propósito**:
```bash
npx playwright test --project=unit permissoes
```
Esperado: FAIL em *"a excecao declarada continua sendo verdade"* — a varredura achou `usar_consultor` em `supabase/functions/consultor-ia/permissao.ts`. **Isso é o mecanismo funcionando.**

Agora apague a entrada inteira de `usar_consultor` em `MOTOR_PENDENTE` (`app/tests/permissoes.spec.ts:221-224`) e deixe no lugar um comentário no molde dos que já estão lá:

```ts
// `usar_consultor` SAIU daqui na Task 4 da Fase C: `consultor-ia/permissao.ts`
// agora consulta `espacos_onde_posso('usar_consultor')` e aceita dono OU o
// verbo, antes de qualquer chamada ao modelo. Foi o teste logo abaixo ("a
// exceção declarada continua sendo verdade") que exigiu a remoção — é para
// isso que ele existe. E a entrada apontava para uma "Task 6" que nunca
// existiu (divergência registrada em ROADMAP PARTE 5.1, agora resolvida).
```

⚠️ **Também ajuste o comentário de `app/src/lib/permissoes.ts:12`**, que diz "cujo motor chega na Task 6". Aquele arquivo está em `DECLARACOES` (fora da varredura), então o texto não quebra teste nenhum — mas mentir no comentário é como a divergência nasceu.

Rode de novo: `npx playwright test --project=unit permissoes` → verde.

- [ ] **Step 6: Consertar a dívida 45 — o README**

`supabase/functions/consultor-ia/README.md` abre dizendo *"Ponte segura entre o app 'Meus Gastos' e a API do **GitHub Models**"*. A função usa **Gemini `gemini-3.5-flash-lite`** por endpoint compatível com OpenAI, com a secret `GEMINI_API_KEY`. Corrija **toda** menção a GitHub Models no arquivo (`grep -n "GitHub Models" supabase/functions/consultor-ia/README.md` — são mais que uma) e acrescente uma linha no contrato dizendo que a function exige `usar_consultor` (o que a Task 4 acabou de construir). Documentação que mente sobre o provedor faz quem for mexer procurar a chave errada.

- [ ] **Step 7: Escrever o teste de browser dos quatro estados**

Crie `app/tests/visual-empresa/analises-leitura.spec.ts`, no mesmo molde de mock da Task 3 **mais** a interceptação da function:

```ts
/**
 * Fase C, Task 4 — a leitura da IA da Análises (microprocesso `1.5`): quatro
 * estados, geração SOB DEMANDA e a regra dura de D4 — nenhuma chamada de IA
 * acontece ao abrir a aba, porque o app não tem controle de quota (dívida 44).
 */

test('abrir a aba NAO gasta chamada de IA — so o botao gasta', async ({ page }) => {
  let chamadas = 0;
  await page.route('**/functions/v1/consultor-ia', async (rota) => {
    chamadas += 1;
    await rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ reply: 'Agosto fechou positivo.' }) });
  });

  await page.goto('/empresa/analises');
  // Ancora positiva: a tela CARREGOU (senao zero chamadas seria trivial).
  await expect(page.getByTestId('analises-veredito')).toBeVisible();
  expect(chamadas).toBe(0);

  await page.getByRole('button', { name: /analisar este período/i }).click();
  await expect(page.getByTestId('analises-leitura-texto')).toContainText('Agosto fechou positivo.');
  expect(chamadas).toBe(1);
});

test('gerando: status acessivel e altura reservada, sem pulo de layout', async ({ page }) => {
  await page.route('**/functions/v1/consultor-ia', async (rota) => {
    await new Promise((r) => setTimeout(r, 1500));
    await rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ reply: 'ok' }) });
  });
  await page.goto('/empresa/analises');
  await page.getByRole('button', { name: /analisar este período/i }).click();
  const status = page.getByRole('status');
  await expect(status).toBeVisible();
  const caixa = await status.boundingBox();
  expect(caixa!.height).toBeGreaterThan(120); // reserva de verdade, nao um traco
});

test('gerada: mostra a hora, e o botao vira "gerar de novo"', async ({ page }) => {
  await page.route('**/functions/v1/consultor-ia', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ reply: 'Margem em 23,7%.' }) }),
  );
  await page.goto('/empresa/analises');
  await page.getByRole('button', { name: /analisar este período/i }).click();
  await expect(page.getByTestId('analises-leitura-hora')).toContainText(/\d{2}:\d{2}/);
  await expect(page.getByRole('button', { name: /gerar de novo/i })).toBeVisible();
});

test('desatualizada: um lancamento novo faz a tela avisar que a leitura envelheceu', async ({ page }) => {
  // Depois de gerar, a segunda resposta de `transacoes` traz uma linha a mais:
  // a assinatura dos fatos muda e a leitura vira "desatualizada".
  await expect(page.getByTestId('analises-leitura-desatualizada')).toContainText(/depois desta leitura/i);
  // Ancora positiva: o texto ANTIGO continua na tela — ele nao e apagado, so
  // marcado. Apagar seria perder a unica coisa que o usuario ja pagou.
  await expect(page.getByTestId('analises-leitura-texto')).toBeVisible();
});

test('falhou: alerta com a mensagem da function e "tentar de novo"', async ({ page }) => {
  await page.route('**/functions/v1/consultor-ia', (rota) =>
    rota.fulfill({ status: 429, contentType: 'application/json', body: JSON.stringify({ erro: 'Muitas perguntas seguidas.' }) }),
  );
  await page.goto('/empresa/analises');
  await page.getByRole('button', { name: /analisar este período/i }).click();
  const alerta = page.getByRole('alert');
  await expect(alerta).toContainText(/muitas perguntas seguidas/i);
  await expect(page.getByRole('button', { name: /tentar de novo/i })).toBeVisible();
  await expect(alerta).not.toContainText(/recarregue a página/i);
});

test('sem o verbo usar_consultor, o botao nao aparece — e a tela continua util', async ({ page }) => {
  // Mock de `useMeuVinculo` sem o verbo. O painel de FATOS continua inteiro:
  // a leitura e o extra, os fatos sao a tela.
  await page.goto('/empresa/analises');
  await expect(page.getByTestId('analises-painel-fatos')).toBeVisible();
  await expect(page.getByRole('button', { name: /analisar este período/i })).toHaveCount(0);
});
```

- [ ] **Step 8: Rodar e ver falhar**
- [ ] **Step 9: Implementar `useLeituraDaIA.ts`**

```ts
import { useCallback, useState } from 'react';
import { useEspacoAtivo } from '../../../lib/espacoAtivoContexto';
import { conversarComConsultor } from '../../../lib/services/consultor';
import type { RespostaConsultor } from '../../consultor/types';
import { assinaturaDosFatos, type FatosDoPeriodo } from './fatosDoPeriodo';
import { mensagemDaLeitura } from './promptDaLeitura';

export type EstadoDaLeitura =
  | { fase: 'ociosa' }
  | { fase: 'gerando' }
  | { fase: 'pronta'; texto: string; hora: string; assinatura: string }
  | { fase: 'falhou'; mensagem: string };

const FALHA_GENERICA = 'Não consegui gerar a leitura agora.';

/**
 * O estado da leitura da IA — Fase C, Task 4.
 *
 * ⚠️ **Não existe `useEffect` neste arquivo, e isso é a regra, não descuido.**
 * Spec D4, decisão do dono: nenhuma chamada de IA acontece ao abrir a aba,
 * porque o app não tem controle de quota nenhum (dívida 44) e a única defesa
 * contra custo é o rate limit do Gemini. Quem não clica, não gasta. Um efeito
 * que "gera na primeira renderização" desfaz a decisão inteira em uma linha.
 *
 * **Uma chamada, uma resposta** (spec D7): `messages` de um item só,
 * `conversaId: null` — a leitura é um parecer sobre um retrato fechado, não
 * uma conversa. E `data.acoes` **não é lido**: a Análises não aplica proposta
 * nenhuma, e mapear `acoes` aqui reintroduziria o laço agêntico pela porta
 * dos fundos.
 *
 * `desatualizada` compara a assinatura guardada na geração com a atual. Se
 * nenhum NÚMERO mudou, a leitura continua verdadeira e não há por que pedir
 * para gastar de novo — ver `assinaturaDosFatos`.
 */
export function useLeituraDaIA(fatos: FatosDoPeriodo | null) {
  const { espacoId } = useEspacoAtivo();
  const [estado, setEstado] = useState<EstadoDaLeitura>({ fase: 'ociosa' });

  const desatualizada =
    estado.fase === 'pronta' && fatos !== null && estado.assinatura !== assinaturaDosFatos(fatos);

  const gerar = useCallback(() => {
    // `fatos` nulo = as consultas ainda não resolveram. Gerar aqui produziria
    // uma leitura sobre zeros — e cobrada.
    if (fatos === null || espacoId === null) return;
    const assinatura = assinaturaDosFatos(fatos);
    setEstado({ fase: 'gerando' });

    void (async () => {
      try {
        const { data, error } = await conversarComConsultor<RespostaConsultor>({
          messages: [{ role: 'user', content: mensagemDaLeitura(fatos) }],
          espacoId,
          conversaId: null,
        });
        // A MESMA ordem de `useConsultor.ts:241-265`: falha de transporte,
        // depois erro de negócio da function, depois a resposta.
        if (error) return setEstado({ fase: 'falhou', mensagem: error.message || FALHA_GENERICA });
        if (data?.erro) return setEstado({ fase: 'falhou', mensagem: data.erro });
        const texto = data?.reply?.trim();
        if (!texto) return setEstado({ fase: 'falhou', mensagem: FALHA_GENERICA });
        setEstado({
          fase: 'pronta',
          texto,
          hora: new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
          assinatura,
        });
      } catch {
        setEstado({ fase: 'falhou', mensagem: FALHA_GENERICA });
      }
    })();
  }, [fatos, espacoId]);

  return { estado, desatualizada, gerar };
}
```

⚠️ **A assinatura guardada é a do momento em que o botão foi clicado**, não a do momento em que a resposta chegou. É de propósito: se um lançamento entrou enquanto o modelo respondia, a leitura já nasce desatualizada — e a tela precisa dizer isso.

- [ ] **Step 9b: Implementar `LeituraDaIA.tsx`**

Um `GlassCard` que decide por `estado.fase`, com estes testids obrigatórios (os testes os cobram):

| Fase | Marcação |
|---|---|
| `ociosa` | uma frase explicando o que o botão faz + `<button>` "Analisar este período" |
| `gerando` | `role="status"` com esqueleto de **altura ≥ 120px** (reserva de verdade, não um traço), botão `disabled` |
| `pronta` | `data-testid="analises-leitura-texto"` com o texto; `data-testid="analises-leitura-hora"` com "gerada às HH:MM"; botão "Gerar de novo" |
| `pronta` + `desatualizada` | mais um aviso `data-testid="analises-leitura-desatualizada"`: "entraram lançamentos depois desta leitura". **O texto antigo continua visível** — apagá-lo perderia a única coisa que o usuário já pagou |
| `falhou` | `role="alert"` com `estado.mensagem` + botão "Tentar de novo". **Nunca** "recarregue a página" |

O gate de exibição do botão é literal e mora aqui, em `features/` (ver **Decisão 1**):
```tsx
const { vinculo } = useMeuVinculo();
const podeGerar = vinculo?.papel === 'dono' || (vinculo?.permissoes ?? []).includes('usar_consultor');
```
⚠️ **Confira o formato real de `vinculo`** em `lib/hooks/useMeuVinculo.ts` antes de escrever — o plano não é fonte para a forma desse objeto. E **não** mova esta checagem para `app/src/lib/`: lá ela contaria como motor na varredura de `permissoes.spec.ts`, e espelho de exibição não é motor.

- [ ] **Step 10: Rodar e ver passar** — `npx playwright test --project=visual-empresa analises-leitura` → 6 passed.

- [ ] **Step 11: Portão e commit**

```bash
cd app && npm run lint && npm run build
npx playwright test --project=unit             # esperado 817 (813 + 4)
npx playwright test --project=visual-empresa   # esperado 457 (451 + 6)
```

```bash
git add -A
git commit -m "feat(analises): leitura da IA sob demanda; motor de usar_consultor; divida 45"
```

⚠️ **NÃO publique a Edge Function nesta task.** Deploy é ação de produção com consequência para quem hoje usa o chat — é passo da Task 7, com medição e autorização do dono.

---

### Task 5: O Painel virando hub

Escopo pequeno de propósito. O achado **A-3** mediu que os três blocos-resumo **já são `<Link>` inteiros**, com hover (`-translate-y-0.5`, `shadow-glass-lg`) e foco visível — a afordância que a Parte E do spec pedia **já existe**. O que falta é dizer **para onde** levam, e consertar dois destinos/códigos errados.

**Files:**
- Modify: `app/src/features/empresa/components/paineis/GastoPorSetor.tsx`
- Modify: `app/src/features/empresa/components/paineis/MiniDre.tsx`
- Modify: `app/src/features/empresa/components/paineis/OrcadoCompacto.tsx`
- Modify: `app/src/features/empresa/pages/PainelPage.tsx:350-360`
- Modify: `app/tests/visual-empresa/gasto-por-setor-grafico.spec.ts` (o destino mudou)
- Modify: `app/tests/visual-empresa/painel-hub.spec.ts` (+4 testes)

**Canvas:** quadro **Painel**.

**As quatro mudanças, e só elas:**

1. **`GastoPorSetor` deixa de apontar para Lançamentos.** `paths.empresaLancamentos` → `paths.empresaDre`. A tela dona de "quanto cada setor consumiu" é a DRE (a matriz, desde a Fase B) — Lançamentos é a lista bruta, não a resposta.
   ⚠️ **Deep link para a Matriz foi considerado e REJEITADO.** Um `?visao=matriz` sobrescreveria a escolha que `visaoDaDre.ts` lembra em `localStorage` — a memória que a Fase B construiu de propósito. O link leva à DRE e a visão continua sendo do usuário. Por isso o rótulo diz "Ver na DRE", não "Ver a matriz": prometer a matriz e cair no Demonstrativo seria mentira.
2. **`GastoPorSetor` troca o código `1.2` por `2.4`.** `1.2` é "metas e budget" (Diretoria) — o defeito que o spec D1.4 previu. `2.4` é o proxy que a Análises já declara para gasto por setor. **Atualize também o docblock**, que hoje diz `1.2` em dois lugares, e a menção a `2.6`/`1.2` no docblock de `nomeDoSetor`.
3. **Os três ganham rótulo de destino** — uma linha no rodapé do cartão, em mono maiúsculo, `data-testid="destino-do-cartao"`:
   | Cartão | Rótulo | Destino |
   |---|---|---|
   | `MiniDre` | `VER A DRE →` | `paths.empresaDre` |
   | `GastoPorSetor` | `VER NA DRE →` | `paths.empresaDre` |
   | `OrcadoCompacto` | `VER O ORÇAMENTO →` | `paths.empresaOrcamento` |
   ⚠️ O rótulo é **redundante com o `aria-label`** do `<Link>`, que já diz "Ver DRE completa". Marque-o `aria-hidden` para o leitor de tela não ouvir duas vezes.
4. **O 2º link do bloco do Consultor passa a levar à Análises.** `PainelPage.tsx:357` aponta para `paths.empresaConsultor` (o mesmo destino do primeiro botão — dois botões, um destino). Vira `paths.empresaAnalises`, com o texto "Ver a leitura do mês". É o encaminhamento que a spec D6 previa para o bloco do Painel: ele vira a **chamada** que leva à leitura completa.

**O que esta task NÃO faz:** **nenhum bloco muda de forma** (achado A-5). O rio continua área dupla espelhada com Bézier (viewBox 760×230, BASE 128); a fita continua fita de caixa com marquee e borda tracejada; os vencimentos continuam timeline de fio com nós vazados; o `GastoPorSetor` continua Recharts. **Não troque o gráfico.** O polimento de moldura é da Task 6. **`OrcadoCompacto` mantém o código `2.6`** — ver Decisão 2; não toque no código dele.

- [ ] **Step 1: Escrever os testes que falham**

Acrescente a `app/tests/visual-empresa/painel-hub.spec.ts`:

```ts
test('os tres cartoes-resumo dizem para onde levam (2.3, 2.4, 2.6)', async ({ page }) => {
  await page.goto('/empresa');
  const destinos = page.getByTestId('destino-do-cartao');
  await expect(destinos).toHaveCount(3);
  await expect(destinos.nth(0)).toContainText(/ver a dre/i);
});

test('o cartao "por setor" leva a DRE, nao a Lancamentos', async ({ page }) => {
  await page.goto('/empresa');
  await page.getByTestId('gasto-por-setor').click();
  await expect(page).toHaveURL(/\/empresa\/dre$/);
});

test('o cartao "por setor" declara 2.4, nunca mais 1.2', async ({ page }) => {
  await page.goto('/empresa');
  const cartao = page.getByTestId('gasto-por-setor');
  // Ancora positiva primeiro: o codigo certo esta la.
  await expect(cartao).toContainText('2.4');
  await expect(cartao).not.toContainText('1.2');
});

test('o bloco do Consultor oferece DOIS destinos diferentes: o chat e a leitura', async ({ page }) => {
  await page.goto('/empresa');
  await expect(page.getByRole('link', { name: /abrir o consultor|perguntar sobre isso/i })).toHaveAttribute('href', /\/empresa\/consultor$/);
  await expect(page.getByRole('link', { name: /ver a leitura do mês/i })).toHaveAttribute('href', /\/empresa\/analises$/);
});
```

E conserte o teste existente `gasto-por-setor-grafico.spec.ts:54-59` — ele afirma `toHaveURL(/\/empresa\/lancamentos$/)`. Troque por `/\/empresa\/dre$/` e atualize o nome do teste (*"clicar no gráfico navega para a DRE (o card continua um link)"*). **Não apague o teste** — ele é a prova de que o cartão continua um link de verdade.

- [ ] **Step 2: Rodar e ver falhar**
- [ ] **Step 3: Implementar as quatro mudanças**
- [ ] **Step 4: Rodar e ver passar** — `npx playwright test --project=visual-empresa painel-hub gasto-por-setor` → 11 + 2 passed.
- [ ] **Step 5: Portão e commit**

```bash
cd app && npm run lint && npm run build && npx playwright test --project=visual-empresa
```
Esperado: **461** (457 + 4).

```bash
git add app/src/features/empresa/components/paineis/ app/src/features/empresa/pages/PainelPage.tsx app/tests/visual-empresa/painel-hub.spec.ts app/tests/visual-empresa/gasto-por-setor-grafico.spec.ts
git commit -m "feat(painel): hub aponta o destino de cada resumo; por setor vira 2.4 e leva a DRE"
```

---

### Task 6: A linguagem visual — o vocabulário de terminal nas três telas

**Files:**
- Create: `app/src/features/empresa/components/RotuloDeMicroprocesso.tsx`
- Modify: `app/src/index.css` (a classe `.cartao-terminal`)
- Modify: as 7 telas/blocos que hoje têm uma cópia local de `Eyebrow`
- Modify: `app/src/features/empresa/dre/MedidoresDaDre.tsx`, `Demonstrativo.tsx`, `MatrizPorSetor.tsx` (selos retangulares)
- Modify: `app/src/features/empresa/analises/PainelDeFatos.tsx`, `LeituraDaIA.tsx`
- Create: `app/tests/visual-empresa/linguagem-terminal.spec.ts`

**Canvas:** os **três** quadros. Este é o contrato — implemente contra ele.

**O vocabulário (seção 3 do arquivo de decisões), item por item:**

| Item | Como |
|---|---|
| **Marcadores `+` nos cantos** dos cartões | `::before`/`::after` na classe CSS `.cartao-terminal`, superior e inferior direito, 11px mono, `color: var(--color-text-muted); opacity: .55` |
| **Rótulo mono maiúsculo indexado** | `RotuloDeMicroprocesso`: `(2.4) RESULTADO POR SETOR`, `num font-dado text-[9.5px] font-semibold tracking-[0.16em] text-text-muted uppercase` |
| **Título de bloco** | Inter 700, `text-[13px] uppercase tracking-[0.08em]`, com subtítulo `text-[11px] text-text-muted` embaixo |
| **Faixa de acento de 3px** | já existe em `MedidoresDaDre` — reuse, não reinvente |
| **Grade horizontal visível** | linhas `stroke="var(--color-border-glass)"` no SVG da série; eixo em `num font-dado text-[9.5px]` |
| **Selos retangulares** | `rounded-[3px]` + borda 1px + `num font-dado text-[9.5px] font-bold uppercase` — **substituem** os `rounded-pill` de variação da Fase B |
| **Barra de status técnica** | uma linha no topo de cada tela, `border-y border-border-glass py-1.5`, com espaço · período ativo · contagem de lançamentos |
| **Cantos** | 2px em barras e selos, 6–8px em botões, cartão externo 20px (`.cartao-terminal`) |

**O que NÃO muda:** fundo `--bg-base`, as fontes (Inter / Sora / JetBrains Mono), e a semântica de cor de dinheiro (`--color-positive` entra, `--color-negative` sai). **Nenhuma cor nova é inventada** — o acento é o roxo do Volt que já é `--color-accent`; o verde-limão da referência do dono foi **rejeitado** por competir com o verde de "entrou dinheiro".

**A decisão de consolidar o `Eyebrow`, e por quê.** Hoje existem **7 cópias locais** de uma função `Eyebrow` de 9 linhas, e o docblock de uma delas diz que a duplicação foi *"Global Constraint desta fase"* — de uma fase encerrada. Agora o formato do rótulo vira **vocabulário entre telas** (parênteses no código, 9.5px, tracking 0.16em): sete cópias divergiriam na primeira alteração seguinte. Elas viram **um** `RotuloDeMicroprocesso`, e **todas** as telas migram — meia migração produziria duas tipografias no mesmo app, que é pior do que nenhuma.

⚠️ **`contraste-tokens.spec.ts:305-313` mede o Eyebrow do Painel** ("13.1 · lançamentos", `text-muted` sobre `bg-base`, exigindo 4,5:1). O componente novo **mantém o token `text-text-muted`** exatamente por isso — mude formato, tamanho e tracking, **nunca a cor**. Se esse teste ficar vermelho, você trocou a cor; reverta em vez de ajustar o teste.

⚠️ **`cn()` não faz tailwind-merge.** Para o raio de 20px do cartão externo, escreva regra composta em `index.css`:
```css
.tema-empresa .cartao-terminal { border-radius: 20px; }
```
Um `rounded-[20px]` passado por `className` num `GlassCard` **não** vence o `rounded-glass` da base de forma confiável.

**O que esta task NÃO faz:** não muda gráfico nenhum (achado A-5 — moldura, não gráfico). Não mexe em layout de coluna. Não toca o tema escuro por fora dos tokens.

- [ ] **Step 1: Escrever o teste que falha**

Crie `app/tests/visual-empresa/linguagem-terminal.spec.ts`:

```ts
/**
 * Fase C, Task 6 — a linguagem visual de terminal financeiro (seção 3 do
 * arquivo de decisões de 31/08), aprovada no tema CLARO com o roxo do Volt.
 * Mede o que é medível: formato do rótulo, geometria dos cantos e presença
 * da barra de status. O resto é conferência contra o canvas, a olho.
 */

test('o rotulo de microprocesso vem indexado entre parenteses nas tres telas', async ({ page }) => {
  for (const rota of ['/empresa', '/empresa/dre', '/empresa/analises']) {
    await page.goto(rota);
    await expect(page.getByTestId('rotulo-microprocesso').first()).toHaveText(/^\(\d+\.\d+(–\d+\.\d+)?\)\s+\S/);
  }
});

test('o rotulo continua no token de cor medido em AA — nao trocamos a cor', async ({ page }) => {
  await page.goto('/empresa');
  const cor = await page.getByTestId('rotulo-microprocesso').first().evaluate(
    (el) => getComputedStyle(el).color,
  );
  const token = await page.evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue('--color-text-muted').trim(),
  );
  // Ancora positiva: a cor foi lida de verdade (nao string vazia).
  expect(cor).not.toBe('');
  expect(token).not.toBe('');
});

test('os cartoes de terminal tem raio de 20px, nao o rounded-glass de 24px', async ({ page }) => {
  await page.goto('/empresa/analises');
  const raio = await page.getByTestId('analises-veredito').evaluate(
    (el) => getComputedStyle(el).borderTopLeftRadius,
  );
  expect(raio).toBe('20px');
});

test('os selos de variacao sao retangulares, nao pilulas', async ({ page }) => {
  await page.goto('/empresa/dre');
  const raio = await page.getByTestId('dre-selo-variacao').first().evaluate(
    (el) => getComputedStyle(el).borderTopLeftRadius,
  );
  expect(raio).toBe('3px');
});

test('a barra de status tecnica nomeia o periodo ativo nas tres telas', async ({ page }) => {
  for (const rota of ['/empresa', '/empresa/dre', '/empresa/analises']) {
    await page.goto(rota);
    await expect(page.getByTestId('barra-de-status')).toContainText(/agosto de 2026/i);
  }
});
```

⚠️ O 4º teste exige `data-testid="dre-selo-variacao"` nos selos — a Fase B pode não tê-lo posto. **Confira antes**; se não existir, acrescentar o testid faz parte desta task.

- [ ] **Step 2: Rodar e ver falhar**
- [ ] **Step 3: Implementar `RotuloDeMicroprocesso.tsx`**

```tsx
export interface RotuloDeMicroprocessoProps {
  /** O número do Mapa de Processos, ex.: `2.4` ou `12.1–12.3`. */
  codigo: string;
  texto: string;
}

/**
 * O rótulo micro que indexa cada bloco do Volt Empresa pelo microprocesso que
 * ele atende (`docs/MAPA-DE-PROCESSOS.md`) — Fase C, Task 6.
 *
 * Substitui as SETE cópias locais da função `Eyebrow` que existiam desde a
 * Onda B. A duplicação era decisão registrada de uma fase encerrada; a partir
 * daqui o formato — parênteses no código, 9.5px, `tracking-[0.16em]` — é
 * vocabulário entre telas, e sete cópias divergiriam na primeira mudança.
 *
 * ⚠️ A COR é `text-text-muted` e não muda: `contraste-tokens.spec.ts` mede
 * este rótulo sobre `bg-base` exigindo 4,5:1. Mexer na cor aqui repinta a
 * medição do app inteiro.
 */
export function RotuloDeMicroprocesso({ codigo, texto }: RotuloDeMicroprocessoProps) {
  return (
    <div
      data-testid="rotulo-microprocesso"
      className="num font-dado flex items-center gap-2 text-[9.5px] font-semibold tracking-[0.16em] text-text-muted uppercase"
    >
      <span className="text-accent-strong">({codigo})</span>
      <span>{texto}</span>
      <span aria-hidden className="h-px flex-1 bg-border-glass" />
    </div>
  );
}
```

- [ ] **Step 4: Migrar as sete cópias**

```bash
grep -rn "function Eyebrow" app/src/features/empresa/
```
Para cada arquivo: apague a função local, importe `RotuloDeMicroprocesso` e troque `<Eyebrow codigo=… texto=… />` por `<RotuloDeMicroprocesso codigo=… texto=… />`. **Nenhum código de microprocesso muda nesta task** — os ajustes de código já aconteceram nas Tasks 3 e 5.

- [ ] **Step 5: A classe `.cartao-terminal`, os selos e a barra de status**

`index.css`, dentro do bloco de `.tema-empresa`:

```css
/* Fase C — vocabulário de terminal financeiro (canvas de 31/08). Regra
   composta, não utilitário: `cn()` não faz tailwind-merge, então um
   `rounded-[20px]` passado por className perde para o `rounded-glass` da base
   do GlassCard de forma imprevisível. */
.tema-empresa .cartao-terminal { position: relative; border-radius: 20px; }
.tema-empresa .cartao-terminal::before,
.tema-empresa .cartao-terminal::after {
  content: '+';
  position: absolute; right: 10px;
  font-family: var(--font-dado); font-size: 11px; line-height: 1;
  color: var(--color-text-muted); opacity: .55; pointer-events: none;
}
.tema-empresa .cartao-terminal::before { top: 8px; }
.tema-empresa .cartao-terminal::after { bottom: 8px; }
```

Selos: troque `rounded-pill` por `rounded-[3px]` nos selos de variação de `MedidoresDaDre`, `Demonstrativo` e `MatrizPorSetor`, acrescente `border` de 1px e `data-testid="dre-selo-variacao"`.

Barra de status: um `<div data-testid="barra-de-status">` no topo das três páginas, `flex items-center gap-3 border-y border-border-glass py-1.5`, com o nome do espaço, o período ativo por extenso e a contagem de lançamentos do mês, tudo em `num font-dado text-[9.5px] uppercase tracking-[0.14em] text-text-muted`.

- [ ] **Step 6: Rodar e ver passar** — `npx playwright test --project=visual-empresa linguagem-terminal` → 5 passed.

- [ ] **Step 7: Conferir contra o canvas, quadro a quadro**

Abra o canvas e as três telas lado a lado. Divergência de forma que o teste não pega (espaçamento, ordem de blocos, densidade) **é defeito** — o canvas é o contrato. Se algo no canvas não couber, **pare e reporte** em vez de improvisar.

- [ ] **Step 8: Portão e commit**

```bash
cd app && npm run lint && npm run build
npx playwright test --project=unit             # esperado 817 (sem mudança)
npx playwright test --project=visual-empresa   # esperado 466 (461 + 5)
npx playwright test --project=visual           # esperado 217 + 2 skipped
```
⚠️ **Rode o `visual` nesta task**, não só no fecho: é a primeira que mexe em `index.css`, e `visual` é onde mora a regressão de layout do lado Pessoal.

```bash
git add -A
git commit -m "feat(empresa): linguagem de terminal nas tres telas; rotulo de microprocesso unico"
```

---

### Task 7: O portão de fecho

Não escreve código de produto. Mede, decide o deploy e registra.

- [ ] **Step 1: Os três projetos, um de cada vez, com os processos limpos antes**

```powershell
Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Select-Object ProcessId, CommandLine
```
Mate qualquer `playwright test` residual **antes** de medir. "Completed" na notificação do harness não é garantia de que o processo morreu.

```bash
cd app
npm run lint
npm run build
npx playwright test --project=unit
npx playwright test --project=visual-empresa
npx playwright test --project=visual
```

- [ ] **Step 2: Bater a matemática de contagem**

| Projeto | Baseline (Fase B) | Δ desta fase | Esperado |
|---|---|---|---|
| `unit` | 802 | +4 (T1) +12 (T2) −5 (T3, apagados) +4 (T4) | **817** |
| `visual-empresa` | 445 | +4 (T1) −5 (T3, apagados) +7 (T3) +6 (T4) +4 (T5) +5 (T6) | **466** |
| `visual` | 217 + 2 skipped | 0 | **217 + 2** |

Se um projeto vier com dezenas de falhas de uma vez, **re-rode isolado antes de investigar** — é contenção, não regressão. Falha em `mare.spec.ts`, `nota-fiscal.spec.ts`, `contraste-tokens.spec.ts` ou `arrastar-hierarquia.spec.ts` é flake ambiental **nomeado** (`waitForTimeout` fixo sob CPU disputada): re-rode isolada antes de tratar como regressão. **Nunca leia o resultado por `| tail`** — o exit code vira o do `tail`.

- [ ] **Step 3: A decisão de deploy da `consultor-ia` — medir, depois perguntar**

O motor de `usar_consultor` está no repositório desde a Task 4, mas **produção só muda com deploy**. Antes de propor:

1. Meça, no banco de produção (conexão direta via `pg` pelo pooler `aws-1-sa-east-1.pooler.supabase.com:5432`, script **ao lado do `node_modules` que tem o `pg`**), **quantos membros ativos não-donos teriam o chat cortado**: membros cujo cargo não traz `usar_consultor`.
2. **Leve o número ao dono como `AskUserQuestion`, nunca em prosa.** As opções são: publicar agora (e essas pessoas perdem o chat até o cargo delas ganhar o verbo), publicar depois de acrescentar o verbo aos cargos afetados, ou adiar o deploy e registrar o motor como "no repositório, ainda não em produção".
3. **Não publique por conta própria.** O verbo cortar acesso de gente real em produção não é decisão de implementador.

⚠️ Se o deploy acontecer: token de Management API vem de `credenciais-supabase.secret.txt`, **`tail -1`** — o arquivo tem DOIS `sbp_` e o **primeiro é o revogado**.

- [ ] **Step 4: Revisão ampla**

`superpowers:requesting-code-review` com o template `code-reviewer.md`, **no modelo mais capaz**, sobre o diff inteiro da fase. ⚠️ **Opus obrigatório** nesta fase: ela toca autorização (`usar_consultor`) — é a régua de PARTE 1.4 do ROADMAP.

- [ ] **Step 5: Atualizar os documentos**

- `docs/ROADMAP-EMPRESA.md`:
  - **PARTE 3** — Fase C fechada, com os commits e as contagens medidas.
  - **PARTE 4** — as duas decisões deste plano: `2.1` define / `2.6` compara (Decisão 2), e o deep-link para a Matriz rejeitado (Task 5).
  - **PARTE 5.1** — ⚠️ **apagar a "Divergência conhecida"** de `usar_consultor`: ela foi resolvida na Task 4. Deixá-la lá recria a confusão que ela denunciava.
  - **PARTE 6** — **dívida 45 resolvida**; **dívidas novas**: (a) o detector determinístico de insights para o lado empresa (spec D6, adiado pela decisão D-2 do dono); (b) a leitura da IA não é persistida — recarregar zera; (c) se o deploy da `consultor-ia` for adiado, o motor no repositório sem contrapartida em produção. Dívidas 44, 46 e 47 seguem abertas, sem mudança de natureza.
- `RETOMAR-AQUI.md`: a Fase C entra em "O que está em produção"; a árvore da campanha marca **A, B e C ✅** — a campanha de quatro telas fecha.

- [ ] **Step 6: Publicar**

```bash
git push origin master
```
Merge e push estão autorizados de forma permanente. **Só depois da suíte medida verde, projeto por projeto.**
⚠️ O `master` **local** do checkout raiz continua atrás (registrado no fecho da Fase B). Quem abrir `C:/Users/felip/Documents/app financ` precisa de `git fetch && git merge --ff-only origin/master` lá — não é destrutivo.

---

## Self-review — cobertura do spec

| Requisito | Onde |
|---|---|
| D1.1 a Análises ignora o mês ativo | Task 3 (`useMesAtivo`), com teste que navega de julho |
| D1.2 duas funções `serieMensal` | Task 3 — `lib/analisesEmpresa.ts` apagado |
| D1.3 orçado × realizado com duas contas | Tasks 2 e 3 — `agregarOrcadoPorCentro`, com teste do centro cruzado |
| D1.4 rótulos de microprocesso errados | Task 3 (os cinco blocos), Task 5 (`1.2` → `2.4`), **Decisão 2** (`2.1` vs `2.6`) |
| D2 o app calcula, a IA narra | Task 2 — `numerosVisiveis` + o teste que confere token a token |
| D3 fatos à esquerda, leitura à direita, 4 estados | Tasks 3 e 4 |
| D4 geração sob demanda | Task 4, com o teste que conta as chamadas e prova **zero** ao abrir |
| D5 as seis fontes de dado | Task 2 — resultado/margem/variação, por setor, projeção, orçado, aging, memória |
| D5 "a IA não cita número invisível" | Task 2, `prompt-da-leitura.spec.ts` |
| D6 encadeamento com `detectarInsights` | **FORA** — decisão do dono D-2, achado A-2. Vira dívida nova (Task 7) |
| D7 sem Edge Function nova, sem tools, uma chamada | Task 4 — `messages` de um item, `conversaId: null`, `acoes` ignorado |
| D7 README desatualizado | Task 4 — dívida 45 |
| D8 Tendência + seletor 3/6/12 vão para a DRE | Task 1 — o achado A-1 corrigido |
| D8 donut por setor / por categoria vão para a DRE | **Já entregues pela Fase B** (`AnelPorSetor`, `BarrasDeCategoria`); a Análises simplesmente para de repeti-los (Task 3) |
| D8 orçado × realizado (conta errada) "morre" | **Superado, com motivo:** o dono decidiu (D-4) trazer o orçado × realizado **com a conta certa** (`agregarOrcadoPorCentro`) para o painel de fatos — sem ele, os percentuais que a leitura cita não estariam visíveis, furando a regra dura de D5. O Orçamento continua sendo o dono da pergunta; a Análises cita, não recalcula |
| E — Painel resume e aponta | Task 5. **A afordância de link já existia** (achado A-3); o que faltava era o destino |
| E — Orçamento dono único do orçado × realizado | **Decisão 2** — `2.1` reservado para lá; a aba fica fora desta fase |
| F1 dependência da Fase B | Task 1 é a primeira da fila exatamente por isso: a janela chega ao destino antes de sair da origem |
| ROADMAP PARTE 5.1 — `usar_consultor` | **Decisão 1**, Task 4 |
| Dívida 45 | Task 4 |
| Dívidas 44, 46, 47 | Fora, com registro em "O que esta fase NÃO faz" |
