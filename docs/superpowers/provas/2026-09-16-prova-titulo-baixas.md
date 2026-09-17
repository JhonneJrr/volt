# Prova descartável — o título continua em `transacoes`, o livro de baixas nasce ao lado

**16/09/2026** · worktree `worktree-contas`, nascida de `35bbef4` (o que está em
produção hoje) · nada aplicado em produção, nada empurrado.

## O que era para provar

O conselho de hoje fechou a "terceira forma": `public.transacoes` continua sendo
o título, nasce `public.titulo_baixas`, `transacoes.valor` passa a ser o **valor
de face**, o saldo vira `valor − Σ baixas`, e `efetivada` é **mantida como
projeção de `saldo <= 0`** — justamente para não mexer nas 69 ocorrências de
`efetivada` em 25 arquivos.

Cenário único de todos os testes: **título de R$ 1.000, baixa parcial de
R$ 300, saldo de R$ 700.**

## Veredito curto

🔴 **O modelo não se sustenta como foi deliberado.** A economia que o justificou
— "`efetivada` vira projeção e os 25 arquivos ficam como estão" — **não existe**.

`efetivada` é um booleano e **não consegue representar "parcialmente
recebido"**. A baixa parcial é um estado novo, e nos quatro pontos medidos o
código de produção decide por `efetivada` ou por `valor` — as duas colunas cuja
semântica o modelo muda. Resultado medido: **três RPCs em produção chegam a um
`delete from public.transacoes` sobre um título que tem R$ 300 de dinheiro
recebido dentro**, e a projeção do cliente passa a mostrar R$ 1.000 onde o
cliente deve R$ 700.

A baixa **total** é segura (o saldo vai a zero, `efetivada` vira `true`, as
guardas voltam a funcionar). É a **parcial** que mata — e ela é o motivo inteiro
de existir um livro de baixas.

## Os quatro pontos, um por um

### 1. Guarda 10 de `emitir_credito_de_fatura` — 🟡 sem falso positivo, mas **cega**

`supabase/migrations/0060_faturamento.sql:1744-1753` (a versão **viva** é a
republicação de `0062_fiscal.sql:2917`; a expressão é idêntica).

**A pergunta feita:** um crédito emitido *depois* de uma baixa parcial externa
levanta `55000` falso?

**Resposta medida: NÃO.** Crédito de R$ 100 sobre o título de R$ 1.000 com baixa
de R$ 300 → passa, efeito `titulo_reduzido`. A guarda compara `v_tx.valor`
(1000, o face, que a baixa **não** muda) com `v_saldo_titulo` (Σ itens 1000 −
créditos 0 = 1000). Iguais. O comentário que a defende continua honesto.

**Mas o inverso também é verdade, e é o achado:** a baixa **não entra em nenhum
dos dois lados da conta**. Nem na guarda 10, nem na **guarda 9** (o teto), que
usa o mesmo `v_saldo_titulo`. Medido:

- crédito de **R$ 1.000** (o face inteiro — **R$ 300 a mais do que o cliente
  ainda deve**) é **aceito** pelo teto e pela guarda 10;
- o efeito eleito é `titulo_removido`, que emite `delete from public.transacoes`;
- com a FK `on delete restrict`: morre em **23001** (PGlite) / **23503**
  (produção), a RPC inteira rola de volta, nenhum crédito é gravado;
- com a FK `on delete cascade`: **passa**, o título é apagado e **a baixa de
  R$ 300 vai junto, sem erro nenhum**.

Nota lateral medida: depois do crédito de R$ 100, `transacoes.valor` vira 900 e a
baixa de 300 continua — saldo real 600. Ou seja, o modelo passa a ter **duas
reduções em dois lugares** (nota de crédito escreve em `valor`; baixa escreve no
livro) e **toda RPC só enxerga uma delas**.

**Âncora de que a guarda está viva:** com o título editado à mão (`valor = 900`,
sem baixa nenhuma), o mesmo crédito levanta `55000`. O `not.toBe('55000')` acima
não está passando sobre uma guarda morta.

### 2. A D3 anti-dupla-contagem — 🔴 **QUEBRA**

`supabase/migrations/0064_suporte.sql:3790-3841`.

**Resposta medida: NÃO continua neutralizando corretamente. Ela apaga um título
com dinheiro dentro.**

Três fases, no mesmo banco:

| Fase | `parcelas_neutralizadas` | O que aconteceu |
|---|---|---|
| **controle** — sem baixa | **4** | as 4 `transacoes` apagadas. O cenário monta. |
| **baixa TOTAL** de R$ 1.000 | **3** | saldo 0 → `efetivada = true` → a D3 **MANTÉM** a parcela, pela perna "as já efetivadas ficam intactas, sempre". Seguro. |
| **baixa PARCIAL** de R$ 300 | — | **erro 23001/23503**. |

Na fase parcial as **duas** pernas de decisão da D3 dizem "previsão não
realizada, pode apagar":

- `v_t.efetivada` é `false` (saldo 700 > 0);
- `v_t.valor <> v_parcela.valor` é **falso**, porque o face continua 1000.

🔴 **A causa raiz tem nome:** a perna `v_t.valor <> v_parcela.valor` era a
**proteção acidental** que segurava esse caso. No modelo de HOJE, uma redução
parcial de título baixa `transacoes.valor` — e então aquela comparação dispara e
a parcela é "mantida". A terceira forma **congela `valor` no face**, e essa perna
**nunca mais dispara**.

Consequências medidas, nas duas escolhas de FK:

- `on delete restrict`: a emissão inteira rola de volta. **Faturar aquele
  contrato vira impossível enquanto a baixa existir** — e é um contrato que tem
  de ser faturado todo mês, para sempre. O erro que o usuário vê é um erro cru
  de FK, sem mensagem de domínio.
- `on delete cascade`: a emissão **passa**, 4 parcelas neutralizadas, o título
  apagado e **a baixa de R$ 300 desaparece do livro sem erro nenhum**. Na mesma
  rodada, a baixa **total** sobrevive — o dinheiro que some é exatamente o que
  `efetivada` não conseguia representar.

### 3. `cancelar_fatura` — 🔴 **QUEBRA, e é o caso de domínio do enunciado**

`supabase/migrations/0064_suporte.sql:4069` (a guarda 6 em `t.efetivada`;
`:4174` é o corpo da mesma função viva).

**Resposta medida: o void NÃO se comporta certo.**

- **controle** (sem baixa): anula, devolve `1`, apaga o título. ✔
- **âncora da guarda 6** (título com `efetivada = true`): recusa com **`55000`**,
  mensagem contendo "recebido". A guarda existe e funciona. ✔
- **baixa parcial de R$ 300**: a guarda 6 **não dispara** (`efetivada` é false);
  a guarda 9 **não dispara** (`valor` 1000 = Σ itens 1000); o void chega ao
  `delete from public.transacoes`.
  - `restrict`: **23001/23503**, a fatura continua `emitida` (relido). O usuário
    vê erro de banco, não a objeção de domínio.
  - `cascade`: **a fatura É anulada**, o título some e **os R$ 300 somem junto**.

🔴 Exatamente o medo do enunciado: **uma fatura com dinheiro já recebido pode ser
anulada em silêncio.** A guarda que deveria impedir isso pergunta a `efetivada`,
e `efetivada` mente sobre o título parcialmente baixado.

### 4. `projecaoFimDoMes` — 🔴 mostra **R$ 1.000**; deveria mostrar **R$ 700**

`app/src/lib/agregacao.ts:280-284`. Teste TypeScript puro, sem banco.

Medido, com o título na janela que a função conta (`data < dataInicio`):

- `aReceber = 1000`, `saldoProjetado = 1000` — o **valor de face**;
- âncora: com `efetivada: true` → `0` (a perna `if (p.efetivada) continue` está viva);
- âncora: com `valor: 700` (o modelo de HOJE, em que a redução é escrita **em
  `valor`**) → `700`, o número certo.

**A regressão não está na função.** Ela está na mudança de significado de
`valor`. A função só recebe `valor` e `efetivada`, e **nenhum dos dois carrega a
baixa**. Todo consumidor cliente que lê `transacoes.valor` como "o que ainda se
deve" passa a **superestimar o recebível** — e este arquivo tem apenas um deles.

## Saída literal do runner

```
Running 5 tests using 1 worker

  ✓  1 [unit] › tests\prova-titulo-baixas.spec.ts:354:1 › P0: o livro de baixas monta ... (7.6s)
  ✓  2 [unit] › tests\prova-titulo-baixas.spec.ts:403:1 › P1: a guarda 10 NAO levanta 55000 falso ... (6.2s)
  ✓  3 [unit] › tests\prova-titulo-baixas.spec.ts:483:1 › P2: a D3 NEUTRALIZA (apaga) a parcela ... (6.6s)
  ✓  4 [unit] › tests\prova-titulo-baixas.spec.ts:575:1 › P3: `cancelar_fatura` NAO ve a baixa parcial ... (5.9s)
  ✓  5 [unit] › tests\prova-titulo-baixas.spec.ts:632:1 › P4: `projecaoFimDoMes` soma o VALOR DE FACE ... (8ms)

  5 passed (36.4s)
```

`npx playwright test --project=unit tests/prova-titulo-baixas.spec.ts`, rodado
sozinho (nunca a suíte inteira, nunca em paralelo — `CLAUDE.md`), sem `| tail`.
`npx tsc -b` limpo; `npm run lint` sem nenhum aviso no arquivo novo.

**Os testes passam porque provam que o modelo quebra.** Verde aqui = achado
confirmado, não modelo aprovado.

### Que eles conseguem ficar vermelhos (mutação medida)

Removida a linha `await baixar(db, c, t1, 300)` do P2, o teste vai **vermelho**
na âncora `expect(await saldo(db, t1)).toBe('700.00')` — `1 failed`. Linha
restaurada e a rodada refeita verde.

## Os arquivos

- `supabase/experimentos/RASCUNHO-titulo-baixas.sql` — **não é migration**: sem
  número (a `0065` é da campanha Controladoria), fora de `supabase/migrations/`,
  não casa o padrão `^\d{4}_.*\.sql$` do arnês e **não** entra em
  `bancoComMigrationsReais()`. O teste o aplica à mão.
- `app/tests/prova-titulo-baixas.spec.ts` — 5 testes. Fábricas copiadas de
  `migration-0060.spec.ts:58-316` (**não importadas**: importar um `.spec.ts`
  registra os `test()` dele de novo).

**Armadilha do `CLAUDE.md` aplicada:** `on delete restrict` viola com **23001**
no PGlite (PG 18.3) e **23503** na produção (PG 17.6). Toda asserção de FK
aceita os dois; o `23001` é sondado uma vez e declarado como o valor **deste
runner**, não o de produção.

## O que este experimento NÃO cobriu

- **Produção.** Nada foi aplicado no Supabase. O `23503` é o código **esperado**
  em PG 17.6, não um valor medido lá.
- **As outras 65 ocorrências de `efetivada`.** Só quatro pontos foram atacados,
  os quatro nomeados no despacho. **A varredura dos 25 arquivos não foi feita** —
  e depois destes achados ela é obrigatória, porque o padrão é sistêmico, não
  local.
- 🔴 **O app pessoal ("Meus Gastos"), que divide a mesma tabela `transacoes`,
  não foi olhado uma única vez.** Ele é a metade do argumento que sustentou
  manter `efetivada`, e continua não medido.
- **Alçada e RLS de `titulo_baixas`.** A policy do rascunho é forma, não prova.
  Não existe RPC de baixar/estornar — o teste escreve no livro direto.
- **`on delete set null`** como terceira opção de FK: impossível como o rascunho
  está (`transacao_id not null`), não testado.
- **A conciliação entre nota de crédito e baixa** (as duas reduções em dois
  lugares, vista no P1) foi observada, não explorada.
- **Aging, DRE, Fita de Caixa, Agenda de Vencimentos, CSV** e o resto das telas
  que leem `valor`/`efetivada`.
- **Concorrência e travas.** O PGlite roda numa conexão só.
- `rollback`, índices e custo de `saldo_do_titulo` em volume.

## O que isto muda para quem for escrever a spec

Não é "conserte os três `delete`". O padrão medido é um só e é de desenho:

> **Todo lugar que hoje decide por `efetivada` está perguntando "esse título é
> previsão não realizada?" — e a baixa parcial é um estado que a resposta
> booleana não alcança.**

Qualquer spec da terceira forma precisa responder, antes de qualquer linha:

1. o que acontece com um título **parcialmente baixado** em cada um dos caminhos
   que hoje o apagam (`emitir_fatura`/D3, `cancelar_fatura`, a perna
   `titulo_removido` de `emitir_credito_de_fatura`) — e a resposta tem de ser
   uma **objeção de domínio**, não um erro de FK;
2. como os consumidores **cliente** passam a ler o saldo (o `valor` deixou de
   ser a resposta), incluindo os do app pessoal;
3. se `efetivada` fica mesmo, dado que ela **não codifica o estado novo** —
   e, se ficar, quem passa a ser a fonte da verdade nas guardas.
