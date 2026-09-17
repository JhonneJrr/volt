# Fase Contas — setor 12 (Financeiro), fase 1

**Revisão 2** (16/09) — reescrita depois de duas auditorias independentes, que
acharam 12 defeitos críticos na revisão 1. O registro do que mudou está em §16.

**Worktree:** `contas`, branch `worktree-contas`, de `35bbef4` (o que está em
produção) · **Migrations:** `0066` (verbos) e `0067` (a fase) — ver §12.

Cobre `12.1` contas a receber, `12.3` contas a pagar, `12.4` conciliação
bancária e `12.5` fluxo de caixa. **Não** cobre `12.2` nem `12.6` — ver §15.

---

## 1. O tamanho real desta fase

A regra do projeto manda dizer o tamanho e não cortar o escopo sozinho.

**É a maior fase já encarada neste projeto.** Ela faz cinco coisas que nenhuma
fase anterior fez junto:

1. Introduz **saldo de título** onde antes havia um booleano;
2. **Republica três funções que estão em produção**, ensinadas a ler saldo —
   medido como obrigatório, não escolhido (§3);
3. Funde duas telas, desfazendo parte de uma fusão anterior;
4. Lê arquivo de fora pela primeira vez (OFX e CSV);
5. Traz **agregação no banco** para três blocos — o mínimo para não cair no teto
   de 1.000 linhas do PostgREST (§6.7).

## 2. A proveniência de cada decisão (não reabrir)

| Decisão | Quem decidiu | Onde |
|---|---|---|
| Tela única densa, sem abas | dono, 16/09 | mockup de fusão aprovado (§6, nota) |
| Escopo: OFX **e** CSV | dono, 16/09 | AskUserQuestion |
| Cartão com **fatura de verdade** | dono, 16/09 | idem |
| Mínimo de `12.1` e `12.3` | dono, 16/09 | idem |
| `transacoes` continua sendo o título; nasce `titulo_baixas` | `/conselho`, 16/09 | `memory/project_volt_modelo_de_titulos.md` |
| Aceitar a fase maior, com republicação das RPCs | dono, 16/09 | AskUserQuestion, após a prova |
| **Contas absorve Pendências** | dono, 16/09 | idem |
| App Pessoal fora de escopo | dono, 16/09 | idem — contido por gatilho, §4.4 |

Decisões que **eu** tomei ao revisar, e que o dono pode derrubar: "Conferir" vira
baixa total (§6.3) e esta fase traz agregação própria (§6.7).

🔴 A decisão de modelo foi **provada**, não suposta:
`docs/superpowers/provas/2026-09-16-prova-titulo-baixas.md` (`56a04ad`).
O inventário da tela absorvida:
`docs/superpowers/provas/2026-09-16-inventario-absorcao-pendencias.md`.

## 3. O achado que governa o desenho inteiro

> **Todo lugar que hoje decide por `efetivada` pergunta "esse título é previsão
> não realizada?" — e a baixa parcial é um estado que a resposta booleana não
> alcança.**

Medido em PGlite, baixa parcial de R$ 300 num título de R$ 1.000:

| Ponto | Onde vive a versão **viva** | O que acontece hoje |
|---|---|---|
| D3 de `emitir_fatura` | `0064_suporte.sql:3790-3841` | 🔴 chega ao `delete` de um título com R$ 300 dentro |
| `cancelar_fatura` | `0064_suporte.sql:4069` | 🔴 anula a fatura e os R$ 300 somem |
| `emitir_credito_de_fatura` | 🔴 **`0062_fiscal.sql:2917`** | 🟡 teto cego **+** a perna `titulo_removido` apaga o título |
| `projecaoFimDoMes` | `agregacao.ts:272-286` | 🔴 mostra R$ 1.000 onde se deve R$ 700 |

🔴 **A causa raiz, com nome.** A perna `v_t.valor <> v_parcela.valor`
(`0064:3814`) é uma **proteção acidental**: hoje a redução parcial mexe em
`valor`, a comparação dispara e a parcela é mantida. Congelar `valor` no face
apaga essa proteção. Ninguém a escreveu de propósito.

⚠️ **A baixa TOTAL é segura** (medido). É só a parcial que morde.

## 4. O modelo de dados

### 4.1 O livro de baixas — DDL completo

⚠️ A revisão 1 transcreveu este bloco **apagando todas as FKs**. Elas são parte
do desenho, não decoração.

```sql
create table public.titulo_baixas (
  id              uuid primary key default gen_random_uuid(),
  espaco_id       uuid not null references public.espacos (id) on delete cascade,
  transacao_id    uuid not null references public.transacoes (id) on delete restrict,
  data_baixa      date not null,
  valor_principal numeric(14,2) not null check (valor_principal > 0),
  juros           numeric(14,2) not null default 0 check (juros >= 0),
  multa           numeric(14,2) not null default 0 check (multa >= 0),
  desconto        numeric(14,2) not null default 0 check (desconto >= 0),
  conta_id        uuid not null references public.contas (id) on delete restrict,
  origem          text not null check (origem in ('manual','ofx','csv')),
  fitid           text,
  criado_por      uuid,
  criado_em       timestamptz not null default now()
);

create index idx_titulo_baixas_transacao on public.titulo_baixas (transacao_id);
create index idx_titulo_baixas_espaco_data on public.titulo_baixas (espaco_id, data_baixa);
create unique index uq_titulo_baixas_fitid
  on public.titulo_baixas (espaco_id, conta_id, fitid) where fitid is not null;
```

**Por que cada coluna existe, em linguagem de negócio:**

- `data_baixa` — **o caixa é datado na baixa, não no vencimento.** Hoje virar o
  booleano deixa `data = vencimento`, o que mente sobre quando o dinheiro andou.
  É a razão nº 1 desta fase.
- `juros`, `multa`, `desconto` — quem paga atrasado paga mais, e esse "mais"
  não é o título.
- `conta_id` — **em qual conta** o dinheiro caiu. É o elo com a aba Contas.
- `fitid` + `uq_titulo_baixas_fitid` — a dedup do extrato vive **no banco**, não
  na confiança do cliente (§7).

🔴 **A FK composta por espaço é IMPOSSÍVEL aqui, e isso não é descuido.**
`0060:266` registra: a composta para `transacoes` dá `42830`, e **criar índice
único novo em `transacoes` está proibido** desde o aviso 2 da `0054`. A coerência
de espaço entre a baixa, o título e a conta é imposta pelo **gatilho de §4.4**,
que é o mesmo que barra espaço pessoal. Uma auditoria pediu a FK composta; a
direção é inviável, o risco é real, e a resposta é o gatilho.

### 4.2 Saldo: onde ele é calculado, exatamente

Três consumidores, três formas, e **nenhuma delas é soma no cliente**:

1. **Dentro das RPCs** (§5): função `public.saldo_do_titulo(p_transacao uuid)
   returns numeric`, `security definer`, `set search_path = ''`. É a única
   definição do cálculo; as três republicações a chamam.
2. **Em lista** (extrato, a pagar/a receber): a leitura devolve o saldo junto,
   por função de agregação (§6.7). Nunca `valor` cru.
3. **No cliente**: nunca. `projecaoFimDoMes` passa a receber **saldo**, não
   `valor` — ver §13.2, que é conserto de contrato, não de teste.

```
saldo_do_titulo(t) = transacoes.valor
                   − Σ titulo_baixas.valor_principal
                   − Σ titulo_baixas.desconto
```

🔴 **O `desconto` abate o saldo.** A revisão 1 esquecia isso: um título de
R$ 1.000 pago com R$ 950 mais R$ 50 de desconto ficaria com saldo R$ 50 **para
sempre**, eternamente inadimplente na tela. Desconto concedido é título
liquidado, não título em aberto. `juros` e `multa` **não** entram no saldo —
são receita acessória, e o título de R$ 1.000 pago com R$ 50 de juros continua
sendo um título de R$ 1.000.

### 4.3 O que `efetivada` passa a ser, e o gatilho que a mantém

`transacoes.valor` é o **valor de face**. `efetivada` continua existindo, e
🔴 **deixa de ser a única fonte da verdade das guardas** — mas **não é demovida
a nada**: ela continua valendo, e as guardas passam a perguntar **`efetivada`
OU saldo baixado**, nunca só o saldo. Ver §5, nota A2.

**O gatilho é `after insert or update or delete on titulo_baixas`**, e escreve
`efetivada` da transação alvo como `saldo <= 0`. 🔴 **Não há gatilho em
`transacoes`.** As duas leituras erradas que a revisão 1 permitia:

- gatilho em `transacoes` BEFORE forçaria todo lançamento manual a `false`,
  contradizendo `types/transacao.ts` (*"Lançamentos manuais nascem `true`"*),
  `features/gastos/useGastosData.ts:205` e `features/carteira/useCarteiraData.ts:91`;
- e faria o app Pessoal mudar de comportamento, contra a decisão do dono.

Com o gatilho só em `titulo_baixas`: **linha sem baixa nenhuma nunca é tocada**,
`valor == saldo`, e tudo que existe hoje continua igual.

### 4.4 O gatilho de contenção (a trava que a revisão 1 chamou errado de "constraint")

🔴 `check` **não enxerga outra tabela** — a revisão 1 mandava algo que o
Postgres não sabe fazer. O mecanismo é um **gatilho `before insert or update on
titulo_baixas`**, que levanta `22023` se qualquer destas for verdadeira:

1. o espaço do título é **pessoal** (`espacos.pessoal = true`, coluna nascida em
   `0022_tenancy.sql:96`, `not null default false`);
2. `titulo_baixas.espaco_id` **não é** o `transacoes.espaco_id` do título
   (a coerência que a FK composta faria, se fosse possível);
3. `contas.espaco_id` do `conta_id` **não é** o mesmo espaço;
4. a soma das baixas passaria do valor de face (**baixa maior que o saldo**).

⚠️ **Doutrina do nulo:** cada perna precisa de teste `is null` explícito e
primeiro, e as checagens vão em `coalesce(..., false)` dentro de `if not`.
`x in (subselect vazio)` é `false`, mas argumento nulo produz NULL e
`if not NULL` **não entra no ramo** — foi assim que duas guardas desta base
viraram fail-open.

**Por que gatilho e não policy:** a policy protege o que o PostgREST alcança; o
gatilho protege também o que uma RPC `security definer` faria por engano. É a
doutrina do projeto — *constraint é rede, não porta* —, e aqui a porta é o
gatilho mais a RPC de §9.

## 5. O que muda no que está em produção

Três republicações, **uma transação**, com a rede que a `0064` inaugurou:
**M-A** uma assinatura por nome (`pg_proc` agrupado por `proname` tem de dar 1)
e **M-B** marcador `-- 0067 ` na primeira linha do corpo, lido por
`pg_get_functiondef`.

🔴 **Partir da versão VIVA de cada uma, não da que a criou:**

| Função | Versão viva | Assinatura viva |
|---|---|---|
| `emitir_fatura` | `0064_suporte.sql:5019` | **nove** tipos: `(uuid, uuid, uuid[], jsonb, date, text, uuid, uuid[], uuid[])` |
| `cancelar_fatura` | `0064_suporte.sql:4069` | inclui a **guarda 10 da `0062`** (nenhuma retenção já efetivada, `0064:4177`) |
| `emitir_credito_de_fatura` | 🔴 **`0062_fiscal.sql:2917`** | retorno com `retencoes_mantidas`, que a `0060:1536` **não** tem |

🔴 **Republicar `emitir_credito_de_fatura` a partir da `0060` REVERTE A FASE
FISCAL EM SILÊNCIO.** A `0060:1534` é a versão morta. Foi o achado mais barato de
pegar agora e o mais caro de descobrir depois.

🔴 **`drop function if exists` exige a assinatura EXATA.** Com a assinatura
errada é **no-op silencioso**, e o `create or replace` cria a sobrecarga viva
contra a qual a própria rede existe. `emitir_fatura` tem duas na história (nove
tipos hoje, sete na `0060:2118`) — **a de nove é a que se dropa**.

### O que cada uma passa a fazer

| Função | Regra nova | Por quê (domínio) |
|---|---|---|
| `emitir_fatura` (D3) | título com **qualquer baixa** é **MANTIDO e contado**, nunca apagado | dinheiro que entrou não se desfaz — é o mesmo desvio deliberado que a D3 já faz para `efetivada` (`0064:3804-3810`) |
| `cancelar_fatura` | recusa com `55000` se qualquer título tiver **baixa OU `efetivada`** | fatura com dinheiro recebido não se anula, se credita |
| `emitir_credito_de_fatura` — teto | usa **saldo real** (face − principal − desconto) | não se credita mais do que o cliente ainda deve |
| `emitir_credito_de_fatura` — 🔴 perna `titulo_removido` (`0060:1763`, viva em `0062`) | **não apaga** título com baixa: recusa com `55000` | a revisão 1 esqueceu esta perna, e ela é o terceiro caminho que apaga título |

🔴 **Nota A2 — por que "baixa OU `efetivada`", e não só baixa.** O botão
"Conferir" da tela absorvida grava `efetivada: true` **sem baixa nenhuma**
(`PendenciasPage.tsx:134`). Enquanto existir um só título nesse estado — e
existem, em produção —, uma guarda que perguntasse só por baixa **desprotegeria
exatamente o caso que a guarda 6 protege hoje**, e a fatura com dinheiro
recebido voltaria a poder ser anulada em silêncio. As duas pernas convivem.

🔴 **A mensagem tem de ser objeção de domínio, não erro de FK.** O usuário lê
*"esta fatura tem R$ 300 já recebidos"*, nunca *"violates foreign key
constraint"*. `23001`/`23503` chegando ao usuário é **defeito**, e §13 assere
isso.

## 6. A tela: Contas absorve Pendências

Tela única densa, na linguagem visual de terminal financeiro aprovada em 31/08.

✅ O mockup aprovado está em
`docs/superpowers/mockups/2026-09-16-contas-fusao-aprovado.html` (trazido para
dentro do repositório em 16/09 — ele só existia na pasta temporária da sessão).

🔴 **O mockup PRECEDE a decisão de absorver Pendências, e por isso não desenha
o bloco de aging.** Os blocos dele são: Posição · Contas e cartão · Conciliação
· Transferência · Extrato · Fluxo. O dono aprovou esse desenho **antes** de
decidir, no mesmo dia, que Contas absorveria Pendências — e aging (a pagar / a
receber por faixa de vencimento) é o coração do que Pendências faz.

**Resolução:** o mockup manda na **linguagem visual** e nos blocos que desenha;
o bloco 2 é **acréscimo**, construído no mesmo vocabulário. Transferência, que
no mockup é bloco próprio, vira **diálogo** (`DialogoDeTransferencia`) — o
`File Structure` do plano é a fonte para o mapeamento mockup → componente.
**Dívidas 245 e 246** registram as duas divergências para o dono revisar.

**Seis blocos empilhados:**

1. **Posição de caixa** — saldo por conta, consolidado, e a diferença entre
   efetivado e projetado. ⚠️ **Carimbo de horário em cada número** — saldo das
   7h ao lado de dado ao vivo, sem dizer a hora, faz alguém pagar errado.
2. **A pagar e a receber** — o que era Pendências: faixas de aging reais
   (`lib/aging.ts:33-47`) e os três totalizadores preservados (§6.2).
3. **Extrato da conta selecionada**, com período, busca e a origem de cada
   movimento.
4. **Conciliação** (`12.4`) — §8.
5. **Fluxo de caixa** (`12.5`) — janela móvel de **13 semanas**, com o ponto em
   que o saldo fica negativo.
6. **Cartão de crédito** — §10.

### 6.1 O conserto que apaga o LED — e ele NÃO é nesta tela

🔴 A revisão 1 errou a tela. `LinhaRapidaLancamento` é renderizada por
**`LancamentosPage.tsx:365`**, não por Contas, e não é nenhum dos seis blocos.

O LED de "em desenvolvimento" da aba Contas existe porque
`itensDeNavegacao.ts:41-47` registra: *"`LinhaRapidaLancamento` sempre grava o
lançamento na PRIMEIRA conta da lista, sem seletor — empresas com mais de uma
conta veem as outras paradas no saldo inicial"*.

**Tarefa própria, na aba Lançamentos:** seletor de conta na linha rápida. É
condição para apagar o LED, e é o que de fato responde à queixa que abriu a fase.

### 6.2 Os cinco pontos onde a absorção quebra primeiro

Tratar **antes** de apagar qualquer arquivo (detalhe e linhas no inventário):

1. 🔴 `cabecalhos-empresa.spec.ts:35-51` lê arquivos por **nome cravado** —
   apagar `PendenciasPage.tsx` mata o teste em `readFileSync`, por sumiço, não
   por regressão. Primeiro a cair, o que menos explica o porquê.
2. 🔴 `contraste-tokens.spec.ts:425-480` — Pendências é a **única** cobertura do
   token `--alerta` na `FaixaDeAging`.
3. 🔴 Os **três redirects antigos** (`router.tsx:682-690`), de uma absorção
   anterior (`f0bfbec`), com teste dedicado (`empresa-vistas.spec.ts:174-197`).
   **Agora somam um quarto destino.**
4. Contagem de itens da nav **cravada** (`empresa-shell.spec.ts:46-47`) e ordem
   de foco por Tab (`nav-retratil.spec.ts:122-127`).
5. `AgendaVencimentos.tsx:54` linka do Painel para as sub-abas.

⚠️ `AddContaDialog` e `ExcluirDialog` são **compartilhados com o app Pessoal**.
Mexer neles toca as duas metades do produto.

### 6.3 "Conferir" vira baixa total (decisão minha, §2)

🔴 **`hoje_no_espaco(uuid)` está REVOGADA de `authenticated`** — `0064:4912`
faz `revoke all ... from public, anon, authenticated`. **O cliente não pode
chamá-la.** Por isso `baixar_titulo` aceita `p_data` **nulo** e resolve a data
lá dentro (ela é `security definer`, então pode). 🔴 **Mandar `new Date()` do
navegador é o contorno errado**: é o fuso de quem está olhando a tela, e a data
da baixa passaria a mentir sobre quando o dinheiro andou — que é a razão nº 1
desta fase inteira.

Hoje o botão grava `efetivada: true` direto. Num modelo de saldo isso passa a
ser mentira: ele diz "recebido" sem dizer **quanto**, **quando** nem **onde**.

**Passa a registrar uma baixa total**, e continua sendo **um clique**, porque os
três dados têm padrão honesto:

- `valor_principal` = o saldo do título;
- `conta_id` = **a conta do próprio título** (`transacoes.conta_id`, que já
  existe e é `not null`);
- `data_baixa` = hoje, no fuso do calendário do espaço (`hoje_no_espaco()`, da
  `0064` — 🔴 **nunca `current_date`**, que é o fuso da sessão; a `M23` barra).

Quem quiser juros, multa, desconto, outra conta ou outra data abre o diálogo
completo. A edição inline (dívida 24, `PendenciasPage.tsx:149`) segue o mesmo
caminho: marcar como pago = baixa total; desmarcar = **estorno** (§9).

## 6.7 Agregação: o que esta fase traz, e o que continua sendo da Escala 1

🔴 A revisão 1 proibia somar no cliente e não oferecia alternativa — o
implementador ficaria sem saída. **Esta fase traz as próprias funções de
agregação**, `security definer`, só para os blocos que precisa:

| Função | Alimenta |
|---|---|
| `posicao_de_caixa(espaco)` | bloco 1: saldo por conta e consolidado |
| `titulos_por_faixa(espaco, tipo)` | bloco 2: aging + os três totalizadores |
| `projecao_de_caixa(espaco, semanas)` | bloco 5: as 13 semanas |

⚠️ O teto de **1.000 linhas do PostgREST é medido e real** (`max_rows: 1000`),
e 🔴 **`.limit(N)` não vence o `db-max-rows`** — o servidor aplica o menor dos
dois. Hoje `ContasPage.tsx:68-70` lê **todas** as transações do espaço e soma no
cliente (`:82-90`): é exatamente o que cai no teto, calado.

🔴 **A agregação `security definer` tem de copiar o predicado da policy de
`select` da tabela** — senão ela vaza o que a policy esconderia. E
**`posso_no_setor` (`0060:594`) NÃO serve para somar**: ela responde
**verdadeiro para setor nulo de propósito**. Essa armadilha já está medida na
spec da Escala 1; não a redescubra.

**Fronteira com a Escala 1:** ela continua dona da paginação geral e das outras
~6 telas de dinheiro. Estas três funções são desta fase, e a Escala 1 **não deve
recriá-las** — combinar antes.

## 7. Importação de extrato (OFX e CSV)

- **OFX 1.x é SGML e 2.x é XML** — o leitor precisa dos dois.
- 🔴 **`FITID` é a chave de deduplicação**, dentro do arquivo e entre arquivos,
  e ela é imposta por `uq_titulo_baixas_fitid` (§4.1) — **índice único no
  banco**, não checagem no cliente. Reimportar o mesmo extrato não duplica nada,
  e a violação vira mensagem de domínio, não `23505` cru.
- **O arquivo é lido no navegador**; só as linhas que viram baixa sobem. Extrato
  bancário é o dado mais sensível do produto.
- **CSV não tem FITID.** A identidade é `(conta, data, valor, descrição)`
  normalizada, gravada no mesmo campo `fitid` com prefixo que a distingue, e a
  tela **diz ao usuário** que a garantia é mais fraca — sem fingir que é igual.
- Importar **não** dá baixa sozinho: gera **sugestões** de conciliação (§8).

## 8. Conciliação (`12.4`)

Hoje `12.4` é 🟡 *"baixa manual, sem comparar contra extrato"*.

```sql
create table public.conciliacoes (
  id                uuid primary key default gen_random_uuid(),
  espaco_id         uuid not null references public.espacos (id) on delete cascade,
  conta_id          uuid not null references public.contas (id) on delete restrict,
  data_referencia   date not null,
  saldo_do_banco    numeric(14,2) not null,
  saldo_do_sistema  numeric(14,2) not null,
  fechada_em        timestamptz,
  fechada_por       uuid,
  criado_em         timestamptz not null default now()
);
```

A diferença entre `saldo_do_banco` e `saldo_do_sistema` é **a amarração**: é ela
que diz quanto falta fechar. `fechada_em`/`fechada_por` são a trilha de quem
conferiu — sem isso não há fechamento de caixa auditável.

## 9. A porta de escrita: as RPCs (e por que não se escreve direto)

🔴 A revisão 1 não especificou **nenhum** caminho de escrita. Com o default
vigente (§11), a tabela nasce **sem `insert`** — o implementador descobriria na
primeira baixa que ninguém consegue registrar uma.

| RPC | O que faz |
|---|---|
| `baixar_titulo(p_transacao, p_valor, p_data, p_conta, p_juros, p_multa, p_desconto, p_origem, p_fitid)` | registra uma baixa; recusa se passar do saldo, se o espaço for pessoal, se os espaços divergirem, ou sem alçada |
| `estornar_baixa(p_baixa)` | desfaz uma baixa; recusa se a conciliação daquela conta e data já estiver **fechada** |
| `transferir_entre_contas(...)` | §12 |

Escrita direta em `titulo_baixas` **fica revogada** (tabela selada, como
`contrato_cobrancas` e `pedido_parcelas`). ⚠️ Consequência para os testes: em
tabela selada o Postgres recusa **antes** de olhar policy, então `42501` é o
certo — e `affectedRows === 0` é que estaria errado. É o inverso da regra geral.

## 10. Cartão de crédito com fatura

⚠️ **Cartão já existe** como `contas.tipo = 'cartao'` (`types/conta.ts:4`) com
`incluir_no_saldo_geral`. Esta fase **estende**, não substitui: o tipo continua,
e ganham-se `dia_fechamento` e `dia_vencimento` na conta.

⚠️ **"Fatura" já é o documento de venda ao cliente** (`public.faturas`, `0060`).
O extrato do cartão é **`fatura_de_cartao`** — nome diferente, de propósito,
para não colidir no vocabulário nem no schema.

- Cartão é **conta de passivo**, não conta com saldo negativo solto.
- **Fechamento × vencimento** (no mercado brasileiro o vencimento cai ao menos
  ~25 dias depois).
- **Regime de competência: a compra é lançada na data da transação.**
- **Pagar a fatura é uma transferência** (§12), nunca dois lançamentos soltos.

## 11. 🔴 RLS, grants e verbos — a seção que a revisão 1 não tinha

Foi o achado mais caro das **duas** auditorias, e o único cujo modo de falha
**não produz erro nenhum**.

**O que está armado hoje, medido:** `0016:95-96` deixou
`alter default privileges ... grant select, insert, update, delete ... to
authenticated`, e `0055:97-98` revogou dali **só** `insert, update, delete`.
🔴 **O `select` sobrevive.** Tabela nova nasce legível por qualquer
`authenticated` e, sem `enable row level security`, **legível entre empresas** —
data, valor, juros, multa, desconto e conta de cada baixa de cada espaço.
Passa no lint, no build, na suíte, na tela, e publica.

Então, para **cada** tabela nova desta fase (`titulo_baixas`, `conciliacoes`,
`fatura_de_cartao`, a contraparte de §14):

1. `enable row level security` — **sem exceção**;
2. policy de `select` cujo predicado **espelha o de `transacoes`**, inclusive a
   perna de setor;
3. `revoke insert, update, delete from authenticated` (tabela selada, §9);
4. grant fino **depois** do martelo, nunca antes — `0016` já desfez proteção de
   coluna exatamente assim.

**Os verbos (`0066`):**

```sql
alter type public.permissao_cargo add value if not exists 'baixar_titulo';
alter type public.permissao_cargo add value if not exists 'conciliar_banco';
```

🔴 **A `0067` concede os dois ao cargo nível 1 na mesma transação.** O
`CLAUDE.md` registra o defeito que isso evita: *"aquele verbo ficou inalcançável
por **omissão**, e o defeito virara lei"*. Verbo que não chega a cargo nenhum é
funcionalidade morta.

⚠️ **Quem marca os verbos nos demais cargos é o Admin de cada empresa**, na tela
`/empresa/cargos`. Não é decisão desta fase — é configuração do cliente.

⚠️ **`0066` é UMA instrução por verbo e nada mais** — nem `comment on`, nem
grant, nem texto executável que mencione os valores fora da instrução própria.
É a forma de `0056`/`0059`/`0061`/`0063`, e o motivo é `55P04`.

## 12. Transferência entre contas

Hoje **não existe**, e por isso pagar a fatura do cartão vira dois lançamentos
que se anulam.

`transferir_entre_contas` cria **duas pernas amarradas**, que nascem e morrem
juntas, ligadas por `transacoes.transferencia_id` (coluna nova, nulável, com
índice). O discriminador é essa coluna: 🔴 **a DRE, o fluxo de caixa e a
apuração passam a excluir toda linha com `transferencia_id not null`** —
transferência não é receita nem despesa, e sem o recorte ela infla os dois lados.

## 13. A rede de testes

### 13.1 Os quatro casos da prova viram permanentes, com o sinal trocado

A D3 com baixa parcial, o void com baixa parcial, o teto do crédito e a
projeção. ⚠️ Hoje passam provando que o modelo quebra; depois, provando que foi
consertado.

### 13.2 🔴 O quarto caso exige mudar o contrato de `projecaoFimDoMes`

`agregacao.ts:272-273` recebe `Pick<Transacao, 'valor'|'tipo'|'data'|'efetivada'>`
— **nenhum dos quatro campos carrega a baixa**. Inverter a asserção sem mudar a
assinatura produz teste verde com mock e tela errada.

**A função passa a receber `saldo`**, vindo de `projecao_de_caixa` (§6.7). É
tarefa de código, não de teste, e sem ela o caso 4 é impossível de fechar.

### 13.3 O que mais precisa de prova

| Prova | Por que não dá para deixar de fora |
|---|---|
| **Vazamento entre empresas** em cada tabela nova: usuário do espaço A não lê linha do espaço B | é o achado mais caro, e ele é **silencioso** |
| **Reimportar o mesmo OFX** não duplica baixa | a promessa central de §7 |
| **Baixa maior que o saldo** é recusada | senão o saldo vai a negativo e o título é marcado efetivado |
| **Baixa em espaço pessoal** é recusada | é o que sustenta a decisão do dono (§4.4) |
| **`55000` com o texto de domínio** nos três caminhos | `23001`/`23503` na cara do usuário é defeito (§5) |
| **Os três redirects antigos + o quarto** continuam | §6.2, já quebrou uma vez |
| **Carimbo de horário** presente no bloco 1 | §6, e o teste de fumaça não distingue |

⚠️ Todo `expect` negativo precisa de **âncora positiva**: provar primeiro que o
cenário montou. ⚠️ `23001` (PGlite, PG 18.3) **e** `23503` (produção, PG 17.6)
nas violações de FK. ⚠️ Em tabela selada, `42501` é o certo (§9).

## 14. A contraparte de `12.3` (fornecedor)

`12.3` está 🟡 com o motivo escrito no mapa: *"falta título a pagar com
fornecedor e origem"*. Não existe `create table` de fornecedor em migration
nenhuma — a palavra só aparece em comentário.

⚠️ **Já existe `public.clientes` (`0052_comercial.sql:69`).** A contraparte é
**tabela nova `fornecedores`**, não uma generalização de `clientes`: cliente tem
funil, proposta e contrato; fornecedor não tem nada disso, e fundir os dois
carregaria o cadastro de vendas para dentro do contas a pagar. `transacoes`
ganha `fornecedor_id` nulável.

A pagar e a receber seguem usando o **mesmo** modelo de título e de baixa —
`agregacao.ts:280-284` já os separa pelo `tipo` da mesma linha. O que difere é
só a contraparte.

## 15. O que esta fase NÃO faz

- **`12.2` régua de cobrança** e **`12.6` inadimplência** — dívida 204 as nomeia
  como *"o próximo buraco visível depois desta fase"*; a dívida 197 manda a baixa
  parcial *dentro* de um título para `12.x`. Sem agendador, lembrete automático
  não existe.
- **O app Pessoal** — fora por decisão do dono, **contido por gatilho** (§4.4).
  🔴 Dívida: as ~65 outras ocorrências de `efetivada`/`valor` nos 25 arquivos
  não foram varridas.
- **A Escala 1 inteira** — esta fase traz só três agregações (§6.7).
- NFS-e, e-mail, e qualquer coisa que exija provedor externo.

## 16. O que mudou da revisão 1 para a 2

Duas auditorias independentes (uma externa, uma interna) acharam 12 defeitos
críticos. Os que mudaram o desenho:

| # | Defeito da rev. 1 | Onde foi corrigido |
|---|---|---|
| 1 | DDL transcrito **sem nenhuma FK** | §4.1 |
| 2 | `saldo` ignorava o **desconto** — título liquidado ficaria eterno | §4.2 |
| 3 | Mandava republicar `emitir_credito_de_fatura` da versão **morta** (`0060`), revertendo a Fiscal | §3, §5 |
| 4 | Esquecia a perna **`titulo_removido`**, o terceiro caminho que apaga título | §5 |
| 5 | **Zero palavra** sobre RLS, policy, grant e verbo | §11 |
| 6 | Nenhuma **porta de escrita**: tabela nasceria sem `insert` | §9 |
| 7 | "recusa por constraint" — `check` não enxerga outra tabela | §4.4 |
| 8 | Não dizia **onde** o saldo é calculado | §4.2 |
| 9 | Proibia somar no cliente **sem oferecer alternativa** | §6.7 |
| 10 | `efetivada` "demovida" desprotegeria o título conferido sem baixa | §4.3, nota A2 |
| 11 | Punha o conserto do LED na **tela errada** | §6.1 |
| 12 | Cartão, transferência e fornecedor **sem schema**; e "fatura" colidia com `public.faturas` | §10, §12, §14 |

Achados menores incorporados: assinatura exata no `drop function` (§5), índice de
dedup no banco (§7), gatilho só em `titulo_baixas` (§4.3), mockup fora do repo
(§6), e a citação de `espacos.pessoal` corrigida para `0022_tenancy.sql:96`.
