---
tipo: relatorio
fase: "7b — Carteira de investimentos"
parte: "Fix-wave das revisões"
data: 2026-08-01
branch: investimentos
---

# Fase 7b — fix-wave das revisões

Status: **verde**. Os quatro achados foram corrigidos na branch `investimentos`,
dentro do worktree `volt-investimentos`. **Nada foi aplicado em produção**: sem
migration, sem deploy de function, sem toque em `C:/Users/felip/Documents/app financ`.

| Portão | Antes | Depois |
|---|---|---|
| `npm run lint` | 35 avisos | **34 avisos**, 0 `jsx-a11y` |
| `npm run build` | OK | **OK** (`check:csp` + `tsc -b` strict + vite + PWA) |
| `npx playwright test --project=unit` | 97 | **99 passed** |
| `npx playwright test --project=visual --workers=1` | 61 passed / 2 skipped | **65 passed / 2 skipped / 0 failed** |

---

## 1. (CRITICAL) Plano B da navegação — executado

O spec da 7b (premissa 3) amarrou a 6ª aba a um portão medido: *"sem overflow
horizontal a 320px. Se estourar, o plano B é uma seção dentro de Carteira —
decisão tomada pelo TESTE, não por opinião."* **O teste mediu e reprovou.** O
plano B foi aplicado.

**a. A aba saiu.** `NAV_ITEMS` em `app/src/routes/AppShell.tsx` voltou a ter os
cinco itens do master (Gastos · Carteira · Metas · Análises · Consultor). O
import de `TrendingUp` saiu junto. **A rota `/investir`, a tela, os hooks, a
Edge Function e a migration continuam existindo e funcionando** — o teste
"a rota /investir continua existindo, fora da barra" é a âncora contra
"resolver" o portão apagando a feature.

**b. A porta nova.** `app/src/features/carteira/components/CardInvestimentos.tsx`,
montado na `CarteiraPage` logo abaixo do card "Saldo geral" — antes da lista de
contas, de propósito: sendo a **única** entrada para a tela, precisa ser
alcançável sem rolar.

- GlassCard `interactive` no sistema MARÉ, com o mesmo vocabulário dos cards
  vizinhos (ícone em `bg-accent-soft`, `border-t` separando o miolo, `num` +
  `tabular-nums` no dinheiro).
- Dados pelos hooks que já existiam: `useAtivos` + `useCotacoes` +
  `totaisDaCarteira` de `lib/investimentos.ts`. Somas em **centavos inteiros**,
  como o resto do app. `lib/` continua a única porta ao backend.
- **Sem medidor inventado**: quando nenhum ativo tem cotação, o número exibido é
  o **investido** (rótulo "Investido") e a razão vem escrita — "Cotação
  indisponível — valor pelo preço médio que você informou". Quando falta cotação
  só de alguns, o card nomeia quem faltou e diz que o total é **parcial**.
- Sem ativos, o card **convida**: "Acompanhe seus investimentos: adicione um
  ativo e a cotação chega sozinha." Nenhum `R$`, nenhum `%` — nada de painel de
  zeros.
- Por que os dados são próprios e não vêm de `useCarteiraData`: aquele seam é
  sobre contas/transações e é redirecionado pelo cursor de mês; a posição da
  carteira de investimentos não depende de mês nenhum. Está escrito no arquivo.

**c. Teclado e nome acessível.** É um `<Link>` de verdade (`<a href="/investir">`),
não um `div` com `onClick`: alcançável por Tab, ativável por Enter, abre em nova
aba e aparece na lista de links do leitor de tela. Foco visível por
`focus-visible:outline-2 outline-accent` no próprio `<a>`. O nome acessível
começa pelo texto visível ("Investimentos: …"), para não quebrar *label in name*
(WCAG 2.5.3) de quem comanda por voz, e carrega o número: *"Investimentos: valor
atual R$ 9.536,83, lucro de R$ 578,19. Abrir a carteira de investimentos."*

O teste `a Carteira leva aos investimentos` prova as três coisas: `href`,
alcance por **Tab de verdade** (loop de até 40 tabs a partir do topo), contorno
de foco medido por `getComputedStyle` e ativação por **Enter**.

---

## 2. (CRITICAL) O teste que mentia — corrigido e provado por mutação

`app/tests/visual/investir.spec.ts:123` tinha `if (largura < 360) continue;`,
que desligava o cheque geométrico **exatamente nos 320px** — o teste ficava
verde justamente onde o layout estourava. O skip foi **removido**.

O teste agora mede item a item com `getBoundingClientRect` em 320, 390 e 1024, e
afirma duas coisas por item:

1. a caixa inteira está dentro da viewport (`left ≥ -0.5`, `right ≤ largura+0.5`);
2. a parte **visível** do item tem pelo menos **44px** — não basta o item
   existir, o alvo que o dedo acerta é o que está dentro da tela.

**A ordem das asserções é deliberada**: a medição vem **antes** da contagem de
abas. Se a contagem viesse primeiro, repor a 6ª aba faria o teste falhar em
"esperava 5, achou 6" e nunca provaria que a régua enxerga o vazamento.

### Prova por mutação (as duas execuções)

**(i) Com a 6ª aba reposta em `NAV_ITEMS` — FALHA, e falha na régua:**

```
✘ 1 [visual] › investir.spec.ts:101 › nenhum item da barra sai da tela a 320, 390 e 1024 — e são CINCO abas (5.0s)

  Error: largura 320, item 5 (?): termina fora da tela
  expect(received).toBeLessThanOrEqual(expected)
  Expected: <= 320.5
  Received:    348.28125
  1 failed
```

28,3px fora da tela, no 6º item, a 320px — exatamente o defeito que as duas
revisões apontaram. Não foi a contagem que reprovou: foi a medição.

**(ii) Com a 6ª aba removida de novo — PASSA:**

```
✓ 1 [visual] › investir.spec.ts:101 › nenhum item da barra sai da tela a 320, 390 e 1024 — e são CINCO abas (4.5s)
  1 passed (13.1s)
```

O número medido (348,28) foi gravado no comentário de `NAV_ITEMS` e no do teste,
substituindo a estimativa anterior.

---

## 3. (IMPORTANT) Realtime que não fazia nada — escolhida a opção (a)

`useRealtimeSync` assinava `ativos`, mas a tabela não estava na publicação
`supabase_realtime` — assinatura aceita sem erro que **nunca dispara evento**.

**Decisão: somar `ativos` à publicação (Bloco G da migration 0019) e manter a
assinatura.** O motivo está escrito em três lugares (migration, hook e README):

- **As tabelas existentes USAM a publicação.** A `0008_realtime.sql` põe lá as
  seis tabelas de dados do dono (contas, categorias, transações, orçamentos,
  metas, aportes). A instrução dizia para preferir a opção (b) *se* as existentes
  não usassem — usam, então a coerência manda somar.
- **O segundo ator existe: é o mesmo dono no outro dispositivo.** É um PWA usado
  no celular e no desktop; foi para isso que a 0008 existe. O raciocínio de
  `conversas`/`mensagens` ("só a própria aba escreve") não se aplica: editar
  PETR4 no celular tem de aparecer no desktop aberto, como já acontece com uma
  conta ou uma meta.
- **Custo zero e reversível:** a 0019 ainda não foi aplicada em lugar nenhum, e o
  bloco é o mesmo `if not exists` idempotente da 0008. Não altera as seis tabelas
  já publicadas.

`supabase/schema.sql` (consolidado) ganhou `'ativos'` no array do `foreach`.

**Provado no PGlite**, não afirmado: `tests/migration-0019.spec.ts` agora cria a
publicação no `beforeAll` (mesma "réplica mínima" já usada para `auth.uid()` e
para os papéis), afirma **antes** da migration que `ativos` **não** está lá
(âncora negativa), afirma **depois** que está, e afirma que reaplicar a migration
não a inscreve duas vezes. São 2 testes unitários novos (97 → 99).

---

## 4. (IMPORTANT) Lint de volta ao baseline

O aviso novo foi identificado por diff contra o master:

```
34a35
> src/routes/router.tsx:19:7: warning react(only-export-components)
```

É `const InvestirPage = lazy(...)` no `router.tsx`. A regra dispara **uma vez por
componente declarado** num arquivo que também exporta algo que não é componente
(o `router`) — o arquivo já carregava seis avisos idênticos, um por página lazy,
e a sétima página levava o total a 35.

**Correção, no código novo:** a declaração foi para
`app/src/features/investir/lazy.ts`, um arquivo que não exporta mais nada — que é
literalmente o que o aviso pede ("move your component(s) to a separate file"). O
`router.tsx` passou a importá-la. **Sem comentário de supressão**, e sem
refatorar as seis linhas antigas (de outra fase, e fora do escopo desta revisão).

Arquivo próprio em vez do barril `features/investir/index.ts`: o barril reexporta
a página de forma **estática**, então importá-lo do router traria o chunk inteiro
junto e mataria o code-splitting. Confirmado no build: `dist/assets/InvestirPage-*.js`
continua sendo um chunk separado.

Resultado: **34 avisos**, e o conjunto é **idêntico ao do master** — o diff que
sobra é só deslocamento de número de linha (13,14,15 → 19,20,21), porque três
linhas de comentário entraram no `router.tsx`.

---

## 5. Verificação final — números exatos

```
npm run lint                              → 34 avisos (0 jsx-a11y)
npm run build                             → OK  (check:csp + tsc -b strict + vite + PWA)
npx playwright test --project=unit        → 99 passed
npx playwright test --project=visual --workers=1
                                          → 65 passed, 2 skipped, 0 failed  (5.7m)
tests/visual/investir.spec.ts (isolado)   → 10 passed  (eram 6)
```

### Sobre a suíte visual em paralelo

Com o número padrão de workers a suíte **flakeia**, e os testes que caem são
sempre **os antigos**, nunca os novos. Duas execuções paralelas deram falhas
diferentes:

| Execução | Falhas |
|---|---|
| paralela (3,4m) | `ditado-voz.spec.ts:80` |
| paralela (5,6m) | `ditado-voz.spec.ts:80`, `fluxo-visual.spec.ts:159`, `mare.spec.ts:279`, `mare.spec.ts:305` |
| **serial (`--workers=1`, 5,7m)** | **nenhuma** |

Cada um deles passa isolado (`ditado-voz.spec.ts` → 6 passed em 21s;
`mare -g "contraste AA"` → passed em 58s). O sintoma é de contenção: timeouts de
30s, `element is not stable`, e o conjunto de falhas muda a cada execução.

**Separação de flake e regressão, feita com o método certo:** `mare.spec.ts:279`
("calmaria") foi executado com as mudanças desta fix-wave **guardadas no stash**,
ou seja, contra o código de antes — e **falhou igual**. É condição pré-existente
do ambiente, não regressão desta entrega. Na execução serial ele passa.

A suíte cresceu 4 testes (63 → 67), o que aumenta a contenção que o próprio
`playwright.config.ts` já documenta.

## Nada continua vermelho

Os quatro portões estão verdes na execução serial, que é a mesma configuração
usada no relatório anterior desta fase (`rel-tela.md`). O único ponto de atenção
herdado é a instabilidade da suíte visual **em paralelo**, que existia antes e
não tem relação com os arquivos desta entrega.

## Fora de escopo, de propósito

- **Migration não aplicada em produção.** A 0019 (agora com o Bloco G) continua
  só provada no PGlite.
- **Sem deploy** da Edge Function `cotacoes` e sem push.
- **Sem refatorar os 6 avisos antigos** do `router.tsx` (mover as sete constantes
  `lazy()` para um módulo próprio levaria o lint a 28, mas é mexida em arquivo
  compartilhado, fora do pedido).
