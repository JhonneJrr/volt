# Correções do plano — rodada 1 (16/09, sobre `c59e84a`)

Duas auditorias independentes (assento externo + revisor interno) sobre o plano
de 9.744 linhas. **4 críticos do externo, 21 achados do interno.** A maioria é
da mesma família: **o plano foi escrito em quatro frentes e elas não se viram
escrever.**

## Já corrigido antes desta lista

- ✅ **B1 — o marcador da `0067`** (`ca04087`): 17 corpos escreviam `--  0067 `
  (dois espaços) e todas as asserções procuram `-- 0067 ` (um). O `like` não
  casa, `M-B` contaria zero e **a migration abortaria inteira**. Normalizado, e
  a Global Constraint ganhou a nota com o contraste `0064:2813` (comentário) ×
  `0064:2930` (marcador).

---

## CRÍTICOS — nenhum destes pode sobrar

### K1 🔴 A view `titulos_em_aberto` nasce e **ninguém a lê** (o mais caro)

Apontado pelas **duas** auditorias, de forma independente.

O bloco Interfaces manda: *"`lib/` lê o saldo **dela**, nunca de `transacoes`
cru, e **nunca** o deriva somando baixas no cliente"*. A **T15** faz exatamente
o proibido:

```ts
const COLUNAS_EM_ABERTO = '... titulo_baixas(valor_principal, desconto)';
// .from('transacoes') ... saldo: saldoDoTitulo(face, baixas)
```

E o teste da própria T15 **sela a violação como contrato**:
`expect(TITULOS).toContain('titulo_baixas(valor_principal, desconto)')`.

**Por que é o mais caro:** é o único achado **silencioso**. Todo o resto faz
barulho — a migration aborta, o `tsc` quebra, um teste fica vermelho. Este passa
no lint, no build, na suíte e na tela, e só aparece quando a empresa cruza 1.000
linhas entre títulos e baixas — quando o a-pagar e o a-receber passam a somar
**uma amostra**, com um número plausível e menor que o real. **É dinheiro
errado, não tela errada**, e alguém decide pagamento em cima dele.

**A causa:** a T12-bis foi acrescentada **depois** de a Onda C já estar escrita.
A view foi retroajustada; as ondas que a motivaram nunca foram reescritas.

**Correção:** T14, T15, T16, T21 e T23 leem `public.titulos_em_aberto`. Apagar
o auxiliar `saldoDoTitulo` do cliente e **os testes que selam a violação**.

### K2 🔴 T9 usa `transferencia_id`, que só nasce na T10

`gerar_fatura_de_cartao` soma o ciclo com `and t.transferencia_id is null`. A
nota da T9 diz *"a T10 tem de existir antes de qualquer execução… se alguém
rodar a T9 **depois de reordenar**"* — **mas nenhuma reordenação é necessária:
a T9 vem antes da T10 na ordem escrita**, e o Step 5 dela roda o teste.

**O perigo real** é o conserto curto: o implementador vê `42703` onde o plano
promete verde, lê "não reordene" (que não se aplica) e **apaga a perna
`and t.transferencia_id is null`** — aí o pagamento da fatura entra na fatura
seguinte, calado.

**Correção:** a coluna `transacoes.transferencia_id` nasce **no bloco de
schema**, antes da T9. A T10 passa a só criar a RPC e o recorte.

### K3 🔴 `usePosicaoDeCaixa`: assinatura e nomes divergentes entre T15 e T21

T15 produz `usePosicaoDeCaixa()` sem argumento e devolve **camelCase**
(`saldoEfetivado`, `entraNoTotal`). T21 consome `usePosicaoDeCaixa(espacoId)` e
lê **snake_case** (`l.saldo_efetivado`, `l.entra_no_total`).

**Na prática:** `tsc` quebra; e se alguém corrigir só a chamada,
`l.entra_no_total` é `undefined`, o `filter` esvazia e **Efetivado/Projetado do
bloco 1 mostram R$ 0,00** com os cartões preenchidos ao lado.

### K4 🔴 `aoBaixar` recebe só `id`, e o "Conferir" precisa de `conta_id` e `saldo`

T21 fixa `aoBaixar: (t: { id: string }) => void`; a T23 escreve o handler
esperando `{ id, conta_id, saldo }` e diz que o saldo vem de
`titulos_por_faixa` — que é **balde agregado**
(`returns table (faixa, quantidade, total)`), não devolve linha.

**Na prática:** o "Conferir" de um clique (decisão §6.3) não tem de onde tirar
nem o saldo nem a conta. O caminho curto é somar no cliente de novo (K1) ou
mandar valor de face — que a perna 4 do gatilho recusa. **A fonte é
`titulos_em_aberto`.**

### K5 🔴 `useEstornarBaixa` é chamado sem `baixaId`

T15 exige `{ baixaId, transacaoId }`; a T23 chama `estornar.mutate({ transacaoId: id })`.
Resultado: `p_baixa` nulo → `22023`. E **o plano não define nenhuma leitura que
diga qual baixa estornar a partir do id do título** — desmarcar o checkbox
(dívida 24, §6.3) fica sem caminho.

### K6 🔴 `BaixaInput.data` volta a ser `string` na T14

O contrato diz `string | null`, com a nota de que `null` = hoje resolvido pelo
banco. A T14 escreve `data: string`, e a T23 ainda **cita o contrato errado**
para se justificar.

**Na prática:** o tipo proíbe o `null` que a RPC foi desenhada para receber, e o
contorno curto é `new Date()` — o fuso do navegador, **exatamente o defeito que
esta fase existe para não cometer**.

### K7 🔴 `fornecedores` nasce impossível de escrever

O `BLOCO 8A` cria quatro policies e **nenhum `grant`**. A `0055:98-103` é
explícita: *"toda migration futura que criar tabela destinada a escrita pelo
cliente TEM DE DECLARAR `grant select, insert, update, delete … to
authenticated`"*, e a irmã `clientes` faz isso em `0052:269`.

A T11 **afirma o contrário do que entrega** — diz que fornecedores não é selada
de propósito, e entrega sem porta. É o defeito "inalcançável por omissão" que a
própria tarefa cita para se justificar. E o `M-D` não pega, porque
`fornecedores` está deliberadamente fora da lista dele.

### K8 🔴 Os quatro casos da prova: só um é virado, e os outros três morrem antes

A spec §13.1 manda virar os quatro. O plano só toca **P4**.

Pior: `prova-titulo-baixas.spec.ts` aplica à mão o
`RASCUNHO-titulo-baixas.sql`, que tem `create table **if not exists**` e
`data_baixa date not null **default current_date**`; a fábrica insere **sem** a
coluna. O `BLOCO 1` da `0067` cria `data_baixa` **sem default**.

**Na prática:** assim que a T2 entra, o `if not exists` vira no-op, a tabela viva
é a da `0067` e **a prova inteira morre em `23502`** (ou no `22023` do gatilho).
Depois da T5, P1/P2/P3 — que asseram o comportamento quebrado — ficam vermelhos
por estarem certos ao contrário. E os **três portões** que mandam rodar o projeto
`unit` inteiro prometem verde. Não há como.

### K9 🔴 `fechar_conciliacao` não exige escopo `tudo`

`abrir_conciliacao` exige; `fechar_conciliacao` recalcula
`saldo_efetivado_da_conta` sem exigir. Como essa função copia o predicado da
policy, para quem tem escopo de **setor** ela devolve saldo **recortado**.

**Na prática:** um usuário com alçada restrita fecha caixa contra saldo parcial e
**grava uma diferença falsa no histórico auditado**. A própria T8 escreve o
motivo — e não aplica na segunda função.

### K10 🔴 `pagar_fatura_de_cartao` existe e ninguém a chama

A T10 cria a RPC (e explica que `fatura_de_cartao` é selada, *"sem esta função a
fatura nasceria impagável"*). A T15 não cria serviço nem hook, e a **T22 liga o
botão "Pagar fatura" direto na transferência genérica**.

**Na prática:** o saldo é transferido, mas `paga_em` nunca é preenchido — a
fatura fica **eternamente não paga** no banco.

### K11 🔴 `protegido` diverge entre o BLOCO 9 (T6) e o `M-K` (T13), e o `M-K` fica duplicado

T6 usa `where nivel = 1 and protegido` (idioma literal de `0064:5033-5041`);
a T13 manda trocar por `where c.nivel = 1` **sem `protegido`**, e acrescenta um
**segundo** `M-K` ao mesmo `do $$`.

Medido: `cargos.nivel` é `integer not null default 5` com `check (nivel >= 1)`
(`0044:43-46`); só o Admin da `0050` nasce `protegido`. **Cargo nível 1 não
protegido é estado possível no cliente.**

**Na prática:** com o BLOCO 9 em `protegido` e o `M-K` sem, **a migration aborta
em produção** em qualquer empresa com cargo nível 1 próprio. Trocando como a T13
manda, os dois verbos caem calados em cargos que o cliente criou.

---

## IMPORTANTES

| # | Defeito | Consequência |
|---|---|---|
| I1 | `TituloEmAberto` tem **três formas** (Interfaces, view da T12-bis, T14); `valor_de_face` não existe em nenhuma implementação e `criado_em` não existe na view | `tsc` quebra ou campo vem `undefined` |
| I2 | `Fornecedor.ativo` está no tipo e no `select` da T15, **mas não no `create table`** | teste da T14 vermelho e `42703` na primeira carga |
| I3 | Dependência circular: T15 importa `saldoDoTitulo` de `agregacao.ts`, que é da T16 (posterior) | o `Step 11: Portão de tipo` da T15 não tem como passar |
| I4 | T16 troca `pendentes` para `TituloEmAberto` e quebra `fatosDoPeriodo.ts:139` e `AgendaVencimentos.tsx:12`, **não listados em Files**; agravado porque a T10 torna `transferencia_id` obrigatório em `Transacao` | dois consumidores silenciosamente incompatíveis |
| I5 | A nota de ordem da T4 nomeia **T10** (é a **T7**) e manda o bloco antes do `BLOCO 3` (a T7 diz antes do `BLOCO 5`). O bloco Interfaces do topo rotula errado três grupos | quem for procurar a resposta na T10 usa a "saída de emergência" errada |
| I6 | `migration-0067-assercoes.spec.ts` é consumido pela T13 e **nenhum Step da T6 o escreve** | T13 começa importando o que não existe |
| I7 | O teste da T12 chama `public.hoje_no_espaco()` **como `authenticated`** — revogada em `0064:4912`. **Medido em PGlite: `42501`** | a armadilha que o plano documenta em cinco lugares, cometida no próprio teste |
| I8 | `expect(fe[0].r.fechada_em).not.toBeNull()` **passa com `undefined`** | verde falso se a chave não existir no jsonb |
| I9 | `numeric` dentro de `jsonb` volta **número**, não string; T4 e T8 asseram `'900.00'` e `'20.00'` | vermelho; e diverge dos testes de `returns numeric` da T3, que estão certos |
| I10 | `M-C` e `M-D` contam tabelas **sem** RLS/selagem — **tabela que não existe conta zero e passa** | a asserção não detecta bloco que caiu fora da transação |
| I11 | A âncora do teste de verbos da T13 (`count(*) > 0` em `cargos`) **não monta em base limpa** — `bancoComMigrationsReais()` sobe sem espaço | âncora falha por tabela vazia; e o `M-K` é vacuamente verdadeiro em PGlite |
| I12 | O bloco 2 da T21 lê `useTransacoes(...)` e **não** `titulos_por_faixa`; o teste mocka `transacoes` e **assere a leitura antiga** | `titulos_por_faixa` é construída, testada, protegida — e nunca ligada (spec §6.7 não cumprida) |
| I13 | ~12 fábricas (`semearTitulo`, `semearFaturaEmitida`, `baixar`, `emitir`…) são usadas em cinco arquivos e **não têm corpo em lugar nenhum**; a Global Constraint proíbe importar de `.spec.ts` | cada uma teria de ser reescrita idêntica em três arquivos, sem o plano dizer |
| I14 | `criarUsuario(db, 'a@teste.dev')` volta na **T25** (fora do raio da errata) | assinatura errada |
| I15 | `uq_fornecedores_espaco_id` é criado como alvo de FK composta que a própria tarefa **não cria** (e o comentário diz que é impossível) | índice sem alvo e sem asserção |

---

## O que as auditorias confirmaram como CERTO (não mexer)

- As **cinco faixas de aging** e os cortes `>5`, `>=0`, `>=-30`, `>=-60` são
  cópia exata de `aging.ts:33-47`.
- O **predicado da policy de `select` de `transacoes`** está escrito literal e
  completo, e bate com `0032:286-296` (a versão viva — a `0040` não republica).
- A **T20 protegeu os cinco pontos** de quebra antes da T23.
- A **T16 lista todos os chamadores** de `projecaoFimDoMes` (`PainelPage.tsx:159`
  e `fatosDoPeriodo.ts:145` são os únicos de produção).
- **`titulos_em_aberto` é o ponto mais bem protegido do plano**: `security_invoker`,
  teste de vazamento, asserção `M-L` **e** sonda negativa. O problema é só que
  ninguém a lê (K1).
- A ordem final dos blocos da `0067` **fecha para a criação**.
