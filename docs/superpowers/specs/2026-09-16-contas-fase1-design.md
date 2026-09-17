# Fase Contas — setor 12 (Financeiro), fase 1

**Data:** 2026-09-16 · **Worktree:** `contas`, branch `worktree-contas`, nascida
de `35bbef4` (o que está em produção) · **Migrations:** `0066` (verbos) e `0067`
(a fase) — ver §12.

Cobre `12.1` contas a receber, `12.3` contas a pagar, `12.4` conciliação
bancária e `12.5` fluxo de caixa. **Não** cobre `12.2` (régua de cobrança) nem
`12.6` (inadimplência) — ver §14.

---

## 1. O tamanho real desta fase, dito antes de qualquer coisa

A regra do projeto manda dizer o tamanho e não cortar o escopo sozinho. Então:

**Esta é a maior fase já encarada neste projeto.** Maior que Faturamento e maior
que Suporte. Ela faz quatro coisas que nenhuma fase anterior fez junto:

1. Introduz um conceito novo no coração do dinheiro (**saldo de título**), onde
   antes havia um booleano;
2. **Republica funções que estão em produção** — `emitir_fatura`,
   `cancelar_fatura` e `emitir_credito_de_fatura` — ensinando-as a raciocinar
   sobre saldo. Isso não é opcional: foi **medido** que sem isso elas apagam
   dinheiro recebido (§3);
3. Funde duas telas numa só, desfazendo parte de uma fusão anterior;
4. Traz importação de arquivo (OFX e CSV), que é a primeira vez que o Volt lê
   dado de fora.

Nada disso é negociável dentro do escopo escolhido pelo dono. O que é
negociável é a ordem, e ela está no plano.

## 2. A proveniência de cada decisão (não reabrir)

| Decisão | Quem decidiu | Onde |
|---|---|---|
| Tela única densa, sem abas | dono, 16/09 | mockup de fusão aprovado |
| Escopo: OFX **e** CSV | dono, 16/09 | AskUserQuestion |
| Cartão com **fatura de verdade** | dono, 16/09 | idem |
| Mínimo de `12.1` e `12.3` para alimentar a projeção | dono, 16/09 | idem |
| `transacoes` continua sendo o título; nasce `titulo_baixas` | `/conselho`, 16/09 | `memory/project_volt_modelo_de_titulos.md` |
| Aceitar a fase maior, com republicação das RPCs | dono, 16/09 | AskUserQuestion, após a prova |
| **Contas absorve Pendências** | dono, 16/09 | idem |
| App Pessoal fora de escopo nesta fase | dono, 16/09 | idem — mas ver §4.3 |

🔴 **A decisão de modelo foi PROVADA, não suposta.** A prova está em
`docs/superpowers/provas/2026-09-16-prova-titulo-baixas.md` (commit `56a04ad`) e
o inventário da absorção em
`docs/superpowers/provas/2026-09-16-inventario-absorcao-pendencias.md`.

## 3. O achado que governa o desenho inteiro

A prova mediu, em PGlite, uma baixa parcial de R$ 300 num título de R$ 1.000 e
encontrou isto:

> **Todo lugar que hoje decide por `efetivada` está perguntando "esse título é
> previsão não realizada?" — e a baixa parcial é um estado que a resposta
> booleana não alcança.**

Os quatro pontos medidos:

| Ponto | O que acontece hoje com baixa parcial |
|---|---|
| D3 de `emitir_fatura` (`0064:3790-3841`) | 🔴 chega ao `delete` de um título com R$ 300 recebidos dentro |
| `cancelar_fatura` (`0064:4069`) | 🔴 anula a fatura e os R$ 300 somem junto |
| Guarda 9/10 do crédito (`0060:1744-1753`) | 🟡 não erra falso, mas fica **cega**: aceita crédito de R$ 1.000 onde se deve R$ 700 |
| `projecaoFimDoMes` (`agregacao.ts:280-284`) | 🔴 mostra R$ 1.000 onde se deve R$ 700 |

🔴 **A causa raiz, com nome.** A perna `v_t.valor <> v_parcela.valor`
(`0064:3814`) era uma **proteção acidental**: hoje a redução parcial mexe em
`valor`, a comparação dispara e a parcela é mantida. Congelar `valor` no valor de
face apaga essa proteção. **Ninguém a escreveu de propósito, e é ela que segura a
D3 hoje.** Quem mexer aqui depois precisa saber disso.

⚠️ **A baixa TOTAL é segura** — medido: saldo vai a zero, `efetivada` vira
`true`, as guardas voltam a funcionar. É só a parcial que morde.

## 4. O modelo de dados

### 4.1 O livro de baixas

```sql
create table public.titulo_baixas (
  id              uuid primary key default gen_random_uuid(),
  espaco_id       uuid not null,
  transacao_id    uuid not null,          -- o TÍTULO (transacoes)
  data_baixa      date not null,          -- quando o dinheiro andou DE VERDADE
  valor_principal numeric(14,2) not null check (valor_principal > 0),
  juros           numeric(14,2) not null default 0 check (juros >= 0),
  multa           numeric(14,2) not null default 0 check (multa >= 0),
  desconto        numeric(14,2) not null default 0 check (desconto >= 0),
  conta_id        uuid not null,          -- em QUAL conta o dinheiro entrou/saiu
  origem          text not null,          -- 'manual' | 'ofx' | 'csv'
  fitid           text,                   -- a chave de dedup do OFX (§7)
  criado_por      uuid,
  criado_em       timestamptz not null default now()
);
```

**Por que cada coluna existe, em linguagem de negócio:**

- `data_baixa` — **o caixa é datado na baixa, não no vencimento.** Hoje virar o
  booleano deixa `data = vencimento`, o que mente sobre quando o dinheiro entrou.
  É a razão nº 1 desta fase.
- `juros`, `multa`, `desconto` — só têm onde morar na baixa. Quem paga atrasado
  paga mais, e esse "mais" não é o título.
- `conta_id` — a baixa diz **em qual conta** o dinheiro caiu. É o elo entre o
  título e a aba Contas.
- `fitid` — a chave de deduplicação do extrato (§7).

### 4.2 Saldo, e o que `efetivada` passa a ser

```
saldo_do_titulo(t) = transacoes.valor − Σ titulo_baixas.valor_principal
```

`transacoes.valor` passa a ser o **valor de face**. `efetivada` **continua
existindo** e é mantida por gatilho como projeção de `saldo <= 0` — mas 🔴 **ela
deixa de ser fonte da verdade para qualquer guarda**. Toda guarda passa a
perguntar pelo saldo. `efetivada` sobrevive para as leituras de tela que só
querem saber "já acabou?".

### 4.3 🔴 A contenção que torna "só o lado Empresa" verificável

O dono decidiu deixar o app Pessoal fora desta fase. Isso **só é seguro se for
imposto pelo banco**, não prometido em prosa — senão uma baixa num título pessoal
passa a mentir para `features/carteira`, `gastos` e `consultor`, que leem
`transacoes.valor` como "o que ainda se deve".

`espacos.pessoal` existe (`0031:128`). Então:

> **`titulo_baixas` recusa, por constraint, qualquer título cujo espaço seja
> pessoal.** Enquanto não houver baixa numa linha, `valor == saldo` e o app
> Pessoal **não muda de comportamento em nada**.

Isso é o que transforma "fora de escopo" em fato mensurável. Sem essa trava, a
decisão do dono vira dívida silenciosa.

### 4.4 A FK é rede, não porta

`titulo_baixas.transacao_id` com `on delete restrict`. ⚠️ A prova mostrou que,
sozinha, ela transforma o problema num erro de banco na cara do usuário
(`23001` no PGlite / `23503` em produção). **A porta são as guardas das RPCs
(§5); a FK é a rede para quando alguém achar um caminho que ninguém previu.**
É a doutrina do projeto: *constraint é rede, não porta*.

## 5. O que muda no que está em produção

Três republicações, todas na mesma transação, com a rede de asserção que a
`0064` inaugurou (**uma assinatura por nome** em `pg_proc` e **marcador
`-- 0067 `** na primeira linha do corpo, lido por `pg_get_functiondef`).

| Função | O que passa a fazer | Por quê (domínio) |
|---|---|---|
| `emitir_fatura` (D3) | título com **qualquer baixa** é **MANTIDO e contado**, nunca apagado | dinheiro que entrou não se desfaz — é o mesmo desvio deliberado que a D3 já faz para `efetivada` (`0064:3804-3810`) |
| `cancelar_fatura` | recusa com `55000` e mensagem de domínio se **qualquer** título da fatura tiver baixa | *"fatura com dinheiro recebido não se anula, se credita"* — a regra já existe, só estava cega à baixa parcial |
| `emitir_credito_de_fatura` | guarda do teto passa a usar o **saldo real** (face − baixas) | não se credita mais do que o cliente ainda deve |

🔴 **A mensagem tem de ser objeção de domínio, não erro de FK.** O usuário
precisa ler *"esta fatura tem R$ 300 já recebidos"*, nunca
*"violates foreign key constraint"*. Isso é critério de aceite, não acabamento.

⚠️ **`0063`/`0064` provaram que republicação exige `drop function if exists` da
assinatura antiga na mesma transação** — sem ele, `create or replace` cria
**sobrecarga viva** com a regra velha ainda chamável. Ver a memória da fase
Suporte.

## 6. A tela: Contas absorve Pendências

Tela única densa, a partir do mockup de fusão aprovado
(`scratchpad/bakeoff-contas/fusao/contas.html`), na linguagem visual de
terminal financeiro já aprovada em 31/08.

**Seis blocos empilhados:**

1. **Posição de caixa** — saldo por conta, saldo consolidado e a diferença entre
   efetivado e projetado. ⚠️ **Com carimbo de horário em cada número** — saldo
   das 7h ao lado de dado ao vivo, sem dizer a hora, faz alguém pagar errado.
2. **A pagar e a receber** — o que era Pendências, com as faixas de aging reais
   (`lib/aging.ts:33-47`: a vencer, vence em 5, vencido 30, vencido 60, +60) e
   os três totalizadores do cabeçalho preservados.
3. **Extrato da conta selecionada**, com filtro de período, busca e a origem de
   cada movimento (categoria, setor, e se nasceu de fatura, pedido ou chamado).
4. **Conciliação** (`12.4`) — §8.
5. **Fluxo de caixa** (`12.5`) — projeção em **janela móvel de 13 semanas**, o
   padrão de tesouraria, com o ponto em que o saldo fica negativo.
6. **Cartão de crédito** — §9.

### 6.1 O conserto que apaga o LED de "em desenvolvimento"

🔴 O selo de WIP da aba Contas **não é sobre a aba Contas**.
`itensDeNavegacao.ts:41-47` documenta o motivo real: `LinhaRapidaLancamento`
**sempre grava na primeira conta da lista, sem seletor** — empresas com mais de
uma conta veem as outras paradas no saldo inicial.

**Consertar isso (seletor de conta na linha rápida) é condição para apagar o
LED**, e é o que de fato responde à queixa que abriu esta fase.

### 6.2 Os cinco pontos onde a absorção quebra primeiro

Detalhe e linhas no inventário; resumo do que o plano tem de tratar **antes** de
apagar qualquer arquivo:

1. `cabecalhos-empresa.spec.ts:35-51` lê os arquivos por **nome cravado** —
   apagar `PendenciasPage.tsx` mata o teste em `readFileSync`, por sumiço, não
   por regressão. É o primeiro a cair e o que menos explica o porquê.
2. `contraste-tokens.spec.ts:425-480` — Pendências é a **única** cobertura do
   token `--alerta` na `FaixaDeAging`.
3. Os **três redirects antigos** (`empresaPagar`/`empresaReceber`/
   `empresaConciliacao`, `router.tsx:682-690`) vêm de uma absorção anterior
   (`f0bfbec`) e têm teste dedicado (`empresa-vistas.spec.ts:174-197`).
   **Agora somam um quarto destino.** Não podem quebrar de novo.
4. A contagem de itens da nav está **cravada** (`empresa-shell.spec.ts:46-47`),
   e a ordem de foco por Tab também (`nav-retratil.spec.ts:122-127`).
5. `AgendaVencimentos.tsx:54` linka do Painel para as sub-abas.

⚠️ `AddContaDialog` e `ExcluirDialog` são **compartilhados com o app Pessoal**
(`AjustesPage`). Mexer neles toca as duas metades do produto.

## 7. Importação de extrato (OFX e CSV)

- **OFX 1.x é SGML e 2.x é XML** — o leitor precisa dos dois.
- 🔴 **`FITID` é a chave de deduplicação**, dentro do arquivo e entre arquivos.
  Reimportar o mesmo extrato não pode duplicar nada.
- **O arquivo é lido no navegador** e nunca sobe para o servidor inteiro — só as
  linhas que viram baixa. Extrato bancário é o dado mais sensível do produto.
- **CSV não tem FITID.** Para CSV a identidade é `(conta, data, valor,
  descrição)` normalizada, e a tela **diz ao usuário** que a garantia é mais
  fraca — sem fingir que é igual.
- Importar **não** dá baixa sozinho: gera **sugestões** de conciliação (§8).

## 8. Conciliação (`12.4`)

Hoje `12.4` é 🟡 *"baixa manual, sem comparar contra extrato"*. O que muda:

- Cada linha do extrato é casada contra uma **baixa** — é por isso que o livro
  de baixas precisa existir para `12.4` sair do zero.
- A conciliação guarda **o saldo informado pelo banco**, **a data em que bateu**
  e **quem conciliou** — a "amarração do saldo do banco" do padrão de tesouraria.
- A tela mostra o que ainda não bateu e **quanto falta fechar**.

## 9. Cartão de crédito com fatura

- Cartão é **conta de passivo**, separada de contas a pagar — não é conta com
  saldo negativo solto.
- **Data de fechamento × data de vencimento** (o vencimento cai ao menos ~25
  dias depois da compra, pelo padrão do mercado brasileiro).
- **Regime de competência: a compra é lançada na data da transação**, não na do
  pagamento da fatura.
- Pagar a fatura é uma **transferência** (§10), não dois lançamentos soltos.

## 10. Transferência entre contas

Hoje **não existe**, e por isso pagar a fatura do cartão vira dois lançamentos
que se anulam. Passa a ser operação de primeira classe: **duas pernas amarradas
numa função do banco**, que nascem e morrem juntas. Transferência **não é
receita nem despesa** e não pode aparecer na DRE nem no fluxo como tal.

## 11. Contas a pagar (`12.3`) e a contraparte

`12.3` está 🟡 com o motivo escrito no mapa: *"falta título a pagar com
fornecedor e origem"*. **Não existe `create table` de fornecedor em migration
nenhuma** — a palavra só aparece em comentário.

Então esta fase cria a **contraparte** (fornecedor) no mínimo necessário para o
título a pagar ter origem. Isso é escopo novo, não modelo novo: a pagar e a
receber usam o **mesmo** modelo de título e de baixa, porque
`agregacao.ts:280-284` já separa os dois pelo `tipo` da mesma linha.

## 12. Numeração das migrations

🔴 **A `0065` está reservada para a campanha Controladoria** (dívida 242, memória
da fase Suporte) — embora o worktree dela ainda não a tenha escrito. Esta fase
toma **`0066`** (verbos) e **`0067`** (a fase), e isso precisa ser **combinado
com quem tocar a Controladoria antes de aplicar**.

O par verbo/fase em migrations separadas é obrigatório: `55P04` — valor novo de
enum não é utilizável na mesma transação que o cria. Aconteceu em `0056`,
`0059`, `0061` e `0063`, e vai se repetir aqui.

## 13. A rede de testes

- **`unit`** nas puras e nas RPCs via PGlite (`bancoComMigrationsReais()`).
- **Os quatro casos da prova viram teste permanente**, não descartável: a D3 com
  baixa parcial, o void com baixa parcial, o teto do crédito e a projeção.
  ⚠️ **Eles hoje passam provando que o modelo quebra.** Depois da fase, passam
  provando que foi consertado — e é a mesma asserção, com o sinal trocado.
- **Um** teste de fumaça de browser da tela nova, sem simular ponteiro.
- ⚠️ Todo `expect` negativo precisa de **âncora positiva**: provar primeiro que o
  cenário montou.
- ⚠️ `23001` (PGlite, PG 18.3) **e** `23503` (produção, PG 17.6) nas violações
  de FK.

## 14. O que esta fase NÃO faz

- **`12.2` régua de cobrança** e **`12.6` inadimplência** — dívida 204 as nomeia
  como *"o próximo buraco visível depois desta fase"*, e a dívida 197 manda a
  baixa parcial *dentro* de um título para `12.x`. Sem agendador, lembrete
  automático não existe (mesma quinta porta das dívidas 145/146/167/180).
- **O app Pessoal** — fora por decisão do dono, e contido por constraint (§4.3).
  🔴 **Fica como dívida:** as ~65 outras ocorrências de `efetivada`/`valor` nos
  25 arquivos não foram varridas, e a prova declarou isso como não coberto.
- **Paginação e agregação no banco** — é a fase Escala 1, pausada pelo dono, com
  spec e plano prontos. ⚠️ Mas o teto de **1.000 linhas do PostgREST é medido e
  real**: a projeção de 13 semanas e o extrato desta fase **não podem** somar
  lista crua no cliente sem cair nele.
- Emissão de NFS-e, envio de e-mail, e qualquer coisa que exija provedor externo.
