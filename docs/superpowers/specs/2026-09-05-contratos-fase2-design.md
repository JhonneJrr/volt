# Contratos — fase 2: o dinheiro do contrato (aditivos e plano de cobrança)

**Data do esqueleto:** 2026-09-05 · **Data do desenho:** 2026-09-06 ·
**Setor do mapa:** `6` Contratos, `docs/MAPA-DE-PROCESSOS.md:61-62` ·
**Microprocessos desta fase:** **dois** — `6.5` reajuste e aditivos ·
`6.6` plano de cobrança · **Pré-requisito:** a fase 1
(`docs/superpowers/specs/2026-09-05-contratos-fase1-design.md`), 🔴 **APLICADA
EM PRODUÇÃO em 06/09** (`0056` e `0057`, nesta ordem) ·
**Caminho:** arquitetural (**uma** migration — `0058_contratos_fase2.sql` —,
**duas** tabelas novas, **nenhum** enum novo, **nenhum** verbo novo, **duas**
RPCs `security definer` novas, **uma** RPC da fase 1 com **assinatura trocada**,
**nenhuma** aba nova) · **Estado:** ✅ **DESENHADA.** Nada implementado.

> ## ⚠️ O que este arquivo era, e o que ele é agora
>
> Até 06/09 ele era o **esqueleto** — o registro do que ficava para esta fase,
> escrito no ato do corte de 05/09. **Agora ele é a spec de desenho**, no rigor
> da fase 1, e foi **expandido no lugar**: as 16 decisões herdadas (§3), o que a
> fase 1 deixou pronto (§2) e a decisão de 06/09 (§4) continuam aqui, palavra
> por palavra, porque são o ponto de partida — o que veio depois é o desenho.
>
> **Por que o corte existiu.** A spec única de 05/09 (os sete microprocessos,
> 3.100 linhas) passou por **três** auditorias — 12, 5 e 5 achados — e a curva
> **parou de cair**. Por três vezes, o conserto de um achado quebrou uma regra
> vizinha, sempre no mesmo cruzamento: **cobrança × encerramento ×
> pré-vigência**. O corte **removeu a dimensão que produzia os defeitos**, e
> esta fase a devolve — **sobre uma fase 1 estável, medida em produção, e com o
> cruzamento decidido ANTES do desenho** (§4), que é exatamente o que faltava
> nas três rodadas anteriores.
>
> 🔴 **Nada foi implementado.** Nenhuma migration escrita, nenhum teste rodado.
> Esta spec **não** é o plano — o plano vem depois, em
> `docs/superpowers/plans/`.

> ## ⚠️ As três coisas que fazem esta fase diferente da fase 1
>
> **1. Ela é a primeira fase deste setor que ALTERA algo em produção.** A fase 1
> criou; esta **troca a assinatura de `encerrar_contrato`**, que está viva, com
> `EXECUTE` concedido e chamada pela tela. `drop function` + `create` +
> reconceder o grant, na mesma transação, e a **contagem de funções sobe de sete
> para nove** — contagem errada **aborta a própria migration** (§5.9).
>
> **2. Ela nasce com o cruzamento já decidido.** A pergunta que derrubou três
> rodadas — *o que acontece com as cobranças de um contrato que nunca vigorou* —
> foi respondida em 06/09, com pesquisa de mercado, e está em §4. **O desenho
> abaixo obedece àquela decisão; ele não a reabre.**
>
> **3. Ela é a fase que Faturamento (`10`) vai ler.** `contrato_cobrancas` é a
> **régua** que `10.1` e `10.2` esperam. Por isso esta fase paga adiantado duas
> coisas que não usa: o índice `uq_contrato_cobrancas_espaco_id` (alvo da FK de
> Faturamento) e a coluna `faturada_em` (§4, a fronteira). **Sem as duas,
> Faturamento redescobre a fronteira como bug**, com fatura viva de contrato
> cancelado.

**Mapa das seções:** §1 o que fica para esta fase · §2 o que a fase 1 deixou
pronto · §3 as 16 decisões herdadas · §4 a decisão de 06/09 e a fronteira com
Faturamento · §5 schema · §6 `6.5` aditivos · §7 `6.6` plano de cobrança · §8 o
encerramento estendido · §9 UI · §10 verificação e aplicação · §11 riscos ·
§12 dívidas · §13 assumido-revisar · §14 fecho e roteiro manual.

---

## 1. O que fica para esta fase

| Microprocesso | O que ela tem de entregar |
|---|---|
| **`6.5` reajuste e aditivos** | Registrar que o combinado **mudou depois de valer**: reajuste (percentual), alteração de valor, de prazo e de escopo — com o **antes** e o **depois** materializados, numerados por contrato, e com a data a partir da qual valem |
| **`6.6` plano de cobrança** | A **régua**: o que cobrar, de quem, quando e quanto, por competência. É a lacuna que trava a fila inteira — `10.1` (evento de faturamento) e `10.2` (apuração do período) leem daqui |

**As peças de banco que ela cria** (nomes já fixados pela spec anterior, para os
consumidores futuros não terem de adivinhar):

- tabela **`contrato_aditivos`** — uma linha por aditivo, selada (só RPC
  escreve), `numero` sequencial **por contrato**;
- tabela **`contrato_cobrancas`** — uma linha por evento previsto
  (`competencia`, `vencimento`, `valor`), selada, `numero` sequencial **por
  contrato**;
- RPC **`registrar_aditivo_de_contrato(p_contrato, p_tipo, p_percentual,
  p_valor_novo, p_data_fim_nova, p_vigencia, p_indice, p_observacao)`;
- RPC **`gerar_plano_de_cobranca(p_contrato, p_primeira_competencia)`**;
- **a alteração de `encerrar_contrato`** — ver §5.6.

**A lacuna concreta que esta fase fecha.** Hoje, um contrato de R$ 5.000/mês por
12 meses **existe** no Volt: tem número, partes, vigência, assinaturas e
desfecho. O que ele **não** tem é resposta para três perguntas que qualquer
pessoa faz na primeira semana: *quanto ainda falta cobrar*, *o que acontece em
janeiro* (o reajuste) e *o que eu emito no dia 10*. Ao fim desta fase, tem as
três — e a terceira vira o insumo de Faturamento.

⚠️ **O que ela deliberadamente NÃO fecha:** ela **não emite fatura**, **não
lança em `transacoes`** e **não calcula índice**. Os três estão nomeados: B15,
B14/dívida 155 e §4 (a fronteira).

---

## 2. O que a fase 1 já deixou pronto

Nada disto precisa ser criado, decidido ou renegociado. ⚠️ **E a coluna do meio
é onde LER** — a fonte da verdade é `supabase/migrations/0057_contratos.sql`,
que está **em produção e é imutável**, não a spec que a descreve.

| O que | Onde, na `0057` | Para que serve aqui |
|---|---|---|
| **`uq_contratos_espaco_id`** (índice único em `espaco_id, id`) | `0057:352-353` | **Alvo da FK composta** das duas tabelas novas. As duas nascem com `foreign key (espaco_id, contrato_id) references public.contratos (espaco_id, id) on delete cascade` — 🔴 **e isso não é opcional**: foi a ausência dessas FKs que a segunda auditoria pegou, e o molde é `fk_assinatura_contrato` (`0057:409-414`) |
| **`contratos.valor_periodo`** `numeric(14,2)` | `0057:149-151` | É **o valor de CADA cobrança**, nunca o total. O significado está no `comment on column` (`0057:260-261`) e é a base do snapshot de `contrato_cobrancas.valor` |
| **`contratos.periodicidade`** `text` + `check` | `0057:153-154` | `'unica'`, `'mensal'`, `'trimestral'`, `'semestral'`, `'anual'`. ⚠️ **O `case` que a traduz em passo de mês precisa de `else raise`** — sem ele, um valor novo no `check` vira `null` silencioso e o laço não termina (§7.3) |
| **`contratos.dia_vencimento`** (1–28) | `0057:160-161` | O dia do vencimento. O teto de 28 é deliberado (fevereiro), e a divergência com a parcela do pedido é a dívida 147 |
| **`contratos.indice_reajuste`** `text` livre | `0057:180` | O nome do índice. **O sistema não calcula reajuste** — quem digita o percentual é a pessoa (dívida 155) |
| **`gerir_contratos`** (verbo) e **`posso_gerir_contrato(espaco, setor)`** | `0057:529-547` | 🔴 **A fase 2 NÃO acrescenta verbo** — aditar e gerar plano são atos de quem gere contrato. Um segundo verbo custaria **outro par de migrations** (`55P04`). E a função de alçada é **reusada sem republicar**: foi por isso que ela nasceu com nome genérico |
| **O gatilho `contrato_congelado` e a GUC `contratos.motor`** | `0057:427-514` | `registrar_aditivo_de_contrato` escreve em `contratos` (o aditivo aplica valor/prazo) e **precisa de `set_config('contratos.motor','on',true)` antes do `update`**. O gatilho **não muda** — é genérico de propósito. ⚠️ **`gerar_plano_de_cobranca` NÃO escreve em `contratos`** e por isso **não liga o motor**: ligar por simetria seria abrir a porta sem porta a abrir |
| **`status_contrato`, seis valores, fechado** | `0057:98-102` | Aditivo e plano acontecem **dentro** de `'vigente'`; não são estados. **Não acrescente valor ao enum** |
| **`vigente_desde`** | `0057:196`, `:262-263`, dívida 163 | 🔴 **`status = 'vigente'` NÃO quer dizer "em vigor hoje"**. Todo `where` desta fase que quiser "contrato ativo" precisa da perna `vigente_desde <= current_date` — e é dela que sai o `v_ja_vigorou` de §4 |
| **A ficha do contrato, com quatro seções** | `FichaDoContrato.tsx:126-143` | A fase 2 acrescenta a **seção 5** (plano de cobrança + aditivos). **Não renumera as quatro** |
| **A aba, a nav e as 22 asserções de contagem** | fase 1, §9.1 | Pagas **uma vez**, na fase 1. 🔴 **A fase 2 não cria aba, não mexe em nav e NÃO TEM ASSERÇÃO DE CONTAGEM NENHUMA para atualizar** — se o plano desta fase pedir isso, ele está errado |
| **`ehTabelaAusente`** | `app/src/lib/tabelaAusente.ts:27-36` | Já reconhece `PGRST202`/`42883`; as duas RPCs novas degradam por ela sem mudança |
| **`traduzirErroDeContrato`** | `services/contratos.ts:410` | Já existe e traduz `22023`/`42501`/`P0002`; esta fase **acrescenta frases**, não mecanismo |
| **O rollback da fase 1** | `supabase/migrations/rollback/0057_down.sql` | Molde do `0058_down.sql` (§5.10) — e ele **passa a ter de derrubar as duas tabelas novas primeiro**, senão o `drop table contratos` bate na FK |

---

## 3. As decisões da spec anterior que **continuam valendo** — não redecidir

Estas foram tomadas, argumentadas e auditadas na spec única de 05/09. Elas
**sobrevivem ao corte** e entram na fase 2 como ponto de partida, não como
pergunta aberta. **A coluna da direita diz onde cada uma virou desenho.**

| # | Decisão | O porquê, em uma linha | Vira desenho em |
|---|---|---|---|
| **B1** | **`contrato_cobrancas.valor` é SNAPSHOT**, não referência a `contratos.valor_periodo` | Sem o snapshot, um reajuste em janeiro **reescreveria** o valor de toda cobrança já planejada — e um plano que muda sozinho não é plano | §5.2, §7.4 |
| **B2** | **Competência e vencimento são DUAS colunas**, e `competencia` é sempre **dia 1** | "Mensalidade de setembro vencendo em 10/10" é o arranjo comum, e a NFS-e do `11.4` descreve *"setembro"*. O `check (extract(day from competencia) = 1)` é o que torna a coluna comparável entre contratos | §5.2 |
| **B3** | **O vencimento cai no MÊS da competência**: `vencimento := competencia + (dia_vencimento - 1)` | O arranjo "vence no mês seguinte" existe e exigiria uma coluna `meses_de_defasagem` que ninguém pediu | §5.2, §7.4 |
| **B4** | **Vigência indeterminada gera 12 cobranças, não 13** — `v_fim := primeira_competencia + 11 meses`, parada `<=` | A primeira competência **já é a primeira das doze**. A ambiguidade `<` × `<=` produziria uma 13ª mensalidade descoberta pelo cliente | §7.3 |
| **B5** | **A guarda da primeira competência compara com `date_trunc('month', data_inicio)`**, nunca com `data_inicio` | Num contrato que começa dia 10, comparar com a data crua faz **o mês de início sumir do plano** — o dia 1 é menor que `data_inicio` e o dia 10 é recusado pelo `check` de B2 | §7.2, guarda 8 |
| **B6** | **Gerar plano de novo CANCELA (`cancelada_em`) e regera; nunca apaga** | É a D3 aplicada ao plano: *"por que sumiram cinco cobranças?"* precisa de resposta | §7.5 |
| **B7** | **`numero` das cobranças continua de onde parou**, e as canceladas mantêm o seu | É o que faz o histórico ser legível: *"a cobrança 7 foi cancelada e a 13 a substituiu"* | §5.2, §7.5 |
| **B8** | **Teto de 120 linhas por geração** | Dez anos de mensal. Contrato de 15 anos exige gerar duas vezes | §7.3 |
| **B9** | **Guarda: `periodicidade = 'unica'` não tem plano** (`22023`) | É a **primeira defesa** contra a dupla contagem (dívida 173) — todo contrato vindo de pedido nasce `'unica'` | §7.2, guarda 6 |
| **B10** | **Aditivo só em contrato `'vigente'`** (`42501`) | Aditivo é alteração de contrato **em vigor**; antes disso, mudar valor é **editar o rascunho**, e o "valor anterior" seria um valor que nunca cobrou nada | §6.2, guarda 5 — ⚠️ **e §13 item 1 estende esta decisão em uma perna, com o custo escrito** |
| **B11** | **Aditivo de `'escopo'` NÃO toca `contratos.objeto`** — o texto vive só em `contrato_aditivos.observacao`, e `p_observacao` é **obrigatória** nesse tipo (`22023`) | Substituir destruiria o objeto legal (nada versiona a coluna); concatenar faria um blocão em que ninguém separa mais o que veio de qual documento | §6.3, §5.1 |
| **B12** | **`contrato_aditivos.percentual` é `numeric(7,2)`, com `check` entre -100 e 1000** | 🔴 **A precisão TEM de ser maior que o teto do `check`**: com `numeric(5,2)` o valor `1000` estourava o tipo (`22003`) **antes** de a regra falar. Negativo é permitido porque redução de escopo com redução de preço é aditivo comum | §5.1 |
| **B13** | **O aditivo NÃO regenera o plano** — as cobranças já geradas guardam o valor antigo | Certo para as vencidas, errado para as futuras; quem resolve é a pessoa, avisada pela tela (*"há N cobranças futuras com o valor anterior"*) | §6.5, §9.2 |
| **B14** | **O reajuste é calculado no SERVIDOR, sem prévia na tela** | Não duplicar a regra num segundo idioma (dívida 103). O custo de UX é aceito e nomeado | §6.4, §9.4 |
| **B15** | **Esta fase NÃO escreve em `transacoes`** | Transformar cobrança prevista em conta a receber é o setor **10** (`10.4`). Se ela lançasse, duplicaria a receita dos contratos vindos de pedido | §8.3 |
| **B16** | **A prévia de "N cobranças serão canceladas/substituídas" é aritmética NA TELA**, sobre a lista já carregada | 🔴 **Não pode haver RPC de prévia que seja a própria RPC de efeito** — `encerrar_contrato` encerra e só depois devolve o número | §9.3, `cobrancasAtingidasPor` |

---

## 4. 🔴 A decisão de 06/09 — o contrato natimorto, e a fronteira com Faturamento

**O quinto achado da terceira auditoria some com o corte, e volta com esta
fase.** Ele era: **um contrato natimorto (cancelado antes de vigorar) podia
ficar com cobranças vencidas ativas** — porque `encerrar_contrato` só cancelava
as cobranças com `vencimento > p_data`, e um contrato cancelado **hoje** cujo
plano fora gerado com competências **passadas** deixava para trás cobranças
vencidas, ativas, de um compromisso que nunca existiu.

**Ele só existia porque cobrança e encerramento conviviam na mesma fase.** As
três saídas postas na mesa em 05/09 eram: **(a)** o alcance do cancelamento
depender do desfecho; **(b)** impedir a geração de plano antes da vigência;
**(c)** empurrar para a conciliação de Faturamento.

### 4.1 ✅ DECIDIDO: a saída (a), com fundamento pesquisado

O dono mandou **descobrir como o mercado faz** em vez de escolher no palpite. A
pesquisa deu resposta e uma **fronteira que nenhuma das três opções via**.

**O que o mercado faz**, e a distinção é contábil, não de tela:

| Momento | O que se faz | Por quê |
|---|---|---|
| Nada foi pago ainda | **anula** a cobrança (fica no registro, saldo zero) | não houve movimento de dinheiro a desfazer |
| Já foi pago | **nota de crédito** referenciando a original **+ devolução** | apagar destruiria a trilha do que entrou |

E a regra que atravessa as duas: **nunca apagar** — nem anulada, nem creditada.
Bate com a doutrina que este repo já aplica desde a fase 1 (a D3 do dono:
encerramento vira histórico e nunca some).

**A norma de reconhecimento de receita fecha o caso:** cliente que cancela antes
do serviço — receita não reconhecida **não pode ser reconhecida**. Contrato que
nunca vigorou não prestou serviço nenhum, **logo nada é devido**, vencido ou não.

**Então:** o efeito de `encerrar_contrato` passa a depender do **mesmo
predicado `v_ja_vigorou`** que já governa o status (`0057:1105-1106`) — desfecho
`'cancelado'` cancela **todas** as cobranças não faturadas; desfecho
`'encerrado'` continua cancelando **só as futuras**, porque as passadas
cobriram serviço que existiu.

⚠️ **Um predicado, três consumidores.** `v_ja_vigorou` já decide o status e as
guardas 6 e 7 de `encerrar_contrato`. Passa a decidir também o alcance do
cancelamento. **Se ele mudar, mudam os três** — escrever isso no comentário da
função é obrigatório.

🔴 **E esta spec acrescenta um QUARTO consumidor, deliberadamente:** a guarda 5
de `registrar_aditivo_de_contrato` (§6.2) usa o **mesmo** predicado. A
consequência é que a frase acima **sobe de tom**: quem mexer em `v_ja_vigorou`
mexe em **quatro** comportamentos, em **duas** funções. Está em §13 item 1, com
o custo de reverter, e o comentário das duas funções tem de dizer o número
**certo** — comentário que diz "três" quando são quatro é pior que comentário
nenhum.

### 4.2 🔴 A FRONTEIRA que a pesquisa revelou — a costura com Faturamento

**`contrato_cobrancas` é PREVISÃO, não fatura emitida.** A fatura nasce no setor
10. Isso significa que cancelar a linha do plano equivale ao **"anular"** da
tabela acima — e **só funciona enquanto nada foi emitido**.

🔴 **Se Faturamento já emitiu fatura a partir daquela linha, cancelar o plano
NÃO desfaz nada.** Ali o caso vira **nota de crédito**, que pertence ao setor
10 — e esta fase **não a implementa**.

**O que esta fase DEVE fazer a respeito, ainda que não resolva** — e a coluna da
direita é onde cada obrigação virou desenho:

| # | A obrigação | Como ela é cumprida |
|---|---|---|
| 1 | `contrato_cobrancas` nasce com o **alvo de FK** que Faturamento vai usar para dizer *"esta fatura veio desta cobrança"* | **`uq_contrato_cobrancas_espaco_id`** — único em `(espaco_id, id)`, criado nesta migration e **sem um único leitor hoje** (§5.3, dívida 174) |
| 2 | O cancelamento **só alcança o que ainda não virou fatura**, e o critério tem de ser **legível no banco, não suposto** | 🔴 **A coluna `faturada_em timestamptz`** (§5.2). Ela nasce **sempre nula**, **nada nesta fase a escreve**, e **as duas** instruções de cancelamento — a de `encerrar_contrato` (§5.6) e a de regeneração (§7.5) — carregam a perna `faturada_em is null`. **É a diferença entre uma regra escrita e uma regra suposta** |
| 3 | Fica escrito que **a nota de crédito é do setor 10** — e que **faturar sobre cobrança cancelada é o defeito que aquela fase tem de barrar** | Este parágrafo, o `comment on column` de `faturada_em` e a dívida 174 |

🔴 **Por que a coluna, e não "Faturamento consulta `cancelada_em`".** Sem
`faturada_em`, o critério "não faturada" **não existe no banco**: `cancelada_em
is null` diz apenas que ninguém cancelou. Uma cobrança **emitida** e não
cancelada é indistinguível de uma **prevista** e não cancelada — e é exatamente
essa indistinção que produz o cenário que a §4 existe para impedir: encerrar o
contrato cancela em silêncio a linha de uma fatura que já foi emitida, e o Volt
passa a dizer que não se deve o que está cobrado.

⚠️ **E a coluna nasce sem escritor, que é o pecado da dívida 169 repetido de
olhos abertos.** A diferença é que aqui o leitor existe **desde o primeiro
dia** — as duas instruções de cancelamento a leem —, e é isso que impede que ela
envelheça errada sem ninguém perceber. Quem implementar Faturamento carimba
`faturada_em` **no mesmo ato** em que emite, e cria a FK do outro lado
(`faturas.cobranca_id` → `uq_contrato_cobrancas_espaco_id`).

### 4.3 As duas puras que voltam, redesenhadas

**As duas funções puras que sumiram da fase 1** (`totalPrevistoDoContrato`,
`cobrancasAtingidasPor`) **voltam com esta fase, e voltam redesenhadas**: a
primeira **sem** o parâmetro `valorPeriodo` (com ele, o retorno para lista vazia
era indefinido, e a tela mostrava um total falso num contrato sem plano); a
segunda, com os dois modos (`'encerrar'` e `'regerar'`) que a decisão B16 exige.
O desenho das duas está em §9.3.

---

## 5. Schema — **uma** migration: `0058_contratos_fase2.sql`

### 5.0 Por que UMA, e o que isso obriga

A fase 1 precisou de duas porque acrescentava um **valor de enum** e o usava na
mesma transação (`55P04`, `0053:4-11`). **Esta fase não acrescenta valor a enum
nenhum:**

- **nenhum verbo novo** — aditar e gerar plano são atos de `gerir_contratos`
  (§2, decisão herdada);
- **nenhum status novo** — aditivo e plano acontecem **dentro** de `'vigente'`
  (`0057:89-92`, que já dizia isso por escrito);
- **`contrato_aditivos.tipo` é `text` + `check`, não enum** — molde da decisão 5
  da fase 1 (`periodicidade`, `via`, `parte`): acrescentar valor a um `check` é
  **uma** migration; a um enum, **um par**. E esta lista **vai** crescer
  (`'suspensao'`, `'renovacao'` e `'cessao'` são aditivos reais que não estão
  aqui — dívida 181).

🔴 **Logo: uma migration, uma transação.** E é isso que torna as armadilhas
abaixo fatais em vez de chatas — qualquer uma delas derruba **tudo**.

**As oito armadilhas herdadas, todas medidas em produção**, e onde cada uma é
respondida:

| # | Armadilha | Onde esta spec responde |
|---|---|---|
| 1 | **Tabela nova nasce só com `select`** (dívida 130): sem `grant` explícito, a tela salva e o usuário leva `42501` **sem erro na migration** | §5.8 — e aqui as duas tabelas são **seladas**, então o grant é só de `select`, e os `revoke` são cinto e suspensório |
| 2 | **Toda função nasce com `EXECUTE` para `PUBLIC`** | §5.8 — `revoke` **antes** do `grant`, assinatura completa em cada linha |
| 3 | ⚠️ **Em produção existem DOIS default ACL em `public`**; a asserção mira `defaclrole = 'postgres'` | §5.9, asserção 10 — cópia literal de `0057:1535-1544`. **Não simplificar** |
| 4 | **`add constraint` não aceita `if not exists` no PG 17** | §5.3 — **toda** constraint vai em `do $$ ... if not exists (select 1 from pg_constraint) ...` |
| 5 | 🔴 **`update`/`delete` recortado por RLS dá `affectedRows === 0` e SUCESSO**, nunca `42501` | §10.2 — **toda** asserção de recorte exige **releitura provando que o valor não mudou** |
| 6 | **A doutrina do nulo** (fase 1, §4.7.0) | §6.2 e §7.2 — perna `is null` **primeira**, `22023`, e **negativa própria no teste** (§10.2) |
| 7 | 🔴 **O bloco de auto-verificação NÃO pode estar completo na passada vermelha** | §5.9, o bloco vermelho do fim — `docs/HARNESS.md:165-181` |
| 8 | ⚠️ **`encerrar_contrato` muda de assinatura**: `drop function` + `create` + **reconceder** o grant, e a **contagem sobe para nove** | §5.6 e §5.9, asserção 6 |

**Blocos, em ordem:** A `contrato_aditivos` · B `contrato_cobrancas` · C FKs e
índices · D `registrar_aditivo_de_contrato` · E `gerar_plano_de_cobranca` ·
F `encerrar_contrato` v2 · G RLS · H grants · I auto-verificação.

⚠️ **Arquivo em ASCII puro**, inclusive nos `comment on`. Todo texto acentuado
mora em constante `declare` e sai por `'%'` — `raise exception U&'...'` **não
compila** (`42601`, medido em 04/09; `0057:44-46`).

### 5.1 Bloco A — `contrato_aditivos` (`6.5`)

```sql
create table if not exists public.contrato_aditivos (
  espaco_id        uuid    not null references public.espacos (id) on delete cascade,
  contrato_id      uuid    not null,
  numero           integer not null,

  tipo             text    not null
                     check (tipo in ('reajuste','valor','prazo','escopo')),

  -- SO PARA 'reajuste'. numeric(7,2) e o teto de 1000 -- B12.
  percentual       numeric(7,2)
                     check (percentual is null
                            or (percentual >= -100 and percentual <= 1000)),

  -- O SNAPSHOT DO ANTES E DO DEPOIS, SEMPRE OS DOIS, EM TODO TIPO.
  valor_anterior   numeric(14,2) not null check (valor_anterior >= 0)
                                          check (valor_anterior <> 'NaN'::numeric),
  valor_novo       numeric(14,2) not null check (valor_novo >= 0)
                                          check (valor_novo <> 'NaN'::numeric),
  data_fim_anterior date,
  data_fim_nova     date,

  -- A PARTIR DE QUANDO O ADITIVO VALE. Obrigatoria.
  vigencia         date    not null,
  indice           text,
  observacao       text,

  registrado_por   uuid,
  registrado_em    timestamptz not null default now(),

  primary key (espaco_id, contrato_id, numero),
  constraint contrato_aditivos_numero_positivo check (numero > 0),
  constraint contrato_aditivos_reajuste_tem_percentual
    check ( (tipo = 'reajuste') = (percentual is not null) ),
  constraint contrato_aditivos_escopo_tem_texto
    check ( tipo <> 'escopo' or length(btrim(coalesce(observacao,''))) > 0 )
);
```

🔴 **A PK é `(espaco_id, contrato_id, numero)`, e não um `id uuid`** — molde
literal de `contrato_assinaturas` (`0057:400`). A unicidade do `numero` **por
contrato** sai de graça, sem índice parcial e sem gatilho; colisão concorrente
devolve `23505` e **o app retenta**, exatamente como `contratos.numero`
(`0057:113-115`). ⚠️ **E a consequência para a tela:** a chave de lista do React
é `${contrato_id}-${numero}`, não um `id` — está escrito em §9.2 porque é a
primeira coisa que alguém "conserta" acrescentando uma coluna.

⚠️ **`contrato_cobrancas` NÃO segue este molde e tem `id uuid`** (§5.2). A
assimetria é deliberada e tem um motivo só: **Faturamento vai apontar para a
cobrança** (§4.2), e FK para chave de três colunas com um `numero` no meio é
uma junta que ninguém quer manter. **Nada aponta para um aditivo.**

🔴 **`valor_anterior` e `valor_novo` são `not null` em TODOS os quatro tipos**, e
isso é a decisão que faz a ficha ser legível. Num aditivo de `'prazo'` ou de
`'escopo'` os dois são **iguais** — o valor do contrato no ato, congelado. A
alternativa (nulos quando o tipo não mexe em valor) obrigaria toda leitura a um
`coalesce` e faria a pergunta *"quanto valia o contrato quando o escopo mudou?"*
não ter resposta. **Snapshot é snapshot: ele é do momento, não do campo.**

⚠️ **`data_fim_anterior` e `data_fim_nova` são nulláveis, e o nulo aqui é DADO**:
vigência indeterminada é estado legítimo (`0057:165-167`). Ler *"prazo:
indeterminada → 31/12/2027"* é o caso comum do tipo `'prazo'`.

⚠️ **`percentual` tem a forma `(tipo = 'reajuste') = (percentual is not null)`**,
uma bi-implicação e não duas regras: ela recusa **os dois** defeitos —
reajuste sem percentual e percentual pendurado num aditivo de prazo. Escrita como
`tipo <> 'reajuste' or percentual is not null`, a metade que **importa mais**
(percentual em aditivo que não é reajuste, que a ficha exibiria como "reajuste de
10%") passaria.

⚠️ **Sem `atualizado_em`** — o gatilho `set_atualizado_em` é aplicado por **lista
fixa** (`schema.sql:449`), que não inclui tabela nova. Coluna sem gatilho é
coluna que mente. Mesma escolha da `0051`, `0052`, `0054`, `0055` e `0057`
(dívida 152).

```sql
comment on table public.contrato_aditivos is
  'Aditivos do contrato (6.5): reajuste, valor, prazo e escopo, com o antes e o depois materializados. SELADA -- so a RPC registrar_aditivo_de_contrato escreve. O aditivo de escopo NAO altera contratos.objeto (B11): o escopo vigente e objeto + os aditivos, montado na ficha.';
comment on column public.contrato_aditivos.vigencia is
  'A partir de quando o aditivo vale. O EFEITO NO CONTRATO E APLICADO NO ATO, mesmo com vigencia futura -- nao ha agendador neste sistema. Divida 180.';
```

### 5.2 Bloco B — `contrato_cobrancas` (`6.6`)

```sql
create table if not exists public.contrato_cobrancas (
  id            uuid        primary key default gen_random_uuid(),
  espaco_id     uuid        not null references public.espacos (id) on delete cascade,
  contrato_id   uuid        not null,
  numero        integer     not null,

  -- B2 -- O MES, SEMPRE NO DIA 1. O check e o que a torna comparavel.
  competencia   date        not null check (extract(day from competencia) = 1),
  -- B3 -- o vencimento cai NO MES da competencia.
  vencimento    date        not null,
  -- B1 -- SNAPSHOT de contratos.valor_periodo no ato da geracao.
  valor         numeric(14,2) not null check (valor >= 0)
                                       check (valor <> 'NaN'::numeric),

  -- B6 -- cancelar, nunca apagar.
  cancelada_em  timestamptz,
  cancelada_por uuid,

  --  A FRONTEIRA COM FATURAMENTO (secao 4.2). Nasce SEMPRE NULA, NADA nesta
  -- fase a escreve, e as DUAS instrucoes de cancelamento a leem.
  faturada_em   timestamptz,

  gerada_por    uuid,
  gerada_em     timestamptz not null default now(),

  constraint contrato_cobrancas_numero_positivo check (numero > 0),
  --  O VENCIMENTO NAO SAI DO MES DA COMPETENCIA. `+ 27` e nao
  -- `+ interval '1 month'`: date + integer e IMMUTABLE e cabe num check; e o
  -- teto de 28 de dia_vencimento (0057:160-161) garante que 27 e o maximo.
  constraint contrato_cobrancas_vencimento_no_mes
    check (vencimento >= competencia and vencimento <= competencia + 27),
  -- Cancelamento tem data e autor juntos, ou nenhum dos dois.
  constraint contrato_cobrancas_cancelamento_coerente
    check ( (cancelada_em is null) = (cancelada_por is null) )
);
```

🔴 **`id uuid` aqui, e PK composta nos aditivos** — a assimetria está explicada
em §5.1 e existe por **um** motivo: `faturas.cobranca_id` (setor 10) vai apontar
para cá, via `uq_contrato_cobrancas_espaco_id` (§5.3).

🔴 **`check (extract(day from competencia) = 1)` é o coração de B2**, e ele é a
razão de a guarda 8 de §7.2 comparar com `date_trunc('month', data_inicio)`:
comparar com `data_inicio` cru num contrato que começa dia 10 faria a RPC ou
**pular o mês de início** ou tentar gravar `10/09` e morrer com `23514`.
**Constraint é rede, não porta** — quem barra é a guarda.

⚠️ **`cancelada_por` é `uuid` sem `not null` e com FK `set null`**, e o
`check` de coerência **sobrevive ao `set null`?** 🔴 **Não, e é por isso que a
FK de `cancelada_por` é `set null` e o check é sobre `cancelada_em` × `cancelada_por`
— apagar o usuário zeraria `cancelada_por` e violaria o check com `23514`,
derrubando `auth.admin.deleteUser`.** É a armadilha do Bloco B2 da `0032` por
uma quarta porta. **O conserto é o check ser sobre `cancelada_em` SOZINHA**:

```sql
  -- CORRIGIDO: NAO amarrar cancelada_por ao check. Apagar o usuario que
  -- cancelou zera a coluna (FK set null) e um check que exigisse os dois juntos
  -- derrubaria `auth.admin.deleteUser` com 23514 -- a armadilha do Bloco B2 da
  -- 0032 por uma porta nova. O autor e trilha; o FATO e `cancelada_em`.
  constraint contrato_cobrancas_cancelamento_coerente
    check (cancelada_em is not null or cancelada_por is null)
```

⚠️ **Leia o parágrafo acima como o que ele é: um defeito pego dentro da própria
spec.** A redação `(cancelada_em is null) = (cancelada_por is null)` é a que
sai natural do molde de `contratos_aviso_coerente` (`0057:236-237`) — e naquela
tabela ela é **certa**, porque as quatro colunas de aviso são zeradas **juntas
pela RPC**. Aqui, uma delas é zerada **pelo Postgres**, sem ninguém pedir. **O
mesmo molde, na tabela ao lado, vira um bug de operação.** A forma que fica
permite `cancelada_em` sem autor (o usuário foi apagado) e proíbe autor sem
data (que seria dado incoerente de verdade). **O caso 6 de §10.2 prova isto.**

⚠️ **Mesma leitura para `gerada_por`:** ele é `uuid` **sem check nenhum** — a
trilha de quem gerou é conveniência, e `gerada_em` tem `default now()`.

```sql
comment on table public.contrato_cobrancas is
  'O plano de cobranca do contrato (6.6): o que cobrar, de quem, quando e quanto, por competencia. E PREVISAO, NAO FATURA -- a fatura nasce no setor 10 e aponta para cá por uq_contrato_cobrancas_espaco_id. SELADA: so gerar_plano_de_cobranca e encerrar_contrato escrevem. Divida 174.';
comment on column public.contrato_cobrancas.valor is
  'SNAPSHOT de contratos.valor_periodo no ato da geracao (B1). Um aditivo posterior NAO reescreve esta coluna: o plano so muda quando alguem manda regerar. Divida 171.';
comment on column public.contrato_cobrancas.competencia is
  'O MES a que a cobranca se refere, SEMPRE no dia 1 (B2). O vencimento e outra coluna e cai no mesmo mes (B3).';
comment on column public.contrato_cobrancas.faturada_em is
  'Carimbo do setor 10 quando esta previsao virou fatura emitida. NASCE NULA E NADA NA FASE 2 A ESCREVE -- ela existe para que os dois cancelamentos (encerrar_contrato e regeracao) alcancem SO o que ainda nao virou fatura. Cancelar linha ja faturada nao desfaz nada: ali o caso e NOTA DE CREDITO, e ela e do setor 10. Divida 174.';
```

### 5.3 Bloco C — as FKs e os índices

```sql
do $$
begin
  -- AS DUAS COMPOSTAS para contratos (espaco_id, id), `on delete cascade` --
  -- molde literal de fk_assinatura_contrato (0057:409-414). Sem a composta,
  -- contrato_id seria um uuid solto e a tabela aceitaria linha apontando para
  -- contrato de OUTRO ESPACO.
  if not exists (select 1 from pg_constraint where conname = 'fk_aditivo_contrato') then
    alter table public.contrato_aditivos
      add constraint fk_aditivo_contrato
      foreign key (espaco_id, contrato_id) references public.contratos (espaco_id, id)
      on delete cascade;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'fk_cobranca_contrato') then
    alter table public.contrato_cobrancas
      add constraint fk_cobranca_contrato
      foreign key (espaco_id, contrato_id) references public.contratos (espaco_id, id)
      on delete cascade;
  end if;

  -- AS TRES PARA auth.users, todas `set null` e SEM composta (auth.users nao
  -- tem espaco_id -- 0054:221-224).  `not null` em qualquer uma
  -- QUEBRARIA auth.admin.deleteUser.
  if not exists (select 1 from pg_constraint where conname = 'fk_aditivo_registrado_por') then
    alter table public.contrato_aditivos add constraint fk_aditivo_registrado_por
      foreign key (registrado_por) references auth.users (id) on delete set null;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'fk_cobranca_cancelada_por') then
    alter table public.contrato_cobrancas add constraint fk_cobranca_cancelada_por
      foreign key (cancelada_por) references auth.users (id) on delete set null;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'fk_cobranca_gerada_por') then
    alter table public.contrato_cobrancas add constraint fk_cobranca_gerada_por
      foreign key (gerada_por) references auth.users (id) on delete set null;
  end if;
end $$;
```

🔴 **As três FKs `set null` desta fase NÃO entram em `c_vinculos`**
(`0057:441-443`), e isso não é esquecimento: `c_vinculos` é a lista de colunas
**de `contratos`** que o gatilho de congelamento tolera ver zeradas. As tabelas
novas **não têm gatilho nenhum**, então o `set null` delas passa direto. ⚠️ **O
que exige atenção é o outro lado**: o `check` de coerência do cancelamento
(§5.2) foi reescrito **exatamente** para que esse `set null` não derrube
`deleteUser`. **A dívida 161 continua valendo para `contratos` e não se estende
para cá.**

**Os índices:**

```sql
-- 1. A NUMERACAO DAS COBRANCAS, por contrato. Nos aditivos ela e a PK.
create unique index if not exists uq_contrato_cobrancas_numero
  on public.contrato_cobrancas (espaco_id, contrato_id, numero);

-- 2.  O ALVO DA FK DE FATURAMENTO, e ele NASCE SEM UM UNICO LEITOR
--    (secao 4.2, divida 174). `faturas.cobranca_id` aponta para ca.
create unique index if not exists uq_contrato_cobrancas_espaco_id
  on public.contrato_cobrancas (espaco_id, id);

-- 3. A LEITURA DA FICHA: as cobrancas de UM contrato, na ordem do plano.
create index if not exists idx_contrato_cobrancas_contrato
  on public.contrato_cobrancas (espaco_id, contrato_id, competencia);

-- 4. A LEITURA DE FATURAMENTO (10.2, apuracao do periodo): o que vence no
--    intervalo, ja sem as canceladas. PARCIAL de proposito -- cobranca
--    cancelada nunca entra numa apuracao.
create index if not exists idx_contrato_cobrancas_vencimento
  on public.contrato_cobrancas (espaco_id, vencimento)
  where cancelada_em is null;

-- 5. MANUTENCAO das FKs de auth.users -- mesmo raciocinio de 0057:363-367.
create index if not exists idx_contrato_cobrancas_faturada
  on public.contrato_cobrancas (espaco_id, contrato_id)
  where faturada_em is not null;
```

⚠️ **O índice 5 é a exceção à regra "índice para coluna quase sempre nula é
custo de escrita sem leitor"** (`0057:369-372`): ele é **parcial em
`faturada_em is not null`**, então indexa **só** as linhas que existem, e o
leitor dele é a guarda de regeneração (§7.5), que pergunta *"há alguma faturada
neste contrato?"* a cada geração de plano. **Índice parcial sobre o lado raro é
o inverso do defeito que aquele comentário descreve.**

⚠️ **Não há índice em `contrato_aditivos` além da PK** — a única leitura é *"os
aditivos deste contrato"*, e a PK `(espaco_id, contrato_id, numero)` já a serve
pelo prefixo.

### 5.4 Bloco D — `registrar_aditivo_de_contrato` (`6.5`)

Assinatura, **fixada pela spec anterior** e mantida:

```sql
create or replace function public.registrar_aditivo_de_contrato(
  p_contrato uuid, p_tipo text, p_percentual numeric, p_valor_novo numeric,
  p_data_fim_nova date, p_vigencia date, p_indice text, p_observacao text)
returns integer          --  O NUMERO DO ADITIVO CRIADO
language plpgsql
security definer
set search_path = ''
as $$ ... $$;
```

🔴 **Devolve `integer` — o `numero` do aditivo**, e não `void`: a tela precisa
dizer *"aditivo 3 registrado"* sem um segundo `select`, e o número é **por
contrato**, então não há como a tela calculá-lo sem correr atrás da lista. Molde
de `registrar_assinatura_de_contrato`, que devolve o status resultante
(`0057:808`).

**As guardas, na ordem exata** — as quatro comuns da fase 1 (`0057:578-607`) mais
as próprias. O desenho de cada uma está em §6.2; aqui fica a **forma**:

| # | Guarda | Erro |
|---|---|---|
| 1 | `auth.uid()` nulo | `28000` |
| 2 | a linha do contrato, `for update`; não existe | `P0002` |
| 3 | vínculo **ativo** no espaço da linha | `42501` |
| 4 | `posso_gerir_contrato(v_espaco, v_contrato.setor_id)` | `42501` |
| 5 | **`v_ja_vigorou`** — o contrato tem de estar **em curso** (§6.2) | `42501` |
| 6 | `p_tipo` **nulo ou fora da lista** | `22023` |
| 7 | `p_vigencia` **nula**, anterior a `vigente_desde`, ou posterior a `data_fim` | `22023` |
| 8 | por tipo: `'reajuste'` sem percentual · `'valor'` sem valor · `'prazo'` sem data · `'escopo'` sem observação | `22023` |
| 9 | `'prazo'`: a data nova é **anterior** a `data_inicio` ou a `p_vigencia` | `22023` |

⚠️ **A guarda 6 barra o nulo ANTES da lista** — `null not in (...)` é `NULL`, e
`if NULL then` não entra no ramo (doutrina do nulo, fase 1 §4.7.0). A guarda 8
tem **quatro pernas de nulo**, uma por tipo, e **cada uma tem negativa própria
no teste** (§10.2, caso 3).

**O efeito, e ele tem duas metades que não podem trocar de ordem:**

```
1. o INSERT em contrato_aditivos, com numero := coalesce(max,0)+1 do contrato,
   valor_anterior := v_contrato.valor_periodo (o snapshot ANTES do update),
   data_fim_anterior := v_contrato.data_fim;
2. o UPDATE em contratos -- SO nos tipos que mexem no combinado --, precedido de
   `set_config('contratos.motor','on',true)`.
```

🔴 **O snapshot é lido de `v_contrato`, a linha travada no passo 2 das guardas —
nunca de um segundo `select` depois do `update`.** Um `select` posterior traria
o valor **novo** nas duas colunas, e o aditivo diria *"de 5.000 para 5.000"*
com a cara de estar certo. É o defeito que B1 existe para nomear, um nível
acima.

### 5.5 Bloco E — `gerar_plano_de_cobranca` (`6.6`)

```sql
create or replace function public.gerar_plano_de_cobranca(
  p_contrato uuid, p_primeira_competencia date)
returns integer          --  QUANTAS COBRANCAS FORAM GERADAS
language plpgsql
security definer
set search_path = ''
as $$ ... $$;
```

Guardas 1–4 idênticas. As próprias estão desenhadas em §7.2; a forma:

| # | Guarda | Erro |
|---|---|---|
| 5 | `status not in ('aprovado','vigente')` | `42501` |
| 6 | `periodicidade = 'unica'` (B9) | `22023` |
| 7 | `p_primeira_competencia` **nula** | `22023` |
| 8 | a competência é **anterior** a `date_trunc('month', data_inicio)` (B5) | `22023` |
| 9 | a competência é **posterior** a `data_fim` | `22023` |
| 10 | 🔴 existe cobrança **faturada** neste contrato (§7.5) | `22023` |

**O efeito, nesta ordem:**

```
1. CANCELA as vigentes: update ... set cancelada_em = now(), cancelada_por = uid
   where cancelada_em is null AND faturada_em is null   (B6 + secao 4.2);
2. GERA, em laco, do mes da competencia ate v_fim, com passo da periodicidade;
3. devolve QUANTAS gerou.
```

⚠️ **Ela NÃO liga `contratos.motor`**, porque **não escreve em `contratos`**.
Ligar por simetria com a RPC vizinha seria abrir a porta do congelamento sem
ter porta a abrir — e o gatilho é a única defesa daquela tabela.

### 5.6 Bloco F — `encerrar_contrato` v2, e o preço de trocar a assinatura

🔴 **`create or replace` FALHA com `42P13`** ("cannot change return type of
existing function"). O caminho é **`drop` + `create` + reconceder**, na mesma
transação e nesta ordem:

```sql
-- 1. DERRUBAR. A assinatura vai COMPLETA -- ha uma funcao vizinha com a MESMA
--    lista de tipos (`programar_encerramento(uuid, text, date, text)`,
--    0057:1349-1352), e trocar o nome aqui derruba a funcao errada.
drop function if exists public.encerrar_contrato(uuid, text, date, text);

-- 2. RECRIAR, agora `returns integer`.
create function public.encerrar_contrato(
  p_contrato uuid, p_motivo text, p_data date, p_obrigacoes text)
returns integer
language plpgsql security definer set search_path = ''
as $$ ... $$;

-- 3.  RECONCEDER. O `drop` levou o grant junto. Sem estas duas linhas a
--    assercao 6a do Bloco I DERRUBA A MIGRATION -- e, pior, se a assercao nao
--    existisse, a funcao ficaria com EXECUTE para PUBLIC (default do Postgres).
revoke all on function public.encerrar_contrato(uuid, text, date, text)
  from public, anon, authenticated;
grant execute on function public.encerrar_contrato(uuid, text, date, text)
  to authenticated;
```

🔴 **O corpo é o de `0057:1044-1174`, LITERAL, mais duas coisas** — e "literal"
não é preguiça: aquele corpo tem **sete** guardas auditadas e o `update` que
zera as quatro colunas de aviso, sem o qual o `check`
`contratos_sem_aviso_apos_desfecho` derruba o encerramento com `23514`.
**Copiar e acrescentar; nunca reescrever de memória.**

As duas coisas que se acrescentam, depois do `update` em `contratos`:

```sql
  --  O ALCANCE DEPENDE DO MESMO `v_ja_vigorou` QUE JA DECIDIU O STATUS.
  -- Desfecho 'cancelado' (nunca vigorou): NADA era devido -- cancela TODAS as
  -- nao faturadas, vencidas inclusive. Desfecho 'encerrado': so as FUTURAS, que
  -- as passadas cobriram servico que existiu. Secao 4.1 da spec da fase 2.
  --
  --  UM PREDICADO, QUATRO CONSUMIDORES: o status desta funcao, as guardas 6
  -- e 7 desta funcao, ESTE alcance, e a guarda 5 de
  -- `registrar_aditivo_de_contrato`. Se ele mudar, mudam os quatro.
  --
  --  E `faturada_em is null` NAO E DECORACAO: cancelar a linha de uma
  -- cobranca JA FATURADA nao desfaz a fatura -- ali o caso e NOTA DE CREDITO, e
  -- ela e do setor 10.
  update public.contrato_cobrancas
     set cancelada_em = now(), cancelada_por = v_uid
   where espaco_id   = v_espaco
     and contrato_id = p_contrato
     and cancelada_em is null
     and faturada_em  is null
     and (not v_ja_vigorou or vencimento > p_data);
  get diagnostics v_canceladas = row_count;
  return v_canceladas;
```

⚠️ **`programar_encerramento` NÃO muda.** O aviso é intenção, não desfecho
(`0057:1033-1034`) — e um aviso que cancelasse cobrança seria o defeito que a
fase 1 pagou uma seção inteira para consertar. **Se o plano desta fase tocar
naquela função, ele está errado.**

🔴 **E o lado do cliente muda junto:** `encerrarContrato` em
`services/contratos.ts:352` passa a devolver `number`. TypeScript **não** vai
reclamar de quem ignora o retorno — a mudança é **silenciosa no compilador** e
visível só na tela que deveria dizer *"3 cobranças canceladas"*. §9.4.

### 5.7 Bloco G — RLS

```sql
alter table public.contrato_aditivos  enable row level security;
alter table public.contrato_cobrancas enable row level security;

-- UMA policy por tabela, e as duas sao de SELECT. NENHUMA de escrita, de
-- proposito: so as RPCs escrevem. A CONTAGEM E A PROTECAO REAL -- molde de
-- contrato_assinaturas (0057:1258-1261) e de pedido_parcelas.
drop policy if exists contrato_aditivos_select on public.contrato_aditivos;
create policy contrato_aditivos_select on public.contrato_aditivos
  for select to authenticated
  using (espaco_id in (select public.espacos_meus()));

drop policy if exists contrato_cobrancas_select on public.contrato_cobrancas;
create policy contrato_cobrancas_select on public.contrato_cobrancas
  for select to authenticated
  using (espaco_id in (select public.espacos_meus()));
```

🔴 **As duas tabelas são SELADAS, e isso é mais forte aqui do que em
`contrato_assinaturas`.** Lá, uma linha editável à mão seria uma mentira sobre
quem assinou. Aqui, seria uma mentira sobre **quanto se deve**: um `update
contrato_cobrancas set valor = 0` é a diferença entre o que o sistema cobra e o
que foi combinado, sem trilha nenhuma. **E `faturada_em` editável à mão
inutilizaria a fronteira de §4.2 inteira** — bastaria carimbá-la para tornar uma
cobrança imune ao cancelamento.

⚠️ **Consequência assumida, a mesma da dívida 157:** um funcionário de escopo
`setor` **vê o plano de cobrança de todos os contratos da empresa**, com valores.
O recorte é por espaço, como em `contratos`. Não é regressão: é a mesma linha
sendo aplicada a uma tabela nova, e está em §13 item 5.

### 5.8 Bloco H — grants

```sql
--  REGIME DESDE A 0055 (Bloco 0): TABELA NOVA NASCE SO COM `select`. As
-- duas linhas abaixo sao DECLARACAO, nao redundancia -- divida 130.
grant select on public.contrato_aditivos  to authenticated;
grant select on public.contrato_cobrancas to authenticated;

-- CINTO E SUSPENSORIO nas SELADAS: no-op hoje, e e por isso que ficam. Se
-- alguem reaplicar a 0016 ou o bloco de grants do schema.sql, sao eles a
-- diferenca entre a tabela selada e a repeticao do defeito de pedido_parcelas.
revoke insert, update, delete on public.contrato_aditivos  from authenticated;
revoke insert, update, delete on public.contrato_cobrancas from authenticated;
revoke all on public.contrato_aditivos  from anon;
revoke all on public.contrato_cobrancas from anon;

-- AS FUNCOES. `revoke` ANTES do `grant`, assinatura COMPLETA em cada linha.
revoke all on function public.registrar_aditivo_de_contrato(uuid, text, numeric, numeric, date, date, text, text) from public, anon, authenticated;
revoke all on function public.gerar_plano_de_cobranca(uuid, date)                 from public, anon, authenticated;
revoke all on function public.encerrar_contrato(uuid, text, date, text)           from public, anon, authenticated;
grant execute on function public.registrar_aditivo_de_contrato(uuid, text, numeric, numeric, date, date, text, text) to authenticated;
grant execute on function public.gerar_plano_de_cobranca(uuid, date)              to authenticated;
grant execute on function public.encerrar_contrato(uuid, text, date, text)        to authenticated;
```

🔴 **Sem estas linhas a migration ABORTA**: toda função nasce com `EXECUTE` para
`PUBLIC`, e não há `alter default privileges` neste repo que desligue isso — foi
o que aconteceu com a `0055` em produção em 04/09 (`0057:1335-1338`).

⚠️ **A terceira linha de cada bloco é a de `encerrar_contrato`, e ela existe
porque a função foi DERRUBADA em §5.6.** Ela não é "reconceder o que já
estava": o `drop` levou o `grant` de 06/09 junto, e sem estas duas linhas a
função **volta ao default do Postgres**, aberta ao `PUBLIC`. **É a linha mais
fácil de esquecer desta migration**, porque as outras cinco funções da fase 1
continuam intactas e ninguém pensa nelas.

⚠️ **A assinatura de `registrar_aditivo_de_contrato` tem OITO tipos** e é a
maior do repo. Uma lista errada não falha: ela **cria uma sobrecarga** e deixa a
função original aberta. A asserção 6a pega; a leitura humana, não.

### 5.9 Bloco I — auto-verificação

Molde de `0057:1373-1557`. Aplicar migration **não é prova** de que ela fez
efeito — a `0018` respondeu `COMMIT ok` e não mudou nada (`CLAUDE.md`).

**São ONZE asserções:**

1. as **duas** tabelas novas existem e têm `relrowsecurity` ligado;
2. `contrato_aditivos` tem **exatamente 1** policy, e ela é de `select`;
3. `contrato_cobrancas` tem **exatamente 1** policy, e ela é de `select`;
4. `contratos` continua com **exatamente 4** policies — 🔴 **âncora de que esta
   migration não mexeu na fase 1**. Sem ela, um `drop policy` acidental (a
   forma `drop policy if exists ... ; create policy` está a duas linhas de
   distância no Bloco G) passa despercebido;
5. o enum `status_contrato` continua com **seis** valores — a mesma âncora, do
   outro lado: **esta fase não acrescenta status**, e a asserção é o que prova
   que ninguém o fez "de carona";
6. 🔴 **as NOVE funções da fase existem** — as sete da `0057` **mais**
   `registrar_aditivo_de_contrato` e `gerar_plano_de_cobranca`:

   ```sql
   select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in ('contrato_congelado', 'posso_gerir_contrato',
                        'criar_contrato_do_pedido', 'analisar_contrato',
                        'registrar_assinatura_de_contrato',
                        'programar_encerramento', 'encerrar_contrato',
                        'registrar_aditivo_de_contrato', 'gerar_plano_de_cobranca');
   -- <> 9  -> raise
   ```

   🔴 **A conta é `7 + 2`, e ela tem de estar certa.** Um `count(*) = 8` sobre
   nove funções **aborta a própria migration** — é **exatamente** o que a `0055`
   fez em produção em 04/09. E há um segundo modo de errar, próprio desta fase:
   se o `drop` de §5.6 rodar e o `create` falhar, a conta dá **oito** e a
   mensagem tem de dizer o número achado, para o operador saber **qual** faltou.
   ⚠️ **Esta asserção é uma LINHA NOVA, não uma edição da asserção 6 da
   `0057`** — aquela migration está aplicada e é imutável;
7. **os privilégios das funções, com os dois grupos opostos:** as **oito**
   chamáveis (as seis da fase 1 mais as duas novas) têm `EXECUTE` para
   `authenticated` e **zero** linhas para `PUBLIC`/`anon`; `contrato_congelado`
   **continua sem `EXECUTE` para ninguém**. 🔴 **É esta asserção que pega o
   `grant` esquecido de `encerrar_contrato` depois do `drop`** — o defeito mais
   provável desta migration;
8. **os privilégios das tabelas, com as duas pernas:**
   - **âncora positiva** — `authenticated` **tem** `select` nas duas tabelas
     novas **e continua tendo** `insert` em `contratos.titulo` e `update` em
     `contratos.valor_periodo` (a fase 1 intacta);
   - **perna negativa** — `authenticated` **não** tem `insert`/`update`/`delete`
     em nenhuma das duas (são **seladas**), e `anon` **não** tem `select` em
     nenhuma das duas;
9. 🔴 **as duas constraints que são a fronteira e a régua existem, pelo nome**:
   `contrato_cobrancas_vencimento_no_mes` e o `check` de dia 1 da `competencia`,
   lidos em `pg_constraint`. ⚠️ **Sem esta asserção, um `create table if not
   exists` sobre uma tabela pré-existente de dev — que é o modo normal de
   reaplicar este arquivo — deixa a tabela ANTIGA de pé e a migration passa
   verde sobre um schema errado.** É a única asserção desta lista que não tem
   irmã na `0057`, e ela existe porque as duas tabelas desta fase nascem num
   arquivo que **vai** ser reaplicado em dev dezenas de vezes;
10. **o default privileges continua como a `0055` deixou**, lido em
    `pg_default_acl` e ⚠️ **mirando `defaclrole = 'postgres'`** — cópia literal
    de `0057:1535-1544`. 🔴 **Sem o filtro por papel, a asserção passa no PGlite
    e ABORTA em produção**, onde existem **dois** default ACL de tabela em
    `public`. **Não "simplifique" este filtro**;
11. **a asserção que só esta fase tem:** `pg_get_function_result` de
    `encerrar_contrato` é **`integer`**, e não `void`.

    ```sql
    select pg_catalog.pg_get_function_result(p.oid) into v_ret
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = 'encerrar_contrato';
    if v_ret <> 'integer' then raise exception '...'; end if;
    ```

    🔴 **É a única prova de que o `drop` + `create` de §5.6 aconteceu.** Um
    arquivo reaplicado sobre um banco onde o `drop` falhou silenciosamente
    (ou onde alguém "consertou" trocando por `create or replace`, que devolve
    `42P13` e pode ter sido comentado fora) deixa a função **antiga** de pé, com
    a assinatura antiga — e **todo o resto desta migration passa verde**,
    enquanto a tela chama uma função que não cancela cobrança nenhuma.

> ### 🔴 A regra da passada vermelha, e ela vale para ESTE bloco
>
> `docs/HARNESS.md:165-181`. **Migration roda como UMA transação**: uma asserção
> que falha dá `raise exception` → **rollback de tudo**. Nenhuma tabela é criada,
> o helper que monta o banco de teste estoura, e **todos** os casos ficam
> vermelhos pelo mesmo motivo — apagando exatamente o sinal que a passada
> vermelha existe para colher.
>
> **Na passada incompleta, o Bloco I afere SÓ o que existe naquele momento** —
> ele é completado no passe seguinte, junto com as guardas. *"O bloco vai
> reclamar nesta passada"* **não** é instrução aceitável: reclamar, para ele, é
> derrubar a migration inteira. ⚠️ **Este defeito já apareceu duas vezes, em
> fases diferentes (04 e 05/09)** — na segunda, o plano nasceu com ele e só a
> auditoria externa pegou.

### 5.10 O rollback — `supabase/migrations/rollback/0058_down.sql`

Molde de `0057_down.sql`. **Ele não é uma migration**, e a ordem importa:

```
1. drop table public.contrato_cobrancas;    -- FK para contratos
2. drop table public.contrato_aditivos;     -- idem
3. drop function public.registrar_aditivo_de_contrato(...);
4. drop function public.gerar_plano_de_cobranca(uuid, date);
5.  RESTAURAR `encerrar_contrato` NA VERSAO `void` da 0057 -- drop + create
   com o corpo LITERAL de 0057:1038-1174 -- e RECONCEDER o grant.
```

🔴 **O passo 5 é o que torna este arquivo diferente de todos os rollbacks
anteriores deste repo:** os outros só derrubam o que a fase criou. Este tem de
**recolocar de pé** uma função da fase anterior — e um rollback que esquecesse
o passo 5 deixaria `encerrar_contrato` **apontando para uma tabela que acabou de
ser derrubada**, com a tela morrendo em `42P01` no primeiro encerramento.

⚠️ **E o `0057_down.sql` fica DESATUALIZADO no instante em que esta fase
aplicar**: ele derruba `contratos` sem saber das duas tabelas novas, e o `drop
table` bate na FK. **Ou a `0058` atualiza aquele arquivo, ou ele passa a mentir**
— a escolha desta spec é **atualizar o `0057_down.sql`** acrescentando os dois
`drop table` no topo, com um comentário dizendo por quê. É a **única** alteração
que esta fase faz num arquivo da fase anterior, e ela **não toca em nada
aplicado em produção** (rollback não é migration).

---

## 6. `6.5` Aditivos — o microprocesso

### 6.1 O que o microprocesso pede, e o que é um aditivo aqui

*"Reajuste e aditivos"* é, no mapa, **registrar que o combinado mudou depois de
valer**. Quatro coisas mudam na vida real de um contrato:

| Tipo | O que muda | O que a RPC exige | O que ela escreve em `contratos` |
|---|---|---|---|
| `'reajuste'` | o valor, **por percentual** | `p_percentual` | `valor_periodo` |
| `'valor'` | o valor, **por número** | `p_valor_novo` | `valor_periodo` |
| `'prazo'` | a vigência | `p_data_fim_nova` | `data_fim` |
| `'escopo'` | o que está contratado | `p_observacao` | 🔴 **nada** (B11) |

🔴 **`'reajuste'` e `'valor'` são dois tipos e não um, e a diferença é a
pergunta que a ficha responde depois.** *"O contrato subiu 8,4% pelo IPCA"* e
*"o contrato passou a R$ 5.420 porque renegociamos"* são fatos diferentes, e um
tipo só obrigaria a ficha a adivinhar qual foi pelo `percentual` ser nulo — que
é derivar um fato de uma ausência.

### 6.2 As guardas, uma a uma

**Guardas 1 a 4:** literalmente as de `0057:578-607`. Nada a decidir.

🔴 **Guarda 5 — e ela é o item de §13 que mais precisa da leitura do dono.**

B10 diz *"aditivo só em contrato `'vigente'`"*. Esta spec escreve:

```sql
v_ja_vigorou := (v_contrato.status = 'vigente'::public.status_contrato
                 and v_contrato.vigente_desde <= current_date);
if not v_ja_vigorou then
  raise exception '%', c_nao_em_curso using errcode = '42501';
end if;
```

**Por quê a perna a mais.** O fundamento **escrito** de B10 é: *"antes disso,
mudar valor é editar o rascunho, e o valor anterior seria um valor que nunca
cobrou nada"*. Um contrato `'vigente'` com `vigente_desde` **amanhã** satisfaz
`status = 'vigente'` e **também** nunca cobrou nada — o fundamento de B10 se
aplica a ele por inteiro. Ler B10 pela letra e não pelo fundamento deixaria
entrar exatamente o caso que ela existe para barrar.

⚠️ **O custo, e ele é real:** um contrato assinado hoje para começar dia 1, com
o valor errado, **não tem conserto nenhum** — o cliente não alcança a linha (o
`USING` da policy exige `'rascunho'`, `0057:1220-1226`), e agora o aditivo
também o recusa. A saída é **cancelar e redigir outro** (dívida 162, que esta
fase reduz mas não elimina). **Dívida 182**, e §13 item 1 com o custo de
reverter: **uma linha**, hoje.

**Guarda 6 — o tipo.** Perna de nulo **primeiro**:

```sql
if p_tipo is null or p_tipo not in ('reajuste','valor','prazo','escopo') then
  raise exception '%', c_tipo_invalido using errcode = '22023';
end if;
```

**Guarda 7 — a vigência.** Três pernas, e a de nulo abre:

- `p_vigencia is null` → `22023`. **Não há default.** Um aditivo sem data a
  partir da qual vale é um aditivo que ninguém sabe aplicar;
- `p_vigencia < v_contrato.vigente_desde` → `22023`. **O aditivo não retroage
  para antes do início real do contrato** — alterar o que valia antes de o
  compromisso existir não é aditivo, é reescrever história;
- `v_contrato.data_fim is not null and p_vigencia > v_contrato.data_fim` →
  `22023`. Aditivo que começa a valer depois do fim não altera nada.

⚠️ **`p_vigencia` NO FUTURO É PERMITIDA, e o efeito é aplicado HOJE.** É a
dívida 180, e é a maior mentira honesta desta fase: *"reajuste a partir de
01/01"* registrado em dezembro **muda `valor_periodo` em dezembro**. **Não há
agendador neste sistema** (dívidas 145/146/167), e materializar a espera exigiria
um estado que ninguém reconcilia — a armadilha de `metas.status`. **O que
compensa é o plano:** as cobranças **já geradas** guardam o valor antigo (B13), e
quem regenerar escolhe a partir de qual competência. A tela diz isso em uma
linha (§9.2).

**Guarda 8 — o argumento exigido por cada tipo.** Quatro pernas, cada uma com
negativa própria no teste:

| Tipo | Perna | Erro |
|---|---|---|
| `'reajuste'` | `p_percentual is null` | `22023` |
| `'valor'` | `p_valor_novo is null` | `22023` |
| `'prazo'` | `p_data_fim_nova is null` | `22023` |
| `'escopo'` | `coalesce(btrim(p_observacao),'') = ''` (B11) | `22023` |

⚠️ **A perna do escopo é `btrim`, não `is null`** — a tela devolve string vazia
quando o usuário apaga o campo, e dois espaços passam por qualquer teste de
nulidade (doutrina do nulo, regra 3).

⚠️ **`p_percentual` fora de `[-100, 1000]` NÃO tem guarda própria e cai no
`check` da coluna com `23514`** — e isso é deliberado, ao contrário de tudo o
mais nesta seção. O motivo: o `check` de B12 é **o mesmo número** que a guarda
teria, e duplicá-lo criaria duas fontes para o mesmo teto (dívida 103). **A tela
tem `min`/`max` no campo**, que é a porta; a constraint é a rede. 🔴 **O que
NÃO se pode aceitar é o `22003`** — o estouro do tipo antes de a regra falar —,
e é para isso que a precisão é `numeric(7,2)` e não `(5,2)` (B12, dívida 177).

**Guarda 9 — a coerência do prazo**, só no tipo `'prazo'`:
`p_data_fim_nova < v_contrato.data_inicio` ou `< p_vigencia` → `22023`. Um
contrato que acaba antes de começar viola `contratos_periodo_coerente`
(`0057:220-221`) e morreria com `23514`; um que acaba antes do aditivo valer é
incoerente consigo mesmo.

⚠️ **`p_data_fim_nova` nula para tornar a vigência INDETERMINADA não existe nesta
fase** (a guarda 8 a recusa). É caso legítimo do mundo — *"o contrato passa a
valer por prazo indeterminado"* — e fica **dívida 183**, porque a alternativa
seria sobrecarregar o nulo com um segundo significado, que é exatamente o que a
dívida 168 registra como custo em `programar_encerramento`. **Uma sobrecarga de
nulo por fase é o teto.**

### 6.3 O escopo vigente, e por que `contratos.objeto` não é tocado (B11)

🔴 **O aditivo de escopo escreve APENAS em `contrato_aditivos.observacao`.**
`contratos.objeto` continua com o texto **original**, para sempre. As duas
alternativas estão descartadas por escrito:

- **substituir** destruiria o objeto legal — nada versiona aquela coluna, e o
  texto que estava no documento assinado sumiria sem cópia;
- **concatenar** faria um blocão em que ninguém separa mais o que veio de qual
  documento, e a primeira pergunta de auditoria (*"o que dizia o contrato
  original?"*) ficaria sem resposta.

**Consequência, e ela é dívida 178:** *"o escopo vigente"* **não é uma coluna**.
Ele é `objeto` **mais** os aditivos de escopo, em ordem de `vigencia`, montado
**na ficha** (§9.2). 🔴 **Quem consultar `contratos.objeto` em SQL — um relatório,
uma exportação, Faturamento — lê o texto ORIGINAL e não sabe disso.** O
`comment on column` da `0057:132-135` **não** diz isso hoje, e esta fase **não
pode alterá-lo** (a `0057` é imutável). **A dívida 178 é o único lugar onde isso
fica escrito**, e é por isso que ela é `🔴`.

### 6.4 O reajuste — a conta, e onde ela mora (B14)

```
v_valor_novo := round(v_contrato.valor_periodo * (1 + p_percentual / 100.0), 2);
```

🔴 **A conta mora no SERVIDOR e em lugar nenhum mais.** Não há prévia na tela, e
isso é B14: uma segunda implementação da mesma regra em TypeScript é a dívida
103 pela quarta vez, e a divergência entre as duas apareceria como *"o sistema
mostrou 5.420 e gravou 5.421"* — o problema do centavo, que este repo já
resolveu uma vez decidindo somar em centavos inteiros (`CLAUDE.md`).

⚠️ **`round(..., 2)` e não truncamento**, e `numeric` e não float: a coluna é
`numeric(14,2)` e o Postgres arredondaria de qualquer forma no `insert` — mas
**calcular com o arredondamento explícito** é o que faz `valor_novo` (no
aditivo) e `valor_periodo` (no contrato) serem **o mesmo número**, e não dois
números que coincidem por sorte.

⚠️ **`/ 100.0` e não `/ 100`:** `p_percentual` é `numeric`, então a divisão já é
exata — a forma com decimal está aqui para o próximo leitor não "otimizar" para
`integer`.

**Percentual negativo é permitido** (B12, `>= -100`): redução de escopo com
redução de preço é aditivo comum. `-100` zera o valor, e o `check
(valor_periodo >= 0)` da `0057:150` aceita zero.

### 6.5 O que o aditivo NÃO faz (B13)

🔴 **O aditivo não regenera o plano.** Reajustar muda `contratos.valor_periodo`;
as cobranças **já geradas** guardam o valor antigo, porque `valor` é snapshot
(B1).

**E isso é certo para as vencidas e errado para as futuras** — a cobrança de
agosto tem de continuar valendo o que valia em agosto; a de fevereiro deveria
valer o valor novo. **Quem resolve é a pessoa**, avisada pela tela: *"há N
cobranças futuras com o valor anterior — gerar plano de novo a partir de
MM/AAAA"* (§9.2). **Dívida 171.**

⚠️ **A alternativa — regenerar automaticamente a partir da `vigencia` do
aditivo — foi descartada e o motivo é operacional, não técnico:** ela faria um
único clique cancelar e recriar até 120 linhas **sem confirmação**, e um aditivo
digitado errado (percentual com vírgula no lugar do ponto) reescreveria o plano
inteiro antes de alguém ver o número. **Regeneração é ato próprio, com prévia**
(B16, §9.3).

---

## 7. `6.6` Plano de cobrança — a régua

### 7.1 O que é uma cobrança aqui, e o que ela não é

**Uma linha de `contrato_cobrancas` é uma PREVISÃO:** *"em setembro se cobra
R$ 5.000, com vencimento em 10/09"*. Ela **não** é fatura (setor 10), **não** é
nota fiscal (`11.4`) e **não** é conta a receber (`transacoes`, B15).

**As três colunas que a definem**, e as três são decisões herdadas:

| Coluna | O que é | Decisão |
|---|---|---|
| `competencia` | **o mês** a que a cobrança se refere, sempre no dia 1 | B2 |
| `vencimento` | **o dia** em que se paga, no mesmo mês | B3 |
| `valor` | o snapshot de `valor_periodo` no ato da geração | B1 |

🔴 **Competência e vencimento são duas colunas porque são duas perguntas.** A
NFS-e do `11.4` descreve *"setembro"*; o boleto vence *"em 10/09"*. Uma coluna
só obrigaria toda leitura a derivar a outra — e a derivação erra no caso comum
(*"mensalidade de setembro vencendo em 10/10"*, que este desenho **não**
suporta, por B3 e pela dívida 184).

### 7.2 As guardas de `gerar_plano_de_cobranca`

**Guardas 1 a 4:** as comuns.

**Guarda 5 — o estado.** `status not in ('aprovado','vigente')` → `42501`.

🔴 **`'aprovado'` ENTRA, e é a rejeição explícita da saída (b) de 05/09.**
Planejar antes de assinar **é justamente quando se planeja**: o contrato está
aprovado, o cliente vai assinar semana que vem, e a pessoa quer ver as doze
mensalidades antes de mandar o documento. Bloquear isso mataria o caso de uso
para resolver um problema que a decisão de §4.1 já resolve por outro lado.

⚠️ **`'rascunho'` e `'em_analise'` ficam de fora**, e a razão é a mesma de
`registrar_assinatura_de_contrato` (`0057:856-862`): antes da aprovação o
combinado ainda muda, e um plano gerado sobre um valor que vai mudar é um plano
que alguém vai ter de regerar sem saber por quê.

**Guarda 6 — a periodicidade** (B9):

```sql
if v_contrato.periodicidade = 'unica' then
  raise exception '%', c_sem_recorrencia using errcode = '22023';
end if;
```

🔴 **É a primeira defesa contra a dupla contagem (dívida 173)**, e ela funciona
porque **todo contrato vindo de pedido nasce `'unica'`** (`0057:671`). O
caminho do defeito é: pedido aprovado → parcelas já viraram contas a receber
(`0054`) → alguém troca a periodicidade do contrato para `'mensal'` à mão →
gera plano → **o mesmo dinheiro está previsto duas vezes**.

⚠️ **O banco NÃO bloqueia esse caminho, por escolha**, porque existe o caso
legítimo: implantação (parcela única, já lançada) **mais** manutenção mensal (o
plano). **As defesas são três**: esta guarda, o aviso na tela **com os números
lidos de `pedido_parcelas`**, e — 🔴 **a parte que a dívida 173 exige e que é
fácil esquecer** — **o aviso tem de repetir NO MOMENTO DE GERAR O PLANO**, não
só quando alguém troca o campo de periodicidade. §9.2.

**Guarda 7 — a competência nula** → `22023`. Doutrina do nulo: sem ela,
`date_trunc('month', null)` é `null`, o laço não roda, a RPC devolve **zero** e
a tela diz *"plano gerado"* sobre nada.

**Guarda 8 — a competência anterior ao contrato** (B5):

```sql
v_comp := pg_catalog.date_trunc('month', p_primeira_competencia)::date;
if v_comp < pg_catalog.date_trunc('month', v_contrato.data_inicio)::date then
  raise exception '%', c_antes_do_inicio using errcode = '22023';
end if;
```

🔴 **A comparação é com `date_trunc('month', data_inicio)`, NUNCA com
`data_inicio`.** Num contrato que começa dia **10**, `data_inicio` é `10/09`, e
o dia 1 de setembro é **menor** que ele: comparar com a data crua recusaria a
competência de setembro e **faria o mês de início sumir do plano**. E a saída
"então mande `10/09` como competência" morre no `check` de B2 com `23514`.

⚠️ **E a normalização (`date_trunc` sobre o parâmetro) é deliberada:** o
parâmetro é **um mês**, e aceitar qualquer dia dentro dele é honesto. A
alternativa — recusar com `22023` todo dia que não seja 1 — transformaria um
detalhe de digitação num erro na cara do usuário, para nenhum ganho.

**Guarda 9 — a competência depois do fim.** `data_fim is not null and v_comp >
date_trunc('month', data_fim)` → `22023`. Sem ela o laço não roda e a RPC
devolve zero, dizendo "gerado" sobre nada — o mesmo defeito da guarda 7 por
outra porta.

🔴 **Guarda 10 — a fronteira com Faturamento**, e ela é nova em relação a tudo
o que a spec anterior tinha:

```sql
if exists (select 1 from public.contrato_cobrancas c
            where c.espaco_id = v_espaco and c.contrato_id = p_contrato
              and c.faturada_em is not null) then
  raise exception '%', c_ja_faturado using errcode = '22023';
end if;
```

**Por quê recusar o contrato inteiro, e não só as linhas faturadas.** Uma
regeneração que preservasse as faturadas e cancelasse o resto produziria um
plano com **duas linhas para a mesma competência** — a faturada antiga e a nova
—, e nada no banco diria qual vale. **Somar as duas é dupla cobrança; ignorar
uma é escolher em silêncio.** Recusar é a resposta honesta enquanto Faturamento
não existir: a mensagem manda a pessoa falar com quem cuida do faturamento, e a
dívida 185 registra que **a saída definitiva é da fase 10** (regerar só o que
não foi emitido, com nota de crédito para o que foi).

⚠️ **Hoje esta guarda é INERTE** — nada escreve `faturada_em`. Ela é escrita
agora porque escrevê-la depois exigiria mexer numa RPC em produção, e porque o
teste dela (§10.2, caso 5) é o que impede que ela seja "simplificada" fora antes
de ter um escritor.

### 7.3 O laço, e o `else raise` que não é cerimônia

```sql
v_passo := case v_contrato.periodicidade
             when 'mensal'     then 1
             when 'trimestral' then 3
             when 'semestral'  then 6
             when 'anual'      then 12
             --  SEM ESTA LINHA, UM VALOR NOVO NO CHECK DA 0057 VIRA NULL
             -- SILENCIOSO, `v_c + null` e null, e o laço nao termina.
             else raise_periodicidade_desconhecida()
           end;
```

🔴 **`else raise` (na prática, um `case` que cai num `raise exception` antes do
laço).** `periodicidade` é `text` + `check` (`0057:153-154`), e o `check` **vai**
crescer — acrescentar `'quinzenal'` a ele é **uma** migration, que é exatamente a
razão de não ser enum. Um `case` sem `else` devolve `NULL`, `v_c + null` é
`null`, e a condição de parada `v_c <= v_fim` com `null` é `NULL`: **o laço não
termina e a transação fica presa**. É a única forma de esta migration derrubar
produção **por travamento** em vez de por erro.

**O horizonte** (B4):

```sql
if v_contrato.data_fim is not null then
  v_fim := pg_catalog.date_trunc('month', v_contrato.data_fim)::date;
else
  --  DOZE, E NAO TREZE: a primeira competencia JA E a primeira das doze.
  v_fim := (v_comp + interval '11 months')::date;
end if;
```

🔴 **`+ 11 meses` com parada `<=`, e não `+ 12` com `<`.** A ambiguidade produz
uma **13ª mensalidade** que o cliente descobre antes do sistema. O teste
(§10.2, caso 4) conta **exatamente doze** e checa a **última competência**, não
só a quantidade — contar doze não prova que elas são os doze meses certos.

**O teto** (B8):

```sql
while v_c <= v_fim and v_geradas < 120 loop ... end loop;
```

⚠️ **Cento e vinte é dez anos de mensal**, e a RPC **para em silêncio** ao
atingi-lo — devolvendo o número gerado, que é como a tela sabe. **Não é erro**:
um contrato de 15 anos exige gerar duas vezes, e a segunda geração continua a
numeração (B7). **Dívida 170.**

### 7.4 O que cada linha carrega

```sql
insert into public.contrato_cobrancas
  (espaco_id, contrato_id, numero, competencia, vencimento, valor, gerada_por)
values (v_espaco, p_contrato, v_numero, v_c,
        v_c + (v_contrato.dia_vencimento - 1),          -- B3
        v_contrato.valor_periodo,                        -- B1, snapshot
        v_uid);
```

⚠️ **`v_c + (dia_vencimento - 1)` é `date + integer`**, que devolve `date` e é
`immutable` — a mesma aritmética do `check` de §5.2, de propósito: **a constraint
e a RPC calculam o vencimento pela mesma expressão**, então uma nunca recusa o
que a outra produz.

**O `numero`** (B7): `v_numero := coalesce(max(numero), 0) + 1` sobre **todas**
as linhas do contrato — **inclusive as canceladas**. É o que faz o histórico ser
legível: *"a cobrança 7 foi cancelada e a 13 a substituiu"*. Um `numero` que
reaproveitasse os das canceladas faria duas linhas diferentes terem o mesmo
número em momentos diferentes, e a referência de Faturamento (*"fatura da
cobrança 7"*) deixaria de ser única no tempo.

### 7.5 Regerar — cancelar e recriar, nunca apagar (B6)

```sql
update public.contrato_cobrancas
   set cancelada_em = now(), cancelada_por = v_uid
 where espaco_id = v_espaco and contrato_id = p_contrato
   and cancelada_em is null
   and faturada_em  is null;     --  a fronteira, secao 4.2
```

🔴 **Cancela TUDO o que está vivo, e não só o que vai ser substituído.** A
alternativa — cancelar só a partir da nova primeira competência — deixaria
cobranças **anteriores** vivas ao lado de um plano novo, e a pergunta *"qual é o
plano deste contrato?"* passaria a ter duas respostas. **Gerar plano é declarar
o plano inteiro**, e é assim que a prévia da tela pode dizer um número (B16).

⚠️ **Isto torna a regeneração parcial impossível nesta fase**, e é o outro lado
da dívida 171: quem reajustou em janeiro e quer manter o histórico até dezembro
**regera tudo** e vê as competências passadas com o valor **novo**. 🔴 **É o
defeito mais provável de operação desta fase**, e a defesa é a tela: a prévia diz
*"N cobranças serão canceladas e substituídas, incluindo M já vencidas"*, com o
M **em destaque** (§9.3). **Dívida 186.**

**A guarda 10 (§7.2) é o que impede o caso irreparável** — regerar por cima de
algo já faturado.

---

## 8. O encerramento estendido, e a fronteira

### 8.1 O alcance, e o predicado que decide quatro coisas

Repetido aqui porque é o **coração** desta fase (§4.1):

| Desfecho | `v_ja_vigorou` | O que é cancelado |
|---|---|---|
| `'cancelado'` (nunca vigorou) | `false` | 🔴 **todas** as não faturadas — **vencidas inclusive** |
| `'encerrado'` (vigorou) | `true` | só as de `vencimento > p_data` |

**O fundamento** é a norma de reconhecimento de receita (§4.1): contrato que
nunca vigorou **não prestou serviço nenhum**, logo **nada é devido**, vencido ou
não. Contrato que vigorou cobriu serviço que existiu até a data do desfecho.

⚠️ **`p_data` e não `current_date` na comparação do ramo `'encerrado'`.** O
encerramento pode ser **datado no passado** (a guarda 7 da `0057:1139-1141` só
proíbe o futuro): um contrato encerrado em `hoje - 5` cancela as cobranças que
vencem **depois de `hoje - 5`**, e não as que vencem depois de hoje. Usar
`current_date` deixaria vivas até cinco dias de cobranças de um compromisso já
acabado.

### 8.2 O retorno, e por que ele não é prévia (B16)

A RPC devolve **quantas cancelou**, e a tela mostra isso **depois**. 🔴 **Não
existe RPC de prévia**, porque a prévia teria de ser a própria RPC de efeito —
"me diga quantas seriam" e "cancele" seriam a mesma chamada. A prévia é
**aritmética na tela**, sobre a lista já carregada (`cobrancasAtingidasPor`,
§9.3).

⚠️ **Os dois números podem divergir** — se alguém gerar plano noutra aba entre a
prévia e o clique. **O número que vale é o do retorno**, e a tela o mostra na
confirmação de sucesso: *"contrato encerrado — 7 cobranças canceladas"*.
**Dívida 176.**

### 8.3 O que esta fase NÃO faz com dinheiro (B15)

🔴 **Nada aqui escreve em `transacoes`.** Transformar cobrança prevista em conta
a receber é `10.4`. Se esta fase lançasse, **duplicaria a receita** de todo
contrato vindo de pedido — cujas parcelas **já** viraram contas a receber na
aprovação (`0054`).

**Consequência assumida:** o DRE e o painel **não veem** o plano de cobrança.
Um contrato de R$ 60.000/ano previstos não aparece em lugar nenhum do
financeiro até Faturamento existir. **É desenho, não lacuna** — e está em §13
item 4.

---

## 9. UI

### 9.1 Zero abas, zero asserções de contagem

🔴 **Esta fase não cria aba, não mexe em nav e NÃO ATUALIZA UMA ÚNICA ASSERÇÃO
DE CONTAGEM.** As 22 asserções em 9 arquivos, o limite de laço e as duas
asserções de posição foram pagas **uma vez**, na fase 1 (§9.1 daquela spec, que
já dizia *"a aba é a MESMA nas duas fases"*).

⚠️ **Se o plano desta fase listar atualização de contagem de nav, ele está
errado** — e isso vale também para os contadores de checkbox de verbo
(`criar-cargo-uma-etapa.spec.ts:173`, `visual/hierarquia.spec.ts:122`) e para
`VERBOS_DO_ADMIN_HOJE` (`migration-0050.spec.ts:78`): **não há verbo novo**.

### 9.2 A seção 5 da ficha — plano de cobrança e aditivos

**Uma seção nova em `FichaDoContrato.tsx`**, depois de `SecaoDesfecho`
(`FichaDoContrato.tsx:138`), com `data-testid="contrato-secao-plano"`. **As
quatro seções existentes não são renumeradas nem reordenadas.**

🔴 **E a primeira alteração desta fase na fase 1 é uma REMOÇÃO:**
`FichaDoContrato.tsx:406` diz hoje *"o plano de cobrança ainda não existe nesta
versão"*. **Aquela frase sai**, e sair é obrigatório: ela é o corte de 05/09
dito na tela, e mantê-la depois de a seção 5 existir seria a tela mentindo sobre
o próprio produto. ⚠️ **O smoke de §10.4 tem uma asserção para o texto ter
sumido** — sem ela, a frase sobrevive a um merge e ninguém percebe.

**A seção tem dois blocos, nesta ordem:**

**Bloco A — Plano de cobrança (`6.6`).**

| Estado | O que mostra |
|---|---|
| `periodicidade = 'unica'` | 🔴 **nada de plano**: uma linha dizendo *"cobrança única de R$ X — contrato sem plano recorrente"*, **e nenhum botão**. É a guarda 6 (B9) dita na tela, para o botão nunca prometer o que a RPC recusa |
| sem cobranças, contrato `aprovado`/`vigente` | vazio + botão **"Gerar plano de cobrança"** |
| com cobranças | a tabela, o **total previsto**, e o botão **"Gerar plano de novo"** |
| `rascunho`/`em_analise` | vazio, **sem botão** (guarda 5) |
| `encerrado`/`cancelado` | a tabela em `readOnly`, com as canceladas marcadas — **sem botão** |

**A tabela:** competência (*"set/2026"*), vencimento (`DD/MM/AAAA`), valor
(`formatBRL`, `font-dado`, à direita) e um selo para a linha cancelada
(*"cancelada"*) ou faturada (*"faturada"*). **As canceladas aparecem** — B6 é
"cancelar, nunca apagar", e esconder o que se guardou é apagar do ponto de vista
de quem olha. ⚠️ **Mas elas entram por um `<details>` fechado** (*"N canceladas"*)
quando há mais de três: um plano regerado duas vezes tem 36 linhas para 12
vigentes.

**O total previsto:** `totalPrevistoDoContrato(cobrancas)` (§9.3) — **soma só as
não canceladas**, e mostra *"total previsto: R$ 60.000,00 em 12 cobranças"*.

🔴 **O aviso da dupla contagem (dívida 173) mora AQUI, e não só no campo de
periodicidade.** Quando o contrato tem `pedido_id` **e** o pedido tem parcelas,
a caixa de confirmação do "Gerar plano" traz, **com os números lidos de
`pedido_parcelas`**: *"este contrato veio do pedido #12, cujas 3 parcelas
(R$ 30.000,00) já viraram contas a receber. O plano de cobrança é um segundo
compromisso — confirme que não é o mesmo dinheiro."* ⚠️ **Repetir no momento de
gerar é o que a dívida 173 exige por escrito**, porque quem troca a
periodicidade e quem gera o plano podem ser pessoas diferentes, em dias
diferentes.

🔴 **E o aviso da primeira competência (dívida 175):** quando
`venceAntesDoInicio(competencia, dia_vencimento, data_inicio)` (§9.3) é
verdadeiro, o diálogo diz *"a primeira cobrança vence em 10/09, antes do início
do contrato em 20/09"* e oferece **o mês seguinte** em um clique. **O banco não
distingue mensalidade antecipada de erro de operação** — e as duas existem.

**Bloco B — Aditivos (`6.5`).**

Lista em ordem de `numero`, cada linha: *"#2 · reajuste de 8,40% · de
R$ 5.000,00 para R$ 5.420,00 · a partir de 01/01/2027 · IPCA"*, com a
observação embaixo quando houver. **Chave de lista: `${contrato_id}-${numero}`**
(§5.1) — não há `id`.

**O botão "Registrar aditivo"** aparece **só** quando
`podeAditarContrato(contrato, hoje)` (§9.3) é verdadeiro — o espelho exato da
guarda 5 (§6.2). ⚠️ **Contrato `'vigente'` que ainda não começou mostra, no
lugar do botão, a frase que explica**: *"o contrato começa em DD/MM; aditivo só
depois de ele estar em vigor"*. **Botão que devolve erro é pior que botão
ausente**, e aqui a explicação é o que impede a pessoa de achar que é bug.

🔴 **O escopo vigente (B11, dívida 178)** é montado **aqui**: o bloco B abre com
*"Objeto"* — o `contratos.objeto` original — e, abaixo, os aditivos de escopo em
ordem de `vigencia`, cada um com sua data. **É o único lugar do sistema onde o
escopo de hoje existe inteiro.**

**O aviso de B13** aparece depois de um aditivo que muda valor, sobre a lista já
carregada: *"há 8 cobranças futuras com o valor anterior — gerar plano de novo a
partir de MM/AAAA"*, com o botão levando ao bloco A. ⚠️ **É aritmética na tela**,
sem chamada nenhuma.

### 9.3 As puras — `app/src/lib/contratos.ts`

**Cinco funções novas**, todas puras e testadas em §10.1:

```ts
// 1. O TOTAL PREVISTO -- SEM o parametro valorPeriodo (secao 4.3).
//    Lista vazia -> 0, e isso e DEFINIDO, nao acidental.
export function totalPrevistoDoContrato(
  cobrancas: readonly { valor: number; cancelada_em: string | null }[] | null | undefined,
): number;

// 2. A PREVIA (B16), nos DOIS modos.
export function cobrancasAtingidasPor<T extends Cobranca>(
  cobrancas: readonly T[] | null | undefined,
  modo: 'encerrar' | 'regerar',
  contexto: { jaVigorou: boolean; data: string },
): T[];

// 3. O ESPELHO DA GUARDA 5 DO ADITIVO (secao 6.2).
export function podeAditarContrato(contrato: Contrato, hoje: Date): boolean;

// 4. O AVISO DA DIVIDA 175.
export function venceAntesDoInicio(
  competencia: string, diaVencimento: number, dataInicio: string,
): boolean;

// 5. O ROTULO.
export function rotuloDeTipoDeAditivo(v: string): string;
```

🔴 **`totalPrevistoDoContrato` NÃO recebe `valorPeriodo`, e o motivo é o defeito
que a versão anterior tinha:** com aquele parâmetro, o retorno para lista vazia
era **indefinido** — dava para devolver `valorPeriodo`, ou zero, ou
`valorPeriodo × 12` —, e a tela mostrava **um total falso num contrato sem
plano**. Sem o parâmetro, a função só sabe somar o que existe, e *"contrato sem
plano"* tem uma resposta só: **zero**, que a tela exibe como *"nenhuma cobrança
prevista"* e não como *"R$ 0,00"*.

⚠️ **A soma vai em CENTAVOS INTEIROS** (`Math.round(v * 100)`, somar, dividir),
para bater com o `numeric` exato do Postgres — regra do `CLAUDE.md`, e aqui ela
é visível: 12 parcelas de R$ 416,67 em float dão R$ 5.000,039999999999.

🔴 **`cobrancasAtingidasPor` tem os dois modos, e eles NÃO são o mesmo filtro:**

| Modo | O que devolve |
|---|---|
| `'encerrar'` | não canceladas, **não faturadas**, e — **só se `jaVigorou`** — com `vencimento > data`. Com `jaVigorou = false`, **todas** as não canceladas e não faturadas |
| `'regerar'` | **todas** as não canceladas e não faturadas (§7.5) |

⚠️ **A perna `faturada_em is null` está nos DOIS modos**, e é o espelho exato do
SQL. Uma pura que a esquecesse prometeria cancelar o que o banco não cancela — e
a divergência apareceria como *"disse 12, cancelou 9"* sem explicação nenhuma.

🔴 **`podeAditarContrato` é função nova, e NÃO se reusa `desfechoDoContrato`.**
As duas leem `vigente_desde`, e a tentação de derivar uma da outra é imediata —
mas `desfechoDoContrato` devolve `'encerrar'` para o contrato em curso **e** para
nada mais, enquanto o aditivo tem uma pergunta própria. **Reusar faria o botão
de aditivo aparecer e sumir junto com o de encerrar**, e a primeira mudança em
qualquer das duas regras quebraria a outra em silêncio. O docblock diz isso, no
molde de `podeGerirContrato` (fase 1, §9.4).

⚠️ **O que NÃO existe, de propósito: uma pura que calcule o reajuste.** B14. Se
alguém escrever `valorAposReajuste(valor, pct)` em `lib/contratos.ts`, é a
dívida 103 pela quarta vez — **a conta mora no servidor e em lugar nenhum
mais**, e §10.1 tem uma verificação de ausência (um `grep` no fecho, não um
teste, porque não se testa a ausência de uma função).

### 9.4 Serviços, hooks e tipos

- **`services/contratos.ts`** ganha:
  - `listarAditivos(contratoId)` e `listarCobrancas(contratoId)` — `select` com
    **colunas nomeadas**, nunca `*` (fase 1, §9.5: `*` faria trafegar coluna que
    a tela não mostra);
  - `registrarAditivo(contratoId, entrada)` e
    `gerarPlanoDeCobranca(contratoId, primeiraCompetencia)`, por
    `supabase.rpc(...)`;
  - 🔴 **`encerrarContrato` muda o tipo de retorno de `Promise<void>` para
    `Promise<number>`** (§5.6). ⚠️ **O TypeScript não reclama de quem ignora o
    retorno** — a mudança é silenciosa no compilador, e o único lugar que a
    denuncia é a tela que deveria dizer *"N cobranças canceladas"* e não diz.
    **Vai como item próprio no plano**, não como consequência.
- **Hooks:** `useAditivosDoContrato(contratoId)` e
  `useCobrancasDoContrato(contratoId)`, no molde de `useAssinaturasDoContrato`
  (`FichaDoContrato.tsx:18`). As duas RPCs são `useMutation` próprios, **sem
  update otimista** (mostrar "aditivo registrado" e reverter depois que o banco
  recusou por alçada seria mentir sobre autorização — a mesma regra das cinco
  RPCs da fase 1).
  🔴 **O `onSuccess` de `registrarAditivo` invalida TRÊS chaves:** a de aditivos,
  a de **contratos** (o aditivo muda `valor_periodo`/`data_fim` na linha) e a de
  **cobranças** (o aviso de B13 é calculado sobre elas). Esquecer a segunda
  deixa a ficha mostrando o valor **antigo** ao lado do aditivo que acabou de
  mudá-lo.
  ⚠️ **O de `encerrarContrato` passa a invalidar a de cobranças também.**
- **`traduzirErroDeContrato`** (`services/contratos.ts:410`) ganha as frases
  novas — uma por guarda de `22023` das duas RPCs. **Sem elas o usuário lê o
  texto cru do Postgres**, que é o que a função existe para evitar.
- **`app/src/types/database.ts`** ganha as duas tabelas e as duas RPCs, **e a
  assinatura mudada de `encerrar_contrato`**. ⚠️ **Escrito à mão** — dívidas
  93/110/153 se repetindo, registradas de novo e não consertadas.

### 9.5 A lista de contratos — o que NÃO muda, e por quê

🔴 **A lista NÃO ganha a coluna de total previsto**, e isto é uma **divergência
consciente da expectativa registrada no esqueleto** (§4 da versão de 05/09
dizia *"a lista ganha a coluna de total previsto"*).

**Por quê.** O total é a soma das cobranças **de cada contrato**, e a lista tem
300 linhas. As três formas de obtê-lo:

- **embutir as cobranças** no `select` da lista (`cobrancas:contrato_cobrancas(valor,cancelada_em)`)
  — traz até **120 linhas por contrato** para calcular um número, com o dado
  sensível da dívida 157 viajando para uma tela que não o mostra;
- **agregar no PostgREST** (`valor.sum()`) — depende de `db-aggregates-enabled`,
  **desligado por padrão no Supabase**, e um recurso de servidor que o repo não
  controla não é fundação;
- **uma view ou coluna materializada** — estado derivado sem quem o reconcilie,
  a armadilha de `metas.status` que este repo já pagou uma vez.

**A decisão:** o total vive **na ficha**, onde as cobranças já foram carregadas
porque são para serem vistas. A lista continua mostrando `valor_periodo` + a
periodicidade lado a lado (fase 1, §9.2), **e nunca um total**.

⚠️ **O que a lista ganha é um SELO**, não uma coluna: contrato `'mensal'`/
`'trimestral'`/etc. **sem plano gerado** mostra *"sem plano"* em `text-text-muted`.
🔴 **E ele NÃO custa consulta nova** — sai de `count` embutido
(`cobrancas:contrato_cobrancas(count)`), que o PostgREST devolve sem trazer as
linhas. É a única informação de plano que cabe numa lista de 300 itens.

§13 item 3 registra a divergência com o custo de reverter.

---

## 10. Verificação e aplicação em produção

Política vigente (`CLAUDE.md`, `docs/HARNESS.md`, memória
`feedback-testes-de-fumaca-volt`): **unit nas puras + um teste de migração
enxuto + UM smoke de browser por fase.** Nada de simular ponteiro, arrasto ou
hover.

⚠️ **Regra dura em todo `expect` negativo: âncora positiva na mesma prova.**
"Foi recusado" só vale acompanhado de "e quem devia conseguir, conseguiu".

🔴 **NENHUMA DATA FIXA**, herdada da fase 1 e válida palavra por palavra aqui —
esta fase é **toda** sobre datas. `current_date`, `date_trunc('month',
current_date)`, `current_date + interval '30 days'`; `page.clock.setFixedTime`
no smoke. ⚠️ **Vale para as fixtures**, e o docblock do arquivo diz isso na
primeira linha.

🔴 **E uma regra nova desta fase: TODA asserção de competência compara o MÊS,
nunca a data completa.** `date_trunc('month', current_date) + interval '2
months'` é a forma; comparar com uma string `'2026-11-01'` é a data fixa por
outra porta, e ela quebra sozinha em 11/2026.

### 10.1 Unit das puras — `app/tests/contratos.spec.ts` (o arquivo existente)

⚠️ **Arquivo existente, não novo.** As puras da fase 2 vivem no mesmo módulo e
no mesmo spec — separá-las produziria dois arquivos que testam
`lib/contratos.ts`.

- **`totalPrevistoDoContrato`**: três não canceladas de 1.000 → **3.000**;
  uma delas cancelada → **2.000** (a prova inteira); 🔴 **lista vazia → 0** e
  **`null` → 0** (é o par que o parâmetro removido tornou definido);
  **valores com centavo** — 3 × 416,67 → **1.250,01** e não `1250.0099...`
  (a prova do centavo inteiro).
- **`cobrancasAtingidasPor`**, e são **seis** provas porque são dois modos com
  três pernas:
  - `'encerrar'` com `jaVigorou = true`: devolve **só as de vencimento
    posterior** à data, **e** a âncora — a vencida **não** entra;
  - 🔴 `'encerrar'` com `jaVigorou = false`: devolve **todas**, **inclusive a
    vencida**. ⚠️ **É a §4.1 inteira em uma asserção**, e sem ela um filtro que
    ignorasse `jaVigorou` passaria nas outras cinco;
  - `'regerar'`: devolve todas as vivas, **e a vencida entra** (é a dívida 186);
  - 🔴 **a cancelada não entra em nenhum dos dois modos**;
  - 🔴 **a FATURADA não entra em nenhum dos dois modos** — a prova que espelha
    a fronteira de §4.2 na tela;
  - `null`/`[]` → `[]` nos dois modos.
- **`podeAditarContrato`**: `'vigente'` com `vigente_desde` **ontem** → `true`
  (âncora); o **mesmo** contrato com `vigente_desde` **amanhã** → `false` 🔴 (o
  par que prende a guarda 5 na tela); `'aprovado'` → `false`; `'encerrado'` →
  `false`.
- **`venceAntesDoInicio`**: início dia **20**, vencimento dia **10**, competência
  do mês do início → `true`; a competência **seguinte** → `false` (âncora);
  início dia **1** → `false`.
- **`rotuloDeTipoDeAditivo`**: cada um dos quatro → o texto; valor desconhecido
  → **o próprio valor**, nunca string vazia (a tela não esconde dado que não
  entendeu) — molde de `rotuloDeSituacao` (`lib/contratos.ts:204`).

⚠️ **Verificação de ausência, no fecho e não como teste:** um `grep` por
`reajust` em `app/src/` que **não** ache nenhuma multiplicação por percentual.
**Não se escreve teste para provar que uma função não existe**; escreve-se a
proibição e confere-se uma vez (B14, §9.3).

### 10.2 Migração em PGlite — `app/tests/migration-0058.spec.ts`

Molde de `migration-0057.spec.ts`, com `bancoComMigrationsReais()` (sem `ate` —
o disco inteiro), `criarUsuario`, `comoUsuario`, `erroDe`. **Cenário base
reusado da fase 1** — dono, vendedor sem verbo, gerente com `aprovar_desconto`,
dois gestores com `gerir_contratos`, dois setores, dois clientes — mais uma
fábrica que leva um contrato até `'vigente'` (aprovar → duas assinaturas), que é
o pré-requisito de quase todo caso daqui.

⚠️ **`migration-0057.spec.ts` continua verde sem mudança**: ele chama
`select public.encerrar_contrato(...)` (`:317`), e a função com retorno
`integer` responde a essa forma igual. 🔴 **Confirmar isso é tarefa do plano,
não suposição desta spec** — é o tipo de acoplamento que só a execução mede.

**Sete casos, e o teto é este.**

1. 🔴 **As duas tabelas existem, são SELADAS e legíveis** — e as três metades:
   `select` funciona para os três atores (âncora positiva); `insert` direto em
   cada uma → **`42501`** (nenhuma policy de escrita, e `insert` sem policy
   **levanta** — é o `WITH CHECK` ausente); `update` de uma linha existente →
   **zero linhas afetadas e SUCESSO** (não há policy de `update`: o comando
   **não alcança linha nenhuma**), 🔴 **com releitura provando que o valor
   continua o antigo**. ⚠️ **A releitura não é rigor decorativo**: sem ela, um
   `update` que falhou por **outro** motivo devolve zero linhas e o teste passa
   verde pela razão errada. Está no `CLAUDE.md`, errado **duas vezes em dois
   dias**.
2. 🔴 **`registrar_aditivo_de_contrato` — as guardas de estado e alçada.**
   Num contrato **em curso**: o gestor com `gerir_contratos` registra e a RPC
   devolve **1**; o segundo aditivo devolve **2** (a numeração por contrato); um
   aditivo no **outro** contrato devolve **1** (é o par que prova que o `numero`
   é por contrato e não por espaço — sem ele, um `max` global passa).
   As negativas: num contrato **`'aprovado'`** → `42501`; 🔴 **num contrato
   `'vigente'` com `vigente_desde` no FUTURO → `42501`** (a guarda 5 estendida,
   §6.2 — e a âncora é o mesmo contrato com `vigente_desde` no passado, que
   passa); o gerente com **`aprovar_desconto` e não `gerir_contratos`** →
   `42501`, **zero aditivos** (é este cenário e não "vendedor sem verbo nenhum":
   com o outro, um implementador que copiasse o predicado de Vendas passaria
   verde).
3. 🔴 **As guardas de argumento do aditivo — SETE negativas, uma por perna**
   (doutrina do nulo), todas no contrato em curso, todas com `erroDe(...)`
   comparando **`22023`** e todas seguidas de **`count(*) = 0` em
   `contrato_aditivos`**:
   `p_tipo = null` · `p_tipo = 'renovacao'` (fora da lista) ·
   `p_vigencia = null` · `'reajuste'` sem percentual · `'valor'` sem valor ·
   `'prazo'` sem data · `'escopo'` com `'   '` (só espaços).
   ⚠️ **A última é o par que um `is not null` não pega**, e é o mesmo molde do
   parecer do caso 6 da fase 1.
   🔴 **É `erroDe(...)` comparando o código, nunca `toBeTruthy()`:** sem as
   guardas, as sete chamadas falham do mesmo jeito — a de tipo com `23514`, as
   de nulo com `23502` —, e um teste escrito como *"deu erro"* **passa verde com
   as sete guardas ausentes**.
4. 🔴 **O efeito do aditivo, e as quatro asserções que o definem.** Reajuste de
   **10%** num contrato de **5.000**: `contratos.valor_periodo` passa a
   **5.500,00**; o aditivo grava `valor_anterior = 5000.00` **e**
   `valor_novo = 5500.00` (🔴 **o par do snapshot** — sem `valor_anterior`, um
   `select` posterior gravaria 5.500 nos dois e ninguém veria);
   **`data_fim` NÃO muda**; e num aditivo de **`'escopo'`**, 🔴
   **`contratos.objeto` continua LITERALMENTE o mesmo** (B11 — a asserção que
   prende a decisão inteira) **e `valor_anterior = valor_novo`**.
   ⚠️ **E o gatilho:** o aditivo escreve numa linha `'vigente'` — **não-rascunho**
   —, então **sem `set_config('contratos.motor','on',true)` a RPC morre com
   `42501`**. Este caso é a prova de que o motor foi ligado, e apagar aquela
   linha tem de deixá-lo vermelho.
5. 🔴 **`gerar_plano_de_cobranca` — a régua inteira.**
   - **doze e não treze** (B4): contrato **mensal**, `data_fim` **nulo**,
     competência = mês corrente → a RPC devolve **12**, `count(*) = 12`, **e a
     última competência é `mês corrente + 11 meses`** (⚠️ contar doze não prova
     que são os doze meses certos);
   - **o vencimento no mês da competência** (B3): com `dia_vencimento = 10`,
     toda linha tem `vencimento = competencia + 9`, e a **primeira** é conferida
     explicitamente;
   - **o snapshot** (B1): as doze têm `valor = 5000.00`; **depois** de um
     reajuste de 10%, as doze **continuam** com 5.000,00 e
     `contratos.valor_periodo` está em 5.500 — 🔴 **é a prova de B13 e da dívida
     171 no banco**;
   - **as periodicidades**: `'trimestral'` com `data_fim` daqui a 12 meses → **4**
     linhas, com passo de 3 meses (a âncora do `case` de §7.3);
   - **o teto de 120** (B8): contrato mensal com `data_fim` daqui a **15 anos** →
     a RPC devolve **120** e não estoura;
   - **as negativas:** `'unica'` → `22023` (B9), zero linhas;
     `p_primeira_competencia = null` → `22023`; competência **anterior** ao mês
     de `data_inicio` → `22023`; 🔴 **e a âncora de B5: num contrato que começa
     dia 10, a competência do DIA 1 DO MESMO MÊS é ACEITA** (sem ela, uma guarda
     escrita sobre `data_inicio` cru passa em tudo o mais e faz o mês de início
     sumir);
     num contrato `'rascunho'` → `42501`, e num `'aprovado'` → **passa** (âncora
     da guarda 5).
6. 🔴 **A regeneração, o `numero` e o `set null` que não pode derrubar
   `deleteUser`.**
   - regerar: segunda chamada → as 12 antigas com `cancelada_em` **não nula**,
     12 novas com `cancelada_em` nula, `count(*) = 24`, e 🔴 **a numeração das
     novas começa em 13** (B7 — a asserção que prova que as canceladas mantêm o
     seu);
   - 🔴 **apagar o usuário que cancelou**: `delete from auth.users where id =
     <o gestor>` → **passa**, e a linha da cobrança fica com `cancelada_por`
     **nula** e `cancelada_em` **intacta**. ⚠️ **É o caso que prova o conserto do
     `check` de §5.2** — com a forma `(cancelada_em is null) = (cancelada_por is
     null)`, este `delete` morre com `23514` e leva
     `auth.admin.deleteUser` junto. **Apague o conserto e este caso fica
     vermelho**;
   - **a guarda 10** (§7.2): com uma cobrança **carimbada à mão** com
     `faturada_em` (por `postgres`, fora de policy — nada na aplicação escreve
     essa coluna), gerar plano de novo → **`22023`**, e 🔴 **as linhas
     continuam todas lá** (nem canceladas, nem novas). ⚠️ **É a única prova que
     a fronteira de §4.2 tem hoje**, e sem ela a guarda é "simplificada" fora no
     primeiro refactor por parecer inerte.
7. 🔴 **`encerrar_contrato` v2 — o caso que concentra a decisão de §4.**
   - **a assinatura**: `select public.encerrar_contrato(...)` devolve
     **`integer`** (âncora de que o `drop` + `create` aconteceu);
   - 🔴 **contrato ENCERRADO** (vigorou, `vigente_desde = hoje - 90`), com plano
     de 12 competências começando em `hoje - 3 meses` e `p_data = hoje`: a RPC
     devolve **9** (só as de vencimento futuro), **as 3 vencidas continuam com
     `cancelada_em` NULA** e o status é `'encerrado'`;
   - 🔴 **contrato CANCELADO** (nunca vigorou, `'aprovado'`, `data_inicio` no
     futuro), com plano gerado e **competências passadas**, `p_data = hoje`: a
     RPC devolve **TODAS**, **inclusive as vencidas**, e o status é
     `'cancelado'`. ⚠️ **É a decisão de §4.1 inteira, e o par com o caso acima é
     a prova** — um `where vencimento > p_data` cru passa no primeiro e falha
     aqui;
   - 🔴 **a cobrança FATURADA sobrevive aos dois**: com uma linha carimbada com
     `faturada_em`, o encerramento **não a cancela** — `cancelada_em` continua
     nula —, e o número devolvido **não a conta**. ⚠️ **É a fronteira de §4.2 no
     banco**, e é a asserção que impede alguém de "simplificar" a perna
     `faturada_em is null` das duas instruções de cancelamento;
   - **encerrar contrato sem plano nenhum** → devolve **0**, sem erro (âncora: o
     retorno é uma contagem, não uma promessa);
   - **encerrar duas vezes** → `42501` na segunda (a guarda 5 da `0057`
     intacta), e o plano da primeira **não é cancelado de novo**;
   - ⚠️ **e o aviso continua morrendo com o desfecho**: num contrato com aviso,
     as quatro colunas `aviso_encerramento_*` ficam nulas. **É a asserção que
     prova que o corpo da `0057` foi copiado inteiro** e não reescrito de
     memória (§5.6).

⚠️ **Os casos 2 a 7 DEVEM nascer vermelhos** — asserção antes da guarda existir
(regra 1 do `docs/HARNESS.md:144`), com o vermelho pré-conserto **colado
literalmente** no relatório. 🔴 **E o Bloco I na passada vermelha afere só o que
existe** (§5.9) — senão o rollback da transação deixa **todos** os casos
vermelhos pelo mesmo motivo e apaga o sinal.

**O que este arquivo NÃO prova, de propósito** (dívida 69, corte do dono em
03/09, mantido): isolamento entre espaços, cascade de `espacos`, o
`0058_down.sql`, e o `alter default privileges` — `pg_default_acl` depende dos
papéis do Supabase e não sobrevive ao PGlite. **Escrito no docblock**, para
ninguém supor cobertura que não existe.

### 10.3 O que **não** ganha teste, e por quê

- **A ordem dos gatilhos.** As duas tabelas novas **não têm gatilho nenhum**.
- **`permissoes.spec.ts`.** **Não há verbo novo**; nada a atualizar.
- **A contagem de nav e os checkboxes de verbo.** §9.1 — zero mudanças.
- **A conta do reajuste no cliente.** Ela não existe (B14).

### 10.4 UM smoke de browser — `app/tests/visual-empresa/contratos.spec.ts`

⚠️ **Arquivo existente, estendido** — não um segundo smoke. Rede mockada no
molde de `vendas.spec.ts`, com `**/rest/v1/contrato_cobrancas*` e
`**/rest/v1/contrato_aditivos*` acrescentados, e `page.clock.setFixedTime`
**obrigatório** (as competências e o total são função do relógio).

**Um clique só, e ele não é de mutação:** abrir a ficha de um contrato. As
asserções:

1. a **seção 5** aparece, com as competências, os vencimentos e os valores do
   mock;
2. 🔴 **o total previsto ignora a cancelada**: o mock traz 4 cobranças, uma
   cancelada, e a tela mostra o total das **três** — **com a linha cancelada
   visível e marcada** (as duas metades na mesma asserção: é B6 e
   `totalPrevistoDoContrato` na tela);
3. o bloco de **aditivos** mostra o aditivo do mock com *"de X para Y"* e a
   data de vigência;
4. 🔴 **a frase do corte SUMIU**: `FichaDoContrato.tsx:406` (*"o plano de
   cobrança ainda não existe nesta versão"*) **não aparece em lugar nenhum**.
   ⚠️ **Com âncora positiva na mesma prova** — a seção 5 está lá —, senão uma
   ficha que não renderizasse **nada** passaria;
5. **num contrato `'unica'`**, a seção mostra *"cobrança única"* e **não** o
   botão de gerar plano (o espelho de B9 na tela).

**Nenhuma asserção de contagem de nav** — §9.1, e repeti-la aqui é como se cria
a 23ª asserção frágil.

### 10.5 Portão de fecho, que não se corta

`npm run lint` (zero avisos `jsx-a11y`), `npm run build`, e as três suítes **em
série, uma por vez** — **nunca `npm test`**. Ler a linha `N failed` e **nunca**
o exit code de um `| tail`.

⚠️ **`visual-empresa` leva ~10 minutos e estoura a janela de 600s do harness**
(`docs/HARNESS.md:146-163`): **o subagente roda por ARQUIVO**
(`--project=visual-empresa tests/visual-empresa/contratos.spec.ts`); **a suíte
inteira é do orquestrador**, no fecho.

🔴 **A lista de atualizações obrigatórias desta fase é CURTA, e é isso que a
torna suspeita — confira que é mesmo curta:**

| O quê | Onde |
|---|---|
| A frase do corte **sai** da ficha | `FichaDoContrato.tsx:406` |
| `encerrarContrato` devolve `number` | `services/contratos.ts:352` e quem o chama |
| `0057_down.sql` ganha os dois `drop table` no topo | `supabase/migrations/rollback/` |
| `database.ts` ganha 2 tabelas + 2 RPCs + o retorno trocado | `app/src/types/` |

**E nada de nav, verbo, checkbox ou `VERBOS_DO_ADMIN_HOJE`** — §9.1.

Mais a **sonda de compilação** do `docs/HARNESS.md:106-133`: listar todo
`as unknown as` e todo `as X` sobre resultado de consulta nos arquivos da fase,
removê-los, rodar `npx tsc -b` de dentro de `app/`, colar o que gritou e
restaurar, **com âncora positiva na mesma rodada**. 🔴 **Alvo garantido aqui: o
retorno de `encerrar_contrato`** — é a mudança que o compilador **não** denuncia
sozinha (§9.4).

### 10.6 Aplicação em produção — **uma** transação, e o que ela derruba

**A migration NÃO vai a produção com a fase.** Aplicar exige autorização
explícita do dono **na hora, naquela conversa** (dívidas 70/77).

Quando ele autorizar:

1. **Ensaio a seco primeiro** — imprimir a lista de instruções que o aplicador
   separou e conferir **uma a uma** contra o arquivo (a `0019` descartou em
   silêncio 10 comandos precedidos de comentário).
2. **UMA transação** (não há enum novo, §5.0), **instrução por instrução**,
   conferindo `rowCount`, dentro de `BEGIN/COMMIT`. **Nunca o arquivo inteiro
   numa query só** — a `0018` respondeu `COMMIT ok` sem mudar nada.
3. 🔴 **A janela de risco desta fase é o `drop function`.** Entre o `drop` e o
   `commit`, `encerrar_contrato` **não existe** — e o pooler é session mode, com
   outras sessões vivas. **Um encerramento clicado nesse intervalo devolve
   `42883`.** A janela é de segundos e a transação a fecha, mas **aplicar em
   horário de uso é o que a torna real**: aplicar fora do expediente é
   instrução, não preferência.
4. **Prova por comportamento, não por log:** reler o banco — as duas tabelas com
   `relrowsecurity`, **uma** policy em cada, as **nove** funções, **oito** com
   `EXECUTE` só para `authenticated` e `contrato_congelado` sem `EXECUTE` para
   ninguém — e, 🔴 **a prova que só esta fase tem**:

   ```sql
   select pg_get_function_result(p.oid) from pg_proc p
     join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'encerrar_contrato';
   -- espera-se: integer
   ```

   **Com a foto de ANTES** (`void`), senão "integer" não prova nada — é a mesma
   disciplina do enum de dez para onze da fase 1.
5. **Pelo PostgREST:** um `select` em `contrato_cobrancas` que devolve lista
   vazia (a tabela existe e é legível), e um `rpc('gerar_plano_de_cobranca')`
   como usuário sem verbo que devolve `42501`.
6. **A prova de que as tabelas são seladas:**

   ```sql
   select grantee, privilege_type from information_schema.table_privileges
    where table_schema = 'public'
      and table_name in ('contrato_aditivos','contrato_cobrancas')
      and grantee in ('authenticated','anon');
   ```

   **Espera-se:** `authenticated` com **`SELECT` e mais nada**; `anon` **não
   aparece**.
7. **Arquivo em ASCII puro**, pooler `aws-1-sa-east-1`, credenciais pelo
   `tail -1` do arquivo (o primeiro `sbp_` é o revogado).

---

## 11. Riscos, em ordem de dano

1. 🔴 **A troca de assinatura de `encerrar_contrato`.** Três modos de falhar, e
   os três são silenciosos até alguém encerrar um contrato: o `drop` sem o
   `create`; o `create` sem o **reconceder** (a função volta aberta ao `PUBLIC`);
   e o `create or replace` no lugar do par (`42P13`, que alguém comenta fora
   para "destravar"). **Defesa:** as asserções 6, 7 e **11** do Bloco I (§5.9), a
   prova de catálogo do passo 4 de §10.6 e a primeira asserção do caso 7 do
   teste.
2. 🔴 **A fronteira com Faturamento, que hoje é inerte.** `faturada_em` não tem
   escritor, e as três pernas que a leem (as duas de cancelamento e a guarda 10)
   parecem código morto. **O primeiro "simplificador" as tira** — e o defeito só
   aparece meses depois, na fase 10, como fatura viva de contrato cancelado.
   **Defesa:** o `comment on column`, a dívida 174, e as duas asserções do teste
   que carimbam `faturada_em` à mão (casos 6 e 7) — **são elas que fazem a perna
   ter consequência hoje**.
3. 🔴 **O laço sem `else raise`** (§7.3). É a única forma de esta fase **travar**
   uma transação em produção em vez de errar. **Defesa:** o `raise` explícito e
   a asserção da periodicidade `'trimestral'` no caso 5 — que prova o `case`
   funcionando, mas **não** prova o `else`. ⚠️ **O `else` não tem teste
   possível** (exigiria um valor que o `check` da `0057` recusa): a defesa é a
   revisão, e por isso ele está nomeado aqui.
4. 🔴 **A dupla contagem `pedido → contrato → fatura`** (dívida 173). O banco
   **não bloqueia, por escolha**, e as três defesas são a guarda B9, o aviso no
   campo de periodicidade e o aviso **no momento de gerar**. **A terceira é a que
   se esquece**, e é a única que alcança quem gera o plano numa segunda-feira
   sobre um campo trocado na sexta.
5. 🔴 **A regeneração total** (§7.5, dívida 186). Regerar reescreve as
   competências **passadas** com o valor de hoje, e a pessoa que reajustou em
   janeiro descobre em fevereiro que o histórico mudou. **Defesa:** a prévia com
   o número de vencidas **em destaque**, e nada mais — o banco permite.
6. **O aditivo com vigência futura aplicado hoje** (dívida 180). Não há
   agendador, e materializar a espera exigiria estado que ninguém reconcilia.
   **Defesa:** a frase na tela e o plano, que guarda o valor antigo (B13).
7. **Duas tabelas legíveis por todo membro do espaço, com valores** (§5.7). A
   dívida 157 de novo, agora com o plano de cobrança de todos os clientes à
   vista.
8. **`supabase/schema.sql` continua desatualizado** (reflete até a `0025`) e a
   lacuna cresce com mais duas tabelas. PARTE 7 do roadmap; não bloqueia.
9. **Quatro colunas da fase 1 finalmente ganham leitor** — e o risco é o
   inverso do da fase 1: `valor_periodo`, `periodicidade`, `dia_vencimento` e
   `indice_reajuste` foram digitados por meses **sem nada validá-los além do
   `check`** (dívida 169), e a primeira geração de plano em produção vai
   materializar o que estiver lá. **Defesa:** o roteiro manual do dono (§14),
   passo 1, que manda **conferir os campos antes de gerar**.

---

## 12. Dívidas que esta fase registra — **170 em diante**

A fase 1 usou **141–169** (`docs/ROADMAP-EMPRESA.md`). Entram em seção nova
*"Da fase Contratos 2 — o dinheiro do contrato (06/09)"*.

⚠️ **As 180–186 nasceram do desenho de 06/09**; as 170–179 já estavam nomeadas
no esqueleto de 05/09 e **algumas mudaram de texto** — onde mudaram, está dito.

| # | Resumo |
|---|---|
| 170 | **Teto de 120 cobranças por geração** e horizonte de **12 meses** para vigência indeterminada (B4, B8). Contrato de 15 anos exige gerar duas vezes; a RPC **para em silêncio** no teto e devolve o número gerado |
| 171 | 🔴 **O aditivo NÃO regenera o plano** (B13) — reajustar muda `valor_periodo`, e as cobranças futuras já geradas guardam o valor antigo. Quem regenera é a pessoa, avisada pela tela |
| 172 | **O reajuste não tem prévia no cliente** (B14) — o valor novo só aparece depois de gravar. É o preço de não duplicar a regra num segundo idioma (dívida 103) |
| 173 | 🔴 **Dupla contagem `pedido → contrato → fatura`**: um contrato vindo de pedido, cujas parcelas **já viraram contas a receber** na aprovação (`0054`), com a periodicidade trocada à mão, planeja de novo o mesmo dinheiro. **O banco não bloqueia, por escolha** (existe o caso legítimo: implantação + manutenção mensal). As defesas são a guarda B9, o aviso na tela **com os números lidos de `pedido_parcelas`** — e ele tem de repetir **no momento de gerar o plano**, não só ao trocar o campo |
| 174 | 🔴 **`contrato_cobrancas` não é fatura.** `uq_contrato_cobrancas_espaco_id` nasce **sem uso** (alvo da FK de Faturamento) e **`faturada_em` nasce sem escritor** — mas **com três leitores**: os dois cancelamentos e a guarda 10. ⚠️ **Quem implementar Faturamento carimba `faturada_em` no mesmo ato em que emite**, e a nota de crédito (cobrança já paga) é **do setor 10**, não daqui |
| 175 | **A primeira cobrança pode vencer antes de `data_inicio`** (B5): competência é rótulo de mês, então um contrato que começa em 20/09 com vencimento dia 10 gera `01/09` vencendo em `10/09`. A tela avisa e deixa escolher o mês seguinte; **o banco não distingue mensalidade antecipada de erro de operação** |
| 176 | **A prévia de "N cobranças serão canceladas" é calculada na tela** (B16). O número pode divergir se alguém gerar plano noutra aba; o retorno da RPC mostra o número real depois |
| 177 | **Precisão de coluna × teto de `check`** (B12): *coluna com teto escrito precisa de precisão maior que o teto, senão o tipo fala primeiro e fala errado*. Acima de 99.999,99 o `22003` volta, e a defesa passa a ser o `max` do campo no diálogo |
| 178 | 🔴 **O "escopo vigente" não é coluna** (B11): o escopo de hoje é `objeto` + os aditivos de escopo, montado **na ficha**. Quem consultar `contratos.objeto` em SQL — relatório, exportação, Faturamento — lê o texto **original** e **não há `comment on column` dizendo isso**, porque a `0057` é imutável |
| 179 | ✅ **RESOLVIDA em 06/09** — contrato natimorto com cobranças vencidas ativas. A saída (a): o alcance do cancelamento depende de `v_ja_vigorou`. Fica registrada como resolvida, com o fundamento em §4.1, para ninguém "consertar" de novo |
| 180 | 🔴 **Aditivo com `vigencia` futura tem efeito HOJE** — não há agendador (dívidas 145/146/167 pela quarta porta). *"Reajuste a partir de 01/01"* registrado em dezembro muda `valor_periodo` em dezembro. O que compensa é o plano, que guarda o valor antigo (B13) |
| 181 | **`contrato_aditivos.tipo` tem quatro valores, e faltam três reais:** `'suspensao'`, `'renovacao'` e `'cessao'`. É `text` + `check` exatamente para que acrescentá-los custe **uma** migration |
| 182 | 🔴 **Aditivo exige contrato EM CURSO, não só `'vigente'`** (§6.2, guarda 5 — extensão de B10). Um contrato assinado hoje para começar dia 1, com o valor errado, **não tem conserto nenhum**: nem RLS (o `USING` exige rascunho), nem aditivo. A saída é cancelar e redigir outro. **Reduz a dívida 162 sem eliminá-la** |
| 183 | **Não há como tornar a vigência INDETERMINADA por aditivo** — `p_data_fim_nova` nula é recusada pela guarda 8, para não sobrecarregar o nulo com um segundo significado (o custo que a dívida 168 registra). **Uma sobrecarga de nulo por fase é o teto** |
| 184 | **Não existe defasagem entre competência e vencimento** (B3): *"mensalidade de setembro vencendo em 10/10"* é arranjo real e **este desenho não o suporta** — exigiria uma coluna `meses_de_defasagem` que ninguém pediu |
| 185 | 🔴 **Regerar plano com QUALQUER cobrança faturada é recusado por inteiro** (guarda 10, §7.2), porque preservar as faturadas produziria duas linhas para a mesma competência sem nada dizendo qual vale. **A saída definitiva é da fase 10** — regerar só o que não foi emitido, com nota de crédito para o que foi |
| 186 | 🔴 **A regeneração é TOTAL, nunca parcial** (§7.5): ela cancela todas as vivas, e as competências **passadas** voltam com o valor de hoje. É o defeito mais provável de operação desta fase, e a única defesa é a prévia com o número de **vencidas em destaque** |

---

## 13. Assumido, revisar — o que o dono **não** decidiu

> Cada bloco é uma pergunta que teria ido a `AskUserQuestion`. Reverter antes da
> implementação é barato; o custo depois está anotado. ⚠️ **As 16 decisões
> B1–B16 e a de 06/09 (§4) NÃO estão aqui** — aquelas são dele.

**1. 🔴 Aditivo exige contrato EM CURSO, e não só `'vigente'`?** (§6.2, guarda 5)
· Assumido: **sim** — a guarda 5 usa `v_ja_vigorou`, e não `status = 'vigente'`.
· Por quê: o fundamento **escrito** de B10 (*"o valor anterior seria um valor que
nunca cobrou nada"*) se aplica por inteiro ao contrato `'vigente'` que começa
amanhã. Ler B10 pela letra deixaria entrar o caso que ela existe para barrar.
· ⚠️ Custo: um contrato assinado hoje para começar dia 1, com o valor errado,
**não tem conserto** — nem RLS, nem aditivo. Cancela e redige outro (dívida 182).
· ⚠️ **E ele faz `v_ja_vigorou` ter QUATRO consumidores em DUAS funções** (§4.1).
· Custo de reverter: **baixo hoje** — é **uma perna** do `if`, e o comentário das
duas funções passa a dizer "três". **Médio depois**: o teste do caso 2 tem o par
`vigente_desde` futuro × passado, e reverter exige apagar a metade negativa.

**2. `gerar_plano_de_cobranca` aceita contrato `'aprovado'`?** (§7.2, guarda 5)
· Assumido: **sim** — `'aprovado'` e `'vigente'`.
· Por quê: planejar antes de assinar **é quando se planeja**; e a saída (b) de
05/09 (bloquear antes da vigência) foi descartada em §4 por resolver por um lado
o que a decisão do dono já resolve por outro.
· Descartado: só `'vigente'` (mataria o caso de uso normal) e também
`'em_analise'` (o combinado ainda muda).
· Custo de reverter: **baixo** — uma lista de status na guarda 5.

**3. A lista NÃO ganha a coluna de total previsto?** (§9.5)
· Assumido: **não ganha** — 🔴 **e isto diverge do que o esqueleto de 05/09
esperava**. O total vive na ficha; a lista ganha só o selo *"sem plano"*, que sai
de um `count` embutido.
· Por quê: as três formas de obter o total na lista custam ou 120 linhas por
contrato trafegando dado sensível (dívida 157), ou um recurso de servidor
desligado por padrão no Supabase, ou estado materializado sem quem o reconcilie.
· Custo de reverter: **baixo hoje** (uma coluna e um `select`), **médio depois**
— se alguém a construir com embed, o custo é de payload e não some.

**4. O plano de cobrança NÃO aparece no financeiro?** (§8.3, B15)
· Assumido: **sim** — nada escreve em `transacoes`, e o DRE e o painel **não
veem** o plano.
· Por quê: lançar aqui duplicaria a receita de todo contrato vindo de pedido,
cujas parcelas já viraram contas a receber na aprovação (`0054`).
· ⚠️ Custo: um contrato de R$ 60.000/ano previstos **não aparece em lugar nenhum
do financeiro** até Faturamento existir. É a pergunta que o dono pode fazer na
primeira semana.
· Custo de reverter: **alto** — seria refazer a fronteira inteira com o setor 10.

**5. As duas tabelas são legíveis por todo membro do espaço?** (§5.7)
· Assumido: **sim**, recorte por espaço, como `contratos`.
· Por quê: coerência com a fase 1; um recorte por setor aqui e não lá seria a
quinta cópia divergente do predicado de setor.
· ⚠️ Custo: o plano de cobrança de todos os clientes fica à vista de qualquer
membro. Dívida 157 crescendo.
· Custo de reverter: **médio** — duas policies, e a perna de setor por linha, que
§4.7.1 da fase 1 descarta por performance.

**6. `faturada_em` é coluna, e não uma consulta a `faturas` no futuro?** (§4.2)
· Assumido: **coluna**, nascendo sem escritor e com três leitores.
· Por quê: sem ela, "não faturada" **não existe no banco** — uma cobrança emitida
e uma prevista ficam indistinguíveis, que é a indistinção que produz o cenário
de fatura viva de contrato cancelado.
· Descartado: **(a)** nada, e Faturamento consulta `cancelada_em` (é a saída (c)
de 05/09, descartada pelo dono); **(b)** `fatura_id uuid` sem tabela alvo — um
uuid apontando para lugar nenhum é pior que um carimbo.
· ⚠️ Custo: coluna sem escritor, o pecado da dívida 169 de olhos abertos.
· Custo de reverter: **baixo hoje** (a coluna some e as três pernas com ela),
**alto depois** de Faturamento.

**7. A regeneração é total, e não a partir de uma competência?** (§7.5)
· Assumido: **total** — cancela todas as vivas e recria.
· Por quê: regeneração parcial deixaria cobranças anteriores vivas ao lado de um
plano novo, e *"qual é o plano deste contrato?"* passaria a ter duas respostas.
· ⚠️ Custo: as competências passadas voltam com o valor de hoje (dívida 186).
· Custo de reverter: **médio** — um parâmetro a mais na RPC e a prévia da tela
mudando junto.

**8. `contrato_aditivos` tem PK composta e `contrato_cobrancas` tem `id`?** (§5.1)
· Assumido: **sim**, e a assimetria é deliberada: nada aponta para um aditivo;
Faturamento aponta para uma cobrança.
· ⚠️ Custo: a chave de lista do React é `${contrato_id}-${numero}`, e é a primeira
coisa que alguém "conserta" acrescentando uma coluna.
· Custo de reverter: **baixo** (acrescentar `id uuid` com `default` a uma tabela
que ainda não foi aplicada).

**9. O `check` de cancelamento não amarra `cancelada_por`?** (§5.2)
· Assumido: **sim** — `check (cancelada_em is not null or cancelada_por is null)`,
e **não** a bi-implicação que o molde de `contratos_aviso_coerente` sugeriria.
· Por quê: `cancelada_por` é zerado pelo **Postgres** (FK `set null`) quando o
usuário é apagado, e a bi-implicação derrubaria `auth.admin.deleteUser` com
`23514` — a armadilha do Bloco B2 da `0032` por uma porta nova.
· Custo de reverter: **baixo em SQL, alto em consequência** — quem "corrigir por
simetria" quebra a exclusão de usuário, e só o caso 6 do teste pega.

---

## 14. Fecho

Portão verde (§10.5), `RETOMAR-AQUI.md`, `docs/PENDENTE-DO-DONO.md` e a memória
da temporada atualizados, as dívidas **170–186** registradas (§12), a divergência
de plano (se houver) numa seção própria do relatório (regra 4 do
`docs/HARNESS.md:184`). **Push e aplicação em produção só com o dono mandando.**

E, antes de qualquer implementação: **a §13, uma pergunta por vez** — começando
pela **1** (aditivo exige contrato em curso), pela **4** (o plano não aparece no
financeiro) e pela **3** (a lista sem coluna de total), que são as três que mais
mudam o produto. A **6** é a mais barata de reverter hoje e a mais cara depois.

⚠️ **E o que esta fase NÃO emenda:** Faturamento (`10`) é a próxima da fila do
dono, não desta spec. O que ela garante é que, quando ele escolher, Faturamento
encontra a régua pronta, o alvo de FK criado e a fronteira **escrita** — e não
tem de redescobri-la como bug.

### Roteiro manual do dono — 5 passos, um por decisão que a fase toma

1. **Confira o combinado ANTES de gerar** (`6.6`, risco 9). Num contrato
   vigente, abra a ficha e olhe **valor por período**, **periodicidade** e **dia
   de vencimento**. Esses três campos foram digitados há meses e **nada os leu
   até agora**. 🔴 **Se algum estiver errado, não gere o plano** — corrija por
   aditivo primeiro, senão as doze cobranças nascem erradas.
2. **Gere o plano, e conte** (`6.6`, B4). Num contrato **mensal sem data de
   fim**, gerar a partir do mês corrente: têm de aparecer **doze** cobranças, a
   última no **mês corrente + 11**. 🔴 **Se aparecerem treze, pare a fase** — é a
   ambiguidade que B4 existe para matar, e o cliente descobre antes do sistema.
   Confira também que o vencimento de cada uma cai **no mês da competência**.
3. **Reajuste, e veja o que NÃO muda** (`6.5`, B1/B13). Registre um aditivo de
   **reajuste de 10%**. O valor do contrato sobe; 🔴 **as doze cobranças já
   geradas continuam com o valor ANTIGO**, e a tela tem de avisar que há N
   futuras com o valor anterior. **Se as cobranças mudarem sozinhas, pare a
   fase** — um plano que muda sozinho não é plano.
   E registre um aditivo de **escopo**: o texto entra no aditivo e 🔴 **o
   "Objeto" do contrato continua exatamente o mesmo**. Se ele for substituído ou
   concatenado, pare — é B11 sendo desfeita.
4. **Encerre um contrato EM CURSO** (`6.7` + §4.1). Com um plano que tenha
   cobranças **vencidas** e **futuras**, encerre com data de hoje: a confirmação
   diz quantas foram canceladas, **as futuras ficam canceladas e as vencidas
   NÃO**. **Se as vencidas sumirem, pare a fase** — elas cobriram serviço que
   existiu.
5. 🔴 **Cancele um contrato que NUNCA vigorou** (§4.1, a decisão de 06/09). Crie
   um contrato para começar **no mês que vem**, aprove, gere o plano com a
   primeira competência **no mês corrente**, e cancele-o hoje. **TODAS as
   cobranças têm de ficar canceladas — inclusive as que já venceram.** ⚠️ **Se
   sobrar uma cobrança vencida ativa, pare a fase**: é exatamente o achado que
   sumiu com o corte de 05/09 e voltou com esta fase, e é a razão de a primeira
   pergunta ter ido a pesquisa em vez de palpite.
