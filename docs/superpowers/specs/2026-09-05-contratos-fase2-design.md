# Contratos — fase 2: o dinheiro do contrato (reajuste, aditivos, plano de cobrança)

**Data:** 2026-09-05 · **Setor do mapa:** `6` Contratos,
`docs/MAPA-DE-PROCESSOS.md:61-62` · **Microprocessos desta fase:** **dois** —
`6.5` reajuste e aditivos · `6.6` plano de cobrança ·
**Pré-requisito obrigatório:** a fase 1
(`docs/superpowers/specs/2026-09-05-contratos-fase1-design.md`), **implementada e
aplicada** · **Estado:** 🔴 **NÃO DESENHADA.** Este documento é o **registro do
que fica para ela** — não é a spec de desenho.

> ## ⚠️ Leia isto antes de qualquer coisa
>
> **Este arquivo não é um design doc.** Ele existe para que a fase 2 comece
> **sabendo o que já foi decidido** e **o que a fase 1 deixou pronto**, sem
> redecidir nem reabrir. O desenho detalhado — schema, guardas, casos de teste,
> UI — **se faz quando chegar a vez**, com brainstorming próprio, e vira um
> arquivo de spec com o mesmo rigor da fase 1.
>
> **Por que ele existe assim.** A spec única de 05/09 (os sete microprocessos,
> 3.100 linhas) passou por **três** auditorias — 12, 5 e 5 achados — e a curva
> **parou de cair**. Por três vezes, o conserto de um achado quebrou uma regra
> vizinha, sempre no mesmo cruzamento: **cobrança × encerramento ×
> pré-vigência**. O dono cortou em duas fases em **05/09**, e o corte é
> terapêutico: **remove a dimensão que produzia os defeitos**. Redesenhar o
> dinheiro do zero, sobre uma fase 1 estável, é o ponto do corte — reaproveitar
> a redação antiga inteira desfaria o corte.

---

## 1. O que fica para esta fase

| Microprocesso | O que ela tem de entregar |
|---|---|
| **`6.5` reajuste e aditivos** | Registrar que o combinado **mudou depois de valer**: reajuste (percentual ou valor), alteração de valor, de prazo e de escopo — com o **antes** e o **depois** materializados, numerados por contrato, e com a data a partir da qual valem |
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
- **a alteração de `encerrar_contrato`** — ver §4.

---

## 2. O que a fase 1 já deixou pronto

Nada disto precisa ser criado, decidido ou renegociado.

| O que | Onde, na fase 1 | Para que serve aqui |
|---|---|---|
| **`uq_contratos_espaco_id`** (índice único em `espaco_id, id`) | §4.4 | **Alvo da FK composta** das duas tabelas novas. As duas nascem com `foreign key (espaco_id, contrato_id) references public.contratos (espaco_id, id) on delete cascade` — 🔴 **e isso não é opcional**: foi a ausência dessas FKs que a segunda auditoria pegou, e o molde é `fk_assinatura_contrato` |
| **`contratos.valor_periodo`** `numeric(14,2)` | §4.3 | É **o valor de CADA cobrança**, nunca o total. O significado está no `comment on column` e é a base do snapshot de `contrato_cobrancas.valor` |
| **`contratos.periodicidade`** `text` + `check` | §4.2, §4.3 | `'unica'`, `'mensal'`, `'trimestral'`, `'semestral'`, `'anual'`. ⚠️ **O `case` que a traduz em passo de mês precisa de `else raise`** — sem ele, um valor novo no `check` vira `null` silencioso e o laço não termina |
| **`contratos.dia_vencimento`** (1–28) | §4.3 | O dia do vencimento. O teto de 28 é deliberado (fevereiro), e a divergência com a parcela do pedido é a dívida 147 |
| **`contratos.indice_reajuste`** `text` livre | §4.3 | O nome do índice. **O sistema não calcula reajuste** — quem digita o percentual é a pessoa (dívida 155) |
| **`gerir_contratos`** (verbo) e **`posso_gerir_contrato(espaco, setor)`** | §4.1, §4.7.1 | 🔴 **A fase 2 NÃO acrescenta verbo** — aditar e gerar plano são atos de quem gere contrato. Um segundo verbo custaria **outro par de migrations** (`55P04`). E a função de alçada é **reusada sem republicar**: foi por isso que ela nasceu com nome genérico |
| **O gatilho `contrato_congelado` e a GUC `contratos.motor`** | §4.6 | As duas RPCs novas escrevem em `contratos` (o aditivo aplica valor/prazo) e **precisam de `set_config('contratos.motor','on',true)` antes do `update`**. O gatilho **não muda** — é genérico de propósito |
| **`status_contrato`, seis valores, fechado** | §4.2 | Aditivo e plano acontecem **dentro** de `'vigente'`; não são estados. **Não acrescente valor ao enum** |
| **`vigente_desde`** | §6.4, dívida 163 | 🔴 **`status = 'vigente'` NÃO quer dizer "em vigor hoje"**. Todo `where` desta fase que quiser "contrato ativo" precisa da perna `vigente_desde <= current_date` |
| **A ficha do contrato, com quatro seções** | §9.3 | A fase 2 acrescenta a **seção 5** (plano de cobrança + aditivos). **Não renumera as quatro** |
| **A aba, a nav e as 22 asserções de contagem** | §9.1 | Pagas **uma vez**, na fase 1. A fase 2 não cria aba e não mexe em nav |
| **`ehTabelaAusente`** | §9.6 | Já reconhece `PGRST202`/`42883`; as duas RPCs novas degradam por ela sem mudança |

---

## 3. As decisões da spec anterior que **continuam valendo** — não redecidir

Estas foram tomadas, argumentadas e auditadas na spec única de 05/09. Elas
**sobrevivem ao corte** e entram na fase 2 como ponto de partida, não como
pergunta aberta.

| # | Decisão | O porquê, em uma linha |
|---|---|---|
| **B1** | **`contrato_cobrancas.valor` é SNAPSHOT**, não referência a `contratos.valor_periodo` | Sem o snapshot, um reajuste em janeiro **reescreveria** o valor de toda cobrança já planejada — e um plano que muda sozinho não é plano |
| **B2** | **Competência e vencimento são DUAS colunas**, e `competencia` é sempre **dia 1** | "Mensalidade de setembro vencendo em 10/10" é o arranjo comum, e a NFS-e do `11.4` descreve *"setembro"*. O `check (extract(day from competencia) = 1)` é o que torna a coluna comparável entre contratos |
| **B3** | **O vencimento cai no MÊS da competência**: `vencimento := competencia + (dia_vencimento - 1)` | O arranjo "vence no mês seguinte" existe e exigiria uma coluna `meses_de_defasagem` que ninguém pediu |
| **B4** | **Vigência indeterminada gera 12 cobranças, não 13** — `v_fim := primeira_competencia + 11 meses`, parada `<=` | A primeira competência **já é a primeira das doze**. A ambiguidade `<` × `<=` produziria uma 13ª mensalidade descoberta pelo cliente |
| **B5** | **A guarda da primeira competência compara com `date_trunc('month', data_inicio)`**, nunca com `data_inicio` | Num contrato que começa dia 10, comparar com a data crua faz **o mês de início sumir do plano** — o dia 1 é menor que `data_inicio` e o dia 10 é recusado pelo `check` de B2 |
| **B6** | **Gerar plano de novo CANCELA (`cancelada_em`) e regera; nunca apaga** | É a D3 aplicada ao plano: *"por que sumiram cinco cobranças?"* precisa de resposta |
| **B7** | **`numero` das cobranças continua de onde parou**, e as canceladas mantêm o seu | É o que faz o histórico ser legível: *"a cobrança 7 foi cancelada e a 13 a substituiu"* |
| **B8** | **Teto de 120 linhas por geração** | Dez anos de mensal. Contrato de 15 anos exige gerar duas vezes |
| **B9** | **Guarda: `periodicidade = 'unica'` não tem plano** (`22023`) | É a **primeira defesa** contra a dupla contagem (§5) — todo contrato vindo de pedido nasce `'unica'` |
| **B10** | **Aditivo só em contrato `'vigente'`** (`42501`) | Aditivo é alteração de contrato **em vigor**; antes disso, mudar valor é **editar o rascunho**, e o "valor anterior" seria um valor que nunca cobrou nada |
| **B11** | **Aditivo de `'escopo'` NÃO toca `contratos.objeto`** — o texto vive só em `contrato_aditivos.observacao`, e `p_observacao` é **obrigatória** nesse tipo (`22023`) | Substituir destruiria o objeto legal (nada versiona a coluna); concatenar faria um blocão em que ninguém separa mais o que veio de qual documento |
| **B12** | **`contrato_aditivos.percentual` é `numeric(7,2)`, com `check` entre -100 e 1000** | 🔴 **A precisão TEM de ser maior que o teto do `check`**: com `numeric(5,2)` o valor `1000` estourava o tipo (`22003`) **antes** de a regra falar. Negativo é permitido porque redução de escopo com redução de preço é aditivo comum |
| **B13** | **O aditivo NÃO regenera o plano** — as cobranças já geradas guardam o valor antigo | Certo para as vencidas, errado para as futuras; quem resolve é a pessoa, avisada pela tela (*"há N cobranças futuras com o valor anterior"*) |
| **B14** | **O reajuste é calculado no SERVIDOR, sem prévia na tela** | Não duplicar a regra num segundo idioma (dívida 103). O custo de UX é aceito e nomeado |
| **B15** | **Esta fase NÃO escreve em `transacoes`** | Transformar cobrança prevista em conta a receber é o setor **10** (`10.4`). Se ela lançasse, duplicaria a receita dos contratos vindos de pedido |
| **B16** | **A prévia de "N cobranças serão canceladas/substituídas" é aritmética NA TELA**, sobre a lista já carregada | 🔴 **Não pode haver RPC de prévia que seja a própria RPC de efeito** — `encerrar_contrato` encerra e só depois devolve o número |

---

## 4. O que muda na fase 1 quando esta fase chegar

Três alterações, e nenhuma é gratuita:

1. 🔴 **`encerrar_contrato` passa a devolver `integer`** — quantas cobranças
   futuras foram canceladas — e volta a ter efeito fora da linha do contrato
   (`update contrato_cobrancas set cancelada_em = now() where vencimento >
   p_data and cancelada_em is null`). ⚠️ **Trocar o tipo de retorno exige
   `drop function` + `create`**, e `drop` de função citada em `grant` obriga a
   **reconceder o `EXECUTE`** — no mesmo bloco, na ordem `revoke` → `grant`
   (fase 1, §4.7.2). Uma migration que só faça `create or replace` **falha**
   com `42P13`.
2. **A asserção de contagem de funções sobe de SETE para NOVE** (fase 1, §4.10,
   asserção 6). 🔴 **Contagem exata errada ABORTA a migration** — foi o que a
   `0055` fez em produção em 04/09. A asserção da fase 2 é uma **linha nova**,
   não uma edição da anterior.
3. **A ficha ganha a seção 5** e a lista ganha a coluna de total previsto — a
   fase 1 já escreveu, em §9.2, por que hoje ela mostra `valor_periodo` + a
   periodicidade e **nunca um total**.

---

## 5. O que o corte fez DESAPARECER — e o que volta

🔴 **O quinto achado da terceira auditoria some com o corte, e volta com esta
fase.** Ele era: **um contrato natimorto (cancelado antes de vigorar) podia
ficar com cobranças vencidas ativas** — porque `encerrar_contrato` só cancelava
as cobranças com `vencimento > p_data`, e um contrato cancelado **hoje** cujo
plano fora gerado com competências **passadas** deixava para trás cobranças
vencidas, ativas, de um compromisso que nunca existiu.

**Ele só existia porque cobrança e encerramento conviviam na mesma fase.** Sem
`contrato_cobrancas`, não há o que ficar para trás. **Quando esta fase for
desenhada, ele é a PRIMEIRA pergunta a responder**, e a resposta tem de escolher
explicitamente entre:

- **(a)** cancelar **todas** as cobranças não faturadas quando o desfecho é
  `'cancelado'` (o contrato nunca vigorou, então nada era devido) e só as
  futuras quando é `'encerrado'` — o que faz o efeito depender do **mesmo
  predicado `v_ja_vigorou`** que já governa o status (fase 1, §8.2);
- **(b)** impedir a geração de plano em contrato que ainda não vigorou (guarda
  em `gerar_plano_de_cobranca`) — o que mata o caso na origem, ao preço de não
  poder planejar antes de assinar, que é justamente quando se planeja;
- **(c)** deixar como está e tratar na conciliação de Faturamento — descartável,
  mas tem de ser descartado **por escrito**.

### ✅ DECIDIDO em 06/09: a saida (a), com fundamento pesquisado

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
predicado `v_ja_vigorou`** que já governa o status (fase 1, §8.2) — desfecho
`'cancelado'` cancela **todas** as cobranças não faturadas; desfecho
`'encerrado'` continua cancelando **só as futuras**, porque as passadas
cobriram serviço que existiu.

⚠️ **Um predicado, três consumidores.** `v_ja_vigorou` já decide o status e as
guardas 6 e 7. Passa a decidir também o alcance do cancelamento. **Se ele mudar,
mudam os três** — escrever isso no comentário da função é obrigatório.

### 🔴 A FRONTEIRA que a pesquisa revelou — e que é a costura com Faturamento

**`contrato_cobrancas` é PREVISÃO, não fatura emitida.** A fatura nasce no setor
10. Isso significa que cancelar a linha do plano equivale ao **"anular"** da
tabela acima — e **só funciona enquanto nada foi emitido**.

🔴 **Se Faturamento já emitiu fatura a partir daquela linha, cancelar o plano
NÃO desfaz nada.** Ali o caso vira **nota de crédito**, que pertence ao setor
10 — e esta fase **não a implementa**.

**O que esta fase DEVE fazer a respeito, ainda que não resolva:**
1. `contrato_cobrancas` nasce com o alvo de FK que Faturamento vai usar para
   dizer *"esta fatura veio desta cobrança"* — sem ele, ninguém consegue
   descobrir depois se uma linha cancelada já virou fatura;
2. o efeito de cancelamento **cancela só o que ainda não virou fatura**, e o
   critério tem de ser legível no banco, não suposto;
3. **fica escrito que a nota de crédito é do setor 10** — e que faturar sobre
   cobrança cancelada é o defeito que aquela fase tem de barrar.

⚠️ **Se isto não for escrito agora, Faturamento redescobre como bug**, com
fatura viva de contrato cancelado — que é exatamente o cenário que esta
pergunta existe para impedir.

⚠️ **Nenhuma das três está decidida.** Foi a tentativa de decidir isso **junto**
com a pré-vigência e o encerramento programado que produziu a rodada de
consertos que se contradiziam.

**E as duas funções puras que sumiram da fase 1** (`totalPrevistoDoContrato`,
`cobrancasAtingidasPor`) **voltam com esta fase, e voltam redesenhadas**: a
primeira **sem** o parâmetro `valorPeriodo` (com ele, o retorno para lista vazia
era indefinido, e a tela mostrava um total falso num contrato sem plano); a
segunda, com os dois modos (`'encerrar'` e `'regerar'`) que a decisão B16 exige.

---

## 6. Dívidas que esta fase vai registrar — **170 em diante**

A fase 1 usou **141–169**. Estas nascem com a fase 2 e **já estão nomeadas**,
para não serem redescobertas:

| # | Resumo |
|---|---|
| 170 | **Teto de 120 cobranças por geração** e horizonte de **12 meses** para vigência indeterminada (B4, B8). Contrato de 15 anos exige gerar duas vezes |
| 171 | 🔴 **O aditivo NÃO regenera o plano** (B13) — reajustar muda `valor_periodo`, e as cobranças futuras já geradas guardam o valor antigo. Quem regenera é a pessoa, avisada pela tela |
| 172 | **O reajuste não tem prévia no cliente** (B14) — o valor novo só aparece depois de gravar. É o preço de não duplicar a regra num segundo idioma (dívida 103) |
| 173 | 🔴 **Dupla contagem `pedido → contrato → fatura`**: um contrato vindo de pedido, cujas parcelas **já viraram contas a receber** na aprovação (`0054`), com a periodicidade trocada à mão, planeja de novo o mesmo dinheiro. **O banco não bloqueia, por escolha** (existe o caso legítimo: implantação + manutenção mensal). As defesas são a guarda B9, o aviso na tela **com os números lidos de `pedido_parcelas`** — e ele tem de repetir **no momento de gerar o plano**, não só ao trocar o campo |
| 174 | **`contrato_cobrancas` não é fatura**, e `uq_contrato_cobrancas_espaco_id` nasce **sem uso** — alvo da FK de Faturamento. E a guarda de regeneração precisará da perna `not exists (select 1 from faturas where cobranca_id = ...)`, que hoje não pode existir |
| 175 | **A primeira cobrança pode vencer antes de `data_inicio`** (B5): competência é rótulo de mês, então um contrato que começa em 20/09 com vencimento dia 10 gera `01/09` vencendo em `10/09`. A tela avisa e deixa escolher o mês seguinte; **o banco não distingue mensalidade antecipada de erro de operação** |
| 176 | **A prévia de "N cobranças serão canceladas" é calculada na tela** (B16). O número pode divergir se alguém gerar plano noutra aba; o retorno da RPC mostra o número real depois |
| 177 | **Precisão de coluna × teto de `check`** (B12): a regra que fica é *coluna com teto escrito precisa de precisão maior que o teto, senão o tipo fala primeiro e fala errado*. Acima de 99.999,99 o `22003` volta, e a defesa passa a ser o `max` do campo no diálogo |
| 178 | **O "escopo vigente" não é coluna** (B11): o escopo de hoje é `objeto` + os aditivos de escopo, montado **na ficha**. Quem consultar `contratos.objeto` em SQL lê o texto **original** |
| 179 | 🔴 **Contrato natimorto com cobranças vencidas ativas** — o achado que sumiu com o corte (§5). **Tem de ser decidido no desenho desta fase**, entre as três saídas listadas |

---

## 7. Como começar esta fase, quando o dono mandar

1. **Confirmar que a fase 1 está aplicada em produção** — as duas migrations, o
   verbo no Admin de uma empresa real, e o grant de coluna conferido
   (fase 1, §10.6). Esta fase escreve **em cima** daquele schema.
2. **`superpowers:brainstorming`**, e a **primeira** pergunta é a de §5 (o
   contrato natimorto), porque ela decide a forma do efeito de
   `encerrar_contrato`, que é a única peça da fase 1 que esta fase altera.
3. **A segunda é a dívida 173** (dupla contagem) — o dono precisa decidir, antes
   do desenho, se o banco bloqueia ou só avisa. A spec anterior escolheu
   *avisar*; a escolha é dele.
4. Só então o design doc, no rigor da fase 1, em
   `docs/superpowers/specs/`.

⚠️ **E uma disciplina que veio das três auditorias:** **desenhar o plano de
cobrança sem reabrir a máquina de estados**. Se o desenho da fase 2 precisar
mudar `status`, `vigente_desde` ou as guardas de encerramento da fase 1, isso é
sinal de que o acoplamento voltou — e é o momento de parar e perguntar, não de
consertar em volta.
