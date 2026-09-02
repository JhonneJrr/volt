# Avisos — feedback de sucesso/erro nas gravações do Volt Empresa (01/09/2026)

O dono testou o app no ar (01/09) e apontou: **quando se grava algo, não há
sinal de que deu certo ou errado.** O levantamento do código confirmou e
agravou o achado (seção 2). Este spec desenha o mecanismo de aviso ("toast")
do lado empresa, ligado na camada de dados — não tela a tela.

Referência visual aprovada: **direção B** do companheiro visual, preservada em
`docs/superpowers/specs/2026-09-01-avisos-mock-direcao-b.html` (cópia
versionada do mock, porque `.superpowers/brainstorm/` é git-ignored e morre
com a máquina). Implementar contra o mock, não contra a prosa.

---

## 1. Decisões do dono

| # | Decisão | Consequência |
|---|---|---|
| D-1 | **Escopo: lado empresa agora, infra pronta pro pessoal.** | O mecanismo é compartilhado; só o **renderer** é montado no shell da empresa. A fase do pessoal é "montar + declarar textos". |
| D-2 | **Toast em toda gravação que dá certo**, inclusive linha rápida e edição inline. | Consistência vale mais que economia de ruído. Textos curtos, expiram em 4s. |
| D-3 | **Abordagem 1: camada própria, sem dependência**, ligada em `criarHooksCrud`. | Rejeitadas: `sonner` (dep nova, estilo a sobrescrever) e `MutationCache` global (sem controle de escopo por lado). |
| D-4 | **Direção visual B — cartão-terminal no canto inferior direito**, pilha de até 3. | Rejeitadas: A (faixa central `bottom-16`, reuso da faixa do arrastar) e C (linha de status no fluxo, sob o título). |
| D-5 | **Ficam os quatro detalhes do B:** hora em mono, botão ×, marcas `+` nos cantos, ícone circular ✓/! além do filete lateral. | Ver seção 4. |

## 2. O que o levantamento do código mostrou

Mapeado em `app/src` (01/09):

- **Não existe infraestrutura de toast.** Nenhuma lib (`sonner`, `react-hot-toast`…), nenhum componente próprio. A ausência é comentada como "limitação conhecida" em `features/gastos/useFotoNota.tsx:53`, `features/compartilhar/CompartilharPage.tsx:133` e `features/gastos/components/AddOrcamentoDialog.tsx:22`.
- **Nenhuma tela confirma sucesso de gravação.** Sucesso = o dialog fecha e a lista otimista muda. Única exceção: o anúncio `sr-only` do arrastar (`hierarquia/ArrastarNaHierarquia.tsx:464`).
- **A raiz do silêncio é `lib/hooks/crud.ts:106/122/138`:** o `onError` dos três hooks gerados (`useCriar/useAtualizar/useRemover`) faz **apenas** `contexto?.rollback()`. Com `mutations.retry: 0` (`lib/query-client.ts:18`), a falha é imediata: a linha otimista some e nada mais acontece.
- **Duas famílias de mutação no lado empresa:**
  - **Família A — via `criarHooksCrud`:** `useTransacoes`, `useContas`, `useCategorias`, `useOrcamentos` (e, só pessoal: `useMetas`, `useAportes`, `useFatos`, `useAtivos`). Consumidores que **não observam o resultado**: `pages/ContasPage.tsx:110-128` (`.mutate()` + fecha dialog), `components/LinhaRapidaLancamento.tsx` (o fluxo de escrita mais usado; `aoCriar` devolve `void`), checkbox de `pages/PendenciasPage.tsx:122`, `components/OrcadoXRealizado.tsx`, `components/CategoriasDoSetor.tsx:302-304`.
  - **Família B — `useMutation` à mão** em `lib/hooks/useHierarquia.ts` (`useCriarSetor:52`, `useAtualizarSetor:62`, `useApagarSetor:79`, `useCriarCargo:93`, `useAtualizarCargo:103`, `useApagarCargo:129`) e `lib/hooks/useEspacoGestao.ts` (`useDefinirCargoDoMembro:96`, `useDefinirAtivoDoMembro:132`, `useRemoverMembro:166`). **Caso à parte:** criar pessoa **não** passa por hook — `components/DialogoCriarFuncionario.tsx:422` chama o serviço `lib/services/funcionarios.ts:38` (`criarFuncionario`) direto; o `avisar.sucesso('Pessoa adicionada')` vai no ponto do `await`, após o `setCriado` de `:444`. As telas chamam `mutateAsync` em `try/catch` e mostram o erro **inline** em `role="alert"` via `mensagemDoBanco(e)` (`lib/onboarding.ts:285`, 28 usos) — copiado à mão em cada tela, sem componente. Sucesso: nada.
- **A faixa flutuante que já existe** (`ArrastarNaHierarquia.tsx:639-668`: recusa do arrasto + "Desfazer", `fixed bottom-16`) é um toast artesanal de uso único. **Não é tocada nesta fase** (seção 6).

## 3. Arquitetura

Três peças e uma regra.

### 3.1 `app/src/lib/avisos.ts` — o store

Módulo puro, testável em Node (projeto `unit`), sem DOM. React entra só por
`useSyncExternalStore` no hook de leitura.

```ts
export type TipoAviso = 'sucesso' | 'erro';
export interface Aviso { id: string; tipo: TipoAviso; texto: string; criadoEm: number }

export const avisar: {
  sucesso(texto: string): string;   // devolve o id
  erro(texto: string): string;
};
export function dispensar(id: string): void;
export function limpar(): void;
export function useAvisos(): readonly Aviso[];       // useSyncExternalStore
export function pausarExpiracao(pausado: boolean): void; // hover/foco sobre a pilha
```

Regras do store:
- **Fila de até 3.** O 4º entra e o mais antigo sai (FIFO), sem esperar expirar.
- **Expiração por tipo:** sucesso **4 000 ms**, erro **8 000 ms**. Relógio injetável (`agora()` e `agendar()`) para o teste não depender de tempo real.
- **Pausa:** enquanto `pausarExpiracao(true)`, nenhum aviso expira; ao despausar, cada um retoma com o **tempo restante** que tinha (não reinicia do zero).
- **Dedupe:** dois avisos com o **mesmo texto e tipo** em menos de 500 ms colapsam num só (a linha rápida com Enter repetido não empilha três "Lançamento salvo").
- `limpar()` esvazia tudo e cancela os timers.

### 3.2 `app/src/components/ui/Avisos.tsx` — o renderer

- Montado **uma única vez**, em `features/empresa/AppShellEmpresa.tsx`, fora do `<Outlet>` (irmão do `TopbarEmpresa`). **Não** é montado em `routes/AppShell.tsx` (pessoal) — **este é o controle de escopo da D-1.** Se um hook compartilhado disparar `avisar` no lado pessoal, não há quem renderize: inofensivo.
- **Ao montar, chama `limpar()`** — descarta aviso nascido no pessoal que tenha sobrevivido à troca de shell.
- Região: `<div data-avisos aria-label="Avisos">` com `position: fixed; right: 20px; bottom: 20px` (respeitando `env(safe-area-inset-bottom)`), empilhando de baixo pra cima (o mais novo embaixo). Em telas `< 640px` ocupa `left: 16px; right: 16px` (largura total).
- Cada aviso: `role="status"` para sucesso, `role="alert"` para erro. Ambos com `aria-live` implícito do role; **não** adicionar `aria-live` explícito em cima (duplica o anúncio em alguns leitores).
- Botão × com `aria-label="Fechar aviso"`, `type="button"`, alvo ≥ 32×32 px.
- `onMouseEnter/onFocusCapture → pausarExpiracao(true)`, `onMouseLeave/onBlurCapture → pausarExpiracao(false)`.
- Entrada/saída: `transform: translateY(8px) + opacity` em `var(--duration-fast)`, ease-glass. **Sob `prefers-reduced-motion: reduce`, sem transição** — aparece e some.

### 3.3 Ligação — `criarHooksCrud(servico, { avisos })`

Nova opção **opcional** no segundo parâmetro:

```ts
interface OpcoesCrud {
  avisos?: { criar?: string; atualizar?: string; remover?: string };
}
```

- `onSuccess` → `avisar.sucesso(avisos.criar)` (idem `atualizar`/`remover`), **só se o texto foi declarado**.
- `onError` → `contexto?.rollback()` **e depois** `avisar.erro(mensagemDoBanco(erro))`, **sempre que `avisos` foi passado** (mesmo que só com um dos três textos). Entidade sem `avisos` = comportamento de hoje, byte a byte.
- **Declarações desta fase** (nos próprios arquivos de hook, uma vez cada):

| Hook | criar | atualizar | remover |
|---|---|---|---|
| `useTransacoes` | Lançamento salvo | Lançamento atualizado | Lançamento removido |
| `useContas` | Conta criada | Conta atualizada | Conta removida |
| `useCategorias` | Categoria criada | Categoria atualizada | Categoria removida |
| `useOrcamentos` | Orçamento salvo | Orçamento atualizado | Orçamento removido |

`useMetas`/`useAportes`/`useFatos`/`useAtivos` **não** recebem `avisos` nesta fase (só pessoal — D-1).

### 3.4 A regra de onde o erro aparece

> **Erro fica inline quando há um formulário aberto que o usuário ainda pode
> corrigir; vira toast quando não há formulário para mostrar. Nunca os dois.**

Consequências:
- **Família A** (linha rápida, checkbox, `ContasPage` que fecha o dialog antes de saber): erro em **toast**, via `crud.ts`. Nenhuma tela muda.
- **Família B** (dialogs de criar funcionário/cargo/setor, painéis de pessoa/cargo/setor, `PessoasPage`): erro **continua inline**, como hoje. Cada `useMutation` desses hooks ganha **só** `onSuccess → avisar.sucesso('…')`. **Sem `onError` de toast** — evitaria mensagem dupla.
- **Nenhuma migração inline → toast nesta fase** (corrigido ao escrever o plano, 01/09). Os três candidatos que este spec listou na primeira versão não passam pela regra: `pages/HierarquiaPage.tsx:830-844` (`AbaCargos.apagar`) e as ações da tabela de `pages/PessoasPage.tsx:215-241` (`LinhaDeMembro`) são **código dormente das abas** — só alcançável com `volt.hierarquia.visao = 'abas'` no `localStorage` (dívida "código das abas dormente", PARTE 6) — e não há caminho de browser para provar a migração; e o alerta de `components/CategoriasDoSetor.tsx:391` é renderizado **dentro do painel de Setor, que continua aberto** — exatamente o caso "há formulário aberto → inline". O mesmo vale para `PainelDeCargo.confirmarApagar` (`:171-183`), `PainelDeSetor` e `PainelDePessoa`: o `ConfirmDialog` fecha antes do resultado, mas o **painel** fica, e é nele que o erro aparece. A regra fica provada pela prova 5 (§5.2): erro em formulário aberto → só o alerta inline, nenhum toast.
- **Textos de sucesso da Família B:** Pessoa adicionada · Cargo criado · Cargo atualizado · Cargo apagado · Setor criado · Setor atualizado · Setor apagado · Cargo alterado (definir cargo do membro) · Pessoa desligada / Pessoa reativada (definir ativo) · Pessoa removida.

### 3.5 Tom dos textos

Substantivo + particípio, sem ponto final, sem "com sucesso", no vocabulário do
`docs/MAPA-DE-PROCESSOS.md`. Erro: o texto de `mensagemDoBanco` como está
(já é PT e já trata RLS, sessão expirada e rede) — **sem** prefixo "Erro:".

## 4. Visual — direção B

Vocabulário do **cartão-terminal** da Fase C (`index.css:363-372`), em
miniatura. Tokens **só via ponte** (`bg-surface`, `border-border-glass-strong`,
`text-positive`, `text-negative`…) — nunca cor bruta; o tema escuro
(`.dark .tema-empresa`) vem de graça.

| Elemento | Especificação |
|---|---|
| Cartão | `bg-surface`, `border border-border-glass-strong`, `rounded-[14px]`, `shadow-glass`, `px-3.5 py-3`, largura **320px** (erro: **360px**, texto quebra em até 3 linhas; além disso, `line-clamp-3` + `title`) |
| Filete lateral | `border-left: 4px` — `positive` (sucesso) / `negative` (erro). Diz o tipo antes de ler. |
| Marcas `+` | Os dois `+` do `.cartao-terminal` (`::before`/`::after`, `font-dado`, 11px, `text-muted` a 55%), no canto **direito** superior e inferior — extrair a regra pra uma classe `.cartao-terminal-sm` em vez de duplicar. |
| Ícone | Círculo 22px: `bg-positive-soft text-positive` com ✓ (Lucide `Check`), ou `bg-negative-soft text-negative` com ! (Lucide `AlertCircle`). `aria-hidden` — o `role` já diz o tipo. |
| Texto | `text-sm text-text-primary` (sucesso) / `text-negative` (erro), `font-medium`. |
| Hora | `HH:mm`, `font-dado`, `text-xs text-text-muted`, à direita do texto. Hora de `criadoEm`, fuso do navegador. |
| × | `text-muted`, 18px, `hover:text-text-primary`, `focus-visible:outline-2 outline-accent`. |
| Pilha | Gap 12px, o mais novo **embaixo**; o 3º (mais antigo) a 70% de opacidade. |

Sem ousadia extra além do que o mock mostra: o **elemento memorável** desta
peça é o cartão-terminal miniaturizado com as marcas `+` — o resto é quieto.

### 4.1 Acessibilidade

- `role="status"`/`role="alert"` corretos (ver 3.2); sucesso **não** interrompe o leitor, erro sim.
- Foco: o toast **não** rouba foco ao aparecer. O × é alcançável por Tab na ordem do DOM (a região fica no fim do `AppShellEmpresa`).
- `Esc` **não** fecha avisos (reservado à Gaveta/dialogs — `AppShellEmpresa.tsx:433`).
- Contraste: os pares `positive`/`negative` sobre `surface` já são AA no tema claro (varredura de 28/08 em `index.css:240-248`); o par **`text-muted` da hora sobre `surface`** precisa ser medido no teste de contraste existente (`contraste-tokens.spec.ts`) — se reprovar, sobe pra `text-secondary`.
- `prefers-reduced-motion`: sem transição (3.2).
- Zero avisos `jsx-a11y` (padrão do projeto).

## 5. Testes

Portão do projeto: `lint` e `build` limpos; pisos **`unit` ≥ 819, `visual-empresa` ≥ 476, `visual` 218 + 2 skip**, rodados **projeto por projeto** (nunca `npm test` de uma vez — contenção dá verde/vermelho falso; `CLAUDE.md`).

### 5.1 `unit` — `tests/unit/avisos.spec.ts` (Node puro)

Com relógio injetado:
1. `avisar.sucesso` devolve id e o aviso aparece em `useAvisos()`/snapshot.
2. Limite 3: o 4º entra, o 1º sai.
3. Expiração 4 000 ms (sucesso) e 8 000 ms (erro) — aos 3 999 ainda está; aos 4 000 não.
4. Pausa preserva o **tempo restante** (pausa aos 3 000, despausa, expira aos +1 000 — não aos +4 000).
5. Dedupe: mesmo texto/tipo em < 500 ms → um só aviso; > 500 ms → dois.
6. `dispensar(id)` remove só aquele; `limpar()` remove todos e cancela timers (nenhum callback dispara depois).
7. `criarHooksCrud` com `avisos` chama `avisar.sucesso`/`avisar.erro` nos callbacks; **sem** `avisos`, nenhum `avisar` é chamado (prova de que o comportamento antigo está intacto) — via `mockar` o módulo `avisos` ou injetar o emissor.

### 5.2 `visual-empresa` — `tests/visual-empresa/avisos-gravacao.spec.ts`

Rede toda mockada com `page.route` + `route.fulfill` (padrão de
`contas-empresa.spec.ts:46,93`; nunca `route.continue()`). **Todo `expect`
negativo tem âncora positiva na mesma prova** (lição do RETOMAR-AQUI).

1. **Família A, sucesso:** `POST /rest/v1/contas` → 201. Espera `getByRole('status')` com texto "Conta criada" **visível**; a hora `HH:mm` presente (regex `\d{2}:\d{2}`); o × com `aria-label="Fechar aviso"`.
2. **Família A, erro:** mesmo POST → 403 com corpo PostgREST de RLS. Espera: a linha otimista **sumiu** (âncora: a lista tem N itens, como antes) **e** `getByRole('alert')` visível com o texto de `mensagemDoBanco` para 403.
3. **Linha rápida:** Enter na `LinhaRapidaLancamento` com `POST /rest/v1/transacoes` → 201 → "Lançamento salvo" visível.
4. **Família B, sucesso:** criar cargo pelo `DialogoCriarCargo` → RPC 200 → "Cargo criado" em `role="status"`.
5. **Família B, erro, sem duplo:** criar cargo → RPC 400 → o `role="alert"` **inline do dialog** visível com a mensagem (âncora positiva) **e** `[data-avisos] [role="alert"]` com `toHaveCount(0)`.
6. **Pilha:** três POSTs 201 em sequência (< 4 s) → `[data-avisos] [role="status"]` `toHaveCount(3)`; um 4º → ainda 3 e o texto do 1º não está mais.
7. **Dispensar:** clicar × remove aquele aviso (`toHaveCount(2)`) e os outros ficam (âncora: seus textos).
8. **Escopo:** `AppShell` **pessoal** (`VITE_MODO` padrão, projeto `visual`): `[data-avisos]` `toHaveCount(0)` — com âncora positiva de que a tela renderizou (`getByRole('heading')`). Este vai em `tests/visual/`, não em `visual-empresa`.
9. **Reduced motion:** com `page.emulateMedia({ reducedMotion: 'reduce' })` (nunca `test.use({ reducedMotion })` de topo — aceita e ignorada no Playwright 1.61.1; guarda `sem-reducedmotion-fora-de-contextoptions.spec.ts`), o aviso aparece com `transition-property` `none` medido por `getComputedStyle` (é o que `motion-reduce:transition-none` produz; a duração continua declarada, mas nada transiciona).

Nenhum spec existente muda de asserção: não há migração inline→toast (§3.4).

## 6. Fora do escopo — dívidas registradas, não feitas

Entram na PARTE 6 do `docs/ROADMAP-EMPRESA.md` ao fechar a fase:

1. **Migrar a faixa de recusa/"Desfazer" do arrastar** (`ArrastarNaHierarquia.tsx:639-668`) para o `Avisos`. Exige ação embutida no toast (botão) — feature própria.
2. **Lado pessoal:** montar `<Avisos>` no `routes/AppShell.tsx` e declarar `avisos` em `useMetas`/`useAportes`/`useFatos`/`useAtivos`. Poucas linhas; decisão do dono quando for a hora.
3. **Componente `<Alerta>` inline compartilhado** para as 28 cópias de `role="alert"` do lado empresa — refactor de consistência, não muda comportamento.
4. **Ação embutida** ("Desfazer", "Ver") no toast.

## 7. Critérios de aceite

1. Em toda gravação do lado empresa listada em 3.3 e 3.4, aparece um aviso de sucesso em ≤ 200 ms após a resposta 2xx; em toda falha da Família A e nos casos migrados da 3.4, um aviso de erro.
2. Nenhum caso mostra erro inline **e** toast ao mesmo tempo (prova 5.2-5).
3. O lado pessoal não muda 1 px nem 1 byte de comportamento (prova 5.2-8 + `unit` 7).
4. Os pisos de teste sobem exatamente pela contagem dos testes novos (baseline + novos = total medido), projeto por projeto.
5. `lint` sem novo aviso, `build` limpo, `check:csp` intacto (nenhum CSS/JS inline novo).
6. A implementação da UI passa pela `frontend-design` **antes** de codar o `Avisos.tsx`, com este spec e o mock B como direção já decidida — a skill não reabre a direção, ela cuida do acabamento (timing, easing, hierarquia tipográfica).

## 8. Como este spec vira trabalho

`superpowers:writing-plans` → plano em `docs/superpowers/plans/2026-09-01-avisos-feedback-de-gravacao.md`, executado por `superpowers:subagent-driven-development` com os templates verbatim. Ordem: store + testes unit → renderer + montagem no shell → `crud.ts` + declarações → Família B → escopo do pessoal, dívidas e portão de fecho.
