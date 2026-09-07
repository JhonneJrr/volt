# Pendente do dono

> **O que só você pode decidir ou fazer.** Uma linha por item, com o motivo de
> não dar para delegar, o custo de deixar parado e onde ler o detalhe.
>
> Atualizado ao fim de cada fase. Item resolvido **sai daqui** e vira nota na
> fase correspondente do `ROADMAP-EMPRESA.md` — esta lista é do que está aberto,
> não histórico.

---

## 🔴 Prova que nenhum teste substitui

### 1. Aprovar um pedido de teste em produção (Vendas)

**O que fazer:** aprovar **um** pedido de teste na produção e conferir que
nasceu **uma linha em `pedido_comissoes`**.

**Por que só você:** cria dado real na sua base. E é a única prova de que o
gatilho de apuração funciona — **nenhum `select` de catálogo prova gatilho
rodando**. O que existe hoje é a prova no banco local (9 casos verdes) e a
prova de que o gatilho *existe* no catálogo de produção.

**Custo de não fazer:** a comissão pode simplesmente não ser apurada em
produção, e ninguém descobre até alguém perguntar quanto tem a receber.

**Detalhe:** `docs/superpowers/specs/2026-09-04-vendas-fase2-design.md`, §11 passo 7.

---

## 🔴 Roteiros manuais — com condição de parada

### 2. Roteiro de Vendas fase 2 (6 passos)

**Detalhe:** §15 da spec de Vendas fase 2.

🔴 **Condição de parada:** no **passo 6**, se o **CPF aparecer para o
funcionário de escopo `setor`**, **PARE A FASE** — é a dívida 78 voltando, e
significa vazamento de dado pessoal entre pessoas da mesma empresa.

### 3. Roteiro de Contratos fase 1

**Detalhe:** a seção de roteiro manual da spec de Contratos fase 1.

⚠️ Mesma regra: **qualquer dado que apareça para quem não deveria ver para a
fase.** Não é bug de tela, é vazamento.

### 22. Aplicar a `0059` e a `0060` em produção (fase Faturamento)

**DUAS transações, NUNCA na mesma, nesta ordem: `0059` antes da `0060`.**
`0059` cria os dois verbos (`faturar`, `creditar_fatura`) e nada mais — uma
instrução por verbo, sem `comment on`, sem policy, sem qualquer texto que os
mencione, senão levanta `55P04`. `0060` cria as três tabelas seladas, o RLS
por setor e as quatro RPCs. **Aplicar fora do expediente** — o `alter table
pedido_parcelas` abre janela de lock.

**Detalhe:** `docs/superpowers/plans/2026-09-07-faturamento.md`, Task 12.

### 23. O acoplamento de `pedidos.ts` (fase Faturamento)

🔴 **O embed `fatura_substituta:faturas(numero)` faz a lista de Vendas — em
produção, em uso hoje — depender da tabela `faturas`.** Publicar o front
**antes** de aplicar a `0060` derruba a lista inteira com `PGRST200`, que
`ehTabelaAusente` **não** trata (não é um dos cinco códigos que ela reconhece).
**A saída, se o dono quiser essa ordem, é tirar o membro do literal `COLUNAS`
e o `#N` do rótulo** — o fallback "substituído por uma fatura" continua
funcionando com a coluna sozinha. ⚠️ **Estender `ehTabelaAusente` com
`PGRST200` NÃO é a saída** — faria a lista de Vendas sumir em silêncio, que é
pior. **Regra geral: migration primeiro, deploy depois.**

### 24. Dar `faturar` e/ou `creditar_fatura` aos cargos que não são o Admin

**É de OPERAÇÃO, não de revisão.** O Admin recebe os dois verbos pela
migration `0060`; mais ninguém. Mesmo tipo de item do `editar_alheio` (item 4,
"Configuração que só o dono faz", abaixo), com a diferença de que este nasce
com dono, prazo e uma tela onde ser feito (a tela de cargos). Detalhe: dívida 208.

### 25. Roteiro de Faturamento (8 passos)

**Detalhe:** §15 da spec (`docs/superpowers/specs/2026-09-06-faturamento-design.md`).

🔴 **Condição de parada geral:** qualquer dado que apareça para quem não
deveria ver **para a fase**. Não é bug de tela, é vazamento.

1. **Confira a régua ANTES de faturar** (`10.2`). 🔴 Se aparecer uma cobrança
   de um contrato CANCELADO, pare a fase.
2. **Emita uma fatura de duas competências** (`10.4`, N4). 🔴 Se nascer um
   lançamento só, com a soma, PARE — é N4 não implementado. Confira também que
   as duas cobranças somem da lista de faturáveis, e que a ficha mostre um
   título recebido e outro a receber lado a lado depois de marcar um deles.
3. 🔴 **A dupla contagem (D3) — irreversível.** PARE ANTES DE CONFIRMAR: a
   prévia tem de dizer quantas parcelas serão substituídas e QUAIS. Se não
   disser, PARE A FASE. Depois de emitir, confira em Vendas: parcela
   **recebida** tem de continuar recebida, com o mesmo valor. **Se uma parcela
   recebida sumir ou mudar de valor, PARE A FASE.**
4. **O pro rata** (`10.3`). 🔴 Se o **plano mudar sozinho** depois de faturar
   a competência que termina no meio do mês, pare a fase.
5. 🔴 **Void × nota de crédito (`10.5`) — o passo mais importante.** (a) anular
   fatura não recebida devolve as cobranças à aba. (b) a fatura mais antiga,
   de outro mês, ainda anula (prova de N2). (c) **fatura recebida não pode ser
   anulada** — se conseguir, PARE A FASE. (d) nota de crédito sobre fatura
   recebida: a entrada continua intacta, nasce uma saída pendente. (e) fatura
   de dois títulos: o diálogo tem de perguntar contra qual título o crédito
   incide. (f) 🔴 **o alarme falso:** um título creditado pelo valor cheio tem
   de aparecer como "creditado — a nota de crédito N zerou este título", nunca
   como "removido do caixa". **Se aparecer como "removido", PARE A FASE.**
6. **`10.6` não existe, e é para ser assim.** 🔴 Nenhum botão de enviar ao
   cliente, nem desabilitado. Se houver, pare.
7. 🔴 **A segregação de funções (N1).** Os dois verbos têm de aparecer na tela
   de cargos com nome de gente. Dê a um cargo só `faturar` e confira que ele
   NÃO vê os botões de anular e creditar. Se conseguir anular, PARE.
8. 🔴 **A leitura por setor (N3).** Funcionário de escopo `setor` não pode ver
   fatura, item nem crédito de OUTRO setor. Se vir, PARE A FASE — é vazamento.
   E tem de ver as do próprio setor e as que ele mesmo emitiu; se a tela dele
   estiver vazia, pare também.

### 11. Roteiro de Contratos fase 2 (5 passos)

**Detalhe:** §14 da spec de Contratos fase 2
(`docs/superpowers/specs/2026-09-05-contratos-fase2-design.md`).

1. **Confira o combinado ANTES de gerar** (`6.6`) — valor por período,
   periodicidade e dia de vencimento na ficha de um contrato vigente.
2. **Gere o plano, e conte** (`6.6`, B4) — num mensal sem data de fim, a partir
   do mês corrente. 🔴 **Se aparecerem treze cobranças em vez de doze, PARE A
   FASE.** Confira também que o vencimento cai no mês da competência. ⚠️ **Abra
   também a ficha de um contrato `'unica'`** — tem de dizer "cobrança única …
   — contrato sem plano recorrente" e **não** oferecer botão de gerar plano; se
   o botão aparecer, pare (lacuna de tela declarada em §10.3).
3. **Reajuste, e veja o que NÃO muda** (`6.5`, B1/B13) — registre um aditivo de
   reajuste de 10%. 🔴 **Se as cobranças já geradas mudarem sozinhas, PARE A
   FASE** — um plano que muda sozinho não é plano. Registre também um aditivo
   de escopo: 🔴 **se o `Objeto` do contrato for substituído ou concatenado,
   PARE** — é B11 sendo desfeita.
4. **Encerre um contrato EM CURSO** (`6.7` + §4.1) com cobranças vencidas e
   futuras. 🔴 **Se as vencidas sumirem no encerramento, PARE A FASE** — elas
   cobriram serviço que existiu. Reabra a ficha do contrato encerrado: 🔴 **se
   algum botão de escrita aparecer (gerar plano de novo, registrar aditivo),
   PARE** — ele devolveria `42501`.
5. **Cancele um contrato que NUNCA vigorou** (§4.1, decisão de 06/09) — crie um
   contrato futuro, aprove, gere o plano e cancele-o hoje. 🔴 **Se sobrar UMA
   cobrança vencida ativa no contrato cancelado, PARE A FASE** — é o achado que
   sumiu no corte de 05/09 e voltou nesta fase; é a razão de a primeira
   pergunta abaixo ter ido a pesquisa em vez de palpite.

---

## Configuração que só o dono faz

### 4. Dar `editar_alheio` a um cargo

**Por que só você:** é decisão de política da empresa, não de código. O verbo
existe desde a fase de Hierarquia e **nenhum cargo o tem** — então a
funcionalidade está no ar e inalcançável.

### ~~12. Aplicar a `0058` em produção~~ ✅ FEITO em 06/09

Aplicada às 20h30 de domingo (fora do expediente, como a janela do
`drop function` exige), 40 de 40 instruções numa transação, com foto de antes
(`void`) e depois (`integer`) de `encerrar_contrato`, prova por catálogo e
prova pelo PostgREST. **Nada aqui espera você.**

⚠️ **A regra de ordem que valeu, e que vale de novo em toda fase que mexer na
lista:** o `count` embutido `cobrancas:contrato_cobrancas(count)` em `COLUNAS`
(`services/contratos.ts`) faz a consulta da **lista de contratos inteira**
depender de `contrato_cobrancas`. Publicar o front antes da migration faria o
PostgREST responder `PGRST200`, código que **não** está entre os cinco que
`ehTabelaAusente` trata — e não é a seção 5 que degradaria, **é a lista inteira
que sumiria**. Migration primeiro, deploy depois.

---

## Decisões assumidas que merecem sua revisão

> Estas **já estão no código**. Reverter é possível; o custo está anotado em
> cada uma, na §14 ("Assumido, revisar") da spec da fase.

| # | O que assumi | Onde | Custo de reverter |
|---|---|---|---|
| 5 | **Comissão incide sobre o líquido** (depois do desconto), não sobre o bruto | Vendas 2, dívida 122 | Médio hoje, alto depois — muda linha já gravada |
| 6 | **A ficha do cliente abre para todo membro**, em leitura | Vendas 2, dívida 138 | Baixo — é uma condição de tela |
| 7 | **O aditivo só vale em contrato vigente** — contrato aprovado com valor errado não tem conserto, só cancelar e refazer | Contratos 1, dívida 168 | Médio — exige transição nova de estado |
| 8 | **"A iniciar" é derivado, não estado do enum** — logo `status = 'vigente'` **não** quer dizer "em vigor hoje" | Contratos 1, dívida 169 | Alto — todo consumidor futuro precisa ler `vigente_desde` junto |
| 13 | 🔴 **Aditivo exige contrato EM CURSO** (`v_ja_vigorou`), não só `status = 'vigente'` — refina a 7 acima | Contratos 2, §13.1 | Baixo hoje (uma perna do `if`); médio depois (teste do caso 2 tem par vigente_desde futuro × passado) |
| 14 | 🔴 **O plano de cobrança NÃO aparece no financeiro** — nada escreve em `transacoes`; DRE e painel não veem o plano | Contratos 2, §13.4 | Alto — refaria a fronteira inteira com Faturamento |
| 15 | **A lista de contratos NÃO ganha coluna de total previsto** — só o selo "sem plano"; o total vive na ficha | Contratos 2, §13.3 | Baixo hoje (uma coluna e um `select`); médio depois se alguém construir com embed |
| 16 | ⚠️ **`faturada_em` é coluna, sem escritor nesta fase, com três leitores** — a alternativa era Faturamento consultar `cancelada_em`, descartada | Contratos 2, §13.6 | Baixo hoje (a coluna some com as três pernas); alto depois de Faturamento |
| 17 | `gerar_plano_de_cobranca` aceita contrato `'aprovado'` além de `'vigente'` | Contratos 2, §13.2 | Baixo — uma lista de status na guarda |
| 18 | As duas tabelas novas são legíveis por todo membro do espaço (mesmo recorte de `contratos`) | Contratos 2, §13.5 | Médio — duas policies mais a perna de setor por linha |
| 19 | A regeneração do plano é TOTAL, nunca a partir de uma competência | Contratos 2, §13.7 | Médio — um parâmetro a mais na RPC e a prévia da tela mudando junto |
| 20 | `contrato_aditivos` tem PK composta; `contrato_cobrancas` tem `id` (assimetria deliberada) | Contratos 2, §13.8 | Baixo — acrescentar `id uuid` a uma tabela ainda não aplicada |
| 21 | O `check` de cancelamento não amarra `cancelada_por` (evita quebrar `auth.admin.deleteUser`) | Contratos 2, §13.9 | Baixo em SQL, alto em consequência — "corrigir por simetria" quebra exclusão de usuário |
| 26 | 🔴 **O pro rata é dias corridos sobre os dias REAIS do período da cobrança**, inclusivo nas duas pontas | Faturamento, §14.1 | Baixo — uma linha da conta e o caso 5 do teste |
| 27 | 🔴 **Nota de crédito sobre fatura RECEBIDA cria uma SAÍDA pendente** — a entrada fica intacta | Faturamento, §14.2 | Médio — a perna do `efeito` e o caso 8 do teste |
| 28 | 🔴 **O título agrupa por `(vencimento, SETOR)`, não só por vencimento** — colisão entre N4 e N5 | Faturamento, §14.3 | Médio — o `group by` de §8.4, a quinta asserção do caso 2 e a pura `titulosDaFatura` |
| 29 | 🔴 **O crédito EXIGE escolher o título**, em vez de a RPC distribuir | Faturamento, §14.4 | Médio — a guarda 7, a coluna `titulo_id` e o caso 8 |
| 30 | `faturas.primeiro_vencimento` é MATERIALIZADO, como o `total` | Faturamento, §14.5 | Baixo — a coluna, o índice 4 e a ordenação da lista |
| 31 | 🔴 **As duas RPCs de escrita e a prévia devolvem `jsonb`**, não `integer` — primeiro retorno composto do repositório | Faturamento, §14.6 | Baixo hoje (nada aponta para o retorno), alto depois — a prévia deixa de existir com ele |
| 32 | 🔴 **`pedido_parcelas` ganha coluna** (`substituida_por_fatura_id`), em vez de reusar rótulo existente — altera tabela de Vendas já em produção | Faturamento, §14.7 | Baixo hoje (a coluna some), alto depois — o dado de quais parcelas foram substituídas não volta |
| 33 | O `efeito` do crédito é GRAVADO em coluna com `check`, não deduzido | Faturamento, §14.8 | Baixo em SQL, alto em consequência — a coluna some e a distinção com ela |
| 34 | Não existe `faturas.valor_creditado` nem status `'creditada'` — saldo calculado na leitura | Faturamento, §14.9 | Médio — uma coluna e um gatilho que passaria a existir |
| 35 | 🔴 **`fk_item_contrato` é `on delete restrict`, não `cascade`** — contrato faturado não se apaga | Faturamento, §14.10 | Baixo — uma palavra na constraint, **e a reversão é errada**: as duas alternativas corrompem documento |

⚠️ **A número 8 é a que mais alcança o futuro:** um `where status = 'vigente'`
cru numa fase futura fatura contrato que ainda não começou.

⚠️ **Das novas (13–21), as três que mais mudam o produto, na ordem que a spec
manda revisar primeiro: a 13** (aditivo exige contrato em curso), **a 14** (o
plano não aparece no financeiro) **e a 15** (a lista sem coluna de total). **A
16 é a mais barata de reverter hoje e a mais cara depois** — decida-a antes de
qualquer fase de Faturamento.

⚠️ **Das dez de Faturamento (26–35), na ordem que a spec manda revisar
primeiro — começando pelas duas que a colisão entre N4 e N5 produziu, e que
mais mudam o produto: a 28** (título agrupado por vencimento e setor) **e a
29** (o crédito que exige escolher o título). **A 31 é a mais barata de
reverter hoje e a mais cara depois** (a prévia deixa de existir com ela).
⚠️ **As quatro perguntas que a spec já tinha antes de 06/09 não voltam a ser
pergunta** — viraram as decisões N1, N2, N3 e N5 da spec, e ficam registradas
no `ROADMAP-EMPRESA.md`, não aqui.

---

## Dívidas graves que continuam abertas

| # | O que | Alcance |
|---|---|---|
| 9 | **`--text-muted` reprova contraste AA** (3,18:1 contra 4,5:1 exigidos) | O Volt Empresa **inteiro** |
| 10 | **Só o dono completa o cadastro do cliente** — não o vendedor que fechou a venda | Vendas 2, dívida 121 |

✅ **A 9 já tem o valor medido e pronto:** `#43475d`, que dá 8,24:1 sobre branco
e 7,35:1 sobre cartão. É **ajuste de token, independente de redesenho** — pode
ir sozinho em qualquer fase. Detalhe no `ROADMAP-EMPRESA.md`.

---

## Sequência: o que depende do quê

✅ **Faturamento (setor 10) foi implementado em 07/09**, sobre as cobranças que
a fase 2 de Contratos criou (`contrato_cobrancas`, já em produção). 🔴 **As
migrations `0059`/`0060` NÃO estão aplicadas** (item 22 acima) — Faturamento
não entra em produção até isso acontecer, e a ordem migration-antes-de-deploy
vale em dobro aqui por causa do acoplamento de `pedidos.ts` (item 23).

**Ordem que respeita a dependência:** ~~Contratos fase 2~~ → ~~Faturamento~~ →
**Fiscal** → Suporte → Renovação e CS.

✅ **A pergunta sobre contrato cancelado antes de vigorar foi resolvida em
06/09** (dívida 179 do `ROADMAP-EMPRESA.md`): o alcance do cancelamento
depende de `v_ja_vigorou`. Não é mais pendência.
