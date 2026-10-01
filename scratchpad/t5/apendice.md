
---
---

# Relatório de conserto — rodada 1 da revisão da T5

**Escopo:** IMPORTANT 1 e MINOR 3. **IMPORTANT 2 não foi tocado** — `migration-0060.spec.ts`
continua intocado e passou para a T6, por decisão do coordenador.

## IMPORTANT 1 — o DARF do IRRF de 1% agora é NULO, não `'1708'`

**O que mudou** (`supabase/migrations/0062_fiscal.sql`, `emitir_fatura`):

- duas constantes novas no `declare`:
  - `c_irrf_servicos constant numeric := 0.015;` — a alíquota de **serviços profissionais**
    (RIR/2018 art. 714), que é o discriminador de **qual guia** o tomador recolhe;
  - `c_darf_incerto constant text := U&'confirme o c\00F3digo do DARF com o contador';`
- o cursor do laço de retenção passou a ler `ft.aliquota`;
- `origem_metadata` ganhou o **par** `darf` / `darf_observacao`, e **sempre um dos dois é nulo**:

```sql
'darf',      case
               when v_r.trib = 'csrf' then c_darf_csrf
               when v_r.trib = 'irrf'
                    and v_r.aliquota = c_irrf_servicos then c_darf_irrf
               else null
             end,
'darf_observacao',
             case
               when v_r.trib = 'irrf'
                    and v_r.aliquota <> c_irrf_servicos
               then c_darf_incerto
               else null
             end,
```

**ISS fica com os DOIS nulos** — guia municipal, e mandar "confirme o DARF" ali seria falar do
documento errado.

**Sobre o literal `0.015` em `emitir_fatura`**, escrito também no comentário do arquivo: ele
não é alíquota de cálculo aqui — **não multiplica nada**, e nenhum valor desta função muda por
causa dele; ele só **compara**, para escolher a guia. É por isso que ele não pode morar em
`calcular_tributos_da_fatura`: lá ele *seria* alíquota, e a asserção 16 derruba a migration se
qualquer uma das quatro aparecer naquele corpo — com razão. **A saída limpa continua sendo a
coluna `irrf_codigo_darf` em `parametros_fiscais`**, que é mudança de schema fora desta tarefa
e que o coordenador vai numerar como dívida no fecho.

⚠️ **A metade da `fatura_tributos.explicacao` NÃO foi feita, e o motivo é estrutural.** A
`explicacao` nasce dentro de `calcular_tributos_da_fatura`, e a frase da spec só poderia entrar
lá com uma comparação contra `0.015` — que é **exatamente** o que a asserção 16 aborta.
Escrevê-la só em `emitir_fatura` (por `update` na linha já gravada) criaria a divergência que
esta fase existe para impedir: a emissão diria "confirme o DARF" e as duas prévias não. A frase
ficou, então, **no mesmo lugar em que o `darf` mora** — `origem_metadata`, ao lado do nulo que
ela explica —, que é quem o `11.5` vai ler para montar a guia. Com a coluna `irrf_codigo_darf`
a frase migra para a conta e as três portas passam a dizê-la juntas.

**Cobertura (as duas metades no mesmo `it`, dentro do caso 4):** com `irrf_aliquota = 0.015`
→ `darf = '1708'` e `darf_observacao` nula; com uma **segunda vigência** de
`irrf_aliquota = 0.01` (serviços do art. 716) → `irrf.valor = 100.00`, `darf` **nula** e
`darf_observacao = 'confirme o código do DARF com o contador'`. **Âncora oposta obrigatória:**
o CSRF do mesmo documento continua `'5952'` com observação nula — sem ela, um `darf` nulo em
*toda* retenção passaria nas duas asserções de cima.

### Sonda de falso verde — o caso 4 pode ficar VERMELHO

Mutação: `when v_r.trib = 'irrf' then c_darf_irrf` (afirma 1708 para todo IRRF, o estado
anterior ao conserto).

```
===== SONDA c4 (caso 4:) =====
Error: expect(received).toBeNull()
Received: "1708"
1 failed
```

Arquivo restaurado (`diff -q` contra a cópia boa: idêntico).

## MINOR 3 — a base da prévia é a soma dos itens JÁ ARREDONDADOS

**O que mudou** (`previa_de_fatura`, metade 5): `round(sum(x.valor), 2)` →
**`round(sum(round(x.valor, 2)), 2)`**. O `round` de dentro espelha o typmod da coluna
`fatura_itens.valor numeric(14,2)`, que é o que a emissão soma; o de fora fica, porque `sum()`
de `numeric` não herda typmod.

**Caso 40, novo** (fora da spec — divergência registrada: o arquivo vai a **37** `it()` agora e
a **42** no fim da T6; 🔴 **a T13 tem de atualizar o piso**, que o plano escreveu como 41):
quatro avulsos de sub-centavo em **dois** vencimentos, montados para que os erros **se
cancelem no total**:

| Grupo | Itens | Item a item (emissão) | Somando cru (prévia sem o conserto) | Erro |
|---|---|---|---|---|
| venc. 1 | 1000,005 + 1000,005 | 1000,01 + 1000,01 = **2000,02** | round(2000,010) = **2000,01** | +0,01 |
| venc. 2 | 1000,004 + 1000,004 | 1000,00 + 1000,00 = **2000,00** | round(2000,008) = **2000,01** | −0,01 |
| **total** | | **4000,02** | **4000,02** | **0** |

É por isso que a conferência do passo 7 (`55000`) **passa** e a divergência por grupo fica
muda. O caso afirma: (a) as bases gravadas por vencimento são `['2000.02', '2000.00']` e o
total é `4000.02` — a âncora de que **a armadilha está armada**; (b) as duas portas concordam
**linha a linha** (`comparavel`), inclusive na `base`; (c) o `liquido_previsto` da prévia é o
líquido gravado.

### Sonda de falso verde — o caso 40 pode ficar VERMELHO

Mutação: `round(sum(round(x.valor, 2)), 2)` → `round(sum(x.valor), 2)` (o estado anterior).

```
===== SONDA c40 (caso 40:) =====
Error: expect(received).toEqual(expected) // deep equality
- "csrf | retido | 2026-09-19 | - | 2000.02 | ... CSRF 4,65% sobre R$ 2.000,02 ..."
- "csrf | retido | 2026-10-19 | - | 2000.00 | ... CSRF 4,65% sobre R$ 2.000,00 ..."
+ "csrf | retido | 2026-09-19 | - | 2000.01 | ... CSRF 4,65% sobre R$ 2.000,01 ..."
+ "csrf | retido | 2026-10-19 | - | 2000.01 | ... CSRF 4,65% sobre R$ 2.000,01 ..."
- "irrf | retido | 2026-09-19 | - | 2000.02 | ... IRRF 1,50% sobre R$ 2.000,02 ..."
- "irrf | retido | 2026-10-19 | - | 2000.00 | ... IRRF 1,50% sobre R$ 2.000,00 ..."
+ "irrf | retido | 2026-09-19 | - | 2000.01 | ... IRRF 1,50% sobre R$ 2.000,01 ..."
+ "irrf | retido | 2026-10-19 | - | 2000.01 | ... IRRF 1,50% sobre R$ 2.000,01 ..."
1 failed
```

⚠️ Note que a **`explicacao`** diverge junto — é o sintoma que o operador veria na tela: a
prévia dizendo "sobre R$ 2.000,01" nos dois vencimentos e a ficha da fatura dizendo 2.000,02 e
2.000,00. Arquivo restaurado (`diff -q`: idêntico).

## Testes que cobrem o código alterado

```
$ cd app && npx playwright test --project=unit tests/migration-0062.spec.ts --reporter=line
  ...
  [36/37] [unit] › tests\migration-0062.spec.ts:2931:1 › caso 34: o gestor setorial le o quadro
          fiscal INTEIRO da fatura do setor dele -- inclusive os INCIDENTES de setor nulo
  [37/37] [unit] › tests\migration-0062.spec.ts:3014:1 › caso 40: a base por titulo e a soma
          dos itens JA ARREDONDADOS -- previa e emissao nao divergem por sub-centavo
  37 passed (2.8m)
```

`npm run lint` — zero avisos em `migration-0062.spec.ts`, zero `jsx-a11y`.
`npm run build` — limpo. O hook de `pre-commit` rodou os dois de novo.

**`migration-0060.spec.ts` não foi tocado** (IMPORTANT 2) e continua com os 8 vermelhos do
fail-closed, agora com dono na T6.

## Arquivos alterados nesta rodada

- `supabase/migrations/0062_fiscal.sql` — `emitir_fatura` (constantes, cursor,
  `origem_metadata`) e `previa_de_fatura` (o `round` de dentro).
- `app/tests/migration-0062.spec.ts` — `Retencao.darf_observacao`, `retencoesDa`, a segunda
  metade do caso 4 e o **caso 40**.

**Nada foi enviado a produção.**
