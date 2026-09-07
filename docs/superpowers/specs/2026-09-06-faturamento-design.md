# Faturamento — a fatura, o título a receber e a nota de crédito

**Data do desenho:** 2026-09-06 · **Setor do mapa:** `10` Faturamento
(*cobrança e recorrência* → fatura e título a receber),
`docs/MAPA-DE-PROCESSOS.md:72-73` ·
**Microprocessos desta fase:** **cinco** — `10.1` identificação do evento ·
`10.2` apuração do período · `10.3` reajuste e pro rata · `10.4` emissão da
fatura · `10.5` créditos e estornos ·
🔴 **`10.6` envio ao cliente FICA DE FORA** (§1.1) ·
**Pré-requisito:** Contratos fase 2
(`docs/superpowers/specs/2026-09-05-contratos-fase2-design.md`), cuja migration
`0058` está 🔴 **APLICADA EM PRODUÇÃO em 06/09 — 40 de 40 instruções numa
transação** (commit `a1fda0f`) ·
**Caminho:** arquitetural (**uma** migration — `0059_faturamento.sql` —, **três**
tabelas novas, **uma** coluna nova numa tabela da fase de Vendas, **nenhum** enum
novo, **nenhum** verbo novo, **três** RPCs `security definer` novas, **uma** aba
nova) · **Estado:** ✅ **DESENHADA.** Nada implementado.

> ## 🔴 O que esta fase é, em uma frase
>
> **Ela transforma previsão em dívida do cliente.** `contrato_cobrancas` (a
> régua da `0058`) é **previsão**; `transacoes` é o caixa gerencial. Faturamento
> é a ponte entre as duas, e a ponte tem **três** direções: emitir (a fatura
> nasce e o título a receber com ela), anular (a fatura nunca existiu e o título
> some) e creditar (a fatura existiu, o dinheiro volta ou some do que se deve).
>
> 🔴 **Nada foi implementado.** Nenhuma migration escrita, nenhum teste rodado.
> Esta spec **não** é o plano — o plano vem depois, em
> `docs/superpowers/plans/`.

**Mapa das seções:** §1 escopo e as quatro decisões do dono · §2 o que a `0058`
deixou pronto · §3 a arquitetura, e por que três tabelas · §4 as cinco perguntas
que esta spec responde · §5 schema (`0059`) · §6 `10.1` e `10.2` · §7 `10.3`
reajuste e pro rata · §8 `10.4` emissão · §9 `10.5` créditos e estornos ·
§10 UI · §11 verificação e aplicação · §12 riscos · §13 dívidas ·
§14 assumido, revisar · §15 fecho e roteiro manual.

---

## 1. Escopo — as quatro decisões do dono, fechadas em 06/09

> ⚠️ **Estas quatro não se reabrem, não se "melhoram" e não recebem
> alternativa.** O que esta spec decide sozinha está em §14, com o custo de
> reverter.

| # | A decisão | Onde ela vira desenho |
|---|---|---|
| **D1** | **Escopo é `10.1` a `10.5`.** Identificação do evento, apuração do período, reajuste e pro rata, emissão da fatura, créditos e estornos | §6, §7, §8, §9 |
| **D2** | 🔴 **Emitir a fatura GRAVA um título a receber** — nasce uma `transacao` com `efetivada: false`, no mesmo molde que `pedido_parcelas.transacao_id` já usa | §5.1, §8.4 |
| **D3** | 🔴 **A primeira fatura do contrato CANCELA as parcelas não efetivadas do pedido de origem** — e as **já efetivadas ficam intactas, sempre** | §8.5 |
| **D4** | 🔴 **`10.6` (envio ao cliente) fica FORA** | §1.1 |

### 1.1 🔴 `10.6` envio ao cliente — FORA, e o motivo escrito

**O que ficaria de fora do sistema:** o cliente não recebe nada do Volt. A
fatura existe, tem número, tem título a receber e tem PDF nenhum: quem manda é a
pessoa, pelo canal que já usa.

**Por que é fase própria, e não "meia hora a mais":** enviar de verdade exige
**provedor de e-mail** (conta, custo e limite de envio), **domínio verificado**
(SPF, DKIM e DMARC, sem os quais a fatura cai em spam e ninguém descobre),
**fila de reenvio** com estado por destinatário — e um agendador, que este
sistema **não tem** (dívidas 145/146/167/180, a mesma ausência pela quinta
porta). São três dependências externas e um mecanismo que não existe.

🔴 **A obrigação desta fase a respeito de `10.6`, e ela não é opcional:**

| Onde | O que tem de estar escrito |
|---|---|
| `docs/MAPA-DE-PROCESSOS.md`, linha do setor `10` | **`10.6` marcado como NÃO COBERTO**, com o motivo em uma linha — provedor de e-mail, domínio verificado e fila de reenvio |
| `docs/ROADMAP-EMPRESA.md` | **dívida 187** (§13) |
| A ficha da fatura (§10.3) | **nenhum botão de enviar.** ⚠️ Botão desabilitado com *"em breve"* é pior que botão nenhum: ele promete data |

⚠️ **A leitura fechada é `10.1`–`10.5`.** O dono escolheu *"os seis de uma vez"*
e, na pergunta seguinte, **excluiu `10.6`**. A segunda resposta é a que vale.
**Não reabra isto**, nem "só para deixar preparado".

---

## 2. O que a `0058` já deixou pronto — e o que ela pagou adiantado para cá

⚠️ **A coluna do meio é onde LER.** A fonte da verdade é
`supabase/migrations/0058_contratos_fase2.sql`, **aplicada em produção e
imutável** — não a spec que a descreve.

| O que | Onde, na `0058` | Para que serve aqui |
|---|---|---|
| **`contrato_cobrancas`** (`competencia`, `vencimento`, `valor`, `numero`), **selada** | `0058:135-185` | 🔴 **É a régua de `10.1` e `10.2`.** Uma linha por evento previsto. Faturamento **lê** e **carimba**; nunca reescreve |
| 🔴 **`contrato_cobrancas.faturada_em`** — nasce nula, **sem escritor** | `0058:157-162`, `comment` em `:193` | **Esta fase é o escritor que a dívida 174 prometeu.** `emitir_fatura` a carimba **no mesmo ato** em que emite (§8.3) |
| 🔴 **`uq_contrato_cobrancas_espaco_id`** — único em `(espaco_id, id)`, **sem um único leitor** | `0058:242-245` | **Esta fase é o leitor.** É o alvo da FK composta de `fatura_itens` (§5.5). Sem ele, a FK aborta com `42830` |
| **`idx_contrato_cobrancas_vencimento`**, parcial em `cancelada_em is null` | `0058:250-256` | 🔴 **A consulta de `10.2` inteira** — *o que vence no intervalo, já sem as canceladas*. Ela nasceu rotulada *"a leitura de Faturamento (10.2)"* e esta fase é quem a usa |
| **As duas instruções de cancelamento com a perna `faturada_em is null`** | `0058:826-830` (encerrar) e o `update` da regeneração | **A fronteira**: encerrar contrato e regerar plano **não alcançam** o que já virou fatura. Esta fase é quem torna essa perna verdadeira em vez de inerte |
| **O salto de competência do laço de geração** | `0058:636-650` | Regerar plano **não cria uma segunda linha** para uma competência já faturada. É a defesa contra dupla cobrança, do lado de lá |
| **`gerir_contratos`** (verbo) e **`posso_gerir_contrato(espaco, setor)`** | `0057:529-547` | 🔴 **Esta fase NÃO acrescenta verbo** — §5.10 e §14 item 1, **com o custo escrito** |
| **`contratos.valor_periodo`**, mantido pelos aditivos | `0057:149-151`, `0058` bloco D | 🔴 **É o VALOR EM VIGOR** (D4/B13–B16 da fase anterior). O pro rata e o item avulso partem dele. **Não recalcule reajuste a partir de percentual** (§7.1) |
| **`contratos.pedido_id`**, `on delete set null` | `0057:124`, `:291-292` | 🔴 **É o gatilho da D3** (§8.5): contrato com `pedido_id` não nulo tem parcelas de pedido vivas em `transacoes` |
| **`pedido_parcelas` + `pedido_parcelas.transacao_id`**, FK **simples**, `on delete set null` | `0054:291-311`, aviso 2 do cabeçalho (`0054:22-35`) | 🔴 **É o precedente literal da ponte da D2** (§5.1). Leia o aviso 2 **antes** de escrever a FK de `faturas` |
| **`aprovar_pedido`** — cria `transacao` de entrada pendente por parcela | `0054:637-665` | O molde do `insert` em `transacoes`: `efetivada = false`, `setor_id` **explícito**, `criado_por = v_uid` |
| **`cancelar_pedido`** — apaga a previsão não realizada, fail-closed e atômico | `0054:714-880` | 🔴 **O molde de `cancelar_fatura` (§9.2), palavra por palavra** — inclusive a **primeira varredura que só lê** |
| **`ehTabelaAusente`** | `app/src/lib/tabelaAusente.ts:27-36` | Reconhece `PGRST202`/`42883`; as três RPCs novas degradam por ela sem mudança |
| **`traduzirErroDeContrato`** | `lib/services/contratos.ts:606`, mapa `TEXTOS_22023` em `:550` | Molde do `traduzirErroDeFatura` desta fase (§10.5). ⚠️ **`:410` e `:379` são `resumoDoPedidoDeOrigem` e `gerarPlanoDeCobranca`** — as linhas antigas, conferidas e corrigidas em 06/09 |

### 2.1 🔴 O quinto consumidor de `v_ja_vigorou`, e o comentário que já nasce errado

`v_ja_vigorou` — *`status = 'vigente'` **e** `vigente_desde <= current_date`* —
tem hoje **quatro** consumidores em **duas** funções (`encerrar_contrato` e
`registrar_aditivo_de_contrato`), e **o comentário das duas diz "quatro"**.

🔴 **`emitir_fatura` é o QUINTO, numa TERCEIRA função** (§8.2, guarda 5). E a
`0058` **está aplicada em produção e é imutável**: aqueles dois comentários
**não podem ser corrigidos** por esta fase.

⚠️ **O conserto possível é o único que existe:** o comentário de `emitir_fatura`
diz, por escrito, *"este é o QUINTO consumidor de `v_ja_vigorou`; os comentários
de `encerrar_contrato` e `registrar_aditivo_de_contrato` dizem QUATRO e estão
desatualizados porque a `0058` é imutável"* — e a **dívida 188** registra isso.
**Comentário que diz "quatro" quando são cinco é pior que comentário nenhum**, e
a única defesa contra ele é o comentário novo dizer onde está a mentira.

---

## 3. A arquitetura — três tabelas, e por que não uma

### 3.1 A entidade: `faturas`, e não um carimbo em `contrato_cobrancas`

🔴 **A fatura é entidade própria.** O dono escolheu a opção que dá **número
próprio e histórico**, e é ela que está desenhada aqui.

**Por que o carimbo não serviria**, e são quatro razões independentes:

1. **Número.** *"Fatura 47"* é o que o cliente cita ao ligar. Um carimbo em
   `contrato_cobrancas` só teria o `numero` da **cobrança**, que é **por
   contrato** — duas empresas do mesmo espaço teriam duas "cobranças 3".
2. 🔴 **Agrupamento.** Uma fatura **pode cobrir várias cobranças** (§3.3), e um
   carimbo é 1:1 por construção.
3. **Nota de crédito.** `10.5` credita **a fatura**, não a previsão. Sem
   entidade, o crédito não teria a que se referir.
4. **A ponte com o financeiro.** A `transacao` da D2 é **uma por fatura**, não
   uma por competência — e ela precisa de um dono que sobreviva ao
   cancelamento do plano.

### 3.2 As três tabelas, e o papel de cada uma

| Tabela | Uma linha por | Chave | Selada? |
|---|---|---|---|
| **`faturas`** | documento emitido | `id uuid` + `numero` **por espaço** | 🔴 sim |
| **`fatura_itens`** | linha da fatura — uma cobrança **ou** um evento avulso | `id uuid` | 🔴 sim |
| **`fatura_creditos`** | nota de crédito sobre uma fatura | PK composta `(espaco_id, fatura_id, numero)` | 🔴 sim |

🔴 **A assimetria de chave é deliberada e tem o mesmo motivo da `0058`:**
`fatura_creditos` tem PK composta porque **nada aponta para um crédito** — molde
literal de `contrato_aditivos` (`0058:112`). `faturas` e `fatura_itens` têm `id`
porque `pedido_parcelas.substituida_por_fatura_id` aponta para a primeira
(§5.6) e porque `fatura_itens` é o lado que carrega a FK composta para
`contrato_cobrancas`.

⚠️ **`fatura_itens` não é normalização por gosto.** Ela existe porque a fatura
agrupa (§3.3) e porque o pro rata mora **na linha**, não na fatura: numa fatura
de três competências, **uma** pode ser proporcional (§7.2).

### 3.3 🔴 Uma fatura pode agrupar várias cobranças — com um limite duro

**Pode**, e é o caso comum de `10.2`: contrato com três meses em atraso, uma
fatura com três itens. **Também pode** misturar competências diferentes e
acrescentar linha avulsa.

🔴 **O limite: todas as linhas de uma fatura são do MESMO contrato.**
`faturas.contrato_id` é `not null`.

**Por que não agrupar contratos de um mesmo cliente**, que é a pergunta óbvia:

- `faturas.contrato_id` teria de ser **nulável**, e o pro rata (§7), o valor em
  vigor (§7.1) e a alçada por **setor** (`posso_gerir_contrato(espaco,
  setor_id)`) perderiam a fonte única — uma fatura com contratos de **dois
  setores** não tem alçada definível;
- a nota de crédito passaria a precisar dizer **qual parte** de qual contrato
  está creditando;
- a D3 (§8.5) precisaria decidir **qual** pedido de origem neutralizar.

⚠️ **O custo aceito:** um cliente com dois contratos recebe **duas** faturas no
mesmo dia. É o comportamento de quem fatura por contrato, é o que a régua da
`0058` já assume (o plano é **do contrato**), e está na **dívida 189**.

---

## 4. As cinco perguntas que ninguém tinha decidido — respondidas aqui

⚠️ **Estas são desta spec, não do dono.** Cada uma tem a entrada correspondente
em §14, com o custo de reverter.

| # | A pergunta | A resposta, em uma linha | Vira desenho em |
|---|---|---|---|
| 1 | Entidade própria ou carimbo? Uma fatura agrupa várias cobranças? | **Entidade**, três tabelas; **agrupa, desde que do mesmo contrato** | §3, §5 |
| 2 | Pro rata: qual a regra? E a cobrança já gerada? | **Dias corridos sobre os dias reais do PERÍODO da cobrança** (1, 3, 6 ou 12 meses, conforme a periodicidade); a cobrança é carimbada e **nunca reescrita** — a diferença vive no item | §7.2, §7.3 |
| 3 | Cancelamento (void) × nota de crédito: o que acontece com a `transacao`? | **Void apaga o título** (previsão não realizada); **crédito nunca apaga** — reduz o pendente ou cria uma **saída** quando o dinheiro já entrou | §9 |
| 4 | O que dispara uma fatura? Ato manual ou lote? | **Sempre ato manual do gestor**, por duas portas: a ficha do contrato e a **apuração do período** (aba nova), que seleciona em lote e emite **uma fatura por contrato** | §6 |
| 5 | Reajuste: de onde vem o valor? | 🔴 **Decisão fechada da fase anterior — `contratos.valor_periodo`, mantido pelos aditivos.** Esta fase **não a reabre e não a "conserta"** | §7.1 |

---

## 5. Schema — **uma** migration: `0059_faturamento.sql`

### 5.0 Por que UMA, e o que isso obriga

Esta fase **não acrescenta valor a enum nenhum**:

- **nenhum verbo novo** — faturar é ato de `gerir_contratos` (§5.10);
- **`faturas.status` é `text` + `check`, não enum** — molde da decisão 5 da fase
  1 de Contratos e da `0058` (`contrato_aditivos.tipo`): acrescentar valor a um
  `check` é **uma** migration; a um enum, **um par** (`55P04`).

🔴 **Logo: uma migration, uma transação.** E é isso que torna cada armadilha
abaixo **fatal** em vez de chata — qualquer uma derruba **tudo**, inclusive o
vermelho deliberado.

**As nove armadilhas, e onde cada uma é respondida:**

| # | Armadilha | Onde esta spec responde |
|---|---|---|
| 1 | 🔴 **Tabela nova nasce só com `select`** (dívida 130) | §5.9 — as três são **seladas**, o grant é só de `select`, e os `revoke` são cinto e suspensório |
| 2 | 🔴 **Toda função nasce com `EXECUTE` para `PUBLIC`** | §5.9 — `revoke` **antes** do `grant`, assinatura **completa** em cada linha |
| 3 | 🔴 **RLS filtra, não levanta — MAS aqui vale a exceção** | §5.8 e §5.11 asserção 8: as três são **seladas**, o grant revoga `insert/update/delete`, e por isso a asserção certa é **`42501` nos três verbos** |
| 4 | 🔴 **Doutrina do nulo** — perna `is null` **explícita e primeira**, `22023` | §8.2, §9.2, §9.3 — e **negativa própria por `if` com mensagem própria** (§11.2) |
| 5 | 🔴 **`alter default privileges`: produção tem DUAS ACLs em `public`** | §5.11 asserção 11 — `defaclrole = 'postgres'::regrole`, cópia literal de `0057:1535-1544`. **Não simplificar** |
| 6 | ⚠️ **`add constraint` não aceita `if not exists` no PG 17** | §5.5 — **toda** constraint vai em `do $$ ... if not exists (select 1 from pg_constraint) ...` |
| 7 | 🔴 **A migration é UMA transação: o Bloco K nasce PARCIAL na passada vermelha** | §5.11, o bloco do fim |
| 8 | ⚠️ **Somas de dinheiro em centavos inteiros** no cliente (`Math.round(v * 100)`) | §10.4 — e no servidor é `numeric` exato com `round(..., 2)`, nunca `float8` |
| 9 | ⚠️ **`0057_down.sql` e `0058_down.sql` ficam desatualizados** no instante em que esta migration aplicar | §5.12 |

**Blocos, em ordem:** 🔴 **0 pré-voo** (§5.11-A) · A `faturas` ·
B `fatura_itens` · C `fatura_creditos` · D FKs e índices · E a coluna nova em
`pedido_parcelas` · F `emitir_fatura` · G `cancelar_fatura` ·
H `emitir_credito_de_fatura` · I RLS · J grants · K auto-verificação.

🔴 **O Bloco 0 existe porque o Bloco K não alcança o que morre antes dele.** A
migration é **uma transação**: uma instrução que aborta no Bloco D leva tudo
junto e **o Bloco K nunca roda**. Uma verificação que só existe no fim **não
defende nada do que vem antes dela** — e as duas coisas que a `0058` deixou
prontas (§2) são exatamente pré-requisitos do Bloco D. §5.11-A.

⚠️ **Arquivo em ASCII puro**, inclusive nos `comment on`. Todo texto acentuado
mora em constante `declare` e sai por `'%'` — `raise exception U&'...'` **não
compila** (`42601`, medido em 04/09; `0057:44-46`).

### 5.1 🔴 A ponte com o financeiro (D2) — a FK e o `on delete`, e por que

**A pergunta do dono:** `pedido_parcelas.transacao_id` usa FK **simples** com
`on delete set null` (documentado em `PedidosDoEspaco.tsx:55-57` e no aviso 2 de
`0054:22-35`). **A fatura segue a mesma regra?**

**Resposta: SIM nas duas metades, e pelos MESMOS motivos — mas a leitura na tela
é outra.**

| Aspecto | `pedido_parcelas` | `faturas` | Por quê |
|---|---|---|---|
| **FK simples, não composta por espaço** | sim | 🔴 **sim** | `transacoes` **não tem** `unique`/PK cobrindo `(espaco_id, id)` — só a primária simples e o único parcial de dedupe. A forma composta aborta a migration inteira com **`42830`** antes de qualquer linha rodar (`0054:24-29`) |
| **Criar `unique (espaco_id, id)` em `transacoes` para poder usar a composta** | proibido | 🔴 **continua proibido** | Índice único novo na **maior tabela do banco, em produção**, é exatamente a operação que estas fases existem para evitar (`0054:29-32`) |
| **`on delete`** | `set null` | 🔴 **`set null`** | `cascade` apagaria **a fatura** — um documento com número — porque alguém apagou um lançamento na tela de Lançamentos. `restrict` quebraria aquela tela |
| **O que segura a integridade de espaço no lugar da constraint** | tabela sem policy de escrita + as duas escritoras nascem os dois lados do mesmo `espaco_id` | 🔴 **igual** | E o **caso 3** do teste (§11.2) prende a invariante `transacoes.espaco_id = faturas.espaco_id`, como `migration-0054.spec.ts` faz do lado de lá |

🔴 **A diferença que NÃO se copia: o significado do nulo na tela.** Em
`pedido_parcelas`, `transacao_id is null` num pedido aprovado é
*"recebível removido"* — estado benigno, documentado, cinco estados no total
(`PedidosDoEspaco.tsx:51-58`). Em `faturas`, `transacao_id is null` é
**uma fatura emitida sem título a receber**: o cliente deve e o caixa não sabe.

⚠️ **Logo a tela NÃO reusa o rótulo.** A ficha da fatura mostra
**"título a receber removido do caixa — o valor não aparece em nenhuma
previsão"**, em tom de aviso e não de nota de rodapé (§10.3). E **não há RPC de
religação** nesta fase: refazer o título exigiria decidir conta, data e setor de
novo, e isso é uma quarta RPC que ninguém pediu — **dívida 190**.

⚠️ **E o índice que o `set null` obriga:** sem `idx_faturas_transacao`, cada
`delete` em `transacoes` varre `faturas` inteira. Mesmo raciocínio de
`0054:340-344`, do lado de cá.

### 5.2 Bloco A — `faturas` (`10.4`)

```sql
create table if not exists public.faturas (
  id            uuid          primary key default gen_random_uuid(),
  espaco_id     uuid          not null references public.espacos (id) on delete cascade,
  contrato_id   uuid          not null,
  cliente_id    uuid          not null,
  setor_id      uuid,

  --  O NUMERO E POR ESPACO, e nao por contrato -- e o que o cliente cita.
  -- Molde de contratos.numero (0057:113-115) e pedidos.numero: colisao
  -- concorrente devolve 23505 e O APP RETENTA.
  numero        integer       not null,

  --  DUAS DATAS, e elas NAO se colapsam. `emitida_em` e o ato (timestamptz,
  -- e a janela do void de 9.2 le o MES dela); `vencimento` e a promessa
  -- (date, e e a data da transacao a receber).
  emitida_em    timestamptz   not null default now(),
  vencimento    date          not null,

  --  O TOTAL E MATERIALIZADO, calculado no servidor a partir dos itens.
  -- Nao e derivado na leitura: o pro rata tem arredondamento, e recalcular a
  -- cada consulta e a receita para duas telas discordarem em um centavo
  -- (0054:299-302, palavra por palavra).
  total         numeric(14,2) not null,

  --  DOIS valores, e nao um `check` com tres. `text` + `check` de proposito
  -- (5.0): a lista VAI crescer ('provisoria' e 'substituida' sao reais).
  status        text          not null default 'emitida'
                  constraint faturas_status_conhecido
                  check (status in ('emitida','cancelada')),

  --  A PONTE COM O FINANCEIRO (D2). FK SIMPLES, `on delete set null` --
  -- ver 5.1 e o aviso 2 de 0054:22-35. NAO troque por composta: 42830.
  transacao_id  uuid          references public.transacoes (id) on delete set null,

  observacao    text,

  cancelada_em    timestamptz,
  cancelada_por   uuid,
  cancelamento_motivo text,

  emitida_por   uuid,

  constraint faturas_numero_positivo check (numero > 0),
  constraint faturas_total_positivo
    check (total > 0 and total <> 'NaN'::numeric),
  --  O AUTOR NAO E AMARRADO AO FATO -- molde LITERAL de
  -- contrato_cobrancas_cancelamento_coerente (0058:491-492). A bi-implicacao
  -- `(cancelada_em is null) = (cancelada_por is null)` DERRUBA
  -- auth.admin.deleteUser com 23514, porque quem zera `cancelada_por` e o
  -- POSTGRES (FK set null). Leia 5.2 da spec da 0058 antes de "corrigir por
  -- simetria".
  constraint faturas_cancelamento_coerente
    check (cancelada_em is not null or cancelada_por is null),
  --  MOTIVO SO EXISTE COM CANCELAMENTO.
  constraint faturas_motivo_com_cancelamento
    check (cancelada_em is not null or cancelamento_motivo is null)
);
```

🔴 **`total` é `> 0`, e não `>= 0`.** Fatura de zero não é documento: ou é linha
esquecida, ou é a soma de itens que não deveriam ter sido selecionados. A guarda
**11** de `emitir_fatura` (§8.2) barra **antes**; o `check` é rede, não porta.

🔴 **E `> 0` OBRIGA a ordem do fluxo de emissão, não o contrário.** No Postgres,
`CHECK` **não é postergável** — `DEFERRABLE` só existe para chave estrangeira e
unicidade. Logo **não há passo intermediário com `total = 0`**: um `insert` com
zero morre em `23514` na hora e **nenhuma fatura nasceria jamais**. O total é
**calculado antes do `insert`** (é a mesma soma da guarda 11) e o `insert` já
nasce com ele; a soma dos itens gravados é **conferida depois** (§8.3, passo 7).
⚠️ **Quem "consertar" isto invertendo — pôr o `insert` antes da soma — tem de
mudar o `check` para `>= 0`, e aí a defesa acima cai inteira.** As duas metades
são uma decisão só.

🔴 **`faturas_total_positivo` e `faturas_status_conhecido` têm NOME**, e é
deliberado: a asserção 9 do Bloco K (§5.11) os lê **em `pg_constraint`, pelo
nome**. **Nome de constraint que uma asserção lê nunca é o nome que o banco
inventa** — foi a lição da `0058:141-143`. ⚠️ **Em `faturas` TODO `check` tem
nome** — os cinco, inclusive os dois de cancelamento —, e não há exceção a
procurar nesta tabela. 🔴 **Os `check` anônimos desta migration são os de
COLUNA das outras duas tabelas** — `descricao`, `valor` e `valor_integral` de
`fatura_itens` (§5.3) e `motivo` de `fatura_creditos` (§5.4) —, e ali o anonimato
é de propósito: **nenhuma asserção os lê pelo nome**. ⚠️ **A regra é de piso, não
de teto: toda constraint que o Bloco K (§5.11) procura em `pg_constraint` TEM de
ter nome** — nomear as outras é livre e várias já têm (`fatura_itens_pro_rata_faixa`,
`faturas_cancelamento_coerente`), **o que não pode é uma constraint que alguma
asserção lê nascer com o nome que o banco inventa.**

⚠️ **`cliente_id` é DUPLICADO de `contratos.cliente_id`, e isso é snapshot, não
desnormalização por preguiça.** A fatura é documento: *"para quem foi emitida"*
não pode mudar porque alguém corrigiu o contrato depois. **É a mesma doutrina de
`contrato_cobrancas.valor` (B1)**: snapshot é do momento.

⚠️ **`setor_id` é nulável e é snapshot de `contratos.setor_id`**, pelo mesmo
motivo — e porque o nulo ali é **estado legítimo**, exatamente como em
`transacoes` (`0054:686-692`): a linha some da visão de todo escopo `setor`, e a
consequência é aceita e nomeada.

⚠️ **Sem `atualizado_em`** — o gatilho `set_atualizado_em` é aplicado por **lista
fixa** (`schema.sql:449`), que não inclui tabela nova. Coluna sem gatilho é
coluna que mente. Mesma escolha da `0051`, `0052`, `0054`, `0055`, `0057` e
`0058` (dívida 152).

🔴 **NÃO existe coluna `valor_creditado`, e a ausência é decisão.** O saldo
creditável é `total - sum(fatura_creditos.valor)`, calculado na leitura.
Materializá-lo seria **estado derivado sem quem o reconcilie** — a armadilha de
`metas.status` que este repo já pagou uma vez. **Pelo mesmo motivo não há status
`'creditada'`**: "creditada" é uma leitura, não um estado.

```sql
comment on table public.faturas is
  'A fatura emitida (10.4): numero por espaco, cliente e setor em SNAPSHOT, total materializado a partir dos itens. SELADA -- so emitir_fatura, cancelar_fatura e emitir_credito_de_fatura escrevem. NAO E A PREVISAO: a previsao e contrato_cobrancas (0058), e um item de fatura aponta para ela.';
comment on column public.faturas.transacao_id is
  'A PONTE COM O FINANCEIRO (D2): o titulo a receber, transacoes com efetivada=false. FK SIMPLES para transacoes (id) -- a composta por espaco e IMPOSSIVEL (42830) e criar unique novo em transacoes esta proibido (aviso 2 de 0054). `on delete set null`: apagar o lancamento na tela de Lancamentos NAO apaga a fatura, e a ficha passa a dizer TITULO REMOVIDO DO CAIXA. Divida 190.';
comment on column public.faturas.total is
  'MATERIALIZADO no servidor, soma de fatura_itens.valor. Nao derive na leitura: o pro rata arredonda, e recalcular a cada consulta faz duas telas discordarem em um centavo.';
comment on column public.faturas.status is
  'emitida | cancelada. NAO EXISTE creditada: credito e leitura (total - soma de fatura_creditos), nunca estado -- estado derivado sem reconciliador e a armadilha de metas.status.';
```

### 5.3 Bloco B — `fatura_itens` (`10.2`, `10.3`, `10.4`)

```sql
create table if not exists public.fatura_itens (
  id              uuid          primary key default gen_random_uuid(),
  espaco_id       uuid          not null references public.espacos (id) on delete cascade,
  fatura_id       uuid          not null,

  --  NULO E DADO: item AVULSO (10.1, evento sem previsao no plano).
  -- Item com cobranca_id aponta para a regua da 0058; sem ele, e evento.
  cobranca_id     uuid,
  --  SNAPSHOT da competencia, para o item avulso TAMBEM ter mes.
  competencia     date,
  descricao       text          not null check (length(btrim(descricao)) > 0),

  --  O VALOR COBRADO nesta linha. Com pro rata, e MENOR que valor_integral.
  valor           numeric(14,2) not null check (valor >= 0)
                                         check (valor <> 'NaN'::numeric),
  --  O QUE SERIA COBRADO sem pro rata. SEMPRE preenchido, mesmo sem pro
  -- rata (ai e igual a `valor`) -- snapshot e do MOMENTO, nao do campo.
  -- Molde literal de contrato_aditivos.valor_anterior/valor_novo (0058:380-383).
  valor_integral  numeric(14,2) not null check (valor_integral >= 0)
                                         check (valor_integral <> 'NaN'::numeric),

  --  O PRO RATA (10.3), e ele mora NA LINHA e nao na fatura: numa fatura de
  -- tres competencias, UMA pode ser proporcional.
  pro_rata_dias       integer,
  pro_rata_dias_base  integer,

  criado_em       timestamptz   not null default now(),

  constraint fatura_itens_pro_rata_coerente
    check ( (pro_rata_dias is null) = (pro_rata_dias_base is null) ),
  constraint fatura_itens_pro_rata_faixa
    check ( pro_rata_dias is null
            or (pro_rata_dias > 0
                and pro_rata_dias_base > 0
                and pro_rata_dias <= pro_rata_dias_base) ),
  --  ITEM DE COBRANCA TEM COMPETENCIA, SEMPRE. Item avulso pode nao ter.
  constraint fatura_itens_cobranca_tem_competencia
    check ( cobranca_id is null or competencia is not null )
);
```

🔴 **Aqui a bi-implicação é a forma CERTA** (`(pro_rata_dias is null) =
(pro_rata_dias_base is null)`), e em `faturas` ela era a errada (§5.2). **A
diferença é quem zera a coluna:** as duas de pro rata são escritas **juntas pela
RPC** e nada no banco as zera sozinho — é o caso de
`contratos_aviso_coerente` (`0057:236-237`). `cancelada_por` é zerada **pelo
Postgres**. ⚠️ **O mesmo molde, na tabela ao lado, com o veredito invertido —
e o critério é sempre o mesmo: existe alguém além da RPC que mexe nesta coluna?**

🔴 **`valor_integral` é `not null` em TODO item**, com ou sem pro rata. A
alternativa (nulo quando não há proporcionalidade) obrigaria toda leitura a um
`coalesce` e faria *"quanto seria a mensalidade cheia?"* não ter resposta. **É a
lição de `contrato_aditivos.valor_anterior` (`0058:88-95`), literal.**

⚠️ **`cobranca_id` nulo é DADO, não ausência de dado** — é o item avulso de
`10.1` (multa, hora extra, implantação). E `competencia` nula só é possível
**nele**: o `check` obriga o item de cobrança a ter mês.

```sql
comment on table public.fatura_itens is
  'Uma linha da fatura: OU uma cobranca do plano (cobranca_id nao nulo, aponta para contrato_cobrancas da 0058), OU um evento avulso (10.1). O pro rata (10.3) mora AQUI e nao na fatura: numa fatura de tres competencias, UMA pode ser proporcional.';
comment on column public.fatura_itens.valor_integral is
  'O que seria cobrado SEM pro rata. Sempre preenchido -- igual a `valor` quando nao ha proporcionalidade. A diferenca entre os dois E A EXPLICACAO do pro rata, e e o unico lugar onde ela existe: contrato_cobrancas.valor NUNCA e reescrito (B1 da 0058).';
```

### 5.4 Bloco C — `fatura_creditos` (`10.5`)

```sql
create table if not exists public.fatura_creditos (
  espaco_id   uuid          not null references public.espacos (id) on delete cascade,
  fatura_id   uuid          not null,
  --  NUMERO POR FATURA, e a PK composta o garante de graca -- molde
  -- literal de contrato_aditivos (0058:112). NADA APONTA PARA UM CREDITO.
  numero      integer       not null,

  valor       numeric(14,2) not null,
  --  MOTIVO OBRIGATORIO. Nota de credito sem motivo nao e documento: e um
  -- abatimento anonimo, e o proximo leitor nao tem a quem perguntar.
  motivo      text          not null check (length(btrim(motivo)) > 0),

  --  O EFEITO NO CAIXA, gravado como FATO e nao deduzido depois (9.3):
  -- titulo_reduzido | titulo_removido | devolucao_criada | sem_titulo.
  efeito      text          not null
                constraint fatura_creditos_efeito_conhecido
                check (efeito in ('titulo_reduzido','titulo_removido',
                                  'devolucao_criada','sem_titulo')),
  --  A transacao de SAIDA, quando o dinheiro JA TINHA ENTRADO (9.3).
  -- Nula nos outros tres efeitos. FK simples, `set null`, mesmo motivo de 5.1.
  transacao_id uuid         references public.transacoes (id) on delete set null,

  emitido_por uuid,
  emitido_em  timestamptz   not null default now(),

  primary key (espaco_id, fatura_id, numero),
  constraint fatura_creditos_numero_positivo check (numero > 0),
  constraint fatura_creditos_valor_positivo
    check (valor > 0 and valor <> 'NaN'::numeric),
  --  SO `devolucao_criada` NASCE COM TRANSACAO. E a implicacao vai numa
  -- perna so: `set null` da FK pode zerar depois, e amarrar as duas pontas
  -- derrubaria auth.admin.deleteUser pela mesma porta de 0058:520-527.
  constraint fatura_creditos_transacao_coerente
    check ( transacao_id is null or efeito = 'devolucao_criada' )
);
```

🔴 **`efeito` é gravado, não deduzido.** A alternativa — a tela olhar
`transacao_id` e o estado do título para adivinhar o que aconteceu — **erra no
único caso que importa**: um crédito `'titulo_removido'` e um crédito
`'sem_titulo'` ficam **indistinguíveis** meses depois, e são fatos opostos (num
deles o Volt apagou o título; no outro ele já não existia). **É a mesma
indistinção que `faturada_em` existe para impedir do outro lado** (`0058`, §4.2).

⚠️ **`valor > 0`, e não `>= 0`** — crédito de zero é ruído no histórico.

```sql
comment on table public.fatura_creditos is
  'Nota de credito sobre uma fatura (10.5). FATURADA NAO SE CANCELA, SE CREDITA -- o void (cancelar_fatura) so alcanca fatura do mes, sem recebimento e sem credito. `numero` por fatura, PK composta: NADA APONTA PARA UM CREDITO.';
comment on column public.fatura_creditos.efeito is
  'O que aconteceu no caixa, GRAVADO e nao deduzido: titulo_reduzido (o pendente diminuiu) | titulo_removido (o pendente zerou e a linha sumiu) | devolucao_criada (o dinheiro JA TINHA ENTRADO: nasceu uma saida pendente) | sem_titulo (a fatura ja estava sem transacao). Deduzir isto na leitura confunde titulo_removido com sem_titulo, que sao fatos opostos.';
```

### 5.5 Bloco D — as FKs e os índices

> ### 🔴 A ORDEM DENTRO DESTE BLOCO É PARTE DO DESENHO
>
> **Os dois índices únicos de `faturas` vêm ANTES do `do $$` das FKs**, e não
> depois. `faturas` tem PK **simples** (`id`), logo `fk_item_fatura` e
> `fk_credito_fatura`, que referenciam `public.faturas (espaco_id, id)`, **só
> têm alvo depois de `uq_faturas_espaco_id` existir**. Escritos na ordem
> inversa, o primeiro `alter table ... add constraint` aborta com **`42830`**
> (*there is no unique constraint matching given keys for referenced table
> "faturas"*) e, **sendo a migration uma transação só, a `0059` inteira morre**
> — o mesmo `42830` que §5.1 e a asserção 12 nomeiam, agora vindo de dentro
> desta fase em vez de da anterior.
>
> ⚠️ **`fk_parcela_substituida_por_fatura` (§5.6) depende do MESMO índice** — e
> ela está no Bloco E, que roda depois deste. Com os dois índices aqui em cima,
> as três FKs compostas para `faturas` ficam cobertas de uma vez.

**Primeiro os dois índices únicos de `faturas`** — eles são pré-requisito de
constraint, não otimização:

```sql
-- 1. A NUMERACAO DAS FATURAS, por espaco. Molde de uq_pedidos_numero.
create unique index if not exists uq_faturas_numero
  on public.faturas (espaco_id, numero);

--  2. O ALVO DAS FKs COMPOSTAS PARA `faturas`: fk_item_fatura e
-- fk_credito_fatura (logo abaixo) e fk_parcela_substituida_por_fatura (5.6).
-- ELE VEM ANTES DO BLOCO `do $$` -- a PK de faturas e SIMPLES, e sem este
-- indice aquelas tres FKs abortam a migration inteira com 42830.
create unique index if not exists uq_faturas_espaco_id
  on public.faturas (espaco_id, id);
```

**Só então as constraints:**

```sql
do $$
begin
  --  AS COMPOSTAS para contratos/clientes/faturas -- molde literal de
  -- fk_cobranca_contrato (0058). Sem a composta, contrato_id seria um uuid
  -- solto e a tabela aceitaria linha apontando para contrato de OUTRO ESPACO.
  if not exists (select 1 from pg_constraint where conname = 'fk_fatura_contrato') then
    alter table public.faturas add constraint fk_fatura_contrato
      foreign key (espaco_id, contrato_id) references public.contratos (espaco_id, id)
      on delete cascade;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'fk_fatura_cliente') then
    alter table public.faturas add constraint fk_fatura_cliente
      foreign key (espaco_id, cliente_id) references public.clientes (espaco_id, id)
      on delete cascade;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'fk_fatura_setor') then
    alter table public.faturas add constraint fk_fatura_setor
      foreign key (espaco_id, setor_id) references public.setores (espaco_id, id)
      on delete set null (setor_id);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'fk_item_fatura') then
    alter table public.fatura_itens add constraint fk_item_fatura
      foreign key (espaco_id, fatura_id) references public.faturas (espaco_id, id)
      on delete cascade;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'fk_credito_fatura') then
    alter table public.fatura_creditos add constraint fk_credito_fatura
      foreign key (espaco_id, fatura_id) references public.faturas (espaco_id, id)
      on delete cascade;
  end if;

  --  A FK QUE A 0058 PAGOU ADIANTADO, e o alvo dela e
  -- uq_contrato_cobrancas_espaco_id (0058:242-245), que nasceu SEM LEITOR.
  -- `on delete restrict` -- e NAO cascade nem set null: uma cobranca faturada
  -- NAO SE APAGA (nada no sistema a apaga hoje; se algum dia apagar, tem de
  -- bater na FK em vez de deixar item de fatura apontando para o vazio).
  --  A REDE CONTRA O ARRAY REPETIDO (guarda 10, quinta perna, 8.2): a MESMA
  -- cobranca NAO entra DUAS VEZES na MESMA fatura. Sem ela, um p_cobrancas com
  -- uuid repetido gera dois itens, o total soma duas vezes e o titulo a receber
  -- cobra em dobro -- o defeito que esta fase existe para nao cometer.
  --  E o par e (fatura_id, cobranca_id) e NAO (espaco_id, cobranca_id): a
  -- mesma cobranca PODE aparecer em duas faturas quando a primeira foi ANULADA
  -- (o void descarimba `faturada_em` e NAO apaga os itens -- 9.2). Unicidade
  -- por espaco proibiria o refaturamento legitimo.
  --  `cobranca_id` NULO nao colide: no Postgres, nulos nao se repetem para
  -- efeito de unique -- itens avulsos entram a vontade.
  if not exists (select 1 from pg_constraint where conname = 'uq_fatura_itens_cobranca') then
    alter table public.fatura_itens add constraint uq_fatura_itens_cobranca
      unique (fatura_id, cobranca_id);
  end if;

  if not exists (select 1 from pg_constraint where conname = 'fk_item_cobranca') then
    alter table public.fatura_itens add constraint fk_item_cobranca
      foreign key (espaco_id, cobranca_id)
      references public.contrato_cobrancas (espaco_id, id)
      on delete restrict;
  end if;

  --  AS DE auth.users, todas `set null` e SEM composta (auth.users nao tem
  -- espaco_id -- 0054:221-224). `not null` em qualquer uma QUEBRARIA
  -- auth.admin.deleteUser.
  if not exists (select 1 from pg_constraint where conname = 'fk_fatura_emitida_por') then
    alter table public.faturas add constraint fk_fatura_emitida_por
      foreign key (emitida_por) references auth.users (id) on delete set null;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'fk_fatura_cancelada_por') then
    alter table public.faturas add constraint fk_fatura_cancelada_por
      foreign key (cancelada_por) references auth.users (id) on delete set null;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'fk_credito_emitido_por') then
    alter table public.fatura_creditos add constraint fk_credito_emitido_por
      foreign key (emitido_por) references auth.users (id) on delete set null;
  end if;
end $$;
```

🔴 **`fk_item_cobranca` é composta e o alvo é
`uq_contrato_cobrancas_espaco_id`.** Se aquele índice não existir no banco, esta
instrução **aborta a migration inteira com `42830`** — e é por isso que o
**Bloco 0, o pré-voo** (§5.11-A), o confere **antes de qualquer DDL**, com
mensagem própria: um `42830` cru não diz a ninguém que o problema é um índice da
fase anterior. ⚠️ **A asserção 12 do Bloco K confere o mesmo par no FIM, e a
duplicação é deliberada** — o pré-voo é quem **fala antes**; a asserção 12 é
quem prova que nada os derrubou no meio do caminho. **Uma verificação que só
mora no Bloco K chega tarde: numa transação só, o que aborta no Bloco D leva o
Bloco K junto.**

🔴 **`on delete restrict` nesta FK, e é a única `restrict` das nove.** As outras
duas opções são piores: `cascade` faria apagar uma cobrança apagar um **item de
fatura emitida** (o documento perderia uma linha e o `total` passaria a mentir);
`set null` transformaria o item em avulso **em silêncio**, e a fatura passaria a
dizer que cobrou um evento que nunca existiu.

⚠️ **`faturas` NÃO ganha unicidade em `(espaco_id, id)`** — e sim: **ganha**, no
índice 2 **do bloco acima**, porque `fatura_itens`, `fatura_creditos` e
`pedido_parcelas.substituida_por_fatura_id` apontam para ela **por FK composta**
(§5.6). Sem ele, aquelas três FKs são o `42830` de novo — **e é por isso que ele
foi escrito antes do `do $$`, e não aqui embaixo**.

🔴 **`uq_fatura_itens_cobranca` é a REDE do array repetido**, e a **porta** é a
quinta perna da guarda 10 (§8.2). **As duas existem, e nenhuma substitui a
outra:** a guarda dá mensagem em português a quem chamou; a constraint é o que
sobra quando alguém escrever um segundo caminho de escrita. **Constraint é rede,
não porta** — a mesma frase de §8.2, agora do lado do dinheiro contado duas
vezes.

**Os índices restantes:**

```sql
-- 3. A LISTA DE FATURAS DO CONTRATO (secao 6 da ficha), na ordem da emissao.
create index if not exists idx_faturas_contrato
  on public.faturas (espaco_id, contrato_id, emitida_em desc);

-- 4. A ABA DE FATURAMENTO: o que vence no intervalo, ja sem as canceladas.
--    PARCIAL de proposito -- fatura cancelada nunca entra numa apuracao.
create index if not exists idx_faturas_vencimento
  on public.faturas (espaco_id, vencimento)
  where status = 'emitida';

-- 5. O `set null` de transacoes. Sem ele, cada `delete` em transacoes varre
--    `faturas` inteira. Mesmo raciocinio de 0054:340-344.
create index if not exists idx_faturas_transacao
  on public.faturas (transacao_id);

-- 6. OS ITENS DE UMA FATURA.
create index if not exists idx_fatura_itens_fatura
  on public.fatura_itens (espaco_id, fatura_id);

-- 7.  "ESTA COBRANCA JA ESTA EM ALGUMA FATURA?" -- a guarda 10 de
--    emitir_fatura (8.2, a perna "ja esta faturada") e o descarimbo do void
--    (9.2). PARCIAL no lado raro.
create index if not exists idx_fatura_itens_cobranca
  on public.fatura_itens (espaco_id, cobranca_id)
  where cobranca_id is not null;

-- 8. O `set null` de transacoes, do lado dos creditos (mesmo motivo do 5).
create index if not exists idx_fatura_creditos_transacao
  on public.fatura_creditos (transacao_id);
```

⚠️ **Não há índice para `emitida_por`, `cancelada_por` e `emitido_por`** — as
três FKs `set null` para `auth.users`. São colunas de trilha, ninguém consulta
por elas, e o único varrimento que a ausência custa é o de
`auth.admin.deleteUser`, que é raro e não está em caminho de tela. **É o mesmo
silêncio da `0057` e da `0058`, e está escrito para não parecer omissão.**

⚠️ **Não há índice em `fatura_creditos` além da PK** — a única leitura é *"os
créditos desta fatura"*, e a PK `(espaco_id, fatura_id, numero)` já a serve pelo
prefixo.

### 5.6 🔴 Bloco E — a coluna nova em `pedido_parcelas`, e o sexto estado do recebível

**A D3 apaga transações de parcelas de pedido** (§8.5). Sem mais nada, a parcela
fica com `transacao_id` nulo — e `PedidosDoEspaco.tsx:55-57` já tem rótulo para
isso: **"recebível removido"**, cujo texto documentado diz *"alguém apagou o
lançamento pela tela de Lançamentos"*.

🔴 **Esse rótulo passaria a MENTIR.** Ninguém apagou nada pela tela: o Volt
substituiu o recebível do pedido pelo da fatura, deliberadamente, e a pessoa que
abrir o pedido três meses depois vai procurar um culpado que não existe.

```sql
alter table public.pedido_parcelas
  add column if not exists substituida_por_fatura_id uuid;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'fk_parcela_substituida_por_fatura') then
    alter table public.pedido_parcelas
      add constraint fk_parcela_substituida_por_fatura
      foreign key (espaco_id, substituida_por_fatura_id)
      references public.faturas (espaco_id, id)
      on delete set null (substituida_por_fatura_id);
  end if;
end $$;

create index if not exists idx_pedido_parcelas_substituida
  on public.pedido_parcelas (espaco_id, substituida_por_fatura_id)
  where substituida_por_fatura_id is not null;

comment on column public.pedido_parcelas.substituida_por_fatura_id is
  'Preenchida por emitir_fatura quando a PRIMEIRA fatura do contrato de origem substituiu esta parcela (D3): a transacao pendente foi apagada e o recebivel passou a ser o da fatura. NULA e o caso normal. SEM ELA, a tela leria transacao_id nulo como recebivel removido A MAO, que e outro fato -- e o unico jeito de distinguir os dois.';
```

🔴 **Ela é NULÁVEL e continua sem `not null`, e a asserção 10 do Bloco K
(§5.11) prova isso.** Um executor que a fizesse `not null` derrubaria a
migration na hora (a tabela tem linhas em produção), e um que a fizesse
`not null` com `default` quebraria toda parcela existente com um fato falso.

⚠️ **`pedido_parcelas` é SELADA** (`0054:43-49`) — nenhuma policy de escrita.
Acrescentar coluna **não** muda isso, e a asserção 8 confere que continua assim.

🔴 **E a coluna só é verdade por causa da ORDEM de escrita da D3** (§8.5): o
`update` que a preenche vem **antes** do `delete` das transações. Invertidos, o
`on delete set null` da FK de `0054:308` zera `transacao_id` primeiro, o `update`
acha zero linhas, **`substituida_por_fatura_id` fica nula para sempre** — e o
sexto estado de §10.6 **nunca dispara**, deixando a tela dizer *"recebível
removido"* exatamente como se esta coluna não existisse. ⚠️ **A coluna, o sexto
estado e aquela ordem são uma entrega só: duas delas sem a terceira não valem
nada**, e é o caso 6 do teste (§11.2) que prende as três juntas.

**E a tela ganha o SEXTO estado do recebível** (§10.6), na posição certa: a
pergunta *"foi substituída por fatura?"* vai **antes** de *"o `transacao_id` é
nulo?"*, exatamente como *"o pedido está cancelado?"* já vai
(`PedidosDoEspaco.tsx:51-58`, e o `if` em `:636-641`). 🔴 **Depois, ela nunca
dispara** — os dois casos têm
`transacao_id` nulo, e o primeiro `if` vence.

### 5.7 Blocos F, G, H — as três RPCs

| Bloco | Função | Retorno | Desenho |
|---|---|---|---|
| F | `emitir_fatura(p_contrato uuid, p_conta uuid, p_cobrancas uuid[], p_itens_avulsos jsonb, p_vencimento date, p_observacao text)` | 🔴 **`jsonb`** | §8 |
| G | `cancelar_fatura(p_fatura uuid, p_motivo text)` | `integer` — quantas cobranças voltaram ao plano | §9.2 |
| H | `emitir_credito_de_fatura(p_fatura uuid, p_valor numeric, p_motivo text)` | 🔴 **`jsonb`** | §9.3 |

🔴 **`jsonb` é o primeiro retorno composto deste repositório, e ele é uma
decisão, não um descuido.** Todas as RPCs anteriores devolvem `integer` porque
tinham **um** fato a devolver. `emitir_fatura` tem **quatro**, e os quatro nascem
na mesma transação: o número da fatura, quantas parcelas do pedido foram
neutralizadas (D3), quantas **ficaram** de pé, e se houve pro rata.

**As alternativas, e por que perdem:**

- **devolver só o número e a tela reler `pedido_parcelas`** — é um segundo
  round-trip cuja resposta **pode ter mudado** entre as duas chamadas, e é
  exatamente o defeito que B16 da `0058` nomeia: *"não pode haver prévia que
  seja a própria RPC de efeito"*, aqui pelo avesso — o **fato** não pode ser
  reconstruído por consulta posterior;
- **três RPCs** — três transações onde o domínio exige uma;
- **`out` parameters** — mudam a forma da chamada no PostgREST e não são mais
  legíveis que um objeto.

**A forma exata do retorno de `emitir_fatura`:**

```json
{ "numero": 47, "parcelas_neutralizadas": 3, "parcelas_mantidas": 1, "pro_rata": true }
```

⚠️ **As quatro chaves existem SEMPRE**, inclusive com zero e `false`. Chave
ausente obriga o cliente a um `??` e transforma *"não houve"* em *"não sei"*.
🔴 **E a asserção 13 do Bloco K prova que o retorno é `jsonb`**, pelo mesmo
motivo que a `0058` provava `integer` em `encerrar_contrato`: é a única prova de
que a função no banco é a desta fase.

### 5.8 Bloco I — RLS

```sql
alter table public.faturas         enable row level security;
alter table public.fatura_itens    enable row level security;
alter table public.fatura_creditos enable row level security;

-- UMA policy por tabela, e as tres sao de SELECT. NENHUMA de escrita, de
-- proposito: so as RPCs escrevem. A CONTAGEM E A PROTECAO REAL -- molde de
-- contrato_cobrancas (0058:974-977).
drop policy if exists faturas_select on public.faturas;
create policy faturas_select on public.faturas
  for select to authenticated
  using (espaco_id in (select public.espacos_meus()));

drop policy if exists fatura_itens_select on public.fatura_itens;
create policy fatura_itens_select on public.fatura_itens
  for select to authenticated
  using (espaco_id in (select public.espacos_meus()));

drop policy if exists fatura_creditos_select on public.fatura_creditos;
create policy fatura_creditos_select on public.fatura_creditos
  for select to authenticated
  using (espaco_id in (select public.espacos_meus()));
```

🔴 **As três são SELADAS, e aqui isso é mais forte que na `0058`.** Lá, uma
linha editável à mão seria mentira sobre *quanto se deve*. Aqui é mentira sobre
**quanto foi cobrado**: um `update faturas set total = 0` numa fatura já enviada
ao cliente é a diferença entre o documento e o registro, sem trilha nenhuma. **E
`status` editável à mão dispensaria as três guardas do void** (§9.2) — bastaria
escrever `'cancelada'`.

⚠️ **Consequência assumida, a mesma da dívida 157:** um funcionário de escopo
`setor` **vê as faturas de todos os contratos da empresa**, com valores e
clientes. O recorte é por espaço, como em `contratos` e `contrato_cobrancas`.
Não é regressão: é a mesma linha aplicada a três tabelas novas — §14 item 6.

### 5.9 Bloco J — grants

```sql
--  REGIME DESDE A 0055: TABELA NOVA NASCE SO COM `select`. Divida 130.
grant select on public.faturas         to authenticated;
grant select on public.fatura_itens    to authenticated;
grant select on public.fatura_creditos to authenticated;

-- CINTO E SUSPENSORIO nas SELADAS: no-op hoje, e e por isso que ficam. Se
-- alguem reaplicar a 0016 ou o bloco de grants do schema.sql, sao eles a
-- diferenca entre a tabela selada e a repeticao do defeito de pedido_parcelas.
revoke insert, update, delete on public.faturas         from authenticated;
revoke insert, update, delete on public.fatura_itens    from authenticated;
revoke insert, update, delete on public.fatura_creditos from authenticated;
revoke all on public.faturas         from anon;
revoke all on public.fatura_itens    from anon;
revoke all on public.fatura_creditos from anon;

-- AS FUNCOES. `revoke` ANTES do `grant`, assinatura COMPLETA em cada linha.
revoke all on function public.emitir_fatura(uuid, uuid, uuid[], jsonb, date, text) from public, anon, authenticated;
revoke all on function public.cancelar_fatura(uuid, text)                          from public, anon, authenticated;
revoke all on function public.emitir_credito_de_fatura(uuid, numeric, text)        from public, anon, authenticated;
grant execute on function public.emitir_fatura(uuid, uuid, uuid[], jsonb, date, text) to authenticated;
grant execute on function public.cancelar_fatura(uuid, text)                          to authenticated;
grant execute on function public.emitir_credito_de_fatura(uuid, numeric, text)        to authenticated;
```

🔴 **Sem estas linhas a fase nasce aberta**: toda função nasce com `EXECUTE` para
`PUBLIC`, e não há `alter default privileges` neste repo que desligue isso — foi
o que aconteceu com a `0055` em produção em 04/09.

⚠️ **A assinatura de `emitir_fatura` tem SEIS tipos, um deles `uuid[]`.** Uma
lista errada **não falha**: ela cria uma **sobrecarga** e deixa a função original
aberta ao `PUBLIC`. **A asserção 7 pega; a leitura humana, não.**

🔴 **E é o bloco de grants que decide a asserção do teste (armadilha 3):** como
ele **revoga `insert`, `update` e `delete`** de `authenticated` nas três tabelas,
o Postgres recusa **antes** de olhar policy — logo `42501` é o esperado **nos
três verbos**, e `affectedRows === 0` seria a asserção **errada**. Medido em
06/09 sondando `contrato_assinaturas`. ⚠️ **A regra genérica do `CLAUDE.md` — RLS
filtra e não levanta — continua valendo onde o papel TEM o privilégio; aqui ele
não tem.**

### 5.10 🔴 Verbo: NÃO — e o custo dos dois lados

**A decisão:** faturar, anular e creditar são atos de **`gerir_contratos`**
(`0057:529-547`), pela RPC `posso_gerir_contrato(v_espaco, v_contrato.setor_id)`
— **reusada sem republicar**, exatamente como a `0058` a reusou.

**O custo de criar um `faturar` novo, e é por isso que ele não existe:**

1. 🔴 **Um par de migrations, não uma** — `alter type permissao_cargo add value`
   tem de ficar **sozinho** numa migration anterior (`55P04`,
   `0056:1-14`), e a `0059` deixaria de ser uma transação só;
2. 🔴 **Verbo novo não é dado a nenhum cargo automaticamente.** A dívida do
   `editar_alheio` é a prova viva: **ele existe e ninguém o tem** — a fase que o
   criou terminou verde e a capacidade ficou inacessível até o dono agir. Um
   `faturar` repetiria isso, e o sintoma seria *"o botão de emitir some para
   todo mundo"*;
3. **`VERBOS_DO_ADMIN_HOJE`, os checkboxes da tela de cargos e
   `permissoes.spec.ts`** passariam a ter de mudar — §10.1 diz que **nada disso
   muda** nesta fase.

**O custo de NÃO criar, aceito e nomeado:** quem gere contratos passa a **emitir
faturas e notas de crédito** — atos que mexem em dinheiro — sem uma segunda
alçada. ⚠️ **A defesa que existe é o recorte de setor** (a mesma
`posso_gerir_contrato`, que já olha `setor_id`) e **a trilha** (`emitida_por`,
`emitido_por`, `cancelada_por`, todas gravadas). **A que não existe é
segregação de funções**, e ela está na **dívida 191** e em §14 item 1.

### 5.11-A 🔴 Bloco 0 — o pré-voo, e ele roda ANTES do Bloco A

**O problema que ele existe para resolver, e ele é de ORDEM, não de conteúdo:**
o Bloco K é o último bloco do arquivo, e **a migration é uma transação só**.
Toda instrução que aborta antes dele — e o Bloco D é a primeira candidata —
derruba a transação inteira **sem que uma única asserção tenha rodado**. Prometer
que *"a asserção 12 fala antes"* era literalmente impossível: ela fala **depois
de tudo**, e num banco sem o índice da `0058` ninguém jamais a ouviria.

**O que ele afere, e são as duas coisas que o Bloco D consome da fase anterior:**

| # | O que | Mensagem própria |
|---|---|---|
| 0.1 | `uq_contrato_cobrancas_espaco_id` **existe** em `pg_indexes` | *"o indice uq_contrato_cobrancas_espaco_id da 0058 nao existe neste banco; fk_item_cobranca abortaria com 42830"* |
| 0.2 | `contrato_cobrancas.faturada_em` **existe** em `information_schema.columns` | *"a coluna contrato_cobrancas.faturada_em da 0058 nao existe neste banco; emitir_fatura nao teria o que carimbar"* |

```sql
--  BLOCO 0 -- PRE-VOO. RODA ANTES DE QUALQUER DDL DESTA MIGRATION.
-- Nao afere o que ESTA migration fez (isso e o Bloco K): afere os DOIS
-- PRESENTES DA 0058 que o Bloco D consome. Sem ele, um banco sem o indice
-- morre no Bloco D com um 42830 CRU, que nao diz a ninguem que o problema e
-- de uma fase anterior -- e o Bloco K, sendo o ultimo, nunca chega a rodar.
do $$
declare
  c_sem_indice constant text := '...';   -- 0.1
  c_sem_coluna constant text := '...';   -- 0.2
begin
  if not exists (select 1 from pg_catalog.pg_indexes
                  where schemaname = 'public'
                    and indexname  = 'uq_contrato_cobrancas_espaco_id') then
    raise exception '%', c_sem_indice using errcode = '55000';
  end if;
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public'
                    and table_name   = 'contrato_cobrancas'
                    and column_name  = 'faturada_em') then
    raise exception '%', c_sem_coluna using errcode = '55000';
  end if;
end $$;
```

⚠️ **O pré-voo NÃO substitui a asserção 12**, e a duplicação é escolhida: o
pré-voo diz *"este banco não está pronto para receber a `0059`"* **antes de
escrever qualquer coisa**; a asserção 12 diz *"nada do que a `0059` fez derrubou
os dois presentes"* **depois de escrever tudo**. São perguntas diferentes no
mesmo par de objetos.

🔴 **E ele NÃO é uma guarda de RPC nem uma asserção do Bloco K** — não entra na
contagem de onze guardas de `emitir_fatura` (§8.2) nem na das treze asserções
(§5.11). É um bloco próprio, com nome próprio, na lista de blocos de §5.0.

⚠️ **Na passada vermelha ele é o ÚNICO bloco que nasce COMPLETO**, e é seguro
que seja: ele não afere nada que esta fase constrói.

### 5.11 Bloco K — auto-verificação

Molde de `0058` §5.9. **Aplicar migration não é prova** de que ela fez efeito — a
`0018` respondeu `COMMIT ok` e não mudou nada (`CLAUDE.md`).

**São TREZE asserções:**

| # | O que ela afere | Por que ela existe |
|---|---|---|
| 1 | as **três** tabelas novas existem e têm `relrowsecurity` ligado | sem RLS, o `grant select` expõe tudo a todo `authenticated` |
| 2 | **cada uma** tem **exatamente 1** policy, e ela é de `select` (soma **3**) | 🔴 **a contagem É a proteção**, não o grant |
| 3 | `contrato_cobrancas` continua com **exatamente 1** policy | 🔴 âncora de que esta migration **não mexeu na `0058`** — o `drop policy if exists ... ; create policy` do Bloco I está a duas linhas de distância |
| 4 | `contratos` continua com **exatamente 4** policies | a mesma âncora, uma fase atrás |
| 5 | `permissao_cargo` continua com **ONZE** valores | 🔴 **esta fase não acrescenta verbo** (§5.10), e a asserção é o que prova que ninguém o fez "de carona" |
| 6 | as funções existem: as **nove** da `0058` **mais as três** = **DOZE** | 🔴 **a conta é `9 + 3`**, e um `count(*) = 11` **aborta a própria migration**, que é o que a `0055` fez em produção. **A mensagem tem de dizer o número achado** |
| 7 | privilégios das funções: as **onze** chamáveis (as oito da `0058` mais as três novas) com `EXECUTE` para `authenticated` e **zero** linhas para `PUBLIC`/`anon`; `contrato_congelado` **continua sem `EXECUTE` para ninguém** | pega o `grant` esquecido e a **sobrecarga** por assinatura errada (§5.9) |
| 8 | privilégios das tabelas, **com as duas pernas**: **âncora positiva** — `authenticated` tem `select` nas três novas **e continua tendo** `insert` em `contratos` e `select` em `pedido_parcelas`; **perna negativa** — `authenticated` **não** tem `insert`/`update`/`delete` em nenhuma das três **nem em `pedido_parcelas`** (o `alter table` de §5.6 não pode ter reaberto nada), e `anon` **não** tem `select` em nenhuma | 🔴 é ela que sustenta a armadilha 3 (§5.9): **é o grant que decide se a asserção do teste espera `42501` ou zero linhas** |
| 9 | as **cinco** constraints nomeadas existem, **pelo nome**, em `pg_constraint`: `faturas_total_positivo`, 🔴 **`faturas_status_conhecido`**, `fatura_itens_pro_rata_coerente`, 🔴 **`uq_fatura_itens_cobranca`**, `fatura_creditos_valor_positivo` | ⚠️ sem ela, um `create table if not exists` sobre uma tabela **pré-existente de dev** — o modo normal de reaplicar este arquivo — deixa a tabela **antiga** de pé e a migration passa verde sobre um schema errado |
| 10 | 🔴 `pedido_parcelas.substituida_por_fatura_id` **existe e é `is_nullable = 'YES'`**, lida em `information_schema.columns` | **é a única prova de que o `alter table` de §5.6 rodou** — e de que ninguém a fez `not null`, o que derrubaria a migration numa tabela com linhas em produção |
| 11 | o default privileges continua como a `0055` deixou, lido em `pg_default_acl` e ⚠️ **mirando `defaclrole = 'postgres'::regrole`** | 🔴 **sem o filtro por papel a asserção passa no PGlite e ABORTA em produção**, onde existem **dois** default ACL de tabela em `public`. **Não "simplifique" este filtro** |
| 12 | 🔴 `uq_contrato_cobrancas_espaco_id` **existe** (em `pg_indexes`) **e** `contrato_cobrancas.faturada_em` **existe** | são os **dois presentes da `0058` que esta fase é a primeira a usar**, aferidos aqui **no fim** — *"nada do que a `0059` fez os derrubou"*. ⚠️ **Quem fala ANTES do `42830` é o Bloco 0, o pré-voo (§5.11-A)**, e não esta asserção: numa transação só, o que aborta no Bloco D leva o Bloco K junto e esta linha nunca roda |
| 13 | `pg_get_function_result` de **`emitir_fatura`** é **`jsonb`** e o de **`emitir_credito_de_fatura`** é **`jsonb`** | 🔴 **a prova de que os retornos compostos de §5.7 foram escritos** — um executor que "simplificasse" para `integer` deixaria toda a composição de aviso da tela sem os números, **e todo o resto desta migration passaria verde** |

> ### 🔴 A regra da passada vermelha, e ela vale para ESTE bloco
>
> `docs/HARNESS.md:165-181`. **A migration roda como UMA transação**: uma
> asserção que falha dá `raise exception` → **rollback de tudo**. Nenhuma tabela
> é criada, o helper que monta o banco de teste estoura, e **todos** os casos
> ficam vermelhos pelo mesmo motivo — apagando exatamente o sinal que a passada
> vermelha existe para colher.
>
> **Na passada incompleta, o Bloco K afere SÓ o que existe naquele momento**, e
> é completado no passe seguinte, junto com as guardas. *"O bloco vai reclamar
> nesta passada"* **não** é instrução aceitável: reclamar, para ele, é derrubar a
> migration inteira. ⚠️ **Este defeito já apareceu duas vezes, em fases
> diferentes (04 e 05/09)**; na segunda, só a auditoria externa pegou.

### 5.12 O rollback — `supabase/migrations/rollback/0059_down.sql`

Molde de `0058_down.sql`. **Ele não é uma migration**, e a ordem importa:

```
1. drop function public.emitir_credito_de_fatura(uuid, numeric, text);
2. drop function public.cancelar_fatura(uuid, text);
3. drop function public.emitir_fatura(uuid, uuid, uuid[], jsonb, date, text);
4. alter table public.pedido_parcelas drop column if exists substituida_por_fatura_id;
5. drop table public.fatura_creditos;
6. drop table public.fatura_itens;      -- FK restrict para contrato_cobrancas
7. drop table public.faturas;
```

🔴 **O passo 4 vem ANTES dos `drop table`** — a coluna tem FK para `faturas`, e
derrubar a tabela primeiro bate na constraint. ⚠️ **E o passo 4 destrói dado**:
a informação de que uma parcela foi substituída por fatura **não volta**. Um
rollback desta fase é irreversível deste lado, e o arquivo diz isso no cabeçalho.

⚠️ **`0057_down.sql` e `0058_down.sql` ficam DESATUALIZADOS** no instante em que
esta fase aplicar: os dois derrubam tabelas que agora têm FK vinda de cá
(`fatura_itens` → `contrato_cobrancas`, `faturas` → `contratos`). **Ou a `0059`
os atualiza, ou eles passam a mentir** — a escolha desta spec é **atualizar os
dois**, acrescentando os três `drop table` desta fase no topo de cada um, com um
comentário dizendo por quê. **Rollback não é migration**, então isso não toca em
nada aplicado em produção.

---

## 6. `10.1` identificação do evento e `10.2` apuração do período

### 6.1 🔴 O que dispara uma fatura: nada, sozinho

**Faturar é ATO MANUAL DO GESTOR, sempre.** Não há emissão automática, não há
job noturno, não há "no dia 1 de cada mês".

**Por quê, e não é preferência:** este sistema **não tem agendador**. É a mesma
ausência que já produziu as dívidas 145, 146, 167 e 180 — a última delas
literalmente sobre um aditivo com vigência futura que tem efeito **hoje** porque
não há quem o acorde depois. Fingir automação com um gatilho de leitura seria a
quinta cópia do mesmo defeito, agora emitindo documento.

⚠️ **O custo aceito:** ninguém é lembrado de faturar. Quem esquece, esquece — a
única defesa é a aba de apuração (§6.3), que mostra o que está vencido e não
faturado **assim que alguém abre**. **Dívida 192.**

### 6.2 As duas portas de emissão, e o que cada uma resolve

| Porta | Microprocesso | Onde | O que o gestor faz |
|---|---|---|---|
| **A ficha do contrato**, seção 6 | `10.1` | `FichaDoContrato.tsx`, seção nova | Vê o plano com as cobranças **faturáveis** marcadas, seleciona **zero ou mais**, acrescenta avulsos e emite — 🔴 **zero cobranças é a fatura só de avulsos** (§6.4, §10.3) |
| **A aba Faturamento** | `10.2` | `/empresa/faturamento` (§10.2) | Vê **todas** as cobranças faturáveis do espaço num intervalo de vencimento, **agrupadas por contrato**, e emite **uma fatura por contrato** |

🔴 **A aba não é conveniência: `10.2` é "apuração do PERÍODO", e período
atravessa contratos.** Uma tela que só faturasse um contrato por vez faria o
gestor abrir trinta fichas no dia 1º. **É por isso que esta fase paga uma aba
nova**, com o custo de nav que §10.1 detalha.

### 6.3 A consulta de `10.2`, e ela não custa índice nenhum

```
contrato_cobrancas
  where espaco_id = <o espaco>
    and cancelada_em is null
    and faturada_em  is null
    and vencimento between <de> and <ate>
  order by vencimento
```

🔴 **`idx_contrato_cobrancas_vencimento` (`0058:250-256`) serve esta consulta
por inteiro** — ele é `(espaco_id, vencimento)` **parcial em `cancelada_em is
null`**, e nasceu com o rótulo *"a leitura de Faturamento (`10.2`)"*. **Esta
fase é a primeira leitora, e não cria índice nenhum para isto.**

⚠️ **`faturada_em is null` fica fora do índice e é filtrada depois**: no
intervalo de um mês, o número de cobranças é da ordem de dezenas, e um segundo
predicado no `where` parcial custaria mais manutenção do que a filtragem evita.
**É o mesmo raciocínio de `0058:269-272`** — o índice que **não** se cria porque
a leitura não o paga —, **do lado de cá.**

### 6.4 🔴 O evento avulso (`10.1`) — o que não está no plano

Nem tudo que se cobra estava previsto: **multa, hora extra, implantação, taxa de
setup, reembolso de despesa**. O plano da `0058` não os tem e não deveria tê-los
— ele é a régua da recorrência.

**A forma:** `fatura_itens` com `cobranca_id` **nulo**, `descricao` livre e
obrigatória, `valor` do gestor. Entram por `p_itens_avulsos jsonb`.

🔴 **Uma fatura pode ser SÓ de avulsos** (zero cobranças) — é o caso da multa
isolada. E **pode misturar** os dois, que é o caso do mês com hora extra.

⚠️ **E a porta dela é a ficha do contrato** (§10.3): o botão *"Emitir fatura"*
**não** exige cobrança faturável, senão a multa isolada — que costuma chegar
quando o plano já foi todo faturado — não teria por onde sair. **O banco permite,
a tela abre: as duas metades concordam.**

⚠️ **O teto é 20 itens avulsos por fatura** (guarda 9, §8.2). Não é limite de
domínio: é limite de **payload** e de erro de digitação em massa. **Dívida 193.**

⚠️ **O avulso NÃO carimba nada** — ele não tem cobrança para carimbar, não entra
na apuração de §6.3 e não impede nada. **É a linha mais simples do sistema, e é
por isso que ela é a mais fácil de usar errado**: nada impede o gestor de digitar
à mão uma mensalidade que o plano já tem. **Dívida 194**, e a defesa é a tela
(§10.4) mostrar as cobranças faturáveis **ao lado** do campo de avulso.

---

## 7. `10.3` Reajuste e pro rata

### 7.1 🔴 Reajuste — DECISÃO FECHADA DA FASE ANTERIOR, não se reabre

**A fatura usa o valor em vigor derivado dos aditivos ativos.** Concretamente:
**`contratos.valor_periodo`**, que `registrar_aditivo_de_contrato` (`0058`,
bloco D) **já mantém** — reajuste e alteração de valor escrevem nela no ato.

🔴 **Esta fase NÃO calcula reajuste, NÃO lê `contrato_aditivos.percentual` e NÃO
soma percentuais.** É a decisão B14/D4 da fase anterior (*"o reajuste é
calculado no servidor, e o cliente não duplica a regra"*), e **não é para
"consertar"**.

**Quem usa `valor_periodo`, e quem não usa:**

| Origem do item | Valor de partida | Por quê |
|---|---|---|
| item **de cobrança** (`cobranca_id` não nulo) | 🔴 **`contrato_cobrancas.valor`** — o **snapshot** | B1: o plano é o combinado no ato da geração. **A fatura cobra o plano, não o contrato de hoje** |
| item **avulso** | **`contratos.valor_periodo`** apenas como **sugestão na tela**; o valor gravado é o que o gestor digitou | o avulso não é mensalidade |
| **base do pro rata** | 🔴 **`contrato_cobrancas.valor` da própria cobrança** | proporcionalizar o valor de hoje sobre uma competência planejada com outro valor produziria um terceiro número, que não é nem um nem outro |

🔴 **A divergência entre o plano e o valor em vigor é REAL e é a dívida 171**
(*o aditivo não regenera o plano*). Quando ela existir — `contrato_cobrancas.valor
<> contratos.valor_periodo` —, **o diálogo de emissão AVISA e não conserta**:

> *"Esta cobrança foi planejada por R$ 5.000,00 e o valor em vigor do contrato é
> R$ 5.500,00. A fatura sairá com R$ 5.000,00. Para cobrar o valor novo, gere o
> plano de novo antes de faturar."*

⚠️ **A frase manda para a remediação que já existe** (regerar plano, `0058`
§7.5), e **não** oferece um campo de correção — um campo ali reescreveria o
combinado na hora da cobrança, que é a porta que `contrato_cobrancas` ser
**selada** existe para fechar.

### 7.2 🔴 Pro rata — a regra, em uma linha e sem ambiguidade

**Dias corridos sobre os dias reais do PERÍODO DA COBRANÇA.**

```
--  O PERIODO DA COBRANCA, e ele NEM SEMPRE E UM MES (ver abaixo).
passo        = case contrato.periodicidade
                 when 'mensal' then 1 when 'trimestral' then 3
                 when 'semestral' then 6 when 'anual' then 12
                 when 'unica' then 1 end               -- meses
inicio_per   = competencia                             -- sempre dia 1 (B2 da 0058)
fim_per      = (competencia + passo * interval '1 month' - interval '1 day')::date
dias_base    = (fim_per - inicio_per) + 1              -- 28..31, 89..92, 181..184, 365/366

inicio_efet  = greatest(inicio_per, contrato.data_inicio, contrato.vigente_desde)
fim_efet     = least(fim_per, contrato.data_fim, contrato.encerrado_em)
dias         = (fim_efet - inicio_efet) + 1            -- INCLUSIVO nas duas pontas
valor        = round(cobranca.valor * dias / dias_base, 2)
```

🔴 **As três datas entram SOLTAS no `least`, e NÃO há `coalesce` nenhum ali — pôr
um de volta é defeito de dinheiro, não estilo.** `least` e `greatest` no Postgres
**ignoram nulo** (ao contrário dos operadores de comparação, onde `null` contamina
tudo): `least(a, null)` devolve `a`. É exatamente o que se quer — **data ausente
não encurta nem estica período**. E `fim_per`/`inicio_per` **nunca** são nulos,
logo nenhuma das duas expressões pode devolver `NULL` inteira.

⚠️ **O `coalesce(encerrado_em, data_fim, fim_per)` que esteve aqui COBRAVA A
MAIS, e a conta está escrita para ninguém o restaurar.** `coalesce` devolve o
**primeiro não-nulo** e **descarta `data_fim`** sempre que `encerrado_em` estiver
preenchido — que é o caso normal, porque encerrar é ato manual e costuma ser
registrado **depois** do fim pactuado. Contrato que termina em **15/06** e é
encerrado no sistema em **01/07** dava `least('2026-06-30','2026-07-01')` =
**30/06** e cobrava a competência **inteira** — 30 dias no lugar de 15, com meio
mês cobrado **depois do fim do contrato**. Com as três soltas vence a **MENOR das
que existem**, que é o fato: o contrato acabou no primeiro dos dois, qualquer que
tenha sido.

⚠️ **`inicio_efet` NÃO tem o defeito espelhado** — ele já entra com as três datas
soltas no `greatest`, pelo mesmo motivo: `vigente_desde` nulo não deve empurrar o
início para frente. **Os dois lados obedecem à mesma doutrina do nulo, e nenhum
dos dois recebe `coalesce`.**

🔴 **E o histórico, porque ele é a lição:** esta fórmula **nasceu no conserto do
achado 6 da primeira auditoria** e trouxe o defeito junto. **Conserto em documento
longo produz defeito na vizinhança** — quem consertar qualquer linha desta seção
relê as duas ao lado antes de fechar.

🔴 **`dias_base` é o do PERÍODO, e não o do mês da competência — e isso é o
conserto de um defeito de dinheiro, não estilo.** `contrato_cobrancas` aceita
`periodicidade in ('unica','mensal','trimestral','semestral','anual')`
(`0057:154`), e `gerar_plano_de_cobranca` anda a competência de **1, 3, 6 ou 12
meses** por linha (`0058:599-605`). ⚠️ **Numa cobrança trimestral, uma linha vale
TRÊS meses de serviço**: com `dias_base` de um mês só, um contrato encerrado no
meio do trimestre cobraria o valor **trimestral** proporcionalizado sobre 30
dias — **até três vezes o devido**, com o `fim_efet` truncado no fim do primeiro
mês por cima. **A régua tem de medir o mesmo período que o valor da cobrança
cobre.**

⚠️ **`'unica'` usa passo 1 por convenção**, e é inofensivo: `gerar_plano_de_cobranca`
recusa gerar plano para periodicidade `'unica'` (`0058:556`), logo **não existe
`contrato_cobrancas` com ela** — a perna está ali para o `case` não devolver
`null` e propagar `NULL` pela conta inteira, que é a lição literal de
`0058:606-614`.

🔴 **E os dias são REAIS, não 30.** A convenção comercial "mês de 30 dias" existe
e foi **descartada**: ela faz um contrato encerrado em 31/01 cobrar 31/30 =
**103%** do mês. Dias reais do período nunca passam de 100%.

🔴 **Inclusivo nas duas pontas** (`+ 1`). Um contrato que vigora **só no dia 15**
cobra **um** dia, não zero. Sem o `+ 1`, o caso de um dia vira gratuito e ninguém
descobre — é o `<` × `<=` que B4 da `0058` matou, na mesma família.

⚠️ **`round(..., 2)` em `numeric`, nunca `float8`.** O Postgres tem aritmética
exata; o cliente é que precisa de centavos inteiros (`Math.round(v * 100)`,
§10.4). **Um `::float8` no meio desta conta é a única forma de esta fase
divergir de si mesma em um centavo.**

🔴 **E quando `dias <= 0`, NÃO há fatura — a conta nem chega a ser usada.** É o
caso do **aditivo de prazo que encurtou o contrato para antes da competência**
(dívida 171): `fim_efet < inicio_efet`, e a subtração dá zero ou negativo. ⚠️ **O
item NÃO é gravado com `dias` zerado, nem "arredondado para 1"** — a competência
inteira ficou fora da vigência, e faturá-la seria cobrar serviço que ninguém
prestou. **Quem barra é a sexta perna da guarda 10 (§8.2), com `22023` e frase
própria**; a constraint `fatura_itens_pro_rata_faixa` (§5.3) é a **rede**, e uma
`23514` crua na tela seria a porta fazendo o trabalho da rede.

⚠️ **Quando `dias = dias_base`, NÃO há pro rata** — `pro_rata_dias` fica **nulo**
e `valor = valor_integral`. Gravar `30/30` seria dizer que houve
proporcionalidade onde não houve, e a tela exibiria um selo para todo mundo.

### 7.3 🔴 O que acontece com a cobrança já gerada pelo plano

**Nada. Ela é carimbada `faturada_em` e NUNCA é reescrita.**

Este é o ponto em que a fase mais poderia errar, e a resposta vem de duas
decisões que já existem:

1. **`contrato_cobrancas` é SELADA** (`0058`, §5.7) — nem a aplicação escreve
   nela fora das RPCs daquela fase, e nenhuma RPC desta fase muda `valor`;
2. **B1: o valor da cobrança é SNAPSHOT** — *"um plano que muda sozinho não é
   plano"*.

**Logo, numa competência proporcional, a fatura cobra MENOS que a cobrança
previa, e as duas linhas continuam existindo com números diferentes.** A
diferença **não some e não vira mistério**: ela vive em
`fatura_itens.valor_integral` **menos** `fatura_itens.valor`, com
`pro_rata_dias/pro_rata_dias_base` dizendo por quê — e a ficha mostra
*"proporcional: 12 de 30 dias"*.

🔴 **O saldo NÃO vira crédito automático, NÃO vira outra cobrança e NÃO é
"perdido".** Ele nunca foi devido: o serviço não foi prestado naqueles dias. **Um
crédito automático aqui inventaria um documento fiscal para uma diferença que não
é devolução** — e é exatamente a confusão que §9 existe para não fazer.

### 7.4 Quando o pro rata dispara — e ele é automático

**Automático, calculado no servidor**, sempre que a competência do item estiver
**parcialmente coberta** pela vigência: `data_inicio`/`vigente_desde` no meio do
mês, ou `data_fim`/`encerrado_em` no meio do mês.

🔴 **Não há interruptor na tela.** Duplicar a regra num campo de UI é o que B14
proíbe, e um pro rata opcional produziria duas faturas diferentes para o mesmo
mês dependendo de quem clicou.

⚠️ **O custo: não há prévia do valor proporcional antes de gravar** — o gestor
vê o valor cheio no diálogo e o proporcional depois, no aviso e na ficha. **É o
mesmo custo que a dívida 172 já registrou para o reajuste**, aceito pela mesma
razão. **Dívida 195**, e é o `pro_rata: true` do retorno de §5.7 que faz o aviso
poder dizê-lo na hora: *"Fatura 47 emitida — uma linha saiu proporcional"*.

---

## 8. `10.4` Emissão da fatura — `emitir_fatura`

### 8.1 Assinatura

```sql
create or replace function public.emitir_fatura(
  p_contrato uuid, p_conta uuid, p_cobrancas uuid[], p_itens_avulsos jsonb,
  p_vencimento date, p_observacao text)
returns jsonb            --  {numero, parcelas_neutralizadas, parcelas_mantidas, pro_rata}
language plpgsql
security definer
set search_path = ''
as $$ ... $$;
```

🔴 **`p_conta` é obrigatório e não tem default**, porque `contratos` **não tem
`conta_id`** — só `pedidos` tem (`0054`). O título a receber precisa de conta, e
adivinhá-la ("a primeira conta do espaço") é o defeito que `0054:686-692`
descreve para `setor_id` e recusa pelo mesmo motivo. ⚠️ **A tela lembra a última
conta usada; o banco exige sempre.** **Dívida 196:** um `contratos.conta_id`
resolveria isso e é uma migration futura.

### 8.2 As guardas, na ordem exata

| # | Guarda | Erro |
|---|---|---|
| 1 | `auth.uid()` nulo | `28000` |
| 2 | a linha do contrato, **`for update`**; não existe | `P0002` |
| 3 | vínculo **ativo** no espaço da linha | `42501` |
| 4 | `posso_gerir_contrato(v_espaco, v_contrato.setor_id)` | `42501` |
| 5 | 🔴 **o contrato tem de estar `'vigente'` E ter vigorado (`v_ja_vigorou`), OU estar `'encerrado'`** | `42501` |
| 6 | `p_conta` **nula**, ou de outro espaço, ou inexistente | `22023` |
| 7 | `p_vencimento` **nula** | `22023` |
| 8 | **nenhuma linha**: `p_cobrancas` nulo/vazio **e** `p_itens_avulsos` nulo/vazio | `22023` |
| 9 | ⚠️ **quando `p_itens_avulsos` NÃO é nulo**: **não é array** · elemento sem `descricao` não-vazia · elemento com `valor` **nulo ou não numérico** · elemento com `valor` **negativo** · **mais de 20** elementos | `22023`, **uma mensagem por caso** (**cinco**) |
| 10 | 🔴 **`p_cobrancas` tem UUID REPETIDO** (`array_length(p_cobrancas, 1) <> (select count(distinct x) from unnest(p_cobrancas) x)`) · e, por cobrança: **não existe** · é **de outro contrato** · está **cancelada** · 🔴 **já está faturada** · 🔴 **a competência ficou INTEIRAMENTE FORA da vigência** (`dias <= 0` pela conta de §7.2) | `22023`, **uma mensagem por caso** (**seis**) |
| 11 | o **total** calculado é `<= 0` | `22023` |

🔴 **A guarda 5 é o quinto consumidor de `v_ja_vigorou`** (§2.1), e a lista de
status é **deliberadamente curta**:

- **`'vigente'` sem ter vigorado** (`vigente_desde` no futuro) → **recusa**.
  Faturar antes de o contrato valer é cobrar por serviço que ainda não começou —
  é o mesmo fundamento de B10 que a `0058` já estendeu para o aditivo;
- **`'encerrado'`** → **aceita**, e isso não é frouxidão: o encerramento cancela
  as cobranças **futuras** e **preserva as vencidas** (§4.1 da `0058`), e são
  exatamente essas que ainda precisam virar fatura;
- 🔴 **`'cancelado'`** → **recusa**. Contrato que nunca vigorou não prestou
  serviço, *"logo nada é devido"* — é a norma de reconhecimento de receita que a
  pesquisa de 06/09 trouxe, e faturar aqui a desfaria;
- **`'rascunho'`, `'em_analise'`, `'aprovado'`** → **recusa**. O combinado ainda
  muda.

⚠️ **A guarda 6, 7, 8 e 11 têm perna `is null` EXPLÍCITA E PRIMEIRA**, com
`22023`. **Guarda escrita como comparação não barra NULL** — `null <= 0` é
`NULL`, e `if NULL then` não entra no ramo. **Constraint é rede, não porta.**

🔴 **A guarda 9 é a EXCEÇÃO, e ela é deliberada: em `p_itens_avulsos`, NULO É
DADO.** Ele significa *"esta fatura não tem avulsos"*, que é o caso **comum** —
faturar só cobranças do plano. Uma perna `is null → 22023` ali recusaria a
emissão normal do dia a dia. **Quem barra o nulo é a guarda 8, e só quando as
DUAS listas estão vazias.** ⚠️ **Logo a guarda 9 abre com `if p_itens_avulsos is
not null then ... end if`** — a doutrina do nulo continua valendo, e é ela que
manda distinguir *"ausência de dado"* de *"dado que é a ausência"*. **O mesmo
vale para `p_cobrancas` na guarda 10:** nulo/vazio ali é *"fatura só de
avulsos"*, também barrado só pela 8.

🔴 **A primeira perna da guarda 10 é a UNICIDADE DO ARRAY, e ela vem antes das
outras quatro.** `p_cobrancas` com o mesmo UUID duas vezes produziria **dois
itens para a mesma cobrança**: o total somaria o valor duas vezes, o título a
receber cobraria em dobro, e **as outras quatro pernas passariam verdes** — cada
ocorrência, olhada isoladamente, existe, é do contrato, está viva e não está
faturada. ⚠️ **É dinheiro contado duas vezes pela porta da frente**, irmão exato
do defeito que a guarda de *"já faturada"* fecha do lado de fora. **A rede é
`uq_fatura_itens_cobranca` (§5.5); esta perna é a porta.**

🔴 **A guarda 10 é a fronteira de `faturada_em` sendo cobrada pela primeira
vez.** A spec da `0058` escreveu, em §4.2, que *"faturar sobre cobrança
cancelada é o defeito que aquela fase tem de barrar"* — **esta guarda é o
barramento**, e ela tem **seis** mensagens porque são seis fatos diferentes
para quem lê o erro. ⚠️ **A de "já faturada" e a do UUID repetido são as duas que
impedem a cobrança dupla pela porta da frente** — uma contra a mesma competência
em duas faturas, a outra contra a mesma competência duas vezes na mesma fatura —,
e as duas são `22023` e não sucesso silencioso: cobrar a mesma competência duas
vezes é o pior defeito possível desta fase.

🔴 **A SEXTA perna da guarda 10 é a COMPETÊNCIA EXPIRADA, e ela é a porta da
dívida 171.** Um **aditivo de prazo** pode encurtar o contrato para **antes** da
competência de uma cobrança que o plano já gerou — o plano **não** se regenera
sozinho (`0058`, §7.5), então a linha continua lá, viva e não cancelada. Nesse
caso a conta de §7.2 dá `fim_efet < inicio_efet` e portanto **`dias <= 0`**.
⚠️ **Sem esta perna, o `insert` do item morre em `23514` cru**, na constraint
`fatura_itens_pro_rata_faixa` (`pro_rata_dias > 0`, §5.3), **sem uma palavra em
português** para quem clicou. 🔴 **Constraint é rede, não porta** — a mesma frase
que §5.5 já escreveu do lado do dinheiro contado duas vezes. **A guarda calcula
`dias` pela conta de §7.2 antes de montar as linhas e recusa com `22023` e frase
própria**, no molde da mensagem do reajuste (§7.1): *"esta cobrança é de uma
competência que ficou fora da vigência do contrato — o prazo foi encurtado por
aditivo. Cancele a cobrança em vez de faturá-la."*
⚠️ **`dias = 0` e `dias < 0` dividem o mesmo `if` e a mesma mensagem**, logo
**uma** negativa: o fato é o mesmo — a competência não tem um único dia de
serviço prestado. **Isso NÃO cria guarda nova: continuam onze.**

🔴 **E ela NÃO recalcula nada: ela é avaliada DENTRO da montagem das linhas**
(§8.3, passo 2), sobre o **mesmo `dias`** que o item usaria, **antes de qualquer
`insert`** — e por isso ainda é guarda, e não conferência. ⚠️ **Um segundo
cálculo de `dias` em outro lugar da função é o defeito que o passo 2 já proíbe
por escrito** (*"é o mesmo cálculo, feito uma vez e reusado, nunca dois cálculos
que possam divergir"*): as cinco pernas anteriores da guarda 10 são consultas e
rodam na posição da tabela acima; **esta é a única que espera a conta**, e o
`raise` derruba a transação do mesmo jeito, sem fatura nascida.

🔴 **A régua das negativas do teste, e ela é a mesma da `0058`: uma negativa por
`if` com mensagem própria.** Pernas que dividem `if` e mensagem dividem uma
negativa; pernas com mensagem própria têm negativa própria. **São 16 negativas**
(§11.2, caso 4) — **onze guardas, dezesseis mensagens de `22023`**, e a conta
fecha assim: guarda 6 → **duas** · 7 → **uma** · 8 → **uma** · 9 → **cinco** ·
10 → **seis** · 11 → **uma**. ⚠️ **A guarda 10 de `cancelar_fatura` (§9.2) tem
duas pernas que DIVIDEM mensagem e por isso contam como UMA negativa** — e, de
todo modo, é de outra RPC e não entra nesta soma.

### 8.3 O efeito, na ordem

1. **numerar** — `coalesce(max(numero), 0) + 1` **por espaço**, sob
   `uq_faturas_numero`; colisão devolve `23505` e **o app retenta** (molde de
   `contratos.numero`);
2. 🔴 **MONTAR AS LINHAS EM MEMÓRIA E SOMAR — antes de qualquer `insert`.** Uma
   estrutura local (array de registros) com uma entrada por cobrança de
   `p_cobrancas` (`valor_integral = cobranca.valor`, `valor` com o **pro rata**
   de §7.2, `pro_rata_dias`/`pro_rata_dias_base`) e uma por item avulso
   (`valor_integral = valor`, pro rata **nulo**). `v_total` é a soma dos `valor`
   dessa estrutura, e é **exatamente** a soma que a guarda 11 já avalia — **é o
   mesmo cálculo, feito uma vez e reusado**, nunca dois cálculos que possam
   divergir. 🔴 **É aqui também que a sexta perna da guarda 10 dispara**: se o
   `dias` de alguma cobrança sair `<= 0` (competência fora da vigência, §7.2), o
   `raise` com `22023` sai **deste laço**, ainda **antes** do primeiro `insert`
   — **sobre o `dias` já calculado, sem recalcular**;
3. **inserir `faturas`** 🔴 **já com `total = v_total`** (**nunca com `0`
   provisório**: `faturas_total_positivo` é `check`, e `check` **não é
   postergável** no Postgres — o `insert` com zero morre em `23514` e nenhuma
   fatura nasce, §5.2), `cliente_id` e `setor_id` **em snapshot** do contrato,
   `emitida_por = v_uid`;
4. **inserir os itens de cobrança**, um por entrada da estrutura do passo 2 —
   **da estrutura, não recalculando o pro rata**;
5. **inserir os itens avulsos**, pelo mesmo caminho;
6. 🔴 **carimbar `faturada_em = now()`** nas cobranças —
   `update ... where id = any(p_cobrancas) and faturada_em is null`, e
   **`get diagnostics` conferindo que o número bate com o esperado**; se não
   bater, `raise` com `40001` (alguém faturou entre a guarda 10 e aqui);
7. 🔴 **CONFERIR o total contra o que ficou GRAVADO** —
   `select coalesce(sum(valor), 0) from public.fatura_itens where fatura_id =
   v_fatura`; se **divergir** de `faturas.total`, `raise` com `55000` e mensagem
   própria (*"a soma dos itens gravados diverge do total da fatura"*), o que
   derruba a transação inteira. ⚠️ **É conferência, não guarda**: não entra na
   contagem de guardas nem na das mensagens de `22023` (§8.2);
8. **criar a `transacao`** (§8.4);
9. **a D3** (§8.5);
10. **devolver o `jsonb`** de §5.7.

🔴 **Por que somar antes e conferir depois, em vez de gravar zero e atualizar.**
O motivo original de *"a soma que vale é a que está gravada"* continua de pé — e
o passo 7 é quem o cumpre. O que **não** pode existir é o instante com `total =
0`: ele é impossível sob `check (total > 0)`, e `check` não aceita `DEFERRABLE`
(só FK e unicidade aceitam). ⚠️ **As duas alternativas eram trocar o `check` para
`>= 0` — desfazendo a defesa escrita em §5.2 — ou não ter fatura nenhuma.**

⚠️ **O passo 6 é a razão de a guarda 10 não bastar sozinha.** A guarda lê; o
`update` escreve; entre os dois há uma janela, e o pooler é session mode com
outras sessões vivas. **`get diagnostics` fecha a janela por conferência**, e o
`40001` diz ao cliente que é para tentar de novo — não que os dados estavam
errados.

### 8.4 🔴 D2 — o título a receber

```sql
insert into public.transacoes
  (espaco_id, conta_id, valor, tipo, descricao, data, efetivada, setor_id, criado_por)
values (
  v_espaco, p_conta, v_total,
  'entrada'::public.tipo_transacao,
  'Fatura #' || v_numero || coalesce(' - ' || v_cliente, ''),
  p_vencimento,
  false,                       --  PENDENTE. E o que a torna conta a receber.
  v_contrato.setor_id,         --  EXPLICITO -- D5 de 0054
  v_uid
)
returning id into v_tx;

--  ATENCAO -- NAO E REDUNDANTE, E A OMISSAO E SILENCIOSA.
-- Com `contratos.setor_id` NULO o curto-circuito de `trg_preencher_setor`
-- (0031:123-125) NAO acontece e 0031:143-146 grava o setor de `auth.uid()`
-- -- que aqui e O EMISSOR. Sem estas duas linhas, toda fatura de contrato
-- sem setor cai na DRE do setor pessoal de quem emitiu, sem excecao e sem
-- aviso. Molde LITERAL da guarda 9a de aprovar_pedido (0054:667-694),
-- INCLUSIVE o `if`: incondicional, este update apagaria o snapshot
-- explicito do setor quando ele existe. Ver o item 2 abaixo.
if v_contrato.setor_id is null then
  update public.transacoes set setor_id = null where id = v_tx;
end if;

update public.faturas set transacao_id = v_tx where id = v_fatura;
```

**Molde literal de `aprovar_pedido` (`0054:637-665`)**, com as três coisas que
aquele bloco ensinou:

1. 🔴 **`efetivada = false`** — é isto, e só isto, que faz a linha ser **conta a
   receber** e aparecer na **Agenda**, na **Fita de Caixa** e no **Painel**
   **sem construir nada novo nessas telas**. É a metade do valor desta fase;
2. 🔴 **`setor_id` EXPLÍCITO**, vindo de `contratos.setor_id`. O gatilho
   `trg_preencher_setor` respeita valor não nulo (`0031:123-125`) — mas **com
   `contratos.setor_id` NULO o curto-circuito não acontece** e `0031:143-146`
   grava o setor de `auth.uid()`, **que aqui é o emissor**. ⚠️ **Logo o
   `update ... set setor_id = null` da guarda 9a de `aprovar_pedido`
   (`0054:667-694`) é OBRIGATÓRIO aqui também**, e pelo mesmo motivo: sem ele a
   receita cai na DRE do setor errado, **em silêncio**. **É a linha mais fácil de
   omitir desta fase**, porque ela parece redundante — 🔴 **e por isso ela está
   ESCRITA NO SNIPPET acima**, e não só nesta prosa: quem implementa copia o
   bloco SQL, não o parágrafo. ⚠️ **E ela vai sob `if v_contrato.setor_id is null
   then`**, como na `0054`: incondicional, o `update` apagaria o snapshot
   explícito do setor sempre que ele existisse — trocando um defeito por outro.
   **As duas pernas têm asserção: a 4a e a 4b do caso 2 (§11.2);**
3. **`criado_por = v_uid`**, e a autoria é imutável depois (`trg_autoria_imutavel`,
   `0032:509-512`).

⚠️ **Uma `transacao` por FATURA, não uma por competência.** Uma fatura de três
meses em atraso gera **um** título — é o que o cliente vai pagar, num boleto só.
**Dívida 197:** quem quiser baixa parcial de uma fatura agrupada não tem como
hoje; a saída é emitir três faturas.

### 8.5 🔴 D3 — a primeira fatura cancela as parcelas não efetivadas do pedido

**O problema, e ele é a dívida 173 por inteiro:** um contrato nascido de pedido
(`contratos.pedido_id` não nulo) já tem, em `transacoes`, **uma entrada pendente
por parcela**, criada por `aprovar_pedido`. Se a primeira fatura do contrato
nascer sem mexer nelas, **o mesmo dinheiro está lançado duas vezes**.

🔴 **A `0058` só AVISAVA. Esta fase RESOLVE.**

**Quando dispara:** `v_contrato.pedido_id is not null` **e** esta é a **primeira**
fatura do contrato — `v_primeira` calculado **antes** do `insert` da fatura:

```sql
v_primeira := not exists (
  select 1 from public.faturas f
   where f.espaco_id = v_espaco and f.contrato_id = p_contrato);
```

**A operação, atômica, no molde de `cancelar_pedido` (`0054:834-869`):**

```
PRIMEIRA VARREDURA -- SO LE. Nada e apagado enquanto houver duvida.
  para cada pedido_parcelas do pedido de origem com transacao_id nao nulo:
    le a transacao;
    se nao encontrou (orfa)             -> ignora
    se t.efetivada                      ->  MANTEM. conta em v_mantidas.
    se t.valor <> pp.valor
       ou t.data  <> pp.vencimento      ->  MANTEM. conta em v_mantidas.
    senao                               -> entra em v_ids
SO ENTAO escreve --  E A ORDEM E O UPDATE PRIMEIRO, O DELETE DEPOIS:
  update public.pedido_parcelas
     set transacao_id = null,
         substituida_por_fatura_id = v_fatura
   where pedido_id = v_contrato.pedido_id
     and transacao_id = any (v_ids);
  get diagnostics v_neutralizadas = row_count;

  delete from public.transacoes where id = any (v_ids);
```

🔴 **A ORDEM É `update` E DEPOIS `delete`, E INVERTÊ-LA APAGA A D3 EM SILÊNCIO.**
`pedido_parcelas.transacao_id` é FK **`on delete set null`** (`0054:308`). Com o
`delete` primeiro, o Postgres **já zerou `transacao_id`** quando o `update`
chega: o `where transacao_id = any (v_ids)` acha **zero linhas**,
`substituida_por_fatura_id` fica **nula em todas as parcelas**, e **nenhum erro é
levantado** — a RPC devolve sucesso, `parcelas_neutralizadas` viria do `delete` e
pareceria certo, e o rastro entre o pedido e a fatura **não existe**. ⚠️ **O
sintoma só aparece em Vendas, meses depois, como *"recebível removido"*** — o
rótulo que §5.6 e §10.6 existem para nunca mais mentir.

⚠️ **E `v_neutralizadas` passa a vir do `update`, não do `delete`** — e é o número
certo: **a unidade contada é a PARCELA**, que é o que o retorno chama de
`parcelas_neutralizadas` e o que o aviso da tela diz. Os dois números coincidem
hoje (uma transação por parcela), e **contar o que se quer nomear é o que
sobrevive ao dia em que deixarem de coincidir**.

🔴 **O `delete` continua sendo o último ato do bloco**, e é ele que desfaz a
dupla contagem: enquanto aquelas linhas existirem em `transacoes`, o mesmo
dinheiro está previsto duas vezes.

🔴 **AS JÁ EFETIVADAS FICAM INTACTAS, SEMPRE.** Dinheiro que entrou não se
desfaz — é a decisão do dono, é a metade "já foi pago" da tabela de mercado que a
pesquisa de 06/09 trouxe, e **não tem exceção nesta fase**. A parcela recebida
continua no caixa, com o valor recebido, e a fatura nova é **cobrança adicional**
de quem já pagou uma parte.

🔴 **E o desvio deliberado do molde: `emitir_fatura` NÃO É FAIL-CLOSED aqui.**
`cancelar_pedido` **recusa** o cancelamento quando acha uma parcela recebida ou
alterada à mão (`55000`). Esta fase **não recusa a fatura por isso** — ela
**mantém a parcela, conta, e devolve o número**.

**Por quê:** recusar transformaria *"uma parcela do pedido foi recebida"* em
**bloqueio permanente de faturamento do contrato**. O contrato é recorrente: ele
tem de ser faturado todo mês, para sempre, e a parcela recebida é um fato do
passado que nunca vai mudar. ⚠️ **Fail-closed é certo quando a ação é reversível
e rara (cancelar um pedido) e errado quando ela é obrigatória e mensal.**

**A consequência, que vai para a tela e não para o silêncio:** o retorno traz
`parcelas_mantidas`, e o aviso diz, em metade própria:

> *"Fatura 47 emitida — 3 parcelas do pedido de origem foram substituídas.
> ⚠️ 1 parcela continua ativa (recebida ou alterada à mão): confira em Vendas."*

⚠️ **A segunda metade só aparece quando o número é maior que zero**, e a primeira
só quando `parcelas_neutralizadas > 0`. 🔴 **As duas metades são independentes, e
o número nunca decide a palavra** — é a lição literal do toast de
`useEncerrarContrato` (`0058`, §9.4), onde a versão anterior apagava a distinção
encerrado × cancelado ao ver um zero.

🔴 **A D3 é de MÃO ÚNICA: cancelar a fatura NÃO ressuscita as parcelas**
(§9.2). Apagar transação é irreversível, e recriá-la exigiria inventar conta,
data e setor. **Dívida 198**, e a tela do void diz isso **antes** de confirmar.

⚠️ **E ela dispara UMA VEZ, na primeira fatura.** Faturas seguintes não olham o
pedido — `v_primeira` é falso, e o bloco inteiro é pulado. **Um contrato cujo
pedido ganhe parcelas novas depois (o que nada faz hoje) ficaria com dupla
contagem outra vez** — dívida 199.

---

## 9. `10.5` Créditos e estornos

### 9.1 🔴 A distinção que o mercado faz, e a régua que a torna verificável

A pesquisa de 06/09, registrada em §4.1 da spec da `0058`, deu a tabela:

| Momento | O que se faz | Por quê |
|---|---|---|
| Nada foi pago ainda | **anula** (void) | não houve movimento de dinheiro a desfazer |
| Já foi pago | **nota de crédito** + devolução | apagar destruiria a trilha do que entrou |

E a regra que atravessa as duas: **nunca apagar o documento** — nem anulado, nem
creditado.

🔴 **"Faturada não se cancela, se credita" precisa de uma régua que o banco
possa conferir**, senão vira estilo. **A régua desta fase, e são três condições
CUMULATIVAS para o void:**

| # | Condição para `cancelar_fatura` | Se falhar |
|---|---|---|
| 1 | `status = 'emitida'` | `42501` — segunda chamada é **erro**, não noop |
| 2 | **o título não foi recebido** — `transacao_id` nulo, ou a transação com `efetivada = false` | `55000`: *"o título desta fatura já foi recebido; emita uma nota de crédito"* |
| 3 | **nenhum crédito emitido** sobre ela | `55000`: *"esta fatura já tem nota de crédito; não se anula o que já foi creditado"* |
| 4 | 🔴 **a fatura é do mês corrente** — `date_trunc('month', emitida_em) = date_trunc('month', current_date)` | `55000`: *"esta fatura é de competência fechada; emita uma nota de crédito"* |

🔴 **A condição 4 é a tradução operacional de "faturada não se cancela".** Sem
ela, "void" e "crédito" seriam escolha de humor: qualquer fatura antiga poderia
sumir do histórico, e o mês fechado passaria a mudar depois de fechado. **Com
ela, o void é o desfazer de um engano do mesmo mês**, que é o que ele é no
mercado.

⚠️ **É a decisão desta spec com mais chance de estar errada para este dono** —
uma empresa pequena que fatura no dia 30 e percebe o erro no dia 2 fica sem void.
**Está em §14 item 4, com o custo de reverter: baixo (uma condição a menos).**

### 9.2 `cancelar_fatura` — o void

```sql
create or replace function public.cancelar_fatura(p_fatura uuid, p_motivo text)
returns integer          --  QUANTAS COBRANCAS VOLTARAM AO PLANO
language plpgsql security definer set search_path = '' as $$ ... $$;
```

**Guardas 1–4:** as comuns (`28000`, `P0002` na linha da fatura com `for
update`, vínculo ativo, `posso_gerir_contrato` sobre `faturas.setor_id`).
**Guardas 5–8:** as quatro condições de §9.1.
**Guarda 9:** `p_motivo` nulo ou só espaços → `22023`. **Anulação sem motivo não
é documento.**
**Guarda 10:** o título existe e **foi alterado à mão** (`valor <> faturas.total`
ou `data <> faturas.vencimento`) → `55000`, com a frase de `cancelar_pedido`:
*"o título desta fatura foi alterado à mão no caixa; ajuste-o antes de anular"*.

⚠️ **`valor <> faturas.total` só é uma comparação honesta AQUI**, e por causa da
condição 3 (**nenhum crédito emitido**): sem créditos, o pendente **é** o total.
🔴 **`emitir_credito_de_fatura` NÃO pode copiar esta expressão** — lá existem
créditos por definição, e a comparação certa é contra o **saldo** (§9.3,
guarda 9). **A frase é a mesma; a conta, não.**

**O efeito, na ordem:**

1. **apagar a `transacao`** — `delete from public.transacoes where id =
   v_fatura.transacao_id`, e `faturas.transacao_id` fica nulo pelo `set null` da
   FK. 🔴 **Apagar, e não contra-lançar**, e a justificativa é literal de
   `0054:725-732`: `transacoes` é o caixa **gerencial**, não um livro-razão; duas
   linhas de R$ 15.000 que se anulam inflam receita bruta em toda análise. **A
   linha que se apaga é uma PREVISÃO NÃO REALIZADA;**
2. 🔴 **descarimbar `faturada_em`** das cobranças dos itens desta fatura —
   `update contrato_cobrancas set faturada_em = null where id in (select
   cobranca_id from fatura_itens where fatura_id = ... and cobranca_id is not
   null)`. **A fatura anulada não existiu: as cobranças voltam ao plano e podem
   ser faturadas de novo.** ⚠️ **Sem este passo, anular uma fatura tornaria as
   competências dela impossíveis de cobrar para sempre** — o defeito mais caro
   que o void poderia ter;
3. **marcar** `status = 'cancelada'`, `cancelada_em/por`, `cancelamento_motivo`;
4. **devolver** quantas cobranças voltaram (`get diagnostics` do passo 2).

🔴 **Os itens NÃO são apagados.** A fatura anulada continua legível, com as
linhas que tinha — *"nunca apagar"* é a regra que atravessa a tabela de §9.1.

🔴 **E as parcelas do pedido neutralizadas pela D3 NÃO voltam** (§8.5). O void
desfaz a fatura, **não** o passado. A tela diz isso **antes** de confirmar:
*"⚠️ As parcelas do pedido de origem substituídas por esta fatura não voltam."*

### 9.3 `emitir_credito_de_fatura` — a nota de crédito

```sql
create or replace function public.emitir_credito_de_fatura(
  p_fatura uuid, p_valor numeric, p_motivo text)
returns jsonb            --  {numero, efeito, saldo}
language plpgsql security definer set search_path = '' as $$ ... $$;
```

**Guardas 1–4:** as comuns.
**Guarda 5:** `status = 'emitida'` → senão `42501`. **Não se credita fatura
anulada** — não há o que reduzir.
**Guarda 6:** `p_valor` **nulo** → `22023`; `<= 0` → `22023` (mensagem própria).
**Guarda 7:** `p_valor` **maior que o saldo creditável**
(`total - coalesce(sum(creditos.valor), 0)`) → `22023`, com o saldo na mensagem:
*"o crédito não pode passar do saldo da fatura, que é R$ X"*.
**Guarda 8:** `p_motivo` nulo ou só espaços → `22023`.
**Guarda 9:** o título existe, não está efetivado e **foi alterado à mão** →
`55000` (**mesma frase do void, NÃO a mesma expressão** — ver abaixo).

🔴 **A expressão da guarda 9 é `transacoes.valor <> saldo_antes_deste_credito`,
e NUNCA `<> faturas.total`.** O saldo é
`faturas.total - coalesce(sum(fatura_creditos.valor), 0)` **antes** deste
crédito — a mesma conta da guarda 7. A perna da data continua igual
(`transacoes.data <> faturas.vencimento`).

⚠️ **Copiar a expressão do void torna o SEGUNDO crédito impossível, e o erro
acusa uma edição que ninguém fez.** Um crédito parcial de R$ 300 sobre uma fatura
de R$ 1.000 **reduz `transacoes.valor` para 700** — é a segunda linha da tabela
de efeitos, logo abaixo. A partir daí `valor <> total` é **verdade permanente e
legítima**, e um segundo crédito legítimo morreria em `55000` dizendo *"o título
desta fatura foi alterado à mão no caixa"* sobre um valor que **a própria RPC
escreveu**.

🔴 **A razão de a expressão do void poder ser mais simples é uma condição que só
ele tem:** `cancelar_fatura` exige **nenhum crédito emitido** (§9.1, condição 3),
logo lá o saldo **é** o total, sempre. **Aqui não é, e é justamente por isso que
a nota de crédito existe.** ⚠️ **Quem "unificar por simetria" as duas expressões
quebra a de cá** — é a mesma advertência do fim de §9.3, agora também na guarda.

🔴 **O efeito no dinheiro — as quatro pernas, e é aqui que a distinção do
mercado vira código:**

| Estado do título | O que a RPC faz | `efeito` gravado |
|---|---|---|
| `transacao_id` **nulo** | nada no caixa | `'sem_titulo'` |
| existe, **`efetivada = false`**, e o crédito **é menor** que o valor pendente | 🔴 **reduz** `transacoes.valor` pelo crédito | `'titulo_reduzido'` |
| existe, **`efetivada = false`**, e o crédito **zera** o pendente | 🔴 **apaga a `transacao`** (previsão não realizada) | `'titulo_removido'` |
| existe, 🔴 **`efetivada = true`** (o dinheiro **entrou**) | 🔴 **cria uma `transacao` de SAÍDA, `efetivada = false`**, no valor do crédito, gravada em `fatura_creditos.transacao_id` | `'devolucao_criada'` |

#### 🔴 A `transacao` de saída da `'devolucao_criada'` — os cinco campos, escritos

**Sem isto, cada implementador inventa a sua** — e duas devoluções da mesma
empresa sairiam em contas e datas diferentes. **Não há parâmetro novo na
assinatura:** todos os cinco campos saem do que a fatura já tem.

| Campo | Valor | Por quê |
|---|---|---|
| `conta_id` | 🔴 **a `conta_id` da própria `transacao` de ENTRADA** que está sendo creditada | o dinheiro entrou naquela conta; devolver por outra faria o saldo das duas mentir. **É a única perna em que a devolução tem fonte, e é por isso que ela só existe quando o título existe** |
| `data` | 🔴 **`current_date`** — e **não** `faturas.vencimento` | a devolução é uma obrigação que **nasce hoje**, não uma promessa antiga. Datá-la no vencimento da fatura a jogaria no passado, onde ela apareceria como conta a pagar **já vencida** no instante em que nasce |
| `descricao` | `'Devolucao - Fatura #' \|\| v_numero \|\| coalesce(' - ' \|\| v_cliente, '')` | molde literal da entrada (§8.4), com o verbo trocado. ⚠️ **ASCII puro** (§5.0) |
| `tipo` / `efetivada` | `'saida'::public.tipo_transacao`, `efetivada = false` | é **conta a pagar**: aparece nas contas a pagar e some quando alguém a pagar |
| `criado_por` | `v_uid` | trilha, imutável depois (`trg_autoria_imutavel`) |
| `setor_id` | 🔴 **`faturas.setor_id`, EXPLÍCITO** — mais o `update ... set setor_id = null` quando ele for nulo | idêntico a §8.4, e **pelo mesmo motivo** |

🔴 **A compensação de `setor_id` nulo é OBRIGATÓRIA aqui também, e o erro custa
mais que na entrada.** `trg_preencher_setor` respeita valor não nulo
(`0031:123-125`), mas **com `faturas.setor_id` nulo o curto-circuito não
acontece** e `0031:143-146` grava o setor de `auth.uid()` — **que aqui é quem
emitiu o crédito**. ⚠️ **O efeito é uma DESPESA lançada no setor do emissor**: a
DRE dele ganha uma devolução que não é dele, e a do setor certo não a vê. **É o
risco 2 de §12 pela segunda porta**, e a linha é igualmente fácil de omitir por
parecer redundante.

🔴 **A quarta linha é a decisão inteira, e ela é o inverso do void.** Quando o
dinheiro entrou, **a entrada NÃO é tocada** — nem apagada, nem reduzida. O que
nasce é a **devolução a pagar**: uma saída pendente, que aparece nas contas a
pagar e some quando for paga. **Dinheiro que entrou não se desfaz; ele volta por
outra linha.**

⚠️ **E é por isso que o contra-lançamento — proibido em `cancelar_pedido`
(`0054:725-732`) — é o CERTO aqui, e a diferença não é de gosto:** lá a linha
apagada era uma **previsão não realizada**; aqui a receita **foi reconhecida** e
o dinheiro **entrou**. Apagar seria destruir a trilha do que entrou, que é
exatamente o que a tabela de §9.1 proíbe. 🔴 **Quem "unificar por simetria" as
duas regras quebra uma das duas** — está escrito dentro da função, e não só
aqui.

**O retorno:** `{numero, efeito, saldo}`, onde `saldo` é o **creditável restante
depois deste crédito**. A tela compõe o aviso a partir de `efeito`:

| `efeito` | Aviso |
|---|---|
| `'titulo_reduzido'` | *"Crédito 1 emitido — o título a receber caiu para R$ X."* |
| `'titulo_removido'` | *"Crédito 1 emitido — o título a receber foi removido do caixa."* |
| `'devolucao_criada'` | *"Crédito 1 emitido — a fatura já tinha sido recebida: uma **devolução de R$ X** entrou nas contas a pagar."* |
| `'sem_titulo'` | *"Crédito 1 emitido — esta fatura não tinha título no caixa; nada mudou nas contas."* |

⚠️ **Crédito NÃO descarimba `faturada_em`.** A competência **foi** faturada; o
que mudou foi quanto se deve. Descarimbar permitiria faturar o mesmo mês de novo
— dupla cobrança pela porta dos fundos.

---

## 10. UI

### 10.1 🔴 Uma aba nova — e o que ela custa, exatamente

**`Faturamento` entra ao FIM do grupo `operacao`**, logo depois de "Contratos"
(`app/src/features/empresa/itensDeNavegacao.ts:82`), pelo mesmo motivo escrito
ali para os 10º, 11º e 12º itens: **ao fim do grupo, e não intercalado**, para
que **nenhum item existente mude de posição**.

🔴 **A contagem de nav sobe de 11/12 para 12/13**, e as asserções existem:

| Onde | O que muda |
|---|---|
| `app/tests/visual-empresa/nav-por-permissao.spec.ts:65` (título) e `:71` | **11 → 12** (sem `gerir_pessoas`) |
| `app/tests/visual-empresa/nav-por-permissao.spec.ts:96` (título) e `:104` | **12 → 13** (com `gerir_pessoas`) |
| `itensDeNavegacao.ts` (docblock) | o parágrafo do **13º item**, no molde dos anteriores |

⚠️ **O plano tem de fazer um `grep` por essas contagens em toda a suíte antes de
mudar duas linhas** — `nav-gaveta.spec.ts` e `empresa-shell.spec.ts` também
tocam a nav, e uma contagem esquecida é vermelho no fecho, não na tarefa.

🔴 **A aba nasce FUNCIONAL — sem `emDesenvolvimento`.** Ela tem apuração,
seleção e emissão desde o primeiro dia.

### 10.2 A aba `/empresa/faturamento` — `10.2`

**Uma tela, três blocos, e nenhum deles é um dashboard:**

1. **O filtro de período** — dois campos de data (`de`, `até`), com padrão
   *"vencimento até o fim deste mês"*. 🔴 **Datas montadas por `split` da string
   ISO, nunca `new Date(iso)`** — em UTC-3 o `new Date` desloca um dia, e a
   competência de janeiro vira dezembro;
2. **A lista, agrupada por contrato** — por grupo: cliente, número do contrato,
   as cobranças faturáveis com competência, vencimento e valor, o **total do
   grupo**, e um botão **"Emitir fatura"**. Seleção por checkbox, com o grupo
   inteiro pré-selecionado;
3. **O bloco de faturas do período** — o que já foi emitido no intervalo, com
   status, total e o estado do título.

⚠️ **Estado vazio honesto:** *"Nenhuma cobrança a faturar neste período."* — e
**não** *"nada encontrado"*, que confunde filtro vazio com base vazia.

🔴 **A lista degrada por `ehTabelaAusente`** (`PGRST202`/`42883`), como as
outras. ⚠️ **Mas o embed novo NÃO degrada:** `PGRST200` **não** está entre os
códigos que `ehTabelaAusente` trata — ver §10.7.

### 10.3 A seção 6 da ficha do contrato

**A `0058` acrescentou a seção 5** (plano de cobrança + aditivos). **Esta fase
acrescenta a 6, e NÃO renumera as cinco.**

**O que ela mostra:** as faturas daquele contrato, mais recentes primeiro —
número, data de emissão, vencimento, total, **status**, o **estado do título** e
os créditos de cada uma.

**Os estados do título, e são quatro:**

| Estado | Quando | Tom |
|---|---|---|
| *"a receber — vence em DD/MM"* | transação existe, `efetivada = false` | neutro |
| *"recebido"* | `efetivada = true` | positivo |
| 🔴 *"título a receber removido do caixa — o valor não aparece em nenhuma previsão"* | `transacao_id` nulo numa fatura **`'emitida'`** | ⚠️ **aviso** (§5.1) |
| *"anulada"* | `status = 'cancelada'` | recolhido |

🔴 **O terceiro NÃO reusa o rótulo *"recebível removido"* de
`PedidosDoEspaco.tsx`**, e o motivo está em §5.1: lá é estado benigno, aqui é
dinheiro que sumiu da previsão.

**Os botões, e cada linha da tabela carrega o próprio estado** — 🔴 **nunca
dependendo da linha de cima**, que é a lição da segunda auditoria da `0058`:

| Botão | Só aparece se |
|---|---|
| **"Emitir fatura"** (na seção 5, sobre as cobranças) | `podeGerir` **e** contrato em curso **ou** `'encerrado'` — 🔴 **e NADA MAIS** |
| **"Anular fatura"** | `podeGerir` **e** `status = 'emitida'` **e** título não recebido **e** sem créditos **e** fatura do mês corrente |
| **"Emitir nota de crédito"** | `podeGerir` **e** `status = 'emitida'` **e** saldo creditável > 0 |

🔴 **"Emitir fatura" NÃO exige cobrança faturável, e a exigência que estava aqui
contradizia §6.4.** Uma fatura pode ser **só de avulsos** — multa isolada, taxa de
setup, ressarcimento —, o banco a aceita (a guarda 8 barra só quando as **DUAS**
listas estão vazias, §8.2) e §6.4 a nomeia como caso de uso. Preso a *"há ao menos
uma cobrança faturável"*, o botão sumiria **exatamente** do contrato que mais
precisa dele: o encerrado, com o plano todo faturado e uma multa a cobrar. **A
régua do botão é ALÇADA e STATUS; o que entra na fatura é assunto do diálogo.**

⚠️ **Sem cobrança faturável o diálogo abre assim mesmo**, com a lista vazia e o
campo de avulso pronto, e o estado vazio dela diz *"Nenhuma cobrança a faturar —
esta fatura sairá só com os itens avulsos que você lançar."* **Emitir com as duas
listas vazias é recusado pelo banco** (guarda 8, `22023`, traduzido por
`traduzirErroDeFatura`): a tela **não repete a guarda**, ela só não esconde a
porta.

⚠️ **Nenhum botão de enviar ao cliente** (§1.1). **Nem desabilitado.**

### 10.4 As puras — `app/src/lib/faturamento.ts` (arquivo novo)

| Função | O que faz |
|---|---|
| `totalDosItens(itens)` | soma em **centavos inteiros** (`Math.round(v * 100)`), devolvendo reais. `null`/`[]` → **0** |
| `saldoCreditavelDaFatura(fatura, creditos)` | `total - soma dos créditos`, em centavos. Nunca negativo |
| `cobrancasFaturaveis(cobrancas, ate)` | as **não canceladas**, **não faturadas**, com `vencimento <= ate`. `null`/`[]` → `[]` |
| `estadoDoTituloDaFatura(fatura, transacao)` | os quatro estados de §10.3, como união de strings |
| `rotuloDeStatusDeFatura(status)` | o texto; **valor desconhecido devolve o próprio valor**, nunca string vazia — molde de `rotuloDeSituacao` (`lib/contratos.ts:330`) |
| `podeAnularFatura(fatura, transacao, creditos, hoje)` | as quatro condições de §9.1, para gatear o botão |

🔴 **NÃO existe uma pura de pro rata.** A conta é do servidor (§7.4), e uma cópia
dela no cliente seria a regra em dois idiomas — o que B14 proíbe e a dívida 103
já cobra. ⚠️ **A verificação disso é um `grep` no fecho**, não um teste: um
`grep` por `pro_rata`/`proRata` em `app/src/` que **não** ache nenhuma divisão
por dias. **Não se escreve teste para provar que uma função não existe.**

⚠️ **`podeAnularFatura` DUPLICA as guardas 5–8 do banco**, e a duplicação é
consciente — é a mesma classe de `podeAditarContrato` (`0058`, §9.3). **Quem
decide é o banco**; a pura só evita oferecer um botão que a RPC vai recusar.
**Dívida 200.**

### 10.5 Serviços, hooks e tipos

- **`services/faturamento.ts`** (novo): `listarFaturasDoContrato`,
  `listarFaturasDoPeriodo`, `listarItensDaFatura`, `listarCreditosDaFatura`,
  `emitirFatura`, `cancelarFatura`, `emitirCreditoDeFatura`. 🔴 **`select` com
  colunas nomeadas, nunca `*`** — `*` faria trafegar coluna que a tela não
  mostra;
- 🔴 **As três RPCs consomem o retorno.** `emitirFatura` e
  `emitirCreditoDeFatura` devolvem **objetos**, não números: o corpo faz
  `const { data, error } = await supabase.rpc(...)` e **retorna o `data`
  tipado**. ⚠️ **O TypeScript não reclama de quem ignora um retorno** — foi
  exatamente esse o defeito que a `0058` §9.4 pegou em `encerrarContrato`, e ele
  volta aqui em dobro;
- **Hooks:** `useFaturasDoContrato(contratoId)`,
  `useFaturasDoPeriodo(de, ate)`, `useCobrancasFaturaveis(de, ate)`, e as três
  mutações, **sem update otimista** (mostrar "fatura emitida" e reverter depois
  que o banco recusou por alçada seria mentir sobre autorização);
- 🔴 **`onSuccess` de `emitirFatura` invalida QUATRO chaves:** faturas do
  contrato, **cobranças do contrato** (`faturada_em` mudou), **contratos** (o
  selo *"sem plano"* e os totais) e 🔴 **pedidos** (a D3 apagou transações e
  escreveu `substituida_por_fatura_id`). **Esquecer a quarta deixa a tela de
  Vendas mostrando recebíveis que não existem mais**;
- **`onSuccess` de `cancelarFatura`** invalida as mesmas quatro **menos**
  pedidos (a D3 não volta, §9.2);
- **`traduzirErroDeFatura`** — novo, no molde de `traduzirErroDeContrato`
  (`lib/services/contratos.ts:606`, mapa em `:550`), com o mapa `TEXTOS_22023`
  cuja chave é o **`message` cru e exato** que a RPC levanta. 🔴 **Uma chave por
  MENSAGEM, não por guarda:** `emitir_fatura` tem **11 guardas** e **16
  mensagens** de `22023` (a guarda 10 tem **seis** — a sexta é a da competência
  fora da vigência, §8.2 —; a 9, **cinco**; a 6, duas; a 7, a 8 e a 11, uma cada).
  **Toda mensagem sem chave cai no genérico
  sem erro nenhum que denuncie a falta.** Mais as de `55000` das duas outras
  RPCs, que têm o próprio ramo;
- **`app/src/types/database.ts`** ganha as três tabelas, a coluna nova em
  `pedido_parcelas` e as três RPCs. ⚠️ **Escrito à mão** — dívidas
  93/110/153 se repetindo, registradas e não consertadas.
  🔴 **E ganha o `Relationships` de `pedido_parcelas` → `faturas`**, sem o qual o
  embed `fatura_substituta:faturas(numero)` de §10.6 **não resolve no tipo** e a
  saída vira `GenericStringError` — é literalmente o defeito de 03/09 que a sonda
  de compilação do `docs/HARNESS.md:106-133` existe para pegar (`Relationships: []`
  impedindo o join e o `as unknown as` virando o contorno). **O conserto é no
  arquivo de tipos, nunca um `as` no serviço.**
  🔴 **É uma TERCEIRA entrada em `pedido_parcelas.Relationships`**
  (`types/database.ts:762-777`), molde literal das duas que já estão lá:
  `foreignKeyName: 'fk_parcela_substituida_por_fatura'`,
  `columns: ['espaco_id', 'substituida_por_fatura_id']`,
  `referencedRelation: 'faturas'`, `referencedColumns: ['espaco_id', 'id']` — e
  ⚠️ **`isOneToOne: false`**, como as outras duas.
  🔴 **`isOneToOne` NÃO é o que decide objeto × array, e confundir isso é o
  caminho de volta para o defeito de §10.6.** `pedido_parcelas_transacao_id_fkey`
  está declarada com `isOneToOne: false` e `transacao:transacoes(...)` sai
  **objeto** (`PedidosDoEspaco.tsx:638`); `fk_pedido_cliente` idem, e
  `cliente:clientes(nome)` sai objeto. **Quem decide é o lado onde as `columns`
  moram:** declaradas **na tabela que consulta**, o embed é **objeto**; o array
  aparece no caminho **reverso**, quando a FK mora na outra tabela — que é o caso
  de `projeto:pedido_projetos(...)`. **É a mesma regra de §10.6, agora no idioma
  do arquivo de tipos.**

### 10.6 O sexto estado do recebível, em Vendas

`PedidosDoEspaco.tsx:51-58` documenta **cinco** estados. Passam a ser **seis**:

> `recebível cancelado` · 🔴 **`substituído pela fatura #N`** · `pendente` ·
> `recebido` · `recebível removido` · `lançamento fora do seu alcance`

🔴 **A posição é obrigatória: a pergunta *"foi substituída por fatura?"* vem
ANTES de *"o `transacao_id` é nulo?"***, exatamente como *"o pedido está
cancelado?"* já vem. **Depois, ela nunca dispara** — os dois casos têm
`transacao_id` nulo e o primeiro `if` vence, e o recebível substituído seria
lido como *"alguém apagou o lançamento à mão"*.

⚠️ **E a posição na tela não basta: este estado depende de a D3 ter PREENCHIDO a
coluna** (§8.5, o `update` antes do `delete`). **São dois `if` em dois idiomas e
uma ordem de escrita no banco, e a promessa quebra se qualquer um dos três
faltar.** 🔴 **O que prova o lado do banco é o caso 6 do teste** (*"as duas
neutralizadas ficam com `transacao_id` nulo **E** `substituida_por_fatura_id` = a
fatura"*); o lado da tela **não tem prova automática** e vive no **passo 3 do
roteiro manual** (§15), que manda parar a fase se as parcelas não aparecerem como
*"substituído pela fatura #N"*.

🔴 **De onde sai o `#N`, porque a coluna só guarda UUID.**
`pedido_parcelas.substituida_por_fatura_id` é um **id**, e o rótulo promete o
**número**. Logo o `COLUNAS` de `app/src/lib/services/pedidos.ts` ganha o embed
**dentro de `parcelas`**:

```
parcelas:pedido_parcelas(*, transacao:transacoes(id, efetivada, data, valor),
                         fatura_substituta:faturas(numero))
```

🔴 **A relação chega como OBJETO, e o rótulo lê
`parcela.fatura_substituta?.numero` — sem `[0]`.**

> 🔴 **O que decide é a DIREÇÃO da FK, não a existência de chave composta.**
> Relação **reversa** (pai → filhos) vira **array**; relação **para um**
> (filho → pai) vira **objeto**.

`pedido_parcelas.substituida_por_fatura_id → faturas` é **para um** — filho
apontando para o pai —, exatamente como `pedido_parcelas.transacao_id →
transacoes`. ⚠️ **E a prova está no MESMO literal `COLUNAS` de
`app/src/lib/services/pedidos.ts:148`, em produção hoje:**

| Embed | Direção da FK | Como o código já lê |
|---|---|---|
| `transacao:transacoes(...)` | **para um** (filho → pai) | `parcela.transacao.efetivada` (`PedidosDoEspaco.tsx:638`) — **OBJETO** |
| `cliente:clientes(nome)` | **para um** | `p.cliente?.nome` (`PedidosDoEspaco.tsx:370`) — **OBJETO** |
| `projeto:pedido_projetos(...)` | **reversa** (pai → filhos) | `p.projeto?.[0]` (`PedidosDoEspaco.tsx:404`) — **ARRAY** |

🔴 **`projeto:pedido_projetos(...)` é a direção CONTRÁRIA e NÃO serve de
precedente aqui.** Uma versão anterior desta seção o citou como molde e mandava
ler `?.[0]?.numero`: aquilo daria **`undefined` para sempre**, e o rótulo cairia
no fallback genérico **eternamente**, com a tela nunca mostrando o `#N` que o
passo 3 do roteiro manual (§15) exige para a fase ser aceita. **Quem "consertar"
de volta para `[0]` reintroduz exatamente esse defeito** — os precedentes válidos
são `transacao:transacoes(...)` e `cliente:clientes(nome)`, as duas linhas
*para um* da tabela acima.

⚠️ **O `?.` continua obrigatório mesmo com objeto**: o embed é **nulo** quando
`substituida_por_fatura_id` é nula, que é o caso de toda parcela não substituída.
🔴 **E sem número não se imprime `#`:** o fallback é *"substituído por uma
fatura"*, **nunca** `#undefined` — a coluna preenchida já prova o fato, o número
só o nomeia.

⚠️ **Quem torna o embed descobrível é a FK composta
`fk_parcela_substituida_por_fatura` (§5.6)**, e composta serve: `cliente:clientes(nome)`,
no mesmo `COLUNAS`, sai de uma FK `(espaco_id, cliente_id)` (`0054:185`) —
🔴 **e volta OBJETO**, o que fecha a questão: **ser composta não muda a forma do
retorno, só a direção muda.**
⚠️ **`COLUNAS` continua um literal ÚNICO, sem concatenação** — o motivo está no
docblock daquele arquivo (o parse da query em tempo de compilação).

🔴 **E o embed põe a lista de Vendas na dependência da tabela `faturas`:**
`PGRST200` derruba a lista **inteira** e `ehTabelaAusente` **não** o trata.
**Migration primeiro, deploy depois** (§10.7) — sem isso, o passo 3 do roteiro
manual encontra a tela de Vendas vazia em vez do rótulo novo.

⚠️ **O docblock daquele arquivo tem de ser atualizado junto** — ele é a
documentação daqueles estados, e um docblock que diz "cinco" quando são seis é a
mesma mentira de §2.1.

### 10.7 🔴 Migration primeiro, deploy depois

**Se a consulta de alguma lista existente ganhar embed novo, a ordem é dura:**
`PGRST200` (relação inexistente no schema cache) **NÃO** está entre os códigos
que `ehTabelaAusente` trata (`app/src/lib/tabelaAusente.ts:27-36`), que reconhece
`PGRST202`/`42883`. **Com o deploy antes da migration, a lista inteira sumiria**
em vez de degradar.

⚠️ **Nesta fase o risco é concreto e tem TRÊS endereços:** a lista de contratos e
a ficha ganham embed de `faturas`, e a tela de **Vendas** passa a ler
`substituida_por_fatura_id` 🔴 **mais o embed `fatura_substituta:faturas(numero)`
no `COLUNAS` de `pedidos.ts`** (§10.6) — que é o que transforma o UUID no `#N` do
rótulo. **Migration primeiro, deploy depois — e o `RETOMAR-AQUI.md` diz isso na
linha da fase.**

🔴 **A de Vendas é a mais cara das três**, e é a que não estava escrita aqui: as
outras duas são telas da própria fase, que ainda não existem para o usuário; a de
Vendas é uma **lista em produção, em uso hoje**, e com o deploy na frente da
migration ela some inteira em vez de degradar.

---

## 11. Verificação e aplicação

Política vigente (`CLAUDE.md`, `docs/HARNESS.md`, memória
`feedback-testes-de-fumaca-volt`): **unit nas puras + um teste de migração
enxuto + UM smoke de browser por fase.** Nada de simular ponteiro, arrasto ou
hover.

⚠️ **Regra dura em todo `expect` negativo: âncora positiva na mesma prova.**
"Foi recusado" só vale acompanhado de "e quem devia conseguir, conseguiu".

🔴 **NENHUMA DATA FIXA.** Esta fase é sobre competência, vencimento e **mês
corrente** (a condição 4 do void, §9.1): `current_date`,
`date_trunc('month', current_date)`, `date_trunc('month', current_date) -
interval '2 months'`; `page.clock.setFixedTime` no smoke. ⚠️ **Vale para as
fixtures**, e o docblock do arquivo diz isso na primeira linha.
🔴 **E a regra da `0058` continua: toda asserção de competência compara o MÊS**,
nunca a data completa — comparar com `'2026-11-01'` é data fixa por outra porta.

### 11.1 Unit das puras — `app/tests/faturamento.spec.ts` (novo)

- **`totalDosItens`**: três de 1.000 → **3.000**; 🔴 **valores com centavo** —
  3 × 416,67 → **1.250,01** e não `1250.0099...` (a prova do centavo inteiro);
  `[]` → **0**; `null` → **0**;
- **`saldoCreditavelDaFatura`**: fatura de 1.000 sem crédito → **1.000**; com
  crédito de 300 → **700**; com créditos somando o total → **0**; 🔴 **nunca
  negativo** (com um crédito maior que o total, que o banco recusa mas a tela
  pode ver por dado velho) → **0**;
- **`cobrancasFaturaveis`**: a cancelada **não** entra; 🔴 **a faturada não
  entra**; a de vencimento **posterior** ao `ate` não entra; **e a âncora** — a
  viva, não faturada, vencendo antes, **entra**; `null`/`[]` → `[]`;
- **`estadoDoTituloDaFatura`**: os **quatro** estados, um por prova, 🔴 **e o par
  que separa `'removido'` de `'anulada'`** — a mesma `transacao_id` nula com
  `status` diferente dá respostas diferentes;
- **`rotuloDeStatusDeFatura`**: os dois valores → o texto; valor desconhecido →
  **o próprio valor**, nunca string vazia;
- **`podeAnularFatura`**: 🔴 **cinco provas, uma por condição mais a âncora** —
  fatura do mês, não recebida, sem crédito → `true`; a **mesma** fatura recebida
  → `false`; a **mesma** com um crédito → `false`; a **mesma** com
  `emitida_em` no **mês passado** → `false`; `status = 'cancelada'` → `false`.

⚠️ **Verificação de ausência, no fecho e não como teste:** o `grep` por
`pro_rata`/`proRata` de §10.4.

### 11.2 Migração em PGlite — `app/tests/migration-0059.spec.ts`

Molde de `migration-0058.spec.ts`, com `bancoComMigrationsReais()` (sem `ate` —
o disco inteiro), `criarUsuario`, `comoUsuario`, `erroDe`. **Cenário base
reusado das fases anteriores**, mais uma fábrica que leva um contrato até
`'vigente'` **com plano gerado** — o pré-requisito de quase todo caso daqui — e
uma que cria um contrato **vindo de pedido aprovado** (para a D3).

**Oito casos, e o teto é este.**

1. 🔴 **As três tabelas existem, são SELADAS e legíveis.** `select` funciona para
   os três atores (**âncora positiva**); 🔴 **`insert`, `update` E `delete`
   diretos em cada uma → `42501`** — as três são **seladas** (o bloco de grants
   revoga os três verbos), e por isso `42501` é o certo **também no `update` e no
   `delete`**, onde a regra genérica do `CLAUDE.md` diria zero linhas. ⚠️ **É a
   exceção medida em 06/09**, e é o **grant** que decide qual das duas vale.
   **Mais uma âncora:** `select` em `pedido_parcelas` continua funcionando e
   `insert` nela continua dando `42501` (o `alter table` de §5.6 não reabriu
   nada).
2. 🔴 **`emitir_fatura` — o caminho feliz e as QUATRO asserções que o definem.**
   O gestor com `gerir_contratos` emite sobre **duas** cobranças: o retorno é um
   **objeto** com `numero = 1`; a fatura tem `total` = soma das duas; **as duas
   cobranças ficam com `faturada_em` NÃO NULA**. Segunda emissão sobre outra
   cobrança → `numero = 2` (numeração **por espaço**). 🔴 **E a terceira
   asserção é a ponte (D2): existe UMA `transacao` de `tipo = 'entrada'`,
   `efetivada = false`, `valor` = total, `data` = `p_vencimento`, e
   `faturas.transacao_id` aponta para ela.** ⚠️ **Mais a invariante de espaço:
   `transacoes.espaco_id = faturas.espaco_id`** — a prova que substitui a FK
   composta impossível (§5.1), molde do caso 3 de `migration-0054.spec.ts`.
   🔴 **E a QUARTA asserção, que é a única defesa automática do risco 2 (§12): o
   `setor_id` da `transacao`.** Duas pernas, no mesmo caso:
   **(a)** contrato **COM setor** → `transacoes.setor_id = contratos.setor_id`
   (a âncora positiva: o snapshot foi propagado);
   **(b)** 🔴 **contrato SEM setor** (`contratos.setor_id` nulo), emitido por um
   usuário **cujo perfil TEM setor** e cujo setor é **diferente** → a `transacao`
   nasce com **`setor_id` NULO**, e não com o setor do emissor.
   ⚠️ **A perna (b) é a prova inteira, e ela só existe se o emissor tiver setor
   próprio**: sem essa diferença entre os dois, `trg_preencher_setor` gravaria
   nulo de qualquer jeito e a asserção passaria verde **com o
   `update ... set setor_id = null` da guarda 9a (§8.4) AUSENTE** — que é
   exatamente o defeito que ela existe para pegar. **É a mesma família do teste
   verde falso: expect negativo sem âncora.**
3. 🔴 **A alçada e o estado.** Negativas: o gerente com **`aprovar_desconto` e
   não `gerir_contratos`** → `42501`, **zero faturas** (é este cenário e não
   "vendedor sem verbo nenhum": com o outro, um implementador que copiasse o
   predicado de Vendas passaria verde); contrato **`'aprovado'`** → `42501`;
   🔴 **contrato `'vigente'` com `vigente_desde` no FUTURO → `42501`** (a guarda
   5, o quinto consumidor de `v_ja_vigorou`); 🔴 **contrato `'cancelado'` →
   `42501`**; **e a âncora do outro lado: contrato `'encerrado'` com uma cobrança
   vencida viva → EMITE** (sem ela, uma guarda escrita como `status = 'vigente'`
   passa em todas as negativas e mata o caso de uso real).
4. 🔴 **As guardas de argumento — DEZESSEIS negativas, uma por `if` com mensagem
   própria**, todas com `erroDe(...)` comparando **`22023`** e todas seguidas de
   **`count(*) = 0` em `faturas`**: `p_conta` nula · `p_conta` de outro espaço ·
   `p_vencimento` nula · **nenhuma linha** (cobranças e avulsos vazios) ·
   `p_itens_avulsos` **não é array** · avulso com `descricao` só de espaços ·
   avulso com `valor` nulo · avulso com `valor` negativo · **21 avulsos** (o
   teto) · 🔴 **`p_cobrancas` com o MESMO UUID DUAS VEZES** · cobrança
   **inexistente** · cobrança **de outro contrato** · cobrança **cancelada** ·
   🔴 **cobrança JÁ FATURADA** · 🔴 **cobrança com a COMPETÊNCIA FORA DA
   VIGÊNCIA** · **total zero**.
   🔴 **A da competência fora da vigência é a que prova a sexta perna da guarda
   10 (§8.2), e ela tem cenário próprio:** contrato mensal vigente desde janeiro,
   plano gerado até dezembro, **aditivo de prazo** que traz a `data_fim` para
   **antes** da competência de uma cobrança **não cancelada** que sobrou; faturar
   **só ela** → `22023`, **e o `message` NÃO é o da constraint**. ⚠️ **A asserção
   é dupla, e as duas metades são obrigatórias:** o código é `22023` **e não**
   `23514` — se a implementação deixar a constraint fazer o trabalho, o teste que
   só comparasse *"deu erro"* passaria verde com a guarda inteira ausente, que é a
   forma exata do verde falso desta família. **Mais a âncora:** a mesma cobrança
   com a `data_fim` original **emite**, com pro rata quando for o caso.
   🔴 **As duas mais importantes da lista são as duas da cobrança dupla**: a de
   *"já faturada"* é a fronteira que a `0058` pagou adiantado sendo cobrada, e a
   do **UUID repetido** é a mesma competência cobrada duas vezes **dentro da
   mesma fatura**. **Nenhuma das duas levanta erro se omitida** — a primeira
   produz uma segunda fatura para a mesma competência, a segunda produz uma
   fatura com o total **dobrado** e um título a receber em dobro. ⚠️ **A do UUID
   repetido leva asserção de VALOR, e não só de código:** com o array repetido a
   RPC recusa, e **na âncora — o mesmo par de cobranças sem repetição — o
   `faturas.total` é a soma de DUAS linhas, não de quatro**.
   ⚠️ **A âncora positiva das dezesseis é o caso 2** — sem ela, uma RPC que
   recusasse **tudo** passaria nas dezesseis.
   🔴 **É `erroDe(...)` comparando o código, nunca `toBeTruthy()`:** sem as
   guardas, as chamadas falham do mesmo jeito — a de conta com `23503`, as de
   nulo com `23502` —, e um teste escrito como *"deu erro"* **passa verde com as
   guardas todas ausentes**.
5. 🔴 **O pro rata (`10.3`) — e as SEIS asserções.** Contrato **mensal** com
   `data_fim` no **dia 15** da competência do item: o item sai com
   `pro_rata_dias = 15` e `pro_rata_dias_base` = os dias reais daquele mês;
   `valor` = `round(valor * 15 / base, 2)`; 🔴 **`valor_integral` = o valor da
   cobrança, INTACTO**; 🔴 **e `contrato_cobrancas.valor` daquela cobrança
   continua o ORIGINAL** — a asserção que prova §7.3, e sem ela um executor que
   "ajustasse" o plano passaria em todas as outras. **Mais a âncora:** numa
   competência **inteira**, `pro_rata_dias` é **nulo** e `valor =
   valor_integral`.
   🔴 **E a quinta, que é a do dinheiro: um contrato TRIMESTRAL.** Cobrança
   trimestral encerrada no meio do **primeiro** mês do trimestre →
   `pro_rata_dias_base` é o número de dias dos **TRÊS** meses (89 a 92), **não os
   do mês da competência**, e `valor` é o trimestral proporcionalizado sobre essa
   base. ⚠️ **Sem ela, uma conta escrita sobre "os dias do mês" passa em todas as
   outras quatro** — todas são mensais — **e cobra até o triplo do devido de todo
   cliente trimestral, semestral e anual** (§7.2). **É a única asserção deste
   caso que enxerga a periodicidade.**
   🔴 **E a SEXTA: `data_fim` no dia 15 e `encerrado_em` no MÊS SEGUINTE, os
   dois preenchidos.** Contrato mensal que acabou no dia 15 e que só foi encerrado
   no sistema no dia 1º do mês seguinte — que é o normal, porque encerrar é ato
   manual: `pro_rata_dias` = **15**, e não os dias inteiros da competência.
   ⚠️ **É a única asserção deste caso em que as DUAS datas de fim existem ao mesmo
   tempo**, e sem ela um `coalesce(encerrado_em, data_fim, ...)` — que foi o que
   esteve escrito em §7.2 — **passa nas outras cinco** (em todas elas só uma das
   duas está preenchida) **e cobra a competência inteira de todo contrato
   encerrado com atraso**, meio mês depois do fim do contrato.
6. 🔴 **A D3 — a decisão do dono, e as cinco asserções.** Contrato vindo de
   pedido com **quatro** parcelas: **uma efetivada**, **uma alterada à mão**,
   **duas pendentes intactas**. Emitir a **primeira** fatura:
   `parcelas_neutralizadas = 2`; `parcelas_mantidas = 2`; 🔴 **a parcela
   EFETIVADA continua com transação, e a transação continua `efetivada = true`
   com o mesmo valor** — a asserção que carrega a ordem *"dinheiro que entrou não
   se desfaz"*; **as duas neutralizadas ficam com `transacao_id` nulo E
   `substituida_por_fatura_id` = a fatura**. ⚠️ **A metade
   `substituida_por_fatura_id` é a que pega a ORDEM invertida de §8.5** —
   `delete` antes do `update` deixa a coluna **nula** e **não levanta erro**, e
   todas as outras asserções deste caso passam verdes. **As duas metades vão na
   mesma asserção, e nenhuma delas sozinha vale;** 🔴 **e a SEGUNDA fatura do mesmo
   contrato devolve `parcelas_neutralizadas = 0`** (dispara uma vez só, §8.5).
   ⚠️ **Sem a última, uma implementação que rodasse a D3 em toda fatura passaria
   nas quatro primeiras** e apagaria recebíveis a cada mês.
7. 🔴 **`cancelar_fatura` — o void e o descarimbo.** Fatura do mês, não recebida,
   sem crédito: a RPC devolve **o número de cobranças descarimbadas**; 🔴 **as
   cobranças voltam com `faturada_em` NULA e podem ser faturadas de novo** (a
   segunda emissão sobre a mesma cobrança **passa** — a âncora que prova o
   descarimbo); a `transacao` **não existe mais**; `faturas.transacao_id` é nulo;
   `status = 'cancelada'` **e os itens continuam lá** (`count(*)` inalterado).
   As negativas, **todas com âncora**: segunda chamada → `42501`; fatura com
   título **recebido** → `55000`; fatura **com crédito** → `55000`; 🔴 **fatura
   emitida no MÊS PASSADO → `55000`** (a condição 4, §9.1) — e a âncora é a
   mesma fatura emitida **neste** mês, que anula; `p_motivo` vazio → `22023`.
   🔴 **E as DUAS da guarda 10 — o título ALTERADO À MÃO no caixa, `55000`, uma
   asserção por perna.** Antes da chamada, um `update` direto em `transacoes`
   sobre o título da fatura, simulando o financeiro que o ajustou pela tela de
   Lançamentos: **(a)** `valor = valor + 10` → `55000`; **(b)** `data = data + 1`
   → `55000`. ⚠️ **A perna da DATA é a que ninguém escreve**, e sem ela uma guarda
   que só compare valor passa nas duas provas de código. 🔴 **E cada uma leva a
   asserção de ESTADO ao lado do código: a fatura continua `'emitida'`, a
   `transacao` continua existindo com o valor adulterado, e as cobranças continuam
   com `faturada_em` NÃO nula** — uma RPC que levantasse `55000` **depois** de
   apagar a transação e descarimbar passaria só no código. ⚠️ **A âncora é a mesma
   fatura com o título INTACTO, que anula** — obrigatória, porque **sem a guarda
   10 escrita estas duas chamadas não levantam nada**: o void roda feliz sobre um
   título editado, e um teste que só afirmasse *"recusou"* ficaria verde com a
   guarda inteira ausente. ⚠️ **As duas pernas dividem a MESMA mensagem**, logo
   elas **não** mexem na contagem de dezesseis negativas de §8.2, que é de
   `emitir_fatura`.
   🔴 **E a asserção que prova a mão única da D3: as parcelas neutralizadas
   continuam com `transacao_id` nulo depois do void.**
8. 🔴 **`emitir_credito_de_fatura` — as quatro pernas, uma asserção cada, mais as
   negativas.**
   - título pendente, crédito **parcial** → `efeito = 'titulo_reduzido'` e
     🔴 **`transacoes.valor` caiu exatamente pelo crédito**;
   - título pendente, crédito **total** → `efeito = 'titulo_removido'`, a
     `transacao` **não existe mais**, `faturas.transacao_id` nulo;
   - 🔴 **título RECEBIDO** (`efetivada = true`) → `efeito = 'devolucao_criada'`,
     🔴 **a entrada continua intacta, com o mesmo valor e ainda efetivada**, e
     **nasce UMA `transacao` de `tipo = 'saida'`, `efetivada = false`**, apontada
     por `fatura_creditos.transacao_id`. ⚠️ **É a decisão de §9.3 inteira em uma
     asserção**, e o par com a perna de cima é a prova — uma implementação que
     apagasse a entrada passa na primeira e falha aqui. 🔴 **Mais os campos da
     saída, que a spec fixa e ninguém adivinha** (§9.3): `conta_id` **igual ao da
     entrada**, `data = current_date` (**não** o vencimento da fatura) e
     `setor_id` **da fatura** — com a **perna do setor nulo**, no mesmo molde da
     quarta asserção do caso 2: fatura **sem setor**, creditada por usuário **com
     setor**, e a saída nasce com `setor_id` **NULO**;
   - 🔴 **O SEGUNDO crédito parcial sobre o MESMO título pendente — e ele é o par
     que prova a guarda 9 (§9.3).** Sobre a fatura de 1.000 já reduzida a 700 por
     um crédito de 300, um segundo crédito de 200 **PASSA**, devolve
     `efeito = 'titulo_reduzido'`, `saldo = 500`, e `transacoes.valor` cai para
     **500**. ⚠️ **Sem esta asserção, uma guarda 9 que compare
     `transacoes.valor <> faturas.total` — a expressão do void — passa em todas
     as outras provas deste caso e recusa o segundo crédito em produção com
     `55000`, acusando edição manual que a própria RPC fez.** **É a asserção mais
     barata de esquecer e a única que enxerga aquele defeito;**
   - `transacao_id` nulo → `efeito = 'sem_titulo'`, **nada muda em `transacoes`**;
   - 🔴 **AS DUAS DA GUARDA 9 — o título alterado à mão, `55000`, uma por perna.**
     Sobre uma fatura de 1.000 **sem crédito nenhum**, um `update` direto em
     `transacoes` antes da chamada: **(a)** `valor = 950` → um crédito de 100
     morre em `55000`; **(b)** `data = vencimento + 1` → o mesmo `55000`. 🔴 **Com
     a asserção de estado ao lado: `transacoes.valor` continua 950 e
     `fatura_creditos` continua sem linha nenhuma** — sem ela, uma RPC que
     levantasse depois de já ter reduzido o título passaria no código e teria
     mexido no dinheiro. ⚠️ **A perna da DATA é a esquecida**, e a de valor sem
     ela deixa metade da guarda por escrever. 🔴 **A âncora do outro lado é o
     SEGUNDO crédito parcial de cima**, que **passa** com `transacoes.valor` = 700
     contra um `total` de 1.000: as duas provas juntas são o que separa *"o título
     não bate com o SALDO"* (adulteração) de *"o título não bate com o TOTAL"* (a
     própria RPC trabalhando) — a distinção inteira de §9.3. ⚠️ **Sem estas duas,
     uma implementação SEM a guarda 9 passa nas quatro pernas do efeito e em todas
     as outras negativas deste caso**, e títulos ajustados à mão são corrompidos
     em silêncio;
   - as negativas: `p_valor` nulo → `22023`; `p_valor = 0` → `22023`;
     🔴 **`p_valor` maior que o saldo → `22023`**, com a âncora do outro lado —
     **o crédito exatamente igual ao saldo PASSA**; `p_motivo` vazio → `22023`;
     fatura `'cancelada'` → `42501`;
   - 🔴 **e a numeração: o segundo crédito da mesma fatura é `numero = 2`, e o
     primeiro crédito de OUTRA fatura é `numero = 1`** — o par que prova que o
     número é **por fatura** (sem ele, um `max` global passa).

⚠️ **Os casos 2 a 8 DEVEM nascer vermelhos** — asserção antes da guarda existir
(regra 1 do `docs/HARNESS.md:144`), com o vermelho pré-conserto **colado
literalmente** no relatório. 🔴 **E o Bloco K na passada vermelha afere só o que
existe** (§5.11) — senão o rollback da transação deixa **todos** os casos
vermelhos pelo mesmo motivo e apaga o sinal.

**O que este arquivo NÃO prova, de propósito** (dívida 69, corte do dono em
03/09, mantido): isolamento entre espaços, cascade de `espacos`, o
`0059_down.sql`, e o `alter default privileges` — `pg_default_acl` depende dos
papéis do Supabase e não sobrevive ao PGlite. **Escrito no docblock**, para
ninguém supor cobertura que não existe.

### 11.3 O que **não** ganha teste, e por quê

- **A ordem dos gatilhos.** As três tabelas novas **não têm gatilho nenhum**;
- **`permissoes.spec.ts`.** **Não há verbo novo** (§5.10); nada a atualizar;
- **A conta do pro rata no cliente.** Ela não existe (§10.4);
- 🔴 **O gate de `podeGerir` nos botões da seção 6 e da aba.** Decisão
  consciente: `podeGerirContrato` já tem unit, o lado do banco tem a negativa do
  caso 3, e o que sobra é a **composição em JSX** — que só um segundo smoke
  alcançaria. **A política é UM smoke por fase.** ⚠️ **A defesa é a forma** (cada
  linha da tabela de §10.3 carrega o próprio estado) **e o roteiro manual**;
- 🔴 **Os quatro avisos de `efeito`** (§9.3). São quatro composições de string; o
  banco prova os quatro `efeito` no caso 8, e a tela não tem prova. ⚠️ **É a
  lacuna mais cara desta lista**, porque a de `'devolucao_criada'` é a única que
  o operador precisa **entender** para não emitir a devolução duas vezes. **A
  defesa é o passo 5 do roteiro manual;**
- 🔴 **A leitura do embed `fatura_substituta` na tela de Vendas** (§10.6). O
  banco prova o dado (caso 6: `substituida_por_fatura_id` preenchida), mas
  **nenhum teste prova que a tela imprime o `#N`**: o smoke desta fase é da aba
  Faturamento, e o de Vendas é de outra fase e não conhece a coluna nova. ⚠️ **Um
  `?.[0]?.numero` no lugar de `?.numero` passa em TODA a suíte** e só aparece no
  **passo 3 do roteiro manual** (§15), que é condição de parada. **É a segunda
  lacuna mais cara desta lista**, e a defesa é a regra escrita em §10.6;
- **A prévia de "N parcelas serão substituídas" antes de emitir.** 🔴 **Ela nem
  existe** — a D3 é decidida no servidor e contada no retorno, e uma prévia na
  tela repetiria a primeira varredura em JavaScript. **Dívida 201:** o gestor só
  sabe quantas parcelas foram substituídas **depois** de emitir.

### 11.4 UM smoke de browser — `app/tests/visual-empresa/faturamento.spec.ts`

**Arquivo novo** (a aba é nova). Rede mockada no molde de `contratos.spec.ts`,
com `**/rest/v1/faturas*`, `**/rest/v1/fatura_itens*`,
`**/rest/v1/contrato_cobrancas*` e `page.clock.setFixedTime` **obrigatório** (o
período e a condição do void são função do relógio).

**Um clique só, e ele não é de mutação:** abrir a aba Faturamento. As asserções:

1. a aba aparece na nav e a tela abre **com o período padrão preenchido**;
2. 🔴 **a lista agrupa por contrato**, e o **total do grupo** é a soma **das
   faturáveis** — com uma cobrança **já faturada** no mock que **não aparece**
   (as duas metades na mesma asserção: é a fronteira de `faturada_em` na tela);
3. o bloco de faturas do período mostra **status** e **estado do título**, com
   uma fatura **anulada** visível e marcada;
4. 🔴 **nenhum botão de "Enviar ao cliente" em lugar nenhum da tela** (§1.1) —
   `toHaveCount(0)`, **com âncora positiva na mesma prova**: o botão *"Emitir
   fatura"* **existe**.

⚠️ **A asserção 4 é a única prova automática de D1/D4**, e sem a âncora ela
passaria verde numa tela que não renderizou nada.

### 11.5 Portão de fecho, que não se corta

`npm run lint` (zero avisos `jsx-a11y`), `npm run build`, e as três suítes **em
série, uma por vez** — **nunca `npm test`**. Ler a linha `N failed` e **nunca** o
exit code de um `| tail`.

⚠️ **`visual-empresa` leva ~10 minutos e estoura a janela de 600s do harness**
(`docs/HARNESS.md:146-163`): **o subagente roda por ARQUIVO**; **a suíte inteira
é do orquestrador**, no fecho.

🔴 **A lista de atualizações obrigatórias — e esta fase, ao contrário da `0058`,
tem uma lista LONGA. Confira que está completa:**

| O quê | Onde |
|---|---|
| 🔴 **A nav ganha o 13º item** e as **quatro** asserções de contagem sobem | `itensDeNavegacao.ts:82` e `nav-por-permissao.spec.ts:65,71,96,104` |
| 🔴 **`grep` por outras contagens de nav** antes de dar por fechado | `nav-gaveta.spec.ts`, `empresa-shell.spec.ts` |
| A rota `/empresa/faturamento` e o `paths.empresaFaturamento` | roteador e `paths` |
| 🔴 **O sexto estado do recebível, o docblock que diz "cinco" e o embed do `#N`** | `PedidosDoEspaco.tsx:51-58`, o `if` da ordem em `:636-641` e o `COLUNAS` de `services/pedidos.ts` (§10.6) |
| A seção **6** da ficha do contrato — **sem renumerar as cinco** | `FichaDoContrato.tsx` |
| `0057_down.sql` e `0058_down.sql` ganham os três `drop table` no topo | `supabase/migrations/rollback/` |
| `database.ts` ganha 3 tabelas + 1 coluna + 3 RPCs | `app/src/types/` |
| 🔴 **`docs/MAPA-DE-PROCESSOS.md`: `10.6` marcado como NÃO COBERTO** | linha 73 |

⚠️ **Duas destas o compilador não denuncia:** o docblock que diz "cinco" e a
ordem do `if` de §10.6. **A terceira que ele não denuncia é o `10.6` do mapa** —
e ela é a única entrega textual de uma decisão do dono.

Mais a **sonda de compilação** do `docs/HARNESS.md:106-133`: listar todo
`as unknown as` e todo `as X` sobre resultado de consulta nos arquivos da fase,
removê-los, rodar `npx tsc -b` de dentro de `app/`, colar o que gritou e
restaurar, **com âncora positiva na mesma rodada**. 🔴 **Alvo garantido aqui: os
dois retornos `jsonb`** — o PostgREST os entrega como `unknown`, e um `as` mal
posto ali esconde exatamente a mudança que a asserção 13 existe para provar.

### 11.6 Aplicação em produção

**A migration NÃO vai a produção com a fase.** Aplicar exige autorização
explícita do dono **na hora, naquela conversa** (dívidas 70/77).

Quando ele autorizar:

1. **Ensaio a seco primeiro** — imprimir a lista de instruções que o aplicador
   separou e conferir **uma a uma** contra o arquivo (a `0019` descartou em
   silêncio 10 comandos precedidos de comentário);
2. **UMA transação** (não há enum novo, §5.0), **instrução por instrução**,
   conferindo `rowCount`, dentro de `BEGIN/COMMIT`. **Nunca o arquivo inteiro
   numa query só** — a `0018` respondeu `COMMIT ok` sem mudar nada;
3. 🔴 **A janela de risco desta fase é o `alter table pedido_parcelas`** (§5.6).
   É `add column` **nulável, sem default** — o Postgres não reescreve a tabela e
   o lock é de metadados, mas ele **espera** as transações em curso. Aplicar
   **fora do expediente é instrução, não preferência**;
4. **Prova por comportamento, não por log:** reler o banco — as três tabelas com
   `relrowsecurity`, **uma** policy em cada, as **doze** funções, **onze** com
   `EXECUTE` só para `authenticated`, `contrato_congelado` sem `EXECUTE` para
   ninguém — e, 🔴 **as duas provas que só esta fase tem**:

   ```sql
   select column_name, is_nullable from information_schema.columns
    where table_schema = 'public' and table_name = 'pedido_parcelas'
      and column_name = 'substituida_por_fatura_id';
   -- espera-se: uma linha, is_nullable = YES

   select p.proname, pg_catalog.pg_get_function_result(p.oid) from pg_proc p
     join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in ('emitir_fatura','emitir_credito_de_fatura');
   -- espera-se: jsonb nas duas
   ```

   **Com a foto de ANTES** (a coluna **não existe**), senão "existe" não prova
   nada — é a disciplina do `void` → `integer` da fase anterior;
5. **Pelo PostgREST:** um `select` em `faturas` que devolve lista vazia, e um
   `rpc('emitir_fatura')` como usuário sem verbo que devolve `42501`;
6. **A prova de que as três tabelas são seladas:**

   ```sql
   select grantee, privilege_type from information_schema.table_privileges
    where table_schema = 'public'
      and table_name in ('faturas','fatura_itens','fatura_creditos')
      and grantee in ('authenticated','anon');
   ```

   **Espera-se:** `authenticated` com **`SELECT` e mais nada**; `anon` **não
   aparece**;
7. **Arquivo em ASCII puro**, pooler `aws-1-sa-east-1`, credenciais pelo
   `tail -1` do arquivo (o primeiro `sbp_` é o revogado).

---

## 12. Riscos, em ordem de dano

1. 🔴 **A dupla contagem resolvida pela metade.** A D3 (§8.5) apaga as parcelas
   pendentes **na primeira fatura** e nunca mais. Se ela **não** rodar — porque
   `pedido_id` era nulo, porque a primeira fatura foi anulada e a segunda não
   dispara, ou porque o executor a pôs no lugar errado do fluxo —, o Volt passa a
   contar o mesmo dinheiro duas vezes **e ninguém vê**, porque as duas linhas
   são plausíveis. **Defesa:** o caso 6 do teste, com as cinco asserções e o par
   *primeira × segunda fatura*, e o passo 3 do roteiro manual.
   🔴 **E a variante silenciosa deste mesmo risco é a ORDEM das duas escritas**
   (§8.5): `delete` antes do `update` faz o `on delete set null` de `0054:308`
   zerar `transacao_id` primeiro, o `update` casar **zero linhas** e
   `substituida_por_fatura_id` ficar nula **sem erro nenhum** — a dupla contagem
   fica resolvida no caixa e **o rastro dela some**, levando junto o sexto estado
   de §10.6. **Defesa:** a asserção de `substituida_por_fatura_id` no caso 6, que
   é a única que a enxerga.
   🔴 **A terceira porta é a dupla contagem DENTRO da mesma fatura**: um
   `p_cobrancas` com UUID repetido cobra a mesma competência duas vezes.
   **Defesa:** a quinta perna da guarda 10 (§8.2), a constraint
   `uq_fatura_itens_cobranca` (§5.5) e a negativa correspondente do caso 4.
2. 🔴 **A `transacao` com `setor_id` errado.** Se o `update ... set setor_id =
   null` da guarda 9a (§8.4) for omitido — e ele **parece redundante** —, toda
   fatura de contrato **sem setor** cai na DRE do **setor do emissor**, em
   silêncio. **É o defeito que `0054:667-694` documenta em vinte linhas porque
   ele custou caro**, e ele volta inteiro aqui. **Defesa:** a leitura daquele
   bloco e a **quarta asserção do caso 2** (§11.2), com as **duas pernas** —
   contrato **com** setor (âncora) e 🔴 **contrato SEM setor emitido por usuário
   com setor DIFERENTE**, que é a única forma de o teste enxergar a omissão.
3. 🔴 **O descarimbo esquecido no void.** Se `cancelar_fatura` não devolver
   `faturada_em` a nulo (§9.2, passo 2), as competências da fatura anulada ficam
   **impossíveis de cobrar para sempre** — e nada acusa: a tela simplesmente não
   as oferece mais. **Defesa:** a âncora do caso 7 (a segunda emissão sobre a
   mesma cobrança **passa**), que é a única prova que o descarimbo tem.
4. 🔴 **Confundir void com crédito.** As duas regras de §9 são opostas em uma
   coisa (uma apaga, a outra nunca apaga) e parecidas em tudo o mais. **Um
   "simplificador" as unifica**, e o resultado é ou um estorno que apaga receita
   recebida, ou uma anulação que deixa título vivo. **Defesa:** o par de
   asserções do caso 8 (título pendente × título recebido) e o comentário
   **dentro** das duas funções.
5. 🔴 **`fk_item_cobranca` abortando a migration com `42830`** num banco onde
   `uq_contrato_cobrancas_espaco_id` não exista. **Defesa:** o **Bloco 0, o
   pré-voo** (§5.11-A), que roda **antes de qualquer DDL** e fala com nome. ⚠️
   **A asserção 12 do Bloco K NÃO serve para isto** — ela é a última coisa do
   arquivo, e numa transação só o `42830` do Bloco D a leva junto. **Foi por
   isso que o pré-voo passou a existir.**
   🔴 **E o gêmeo interno deste risco:** `fk_item_fatura` e `fk_credito_fatura`
   apontam para `faturas (espaco_id, id)`, cuja PK é **simples**. Escritos antes
   de `uq_faturas_espaco_id`, dão o **mesmo `42830`** — agora por defeito desta
   fase, e não da anterior. **Defesa:** a ordem escrita e justificada em §5.5, os
   dois índices únicos **antes** do `do $$`.
6. **O pro rata sem prévia** (§7.4, dívida 195). O gestor vê o valor cheio e
   descobre o proporcional depois. **Defesa:** o `pro_rata: true` do retorno, que
   deixa o aviso dizê-lo na hora.
7. **A ausência de agendador** (§6.1, dívida 192). Ninguém é lembrado de faturar.
   **Defesa:** a aba, que mostra o vencido assim que alguém abre.
8. **Três tabelas legíveis por todo membro do espaço, com valores e clientes**
   (§5.8). A dívida 157 de novo, agora com o faturamento inteiro à vista.
9. **`supabase/schema.sql` continua desatualizado** (reflete até a `0025`) e a
   lacuna cresce com mais três tabelas. PARTE 7 do roadmap; não bloqueia.

---

## 13. Dívidas que esta fase registra — **187 em diante**

A fase Contratos 2 usou **170–186** (mais a `186-A`). Entram em seção nova
*"Da fase Faturamento — a fatura e o título a receber (06/09)"*.

| # | Resumo |
|---|---|
| 187 | 🔴 **`10.6` (envio ao cliente) NÃO é coberto** — decisão do dono (D1/D4). Enviar de verdade exige provedor de e-mail, domínio verificado (SPF/DKIM/DMARC) e fila de reenvio, mais um agendador que este sistema não tem. **A fatura existe e ninguém a envia:** quem manda é a pessoa, pelo canal que já usa. Registrado também em `docs/MAPA-DE-PROCESSOS.md` |
| 188 | 🔴 **O comentário de `v_ja_vigorou` na `0058` diz "QUATRO consumidores" e são CINCO** — `emitir_fatura` é o quinto, numa terceira função. A `0058` está aplicada e é **imutável**; o único conserto possível é o comentário de `emitir_fatura` dizer onde está a mentira (§2.1) |
| 189 | **Uma fatura não agrupa contratos diferentes** (§3.3): `faturas.contrato_id` é `not null`. Cliente com dois contratos recebe **duas** faturas no mesmo dia. Nulá-lo custaria a alçada por setor, a fonte do pro rata e o alvo da D3 |
| 190 | 🔴 **Fatura com `transacao_id` nulo não tem como religar título** — se alguém apagar o lançamento pela tela de Lançamentos, a fatura fica emitida **sem conta a receber**, e a única saída é anular e emitir de novo (o que só é possível no mês corrente). A tela avisa em tom de aviso (§10.3); a RPC de religação é uma quarta que ninguém pediu |
| 191 | 🔴 **Não há segregação de funções em Faturamento** (§5.10): quem tem `gerir_contratos` emite fatura, anula e emite nota de crédito. O verbo `faturar` custaria **um par de migrations** (`55P04`) e — pior — **não seria dado a nenhum cargo automaticamente**, exatamente como o `editar_alheio`, que existe e ninguém tem |
| 192 | **Não há emissão automática nem lembrete** (§6.1): não existe agendador neste sistema (dívidas 145/146/167/180 pela quinta porta). Quem esquece de faturar, esquece; a defesa é a aba mostrar o vencido ao abrir |
| 193 | **Teto de 20 itens avulsos por fatura** (§6.4). Não é limite de domínio: é payload e erro de digitação em massa |
| 194 | 🔴 **Nada impede um item avulso de duplicar uma mensalidade que o plano já tem** (§6.4). O avulso não carimba nada e não entra na apuração. A defesa é a tela mostrar as cobranças faturáveis **ao lado** do campo de avulso |
| 195 | **O pro rata não tem prévia** (§7.4) — o valor proporcional só aparece depois de gravar. Mesmo preço que a dívida 172 paga para o reajuste, pela mesma razão (não duplicar a regra num segundo idioma) |
| 196 | **`contratos` não tem `conta_id`** (§8.1): `emitir_fatura` exige `p_conta` a cada emissão, e a tela lembra a última usada. Uma coluna em `contratos` resolveria, e é migration futura |
| 197 | **Uma `transacao` por fatura, não por competência** (§8.4). Uma fatura agrupando três meses gera **um** título: não há baixa parcial. Quem precisar dela emite três faturas |
| 198 | 🔴 **A D3 é de MÃO ÚNICA** (§8.5, §9.2): anular a fatura **não ressuscita** as parcelas do pedido que ela substituiu. Apagar transação é irreversível e recriá-la exigiria inventar conta, data e setor. A tela do void diz isso antes de confirmar |
| 199 | **A D3 dispara UMA VEZ, na primeira fatura** (§8.5). Um pedido que ganhasse parcelas novas depois — o que nada faz hoje — voltaria a duplicar |
| 200 | **`podeAnularFatura` duplica as guardas 5–8 do banco** (§10.4), como `podeAditarContrato` já duplica a guarda 5 da `0058`. Quem decide é o banco; a pura só evita oferecer botão que a RPC recusa. Mesma classe da dívida 103 |
| 201 | **Não há prévia de "N parcelas serão substituídas"** antes de emitir (§11.3): a D3 é decidida no servidor e contada no retorno. O gestor só sabe **depois**. Uma prévia repetiria a primeira varredura em JavaScript |
| 202 | 🔴 **Fatura não gera NFS-e** — `11.4` é do setor Fiscal e não desta fase. O Volt emite o **documento de cobrança**, não o **documento fiscal**, e nada no sistema diz isso ao operador hoje além do rótulo "fatura" |
| 203 | **Não há fatura sem contrato** — `faturas.contrato_id` é `not null`, logo não se fatura um cliente avulso. É recorte de escopo desta fase, e a saída é criar um contrato |
| 204 | 🔴 **A régua de cobrança (`12.2`) e a inadimplência (`12.6`) continuam sem dono.** A fatura vencida e não recebida **não dispara nada**: nem lembrete, nem juros, nem multa. É o próximo buraco visível depois desta fase |

---

## 14. Assumido, revisar — o que o dono **não** decidiu

> Cada bloco é uma pergunta que teria ido a `AskUserQuestion`. Reverter antes da
> implementação é barato; o custo depois está anotado. ⚠️ **As quatro decisões
> D1–D4 (§1) NÃO estão aqui** — aquelas são dele. **E a decisão de que a fatura
> usa o valor em vigor mantido pelos aditivos (§7.1) também não está**: ela é da
> fase anterior e não se reabre.

**1. 🔴 Faturamento NÃO ganha verbo próprio?** (§5.10)
· Assumido: **não ganha** — faturar, anular e creditar são atos de
`gerir_contratos`.
· Por quê: verbo novo custa **um par de migrations** (`55P04`) e, sobretudo,
**não é dado a nenhum cargo automaticamente** — o `editar_alheio` existe e
ninguém o tem. Um `faturar` repetiria isso, e o sintoma seria *"o botão sumiu
para todo mundo"*.
· ⚠️ Custo: **não há segregação de funções** — quem gere contrato mexe em
dinheiro. A defesa que existe é o recorte de setor e a trilha (dívida 191).
· Custo de reverter: **médio hoje** (um par de migrations, os checkboxes,
`VERBOS_DO_ADMIN_HOJE` e `permissoes.spec.ts`), **alto depois** — e sempre com o
passo manual do dono de dar o verbo a um cargo.

**2. 🔴 Uma fatura só agrupa cobranças do MESMO contrato?** (§3.3)
· Assumido: **sim** — `faturas.contrato_id` é `not null`.
· Por quê: nulá-lo tira a fonte única do pro rata, do valor em vigor e — pior —
**da alçada**: uma fatura com contratos de dois setores não tem alçada definível.
· ⚠️ Custo: cliente com dois contratos recebe duas faturas (dívida 189).
· Custo de reverter: **alto** — a coluna nulável arrasta a alçada, a D3 e o pro
rata juntos.

**3. 🔴 O pro rata é dias corridos sobre os dias REAIS do PERÍODO da
cobrança?** (§7.2)
· Assumido: **sim**, e **inclusivo nas duas pontas**.
· 🔴 **"Período" e não "mês":** a cobrança pode ser mensal, trimestral,
semestral ou anual (`0057:154`, `0058:599-605`), e **uma linha trimestral vale
três meses de serviço**. A base tem de medir o mesmo intervalo que o valor da
linha cobre.
· Descartado: **os dias do mês da competência** — proporcionaliza o valor
trimestral sobre 30 dias e cobra **até o triplo** de quem não é mensal;
**mês comercial de 30 dias** — faz um contrato encerrado em 31/01 cobrar
**103%**; e **exclusivo na ponta final**, que faz um contrato de um dia
cobrar zero.
· ⚠️ Custo: fevereiro tem dia mais caro que janeiro. É aritmeticamente correto e
contraintuitivo para quem olha só o valor do dia.
· Custo de reverter: **baixo** — uma linha da conta e o caso 5 do teste.

**4. 🔴 O void só alcança fatura do MÊS CORRENTE?** (§9.1, condição 4)
· Assumido: **sim** — fora do mês, só nota de crédito.
· Por quê: é a tradução operacional de *"faturada não se cancela, se credita"*.
Sem ela, void e crédito viram escolha de humor e o mês fechado muda depois de
fechado.
· ⚠️ Custo: quem fatura no dia 30 e percebe o engano no dia 2 **fica sem void** —
tem de emitir nota de crédito de 100%, que é um documento a mais no histórico.
· 🔴 **É o item desta lista com mais chance de estar errado para este dono**, que
opera uma empresa pequena.
· Custo de reverter: **baixo** — uma condição a menos na guarda e uma negativa a
menos no caso 7.

**5. 🔴 Nota de crédito sobre fatura RECEBIDA cria uma SAÍDA pendente?** (§9.3)
· Assumido: **sim** — a entrada fica intacta e nasce a devolução a pagar.
· Por quê: é a metade *"já foi pago"* da tabela de mercado que a pesquisa de
06/09 trouxe, e é a mesma ordem que a D3 dá (*"dinheiro que entrou não se
desfaz"*).
· Descartado: **reduzir a entrada já efetivada** (reescreveria o caixa do mês
passado) e **não lançar nada** (a devolução não apareceria nas contas a pagar e
alguém pagaria duas vezes, ou nenhuma).
· ⚠️ Custo: o contra-lançamento que `cancelar_pedido` **proíbe** aparece aqui
como certo. **Quem unificar as duas regras por simetria quebra uma das duas.**
· Custo de reverter: **médio** — a perna do `efeito` e o caso 8 do teste.

**6. As três tabelas são legíveis por todo membro do espaço?** (§5.8)
· Assumido: **sim**, recorte por espaço, como `contratos` e `contrato_cobrancas`.
· Por quê: coerência com as duas fases anteriores; um recorte por setor aqui e
não lá seria a sexta cópia divergente do predicado de setor.
· ⚠️ Custo: o faturamento de todos os clientes fica à vista de qualquer membro.
Dívida 157 crescendo.
· Custo de reverter: **médio** — três policies e a perna de setor por linha.

**7. 🔴 As duas RPCs devolvem `jsonb`, e não `integer`?** (§5.7)
· Assumido: **sim**, e é o **primeiro retorno composto deste repositório**.
· Por quê: `emitir_fatura` tem **quatro** fatos que nascem na mesma transação, e
reconstruí-los por consulta posterior daria uma resposta que **pode ter mudado**.
· Descartado: três RPCs (três transações onde o domínio exige uma) e
`out` parameters (mudam a forma da chamada sem ganhar legibilidade).
· ⚠️ Custo: um padrão novo no repo, e um `as` mal posto no cliente esconde a
mudança do compilador.
· Custo de reverter: **baixo hoje** (nada aponta para o retorno), **médio
depois** — a composição do aviso perde metades.

**8. 🔴 `pedido_parcelas` ganha coluna, em vez de a tela reusar o rótulo
existente?** (§5.6)
· Assumido: **ganha** — `substituida_por_fatura_id`, nulável, com FK composta.
· Por quê: sem ela, *"substituída por fatura"* e *"alguém apagou o lançamento à
mão"* ficam **indistinguíveis**, e o rótulo documentado passa a mentir.
· ⚠️ Custo: esta fase **altera uma tabela da fase de Vendas**, aplicada em
produção, e o `add column` tem janela de lock (§11.6, passo 3).
· Custo de reverter: **baixo hoje** (a coluna some), **alto depois** — o dado de
quais parcelas foram substituídas **não volta** (§5.12).

**9. O `efeito` do crédito é GRAVADO, e não deduzido?** (§5.4)
· Assumido: **gravado**, em coluna com `check`.
· Por quê: deduzir confunde `'titulo_removido'` com `'sem_titulo'`, que são fatos
opostos, e a confusão só aparece meses depois.
· Custo de reverter: **baixo em SQL, alto em consequência** — a coluna some e a
distinção com ela.

**10. Não existe `faturas.valor_creditado` nem status `'creditada'`?** (§5.2)
· Assumido: **não existem** — o saldo é calculado na leitura.
· Por quê: estado derivado sem quem o reconcilie é a armadilha de `metas.status`,
que este repo já pagou uma vez.
· ⚠️ Custo: toda tela que mostra saldo carrega os créditos junto.
· Custo de reverter: **médio** — uma coluna e um gatilho que passaria a existir.

---

## 15. Fecho

Portão verde (§11.5), `RETOMAR-AQUI.md`, `docs/PENDENTE-DO-DONO.md`,
`docs/MAPA-DE-PROCESSOS.md` (o `10.6` como não coberto) e a memória da temporada
atualizados, as dívidas **187–204** registradas (§13), a divergência de plano (se
houver) numa seção própria do relatório (regra 4 do `docs/HARNESS.md:184`).
**Push e aplicação em produção só com o dono mandando.**

E, antes de qualquer implementação: **a §14, uma pergunta por vez** — começando
pela **4** (o void só no mês corrente), pela **1** (sem verbo próprio) e pela
**5** (a saída pendente da devolução), que são as três que mais mudam o produto.
A **7** é a mais barata de reverter hoje e a que mais muda o código depois.

⚠️ **E o que esta fase NÃO emenda:** `11.4` (NFS-e), `12.2` (régua de cobrança) e
`12.6` (inadimplência) são fases próprias, e a fatura vencida **não dispara nada
hoje** (dívida 204). `10.6` fica fora por decisão do dono (§1.1).

### Roteiro manual do dono — 6 passos, um por decisão que a fase toma

> 🔴 **Condição de parada geral:** qualquer dado que apareça para quem não
> deveria ver **para a fase**. Não é bug de tela, é vazamento.

1. **Confira a régua ANTES de faturar** (`10.2`). Abra a aba **Faturamento** com
   o período padrão. As cobranças listadas são as **não canceladas e não
   faturadas** que vencem no intervalo. 🔴 **Se aparecer uma cobrança de um
   contrato CANCELADO, pare a fase** — a `0058` cancela o plano do contrato que
   nunca vigorou, e ela não deveria estar ali.
2. **Emita uma fatura de duas competências** (`10.4`, D2). Selecione **duas**
   cobranças do mesmo contrato e emita. 🔴 **Vá a Lançamentos e confira que
   nasceu UM lançamento de entrada, PENDENTE, no valor da soma e na data do
   vencimento.** **Se não nascer nada, pare a fase** — a D2 é metade do valor
   desta fase. Confira também que ele aparece na **Agenda** e na **Fita de
   Caixa** sem você ter configurado nada. 🔴 **E volte à aba: as duas cobranças
   sumiram da lista de faturáveis.** Se continuarem lá, pare — `faturada_em` não
   foi carimbada, e a próxima emissão as cobra de novo.
3. 🔴 **A dupla contagem (D3).** Pegue um contrato que **veio de pedido** e cujo
   pedido tenha parcelas **pendentes** em Lançamentos. Emita a **primeira**
   fatura dele. **O aviso tem de dizer quantas parcelas foram substituídas.** Vá
   a **Vendas**, abra aquele pedido: 🔴 **as parcelas pendentes têm de aparecer
   como "substituído pela fatura #N"**, e 🔴 **qualquer parcela JÁ RECEBIDA tem
   de continuar recebida, com o mesmo valor**. **Se uma parcela recebida sumir ou
   mudar de valor, PARE A FASE** — dinheiro que entrou não se desfaz, e é a ordem
   explícita do dono.
4. **O pro rata (`10.3`).** Fature a competência de um contrato que **acaba no
   meio do mês**. 🔴 **A linha tem de sair proporcional, com "N de M dias"
   visível.** Depois abra a **seção 5** (o plano) daquele contrato: 🔴 **o valor
   da cobrança no plano tem de continuar o CHEIO, inalterado.** **Se o plano
   mudar, pare a fase** — um plano que muda sozinho não é plano, e é a decisão
   B1 da fase anterior sendo desfeita.
5. 🔴 **Void × nota de crédito (`10.5`) — o passo mais importante deste
   roteiro.**
   **(a)** Numa fatura **deste mês, não recebida**, clique em **Anular**: o
   lançamento pendente **some do caixa**, e 🔴 **as cobranças voltam a aparecer
   na aba de Faturamento**. **Se não voltarem, PARE A FASE** — aquelas
   competências ficariam impossíveis de cobrar para sempre.
   **(b)** Numa fatura **já recebida** (marque o lançamento como recebido antes),
   tente **Anular**: 🔴 **o botão não pode nem aparecer**; se aparecer e você
   clicar, tem de vir a frase *"o título desta fatura já foi recebido; emita uma
   nota de crédito"*. **Se ela anular, PARE A FASE** — receita recebida
   desaparecendo do caixa é o pior defeito possível aqui.
   **(c)** Nessa mesma fatura recebida, emita uma **nota de crédito**: 🔴 **a
   entrada recebida continua lá, intacta**, e **nasce uma SAÍDA pendente** no
   valor do crédito. **Se a entrada mudar de valor ou sumir, PARE.**
6. **`10.6` não existe, e é para ser assim** (D1/D4). Percorra a aba, a ficha e o
   diálogo de emissão: 🔴 **não pode haver nenhum botão de enviar ao cliente —
   nem desabilitado, nem com "em breve".** **Se houver, pare**: é uma promessa de
   data que ninguém fez, e a decisão do dono foi deixar `10.6` **fora**, com o
   motivo escrito no mapa de processos.
