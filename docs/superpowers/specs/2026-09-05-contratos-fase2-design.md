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
>
> ### Revisão de 06/09 — os sete achados da auditoria externa
>
> Uma auditoria externa achou **sete** defeitos nesta spec, e **os sete se
> sustentaram**. Dois derrubavam a migration ou o desenho:
> **(1)** §5.6 mandava copiar o corpo de `encerrar_contrato` *literal* e
> acrescentar `get diagnostics v_canceladas` — mas `v_canceladas` **não existe no
> `declare` da `0057`** (`42703`, e a transação única leva a fase junto);
> **(2)** uma décima guarda de `gerar_plano_de_cobranca` recusava a regeneração
> quando houvesse qualquer cobrança faturada, **contradizendo cinco seções** e
> matando a única remediação do aditivo depois da primeira fatura — **ela saiu**,
> e o que ocupa o lugar é o salto de competência do laço (§7.5).
> Os outros cinco: **(3)** o `else raise_periodicidade_desconhecida()` de §7.3,
> que não compila (`42883`); **(4)** a guarda 9 do aditivo sem negativa no teste;
> **(5)** os botões da seção 5 sem checar alçada; **(6)** o `check` de
> cancelamento na forma errada no bloco principal da DDL; **(7)**
> `useEncerrarContrato` descartando o retorno novo.
> ⚠️ **Cada conserto diz, no lugar, por que a versão anterior estava errada** —
> e as contagens que eles mudaram estão marcadas onde vivem: **nove** guardas em
> `gerar_plano_de_cobranca` (§5.5, §7.2), as negativas do caso 3 (§10.2, que a
> revisão seguinte levou a **dez**), **três** coisas acrescentadas ao corpo de
> `encerrar_contrato` (§5.6), **três** leitores de `faturada_em` (§4.2) e a
> lista de atualizações obrigatórias (§10.5, que a revisão seguinte levou a
> **sete** linhas).
>
> ### Revisão de 06/09 — a SEGUNDA auditoria, e os seis achados
>
> A mesma spec voltou para auditoria depois da rodada acima e recebeu **seis**
> achados — **cinco importantes e um menor, nenhum crítico**. 🔴 **Os seis se
> sustentaram, e o mais caro é filho do conserto anterior:**
> **(1)** a tabela do bloco A (§9.2) avaliava a **alçada** antes do **estado**, e
> a linha do *"Gerar plano de novo"* não pedia estado nenhum — **contrato
> encerrado ou cancelado exibia o botão**, que devolve `42501` da guarda 5. A
> versão de antes da rodada passada gateava esses botões **só** pelo estado e
> acertava este caso **por acidente**; o conserto da alçada **trocou** o gate em
> vez de somá-lo. **É a quarta vez nesta família de specs que um conserto derruba
> a regra vizinha**, e agora cada linha da tabela carrega o próprio estado, em
> vez de depender da linha de cima.
> **(2)** o índice `idx_contrato_cobrancas_faturada` (§5.3) ainda era justificado
> pela **guarda 10 removida** — e o rótulo dizia *"manutenção das FKs de
> `auth.users`"*, coisa que ele nunca fez. 🔴 **A metade que ninguém tinha
> notado é o FORMATO**: a guarda 10 perguntava *por contrato*, o salto do laço
> que ocupou o lugar dela pergunta *por competência*, **até 120 vezes por
> geração** — o índice ganhou `competencia`.
> **(3)** §9.4 mandava a mensagem *"Contrato encerrado"* sempre que
> `canceladas === 0`, **apagando a distinção encerrado × cancelado** que a fase 1
> tem e que a decisão de §4.1 usa inteira.
> **(4)** §5.4 não dizia o que gravar em `data_fim_nova` fora do tipo `'prazo'`,
> e ali **o nulo é dado** (§5.1): dois executores gravariam coisas diferentes, e
> um deles faria um reajuste dizer *"→ indeterminada"*.
> **(5)** a guarda 9 de `gerar_plano_de_cobranca` **não tinha negativa** (§10.2,
> caso 5) — e a omissão dela não levanta erro: devolve **zero** e a tela diz
> *"plano gerado"* sobre nada.
> **(6)** *(menor)* a asserção 9 do Bloco I lia *"pelo nome"* um `check` que a
> DDL declarava **anônimo** (§5.2, §5.9).
> ⚠️ **E as contradições colaterais que vieram com eles, fechadas aqui:** o
> cabeçalho do caso 3 dizia *"uma negativa por PERNA"* e o parágrafo três linhas
> abaixo dava **uma** negativa às **duas** pernas da guarda 9 — a régua passou a
> ser **uma por `if` com mensagem própria** (§5.4), e foi ela que cobrou as
> **duas pernas de data da guarda 7** que faltavam (§10.2, caso 3); e a prévia de
> B16, prometida em **três** lugares, **não era renderizada em nenhum** — §9.2.1
> é nova, e o modo `'encerrar'` de `cobrancasAtingidasPor` deixou de ser código
> morto com teste verde.
> 🔴 **As contagens que estes consertos mudaram** — e contagem errada **aborta a
> migration**: **dez** negativas no caso 3 (§5.4, §10.2), **cinco** asserções no
> caso 4 (§10.2), **sete** linhas na lista de atualizações obrigatórias (§10.5).
> ⚠️ **O que NÃO mudou:** **nove** guardas em cada RPC, **cinco** puras (§9.3),
> **onze** asserções e **nove** funções no Bloco I (§5.9), **seis** provas de
> `cobrancasAtingidasPor` (§10.1), **sete** casos e **um** smoke.
> ⚠️ **A faixa de dívidas 170–186 está CHEIA**: os dois consertos que pediam
> registro **estenderam** dívidas existentes, e a extensão está dita dentro
> delas — a **176** (as duas prévias, onde são renderizadas e o que não tem
> teste) e a **183** (`data_fim_nova` é snapshot, logo nunca nula num contrato
> com prazo).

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
| **`contratos.periodicidade`** `text` + `check` | `0057:153-154` | `'unica'`, `'mensal'`, `'trimestral'`, `'semestral'`, `'anual'`. ⚠️ **O `case` que a traduz em passo de mês precisa de um ramo de nulo com `raise` DEPOIS dele** (`else null` no `case`, `if v_passo is null then raise` fora) — sem ele, um valor novo no `check` vira `null` silencioso e o laço não termina. 🔴 **`else raise ...` DENTRO do `case` escalar não compila**: `raise` é comando, não expressão (§7.3) |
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
| **B16** | **A prévia de "N cobranças serão canceladas/substituídas" é aritmética NA TELA**, sobre a lista já carregada | 🔴 **Não pode haver RPC de prévia que seja a própria RPC de efeito** — `encerrar_contrato` encerra e só depois devolve o número | §9.3 (`cobrancasAtingidasPor`) **e §9.2.1** (onde ela é RENDERIZADA) |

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
| 2 | O cancelamento **só alcança o que ainda não virou fatura**, e o critério tem de ser **legível no banco, não suposto** | 🔴 **A coluna `faturada_em timestamptz`** (§5.2). Ela nasce **sempre nula**, **nada nesta fase a escreve**, e tem **TRÊS leitores**: as duas instruções de cancelamento — a de `encerrar_contrato` (§5.6) e a de regeneração (§7.5) —, que carregam a perna `faturada_em is null`, **e o salto de competência do laço** (§7.5), que impede a regeneração de criar uma segunda linha para a competência já faturada. **É a diferença entre uma regra escrita e uma regra suposta** |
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
dia** — os três acima a leem —, e é isso que impede que ela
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

  -- B2 -- O MES, SEMPRE NO DIA 1. O check e o que a torna comparavel, e ele
  -- e NOMEADO porque a assercao 9 do Bloco I (secao 5.9) o le PELO NOME.
  competencia   date        not null
                  constraint contrato_cobrancas_competencia_dia_1
                  check (extract(day from competencia) = 1),
  -- B3 -- o vencimento cai NO MES da competencia.
  vencimento    date        not null,
  -- B1 -- SNAPSHOT de contratos.valor_periodo no ato da geracao.
  valor         numeric(14,2) not null check (valor >= 0)
                                       check (valor <> 'NaN'::numeric),

  -- B6 -- cancelar, nunca apagar.
  cancelada_em  timestamptz,
  cancelada_por uuid,

  --  A FRONTEIRA COM FATURAMENTO (secao 4.2). Nasce SEMPRE NULA, NADA nesta
  -- fase a escreve, e ela tem TRES LEITORES: as duas instrucoes de
  -- cancelamento e o salto de competencia do laco de geracao (secao 7.5).
  faturada_em   timestamptz,

  gerada_por    uuid,
  gerada_em     timestamptz not null default now(),

  constraint contrato_cobrancas_numero_positivo check (numero > 0),
  --  O VENCIMENTO NAO SAI DO MES DA COMPETENCIA. `+ 27` e nao
  -- `+ interval '1 month'`: date + integer e IMMUTABLE e cabe num check; e o
  -- teto de 28 de dia_vencimento (0057:160-161) garante que 27 e o maximo.
  constraint contrato_cobrancas_vencimento_no_mes
    check (vencimento >= competencia and vencimento <= competencia + 27),
  --  O AUTOR NAO E AMARRADO AO FATO. Permite `cancelada_em` SEM autor (o
  -- usuario foi apagado e a FK `set null` zerou a coluna) e proibe autor SEM
  -- data. A bi-implicacao `(cancelada_em is null) = (cancelada_por is null)`
  -- -- que e o que sai natural do molde de contratos_aviso_coerente
  -- (0057:236-237) -- DERRUBARIA `auth.admin.deleteUser` com 23514. Leia o
  -- paragrafo abaixo antes de "corrigir por simetria".
  constraint contrato_cobrancas_cancelamento_coerente
    check (cancelada_em is not null or cancelada_por is null)
);
```

🔴 **`id uuid` aqui, e PK composta nos aditivos** — a assimetria está explicada
em §5.1 e existe por **um** motivo: `faturas.cobranca_id` (setor 10) vai apontar
para cá, via `uq_contrato_cobrancas_espaco_id` (§5.3).

🔴 **O `check` de dia 1 tem NOME — `contrato_cobrancas_competencia_dia_1` —, e
a versão anterior desta spec o deixava anônimo.** A asserção 9 do Bloco I (§5.9)
manda ler **pelo nome, em `pg_constraint`**, *"as duas constraints que são a
fronteira e a régua"* — e uma delas não tinha nome nenhum para ler. Quem
implementasse a migration tinha de **adivinhar** entre dar nome à DDL ou
consultar pelo nome que o PostgreSQL gera por convenção
(`contrato_cobrancas_competencia_check`), e as duas escolhas são incompatíveis:
a asserção escrita sobre o nome de convenção **passa verde** sobre uma tabela
antiga de dev cujo `check` foi criado com outro nome, que é **exatamente** o
defeito que a asserção 9 existe para pegar. **Nome de constraint que uma
asserção lê nunca é o nome que o banco inventa.** ⚠️ **Os outros `check` inline
desta tabela continuam anônimos de propósito** — nenhuma asserção os lê, e
nomear por simetria seria seis nomes a manter para nada.

🔴 **`check (extract(day from competencia) = 1)` é o coração de B2**, e ele é a
razão de a guarda 8 de §7.2 comparar com `date_trunc('month', data_inicio)`:
comparar com `data_inicio` cru num contrato que começa dia 10 faria a RPC ou
**pular o mês de início** ou tentar gravar `10/09` e morrer com `23514`.
**Constraint é rede, não porta** — quem barra é a guarda.

🔴 **Por que o `check` do cancelamento é `cancelada_em is not null or
cancelada_por is null`, e não a bi-implicação.** `cancelada_por` é `uuid` sem
`not null` e com FK `on delete set null` (§5.3): quando o usuário que cancelou é
apagado, quem zera aquela coluna é **o Postgres**, sem ninguém pedir. Um `check`
escrito como `(cancelada_em is null) = (cancelada_por is null)` passaria a ser
violado **naquele instante** e devolveria `23514` — **derrubando
`auth.admin.deleteUser`**. É a armadilha do Bloco B2 da `0032` por uma quarta
porta.

⚠️ **E a forma perigosa é a que sai natural do molde**: `contratos_aviso_coerente`
(`0057:236-237`) é uma bi-implicação, e **naquela tabela ela é certa**, porque as
quatro colunas de aviso são zeradas **juntas pela RPC**. Aqui, uma delas é zerada
pelo banco. **O mesmo molde, na tabela ao lado, vira um bug de operação** — e é
por isso que o motivo está escrito **dentro** da DDL, e não só neste parágrafo.

🔴 **A versão anterior desta spec trazia a bi-implicação no bloco principal e o
conserto num segundo bloco, quarenta linhas abaixo.** Quem fizesse o que qualquer
implementador faz — copiar o SQL do bloco da tabela — implantaria **o defeito**,
e a migration passaria verde: o `23514` só apareceria no dia em que alguém
apagasse um usuário. **A forma certa é a única forma que aparece.**

**O que a forma que ficou permite e proíbe:** permite `cancelada_em` sem autor (o
usuário foi apagado — o fato do cancelamento continua verdadeiro) e proíbe autor
sem data (que seria dado incoerente de verdade). **O caso 6 de §10.2 prova
isto**, e §13 item 9 registra a decisão.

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
  'Carimbo do setor 10 quando esta previsao virou fatura emitida. NASCE NULA E NADA NA FASE 2 A ESCREVE, e tem TRES LEITORES: os dois cancelamentos (encerrar_contrato e regeracao), que alcancam SO o que ainda nao virou fatura, e o salto de competencia do laco de gerar_plano_de_cobranca, que NAO recria a competencia ja faturada -- sem ele a regeracao deixaria DUAS linhas vivas para o mesmo mes. Cancelar linha ja faturada nao desfaz nada: ali o caso e NOTA DE CREDITO, e ela e do setor 10. Divida 174.';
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

-- 5. O SALTO DE COMPETENCIA DO LACO DE GERACAO (secao 7.5): "esta competencia
--    deste contrato ja tem linha faturada viva?", uma vez por volta do laco.
--    PARCIAL de proposito -- indexa so as faturadas, que sao o lado raro.
create index if not exists idx_contrato_cobrancas_faturada
  on public.contrato_cobrancas (espaco_id, contrato_id, competencia)
  where faturada_em is not null;
```

⚠️ **O índice 5 é a exceção à regra "índice para coluna quase sempre nula é
custo de escrita sem leitor"** (`0057:369-372`): ele é **parcial em
`faturada_em is not null`**, então indexa **só** as linhas que existem.
**Índice parcial sobre o lado raro é o inverso do defeito que aquele comentário
descreve.**

🔴 **E este índice é o último resto da guarda 10, em DUAS metades — o rótulo e o
formato — e as duas estavam erradas.** A versão anterior o rotulava
*"MANUTENCAO das FKs de auth.users"*, que é o raciocínio de `0057:363-367` e
**não tem nada a ver com esta coluna** (as FKs de `auth.users` desta fase são
`registrado_por`, `cancelada_por` e `gerada_por`); e dizia que *"o leitor dele é
a guarda de regeneração, que pergunta **há alguma faturada neste contrato?**"* —
**essa pergunta era a guarda 10, que saiu nesta mesma revisão** (§7.2). Um
índice justificado por uma regra que o próprio arquivo removeu é custo de
escrita que ninguém sabe defender, e o primeiro leitor da migration o apaga com
razão.

🔴 **O formato mudou junto com o rótulo, e é por isso que o índice fica.** A
guarda 10 perguntava **por contrato** (uma consulta, sem competência), e
`(espaco_id, contrato_id)` a servia. O que ocupou o lugar dela pergunta **por
competência**, **dentro do laço** — `f.espaco_id`, `f.contrato_id`,
`f.competencia`, `faturada_em is not null`, `cancelada_em is null` (§7.5) —, e
isso é **até 120 consultas por geração**. Com o índice na forma antiga, cada uma
varria todas as faturadas do contrato; com `competencia` na terceira posição, é
uma busca direta. **Trocar a regra e deixar o índice na forma da regra antiga é
o mesmo defeito do rótulo, um nível abaixo** — e este era o que ninguém tinha
notado.

⚠️ **A perna `cancelada_em is null` do salto NÃO entra no índice**: uma linha
faturada e cancelada é rara ao ponto de não existir hoje (§7.5), e um segundo
predicado no `where` do índice parcial custaria mais manutenção do que a
filtragem das pouquíssimas linhas que ele evita.

⚠️ **Não há índice em `contrato_aditivos` além da PK** — a única leitura é *"os
aditivos deste contrato"*, e a PK `(espaco_id, contrato_id, numero)` já a serve
pelo prefixo.

⚠️ **E não há índice para `registrado_por`, `cancelada_por` e `gerada_por`**, as
três FKs `set null` para `auth.users` — nem a `0057` os tem para as suas
(`0057:363-367` indexa `cliente_id`, `pedido_id` e `setor_id`, que são FKs para
tabelas **deste** schema). **Isto é o mesmo silêncio da fase 1, e não uma
omissão desta**: as três colunas são de trilha, ninguém consulta por elas, e o
único varrimento que a ausência custa é o de `auth.admin.deleteUser`, que é raro
e não está em caminho de tela. ⚠️ **Está escrito porque a versão anterior
rotulava o índice 5 como *"manutenção das FKs de `auth.users`"*** — quem lesse
aquele rótulo suporia as três cobertas por um índice que não olha para nenhuma
delas.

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

🔴 **E as guardas de ARGUMENTO — 6, 7, 8 e 9 — têm negativa própria, sem
exceção**: são as **dez** do caso 3 (§10.2). ⚠️ **A guarda 9 entrou na revisão
anterior; as duas pernas de DATA da guarda 7 entraram nesta.** As de estado e
alçada (4 e 5) têm as suas no caso 2; as comuns 1 a 3 (`28000`, `P0002`,
vínculo) são as da fase 1 e ficam cobertas por `migration-0057.spec.ts`, como
nas outras cinco RPCs daquela fase.

🔴 **A régua que decide quantas negativas cada guarda pede, e ela vale para as
duas RPCs desta fase:** **uma negativa por `if` com mensagem própria.** Pernas
que dividem o mesmo `if` e a mesma mensagem dividem uma negativa — uma delas já
prova que aquele `if` existe e dispara. Pernas que **têm mensagem própria** têm
negativa própria, porque nada mais prova que aquele `if` foi escrito.
⚠️ **Escrita como *"uma por perna"*, esta régua se contradizia sozinha**: a
guarda 9 tem duas pernas e uma negativa só (§10.2, caso 3), o que estava certo e
lia como exceção. **Escrita por `if`, ela dá o mesmo resultado na guarda 9 e
cobra as duas que faltavam na guarda 7** — cujas pernas de data têm
justificativas diferentes em §6.2 (*"não retroage"* × *"depois do fim não altera
nada"*) e, portanto, mensagens diferentes.

🔴 **E há UMA exceção, escrita aqui para não ser reinventada nem "corrigida": a
perna de NULO da guarda 6.** Ela divide o `if` **e** a mensagem
(`c_tipo_invalido`) com a perna da lista, e mesmo assim tem negativa própria —
são as **duas primeiras** do caso 3 (§10.2). **Por quê:** o modo de falhar dela é
**o `if` inteiro não disparar**. Sem o `p_tipo is null or`, `null not in (...)` é
`NULL`, `if NULL then` não entra no ramo (doutrina do nulo, fase 1 §4.7.0), o
tipo nulo **passa** — e a negativa da lista continua **verde**, porque ela chega
ao ramo. **Nenhuma outra negativa prova que aquele `or` foi escrito.**
⚠️ **A perna a mais da guarda 9 NÃO é desse tipo** — as duas comparações dela
falham do mesmo jeito visível, e uma prova que o `if` existe —, e por isso ela
continua com **uma**. **A exceção é a doutrina do nulo, não uma segunda régua.**

🔴 **A aritmética, para ninguém a refazer errado e "consertar" a contagem:**
**NOVE `if`** de argumento (1 na guarda 6, 3 na 7, 4 na 8, 1 na 9), **NOVE
mensagens `c_*` distintas** e **DEZ negativas** — a décima é a do nulo do tipo.
⚠️ **Negativa não é mensagem:** quem contar mensagens pela lista de negativas de
§10.2 acha dez e cria uma constante a mais; quem contar negativas pelos `if` acha
nove e apaga a do nulo. **São nove e dez, e as duas contagens estão certas.**
É esta linha que §9.4 usa para dimensionar `TEXTOS_22023`.

**O efeito, e ele tem duas metades que não podem trocar de ordem:**

```
1. o INSERT em contrato_aditivos, com numero := coalesce(max,0)+1 do contrato e
   as QUATRO colunas de snapshot, TODAS as quatro em TODOS os quatro tipos:
     valor_anterior    := v_contrato.valor_periodo   (o valor ANTES do update)
     valor_novo        := case p_tipo when 'reajuste' then <a conta de 6.4>
                                      when 'valor'    then p_valor_novo
                                      else v_contrato.valor_periodo end
     data_fim_anterior := v_contrato.data_fim
     data_fim_nova     := case when p_tipo = 'prazo' then p_data_fim_nova
                               else v_contrato.data_fim end
2. o UPDATE em contratos -- SO nos tipos que mexem no combinado --, precedido de
   `set_config('contratos.motor','on',true)`.
```

🔴 **`data_fim_nova` é SNAPSHOT nos três tipos que não mexem no prazo, e não
`null`.** Num aditivo de `'reajuste'`, `'valor'` ou `'escopo'` ela recebe
**`v_contrato.data_fim`** — o mesmo valor de `data_fim_anterior` —, exatamente
como `valor_novo` recebe `valor_periodo` num aditivo de `'prazo'` ou
`'escopo'`. **É a regra de §5.1 aplicada às outras duas colunas:** *snapshot é
do momento, não do campo*.

🔴 **Por que a versão anterior estava errada.** Ela detalhava a captura de
`data_fim_anterior` e **não dizia uma palavra sobre `data_fim_nova`** fora do
tipo `'prazo'` — e `p_data_fim_nova` só é fornecida naquele tipo. Um executor
gravaria **`null`** (o parâmetro cru), outro gravaria o snapshot, e os dois
teriam lido a mesma spec. **E o `null` não é o desempate inofensivo que parece:**
§5.1 diz, com `🔴`, que *"o nulo aqui é DADO — vigência indeterminada é estado
legítimo"*. Um reajuste num contrato que termina em 31/12/2027 gravaria
`data_fim_anterior = 31/12/2027` e `data_fim_nova = null`, e a ficha leria
**"prazo: 31/12/2027 → indeterminada"** — um aditivo de reajuste dizendo que
converteu o contrato para prazo indeterminado. **Coluna cujo nulo é dado não
aceita nulo por omissão.**

⚠️ **E o par continua nulo-nulo no contrato de vigência indeterminada**, que é
o caso legítimo: `data_fim` é `null`, as duas colunas recebem `null`, e a ficha
lê *"indeterminada → indeterminada"*, que é a verdade. **A regra não inventa
data; ela copia a que existe.** O que ela proíbe é a **assimetria**. §10.2, caso
4, tem a asserção que prende isto, e a dívida 183 registra a consequência: com
`data_fim_nova` sempre preenchida a partir do contrato, **nenhum aditivo desta
fase consegue escrever `null` ali de propósito** — nem o de `'prazo'`, que a
guarda 8 impede.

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

🔴 **São NOVE guardas, e não dez.** A décima — *"existe cobrança faturada neste
contrato"* — **saiu nesta revisão**, porque contradizia cinco seções e matava a
regeneração para sempre depois da primeira fatura; o porquê inteiro está em §7.2,
e o que ocupa o lugar dela é o salto de competência do laço (§7.5).

**O efeito, nesta ordem:**

```
1. CANCELA as vigentes: update ... set cancelada_em = now(), cancelada_por = uid
   where cancelada_em is null AND faturada_em is null   (B6 + secao 4.2);
2. GERA, em laco, do mes da competencia ate v_fim, com passo da periodicidade,
   PULANDO toda competencia que ja tenha linha FATURADA viva (secao 7.5);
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

🔴 **O corpo é o de `0057:1044-1174`, LITERAL, mais TRÊS coisas** — e "literal"
não é preguiça: aquele corpo tem **sete** guardas auditadas e o `update` que
zera as quatro colunas de aviso, sem o qual o `check`
`contratos_sem_aviso_apos_desfecho` derruba o encerramento com `23514`.
**Copiar e acrescentar; nunca reescrever de memória.**

🔴 **A PRIMEIRA das três é uma LINHA NO `declare`, e ela é a mais fácil de
perder justamente porque a instrução é "copiar literal".** O `declare` da
`0057:1045-1066` tem **quatro** variáveis — `v_uid`, `v_contrato`, `v_espaco`,
`v_ja_vigorou` — e **`v_canceladas` NÃO está entre elas** (leia
`0057:1063-1066`; a versão `void` não contava nada, então nunca precisou dela).
Acrescentar `get diagnostics v_canceladas = row_count` a uma cópia literal
daquele `declare` **não compila**: `42703`, coluna/variável inexistente — e, como
esta migration é **uma transação só** (§5.0), o `create function` que falha
**aborta a fase inteira**, com as duas tabelas novas e tudo o mais indo junto no
rollback. **A versão anterior desta seção mandava copiar o corpo e acrescentar o
`get diagnostics`, sem dizer que a variável não existe no original — era uma
migration que não compilava, escrita como se compilasse.**

```sql
declare
  -- ... as quatro variaveis e os dez `constant text` de 0057:1045-1066,
  -- COPIADOS LITERALMENTE, mais esta linha, que NAO EXISTE NO ORIGINAL:
  v_canceladas integer;
```

⚠️ **O `0058_down.sql` NÃO leva esta linha** (§5.10): ele restaura a versão
`void`, que não conta nada. Copiar o `declare` da fase 2 para o rollback deixaria
uma variável declarada e nunca usada — inofensiva, mas mentirosa sobre o que
aquela função faz.

As duas coisas que se acrescentam **depois** do `update` em `contratos`:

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

🔴 **E o lado do cliente muda junto, em DOIS arquivos e não um:**
`encerrarContrato` (`lib/services/contratos.ts:352`) passa a devolver `number`
— **e o corpo dele hoje descarta o `data` da RPC** —, **e
`useEncerrarContrato` (`lib/hooks/useContratos.ts:280`) passa a consumir esse
retorno**, porque o `onSuccess` dele hoje é `(_dado, variaveis)` com **mensagem
fixa**. TypeScript **não** vai reclamar de nenhum dos dois — a mudança é
**silenciosa no compilador** e visível só na tela que deveria dizer *"3 cobranças
canceladas"*. ⚠️ **Sem o segundo arquivo, todo o preço desta seção — o `drop
function`, a janela de `42883` de §10.6, as asserções 6, 7 e 11 do Bloco I — é
pago para um número que ninguém lê.** §9.4.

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
   `contrato_cobrancas_vencimento_no_mes` e
   **`contrato_cobrancas_competencia_dia_1`**, lidos em `pg_constraint`.
   🔴 **Os dois nomes são escritos na DDL de §5.2** — o segundo passou a ser
   nesta revisão. Enquanto ele era um `check` **inline anônimo**, esta asserção
   pedia para ler um nome que a DDL não dava, e o executor tinha de escolher
   entre nomeá-lo ou mirar no nome de convenção do PostgreSQL
   (`contrato_cobrancas_competencia_check`) — **duas migrations diferentes
   saindo da mesma linha desta lista**. ⚠️ **Sem esta asserção, um `create table if not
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

🔴 **As três pernas são TRÊS `if` com TRÊS mensagens, e cada uma tem negativa
própria** (§10.2, caso 3 — a régua está em §5.4). ⚠️ **A versão anterior desta
spec testava só a do nulo**, e as duas de data ficavam sem prova nenhuma: um
operador invertido (`>` no lugar de `<`) ou uma perna simplesmente **não
escrita** deixava a suíte **verde** — a negativa do nulo passa igual, porque ela
dispara no `if` de cima. O efeito em produção é o que a própria perna existe para
barrar: aditivo retroagindo para antes de o contrato existir, ou começando a
valer depois de ele acabar, **os dois gravados com sucesso**. ⚠️ **E não dá para
alegar a economia da guarda 9 aqui** — lá as duas pernas moram no **mesmo** `if`,
com a **mesma** mensagem; aqui as justificativas são diferentes, logo as
mensagens são diferentes, logo os `if` são diferentes.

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

🔴 **E ela tem negativa própria no teste** (§10.2, caso 3, a décima e última da
lista) — `'prazo'`
com `p_data_fim_nova` anterior a `p_vigencia`. ⚠️ **Ela era a única das nove sem
negativa**, e a ausência era do tipo que não aparece: omitida ou com o limite
trocado, **a suíte ficava verde** e a guarda só se manifestava em produção como
`23514` de constraint. **Guarda sem negativa é guarda que ninguém prova que
existe.**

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

🔴 **E ela tem negativa própria no teste, com âncora** (§10.2, caso 5) — a
competência do mês **seguinte** ao de `data_fim` → `22023`, e a competência do
**próprio mês** de `data_fim` **passa**. ⚠️ **A versão anterior desta spec não
tinha nenhuma das duas, e a ausência era invisível pela pior razão**: guarda 9
omitida, o laço não roda, a RPC devolve **`0`** — **sem erro**. Um teste que só
contasse linhas veria zero linhas, que é o que uma recusa também produz; a suíte
ficava **verde** com a guarda inteira faltando, e a tela dizia *"plano gerado"*
sobre nada. **É o mesmo defeito que a guarda 7 (competência nula) tem por outra
porta — e a 7 tinha negativa desde sempre, a 9 não.**

⚠️ **A âncora é metade da prova, e não decoração.** O que ela prende é o
**operador**: num contrato que termina dia **20**, a competência do dia 1
daquele mês **tem de ser aceita** — é a última do plano, e é ela que B4 conta.
Escrita com `>=` no lugar de `>`, a guarda **come o mês final** e o horizonte
encolhe um mês sem erro nenhum, que é a guarda 8 (B5) espelhada no outro
extremo. **Sem a âncora, essa versão errada passa na negativa** — a negativa
mira o mês **seguinte**, e `>=` o recusa igual.

⚠️ **Aqui o `date_trunc` NÃO é a perna que importa**, ao contrário da guarda 8:
`v_comp` é sempre dia 1, então `v_comp > data_fim` e
`v_comp > date_trunc('month', data_fim)` **recusam exatamente o mesmo
conjunto**. Ele fica pela simetria com a guarda 8 e para o leitor não ter de
refazer esta conta — **não porque a forma crua erre**. Dizer que erra seria
inventar uma armadilha e mandar testá-la.

🔴 **NÃO existe uma guarda 10, e a ausência é decisão desta revisão** — as
guardas de `gerar_plano_de_cobranca` são **nove**, e a nona é a de cima.

**O que havia aqui, e por que saiu.** Uma versão anterior desta spec tinha uma
décima guarda que abortava a RPC com `22023` se **qualquer** cobrança do contrato
tivesse `faturada_em` preenchida. Ela **contradizia cinco seções deste mesmo
arquivo**: a §4.2 (obrigação 2), a §5.2 (o `comment on column` de `faturada_em`),
a §7.5, a §9.3 e a §10.1 dizem, todas, que a regeneração **cancela só as não
faturadas e preserva as faturadas**. Com a guarda, a perna `and faturada_em is
null` do `update` de §7.5 era **código morto** — se a guarda passou, não há
faturada nenhuma para a perna excluir — e o modo `'regerar'` de
`cobrancasAtingidasPor` **prometia na tela uma lista que a RPC recusava por
inteiro**, que é exatamente a classe de defeito que §9.2 nomeia (*"botão que
devolve erro é pior que botão ausente"*).

🔴 **E o custo dela não era só de coerência de texto: era funcional e
permanente.** `faturada_em` passa a ser carimbada mensalmente assim que
Faturamento (`10`) existir. Com a guarda, **todo contrato vivo ficaria sem
regeneração para sempre depois da primeira fatura** — e a regeneração é a
**única** saída que §6.5 e §9.2 oferecem para o aditivo que não regenera o plano
(B13, dívida 171). A tela continuaria dizendo *"há N cobranças futuras com o
valor anterior — gerar plano de novo"* sobre um botão que devolveria `22023` em
qualquer contrato faturado. **Uma guarda que mata a única remediação do desenho
não é fronteira, é beco.**

**A objeção que a guarda tinha razão de levantar continua de pé, e é resolvida em
§7.5:** preservar as faturadas e cancelar o resto produziria **duas linhas para a
mesma competência** — a faturada antiga e a nova — se a regeneração recriasse
aquela competência. **Somar as duas é dupla cobrança; ignorar uma é escolher em
silêncio.** A resposta não é recusar o contrato inteiro: é o laço **pular a
competência que já tem linha faturada viva** (§7.5). Uma linha por competência
continua sendo verdade, a faturada é preservada intacta, e o resto do plano
regenera normalmente.

⚠️ **A nota de crédito continua sendo do setor 10** e continua fora desta fase:
se a competência faturada foi emitida com o valor **errado**, quem conserta é
Faturamento, e o que esta fase garante é que a regeneração **não a toca**.
Dívida 185.

### 7.3 O laço, e o `raise` que não é cerimônia

```sql
--  O `case` DEVOLVE NULL no ramo desconhecido, e quem levanta e o `if`.
v_passo := case v_contrato.periodicidade
             when 'mensal'     then 1
             when 'trimestral' then 3
             when 'semestral'  then 6
             when 'anual'      then 12
             else null
           end;
--  SEM ESTE `if`, UM VALOR NOVO NO CHECK DA 0057 VIRA NULL SILENCIOSO,
-- `v_c + null` e null, e o laco NAO TERMINA.
if v_passo is null then
  raise exception '%', c_periodicidade_desconhecida using errcode = '22023';
end if;
```

🔴 **O `raise` fica FORA do `case`, e isso não é estilo — é a única forma que
compila.** `raise` é **comando procedural**, não função: o `else` de um `case`
**escalar** exige uma **expressão**, e um comando ali é erro de sintaxe. A versão
anterior desta spec escrevia `else raise_periodicidade_desconhecida()`, uma
função que **não existe em lugar nenhum deste repo** — o `create function`
morreria com `42883` e, como esta migration é **uma transação só** (§5.0),
levaria a fase inteira no rollback. **A alternativa legítima seria um `case`
procedural (`case ... when ... then v_passo := 1; ... else raise ...; end case;`),
que também compila; a forma acima foi escolhida por deixar a atribuição em uma
linha e a defesa visível ao lado dela.**

⚠️ **`c_periodicidade_desconhecida` é mais um `constant text` no `declare`**, no
regime de ASCII puro de §5.0 — texto acentuado mora em constante e sai por `'%'`.

🔴 **E o comentário ao lado do `if` está certo e não sai.** `periodicidade` é
`text` + `check` (`0057:153-154`), e o `check` **vai** crescer — acrescentar
`'quinzenal'` a ele é **uma** migration, que é exatamente a razão de não ser
enum. Sem o `if`, o valor novo devolve `NULL`, `v_c + null` é `null`, e a
condição de parada `v_c <= v_fim` com `null` é `NULL`: **o laço não termina e a
transação fica presa**. É a única forma de esta migration derrubar produção **por
travamento** em vez de por erro.

⚠️ **Este `raise` NÃO é uma guarda** e não entra na contagem de §5.5: ele defende
contra um estado do banco, não contra um argumento do chamador, e nenhuma chamada
consegue alcançá-lo hoje. **A contagem continua sendo NOVE.** Mas ele é `22023`
como as guardas, e `traduzirErroDeContrato` ganha a frase dele junto com as
outras (§9.4).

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

⚠️ **Este `insert` é CONDICIONAL** — ele mora dentro do `if not exists` que pula
a competência já faturada (§7.5). O bloco acima é o que se insere; **quando** se
insere está lá.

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

🔴 **Cancela TUDO o que está vivo E NÃO FATURADO, e não só o que vai ser
substituído.** A alternativa — cancelar só a partir da nova primeira competência
— deixaria cobranças **anteriores** vivas ao lado de um plano novo, e a pergunta
*"qual é o plano deste contrato?"* passaria a ter duas respostas. **Gerar plano é
declarar o plano inteiro**, e é assim que a prévia da tela pode dizer um número
(B16).

🔴 **E a metade que a perna `faturada_em is null` obriga: o laço PULA a
competência que já tem linha faturada viva.**

```sql
-- DENTRO do laco: o insert de secao 7.4 passa a ser CONDICIONAL.
if not exists (select 1 from public.contrato_cobrancas f
                where f.espaco_id    = v_espaco
                  and f.contrato_id  = p_contrato
                  and f.competencia  = v_c
                  and f.faturada_em  is not null
                  and f.cancelada_em is null) then
  insert into public.contrato_cobrancas ... ;   -- secao 7.4, sem mudanca
  v_geradas := v_geradas + 1;
end if;
-- O AVANCO DO PASSO E O TETO DE 120 FICAM FORA DO `if`, no fim do laco.
```

🔴 **É um `if not exists` em volta do `insert`, e NÃO um `continue`.** Com
`continue`, o avanço de `v_c` teria de ser repetido dentro do ramo do salto —
**duas cópias da mesma aritmética de passo**, e a primeira que alguém esquecesse
de mudar junto faria o laço não terminar. **O avanço acontece uma vez só, no fim
do laço, para os dois caminhos.**

⚠️ **A competência pulada NÃO conta no retorno** (`v_geradas` só sobe dentro do
`if`), e é isso que faz a tela dizer a verdade: *"11 cobranças geradas"* num
plano de doze onde setembro já estava faturado. **Contá-la diria que se gerou o
que não se gerou.**

**Sem este salto, a perna `faturada_em is null` do `update` acima vira um
defeito em vez de uma proteção:** a linha faturada de setembro sobrevive ao
cancelamento (certo) e o laço gera **uma segunda** linha viva para setembro
(errado) — **duas linhas para a mesma competência, e nada no banco dizendo qual
vale**. Somar as duas é dupla cobrança; ignorar uma é escolher em silêncio. É
exatamente a objeção que a guarda 10 removida em §7.2 levantava, e é aqui que ela
é respondida — **preservando a fatura em vez de proibir a regeneração**.

⚠️ **A linha faturada preservada guarda o valor ANTIGO**, e isso é certo: ela já
virou fatura emitida, com aquele valor, e reescrevê-la seria mentir sobre o que
foi cobrado. Se o valor emitido estava errado, o conserto é **nota de crédito**,
que é do setor 10 (§4.2). **Dívida 185.**

⚠️ **`faturada_em is not null and cancelada_em is null` — as duas pernas**, ainda
que hoje a segunda seja redundante: as duas instruções de cancelamento carregam
`faturada_em is null`, então **nada nesta fase consegue cancelar uma faturada**.
A perna existe para o dia em que Faturamento cancelar uma emissão: uma linha
faturada **e** cancelada não pode bloquear a competência para sempre.

🔴 **`faturada_em` tem TRÊS leitores, e este salto é o terceiro** — os outros
dois são as duas instruções de cancelamento (§5.6 e o `update` acima). É a conta
que a dívida 174, o `comment on column` de §5.2, o risco 2 de §11 e o item 6 de
§13 repetem; **se ela mudar, mudam os cinco lugares**.

⚠️ **Isto torna a regeneração parcial impossível nesta fase**, e é o outro lado
da dívida 171: quem reajustou em janeiro e quer manter o histórico até dezembro
**regera tudo** e vê as competências passadas com o valor **novo**. 🔴 **É o
defeito mais provável de operação desta fase**, e a defesa é a tela: a prévia diz
*"N cobranças serão canceladas e substituídas, incluindo M já vencidas"*, com o
M **em destaque** (§9.3). **Dívida 186.**

**O salto acima é o que impede o caso irreparável** — regerar por cima de algo já
faturado. ⚠️ **Ele NÃO é uma guarda**, e por isso não entra na contagem de §5.5:
não recusa a chamada, não levanta erro nenhum e não tem código de erro. Ele
recorta o efeito. **A contagem de guardas de `gerar_plano_de_cobranca` é NOVE.**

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
§9.3), e ela é renderizada **no diálogo de desfecho** — §9.2.1, que é onde esta
promessa deixou de ser só promessa.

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

🔴 **A seção 5 recebe `podeGerir` como prop, exatamente como as quatro
existentes.** `FichaDoContrato.tsx:111` já calcula
`podeGerirContrato(vinculo, contrato)` uma vez e o passa a `SecaoIdentificacao`,
`SecaoAnalise`, `SecaoAssinaturas` e `SecaoDesfecho` (`:130`, `:136`, `:137`,
`:142`). **A seção 5 entra na mesma lista, e NENHUM dos seus botões aparece com
`podeGerir === false`.**

🔴 **Por que isto está escrito, e não suposto.** A versão anterior desta seção
gateava *"Registrar aditivo"* **só** por `podeAditarContrato` (o estado do
contrato) e os de plano **só** pelo estado — **sem alçada nenhuma**. Quem não tem
`gerir_contratos` naquele setor veria os três botões e levaria **`42501`** da
RPC, porque a guarda 4 das duas RPCs é `posso_gerir_contrato` (§5.4, §7.2). ⚠️ **É
a mesma classe que a revisão da branch da fase 1 pegou** (cliente e setor
editáveis por quem não podia gravá-los): **tela que promete o que o banco nega**.
O `podeGerirContrato` existe desde a fase 1 **exatamente** para isso, e o
docblock dele (`lib/contratos.ts:135-141`) já diz que quem tem
`aprovar_desconto` e não tem `gerir_contratos` recebe `false`.

⚠️ **E `podeGerir === false` esconde o BOTÃO, não a seção.** O plano e os
aditivos continuam **visíveis em leitura** para todo membro do espaço — é a
policy de `select` de §5.7 e a dívida 157 assumidas, e esconder a informação
seria uma regra nova, num lugar onde as outras quatro seções não a têm.

**A seção tem dois blocos, nesta ordem:**

**Bloco A — Plano de cobrança (`6.6`).**

| Estado | O que mostra |
|---|---|
| 🔴 **`podeGerir === false`** | a tabela em leitura (ou o vazio), **e nenhum botão, em qualquer estado** — esta linha vence todas as de baixo |
| `periodicidade = 'unica'` | 🔴 **nada de plano**: a linha *"cobrança única de R$ X — contrato sem plano recorrente"*, **e nenhum botão**. É a guarda 6 (B9) dita na tela, para o botão nunca prometer o que a RPC recusa. ⚠️ **Se houver cobranças** (o contrato já teve plano e a periodicidade foi trocada depois), a tabela aparece em `readOnly` **acima** da linha — B6 é "cancelar, nunca apagar", e esconder um plano que existe é apagá-lo do ponto de vista de quem olha |
| `rascunho`/`em_analise` | vazio, **sem botão** (guarda 5) |
| 🔴 **`encerrado`/`cancelado`** | a tabela em `readOnly`, com as canceladas marcadas, **e o total previsto — sem botão nenhum** (guarda 5) |
| sem cobranças, contrato `aprovado`/`vigente`, **com `podeGerir`** | vazio + botão **"Gerar plano de cobrança"** |
| com cobranças, contrato **`aprovado`/`vigente`**, **com `podeGerir`** | a tabela, o **total previsto**, e o botão **"Gerar plano de novo"** |

⚠️ **A ordem da tabela é a ordem do `if`, e ela é: os VETOS primeiro — alçada,
depois periodicidade, depois estado —, e só então as duas linhas que oferecem
botão.** Escrita com a alçada por último, um contrato `'vigente'` sem plano
mostraria o botão a quem não pode gerar.

🔴 **E as duas linhas de botão repetem o estado no PRÓPRIO predicado, em vez de
confiar na ordem.** Isto é conserto de um defeito que a revisão anterior criou:
ao acrescentar a alçada, ela escreveu a linha do "Gerar plano de novo" como *"com
cobranças, **com `podeGerir`**"* — **sem estado nenhum** — e deixou
`encerrado`/`cancelado` **abaixo** dela. A ordem do `if` fazia o resto: **todo
contrato encerrado ou cancelado que tivesse plano exibia "Gerar plano de novo"
para qualquer gestor**, e o clique levava **`42501`** da guarda 5 da RPC
(`status not in ('aprovado','vigente')`, §7.2). ⚠️ **A versão de antes da revisão
gateava esses botões SÓ pelo estado, e por acidente acertava este caso** — o
conserto da alçada trocou o gate em vez de somá-lo, e o vizinho caiu junto.
**Botão que devolve erro é pior que botão ausente** (§9.2), e aqui ele aparecia
justamente na ficha que ninguém revisita.

⚠️ **É a quarta vez nesta família de specs que um conserto derruba a regra
vizinha, e a defesa é de forma, não de atenção:** enquanto um predicado da tabela
depender de uma linha **acima** dele para estar certo, reordenar as linhas é uma
mudança de comportamento que ninguém vê. **A alçada é a única que fica só na
ordem** — porque ela é veto de tudo e está escrita como tal na primeira linha.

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

🔴 **A PRÉVIA do "Gerar plano de novo" (B16, dívida 186), e ela é o consumidor do
modo `'regerar'`.** A caixa de confirmação abre com
`cobrancasAtingidasPor(cobrancas, 'regerar', …)` (§9.3) já calculado e diz
*"**N cobranças serão canceladas e substituídas**, incluindo **M já
vencidas**"*, com o **M em destaque** quando for maior que zero. ⚠️ **Sem esta
linha na tela, a defesa do risco 5 e da dívida 186 não existe em lugar nenhum** —
as duas dizem, por escrito, que *"a única defesa é a prévia"*, e uma prévia que
nenhuma tela renderiza é uma função pura com teste e sem consumidor. **A
regeneração é TOTAL** (§7.5): quem reajustou em janeiro e regera em fevereiro
reescreve as competências passadas com o valor de hoje, e o número de vencidas é
o único aviso que ele recebe antes do clique.

⚠️ **E a competência já FATURADA não entra no N**, porque `cobrancasAtingidasPor`
exclui as faturadas nos dois modos (§9.3) — que é o espelho exato do `update` e
do salto do laço de §7.5. **A prévia promete o que o banco faz, e nada além.**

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
`podeGerir && podeAditarContrato(contrato, hoje)` (§9.3) — 🔴 **as DUAS
condições, e nesta ordem**: a alçada (guarda 4 das RPCs) **e** o estado do
contrato (guarda 5, §6.2). `podeAditarContrato` é o espelho da guarda 5 **e de
mais nada**; ele não sabe quem está olhando.

⚠️ **Contrato `'vigente'` que ainda não começou mostra, no lugar do botão, a
frase que explica**: *"o contrato começa em DD/MM; aditivo só depois de ele estar
em vigor"*. **Botão que devolve erro é pior que botão ausente**, e aqui a
explicação é o que impede a pessoa de achar que é bug.

🔴 **Mas a frase é para quem PODERIA aditar, e por isso ela também exige
`podeGerir`.** Quem não tem `gerir_contratos` naquele setor não vê botão **nem
frase** — dizer *"aditivo só depois de ele estar em vigor"* a quem não poderia
aditar nem depois é prometer, com uma condição de tempo, o que a alçada nega para
sempre. **Sem `podeGerir`, o bloco B é lista e nada mais.**

🔴 **O escopo vigente (B11, dívida 178)** é montado **aqui**: o bloco B abre com
*"Objeto"* — o `contratos.objeto` original — e, abaixo, os aditivos de escopo em
ordem de `vigencia`, cada um com sua data. **É o único lugar do sistema onde o
escopo de hoje existe inteiro.**

**O aviso de B13** aparece depois de um aditivo que muda valor, sobre a lista já
carregada: *"há 8 cobranças futuras com o valor anterior — gerar plano de novo a
partir de MM/AAAA"*, com o botão levando ao bloco A. ⚠️ **É aritmética na tela**,
sem chamada nenhuma.

#### 9.2.1 🔴 A prévia do DESFECHO — a segunda alteração desta fase na fase 1

**B16 e §8.2 prometem uma prévia de *"N cobranças serão canceladas"* ANTES do
encerramento, e ela mora no diálogo que já existe** — `DialogoDesfecho`
(`FichaDoContrato.tsx:867`), nos modos `'encerrar'` e `'cancelar'`. **As duas
mudanças, e são as duas mínimas:**

- **`SecaoDesfecho` (`:1030`) passa a ler as cobranças** — `useCobrancasDoContrato`
  (§9.4), o mesmo hook do bloco A — e a compor
  `cobrancasAtingidasPor(cobrancas, 'encerrar', { jaVigorou, data })` (§9.3);
- **`DialogoDesfecho` ganha UMA prop, e ela é uma FUNÇÃO da data** —
  `previa: (data: DataISO) => string` —, chamada no corpo do diálogo com o `data`
  do **estado local** dele (`:896`) e renderizada **num `<p>` próprio, IRMÃO e
  DEPOIS do bloco `{consequencia ? … : null}` (`:1002`), nunca DENTRO dele**.

🔴 **As duas metades da linha acima são conserto, e cada uma fecha um defeito que
já estava escrito.**

1. **Uma prop de texto já montado NÃO recalcula.** `p_data` é o campo do
   formulário, e o estado dele é local do diálogo (`useState(dataInicial)`,
   `:896`): `SecaoDesfecho` só alcança `dataInicial`, então uma prévia composta
   lá em cima **congela na abertura** — exatamente o que o parágrafo abaixo
   proíbe. **A função é a fronteira certa:** `SecaoDesfecho` continua dona das
   cobranças e da regra (`cobrancasAtingidasPor`), o diálogo continua dono da
   data, e **nenhum dos dois precisa do estado do outro**.
2. 🔴 **`CONSEQUENCIA_DO_MODO` é `Partial` e `'encerrar'` NÃO TEM entrada**
   (`:848`; o comentário de `:845-847` diz por quê — a frase do encerrar é o
   `hint` sob o campo de data, que fala do CAMPO e não do ato). **Logo *"abaixo
   da frase de consequência"* não descreve lugar nenhum no modo que mais precisa
   da prévia:** aninhada no ternário, ela nunca renderiza no `'encerrar'`; solta
   sem regra, cada modo a põe num lugar diferente. **A prévia é incondicional; a
   consequência é que é opcional.**

⚠️ **Ela não entra em `CONSEQUENCIA_DO_MODO`**, que é um mapa de **textos
fixos**: a prévia é um número que muda com a lista **e com o campo de data**.

🔴 **E ela recalcula quando o usuário mexe na data.** No modo `'encerrar'` o
alcance é `vencimento > p_data` (§8.1), e `p_data` é o **campo do formulário**,
editável. Uma prévia congelada na abertura diria *"7 serão canceladas"* e o toast
responderia *"9 canceladas"* logo depois de a pessoa recuar a data — a
divergência da dívida 176 **fabricada pela própria tela**, e não pela aba
concorrente que aquela dívida descreve. No modo `'cancelar'` a data é travada em
hoje e `jaVigorou` é `false`, então a prévia diz **todas** — que é a decisão de
§4.1 dita antes do clique, no único lugar onde ela ainda dá para desfazer.

🔴 **Por que isto está escrito, e não suposto.** A versão anterior desta spec
prometia a prévia em **três** lugares — B16 (§3), §8.2 e a dívida 176 — e não a
desenhava em nenhum: §9.2 descrevia só a seção nova, §9.4 só o toast **depois**
da operação, e §10.5 não listava `SecaoDesfecho` nem `DialogoDesfecho` entre as
alterações obrigatórias. **O resultado era uma promessa com três citações e zero
implementadores**: o operador só descobriria o impacto **depois** de encerrar, e
o modo `'encerrar'` de `cobrancasAtingidasPor` nasceria **código morto com teste
unitário verde** — a pior forma de código morto, porque a suíte atesta que ele
funciona e ninguém pergunta quem o chama.

⚠️ **`'avisar'` e `'alterar'` NÃO ganham prévia**, e a assimetria é a de §5.6:
`programar_encerramento` **não toca em cobrança nenhuma**. Uma prévia nesses dois
modos anunciaria um efeito que a RPC não tem.

### 9.3 As puras — `app/src/lib/contratos.ts`

**Cinco funções novas**, todas puras e testadas em §10.1. 🔴 **E continuam sendo
CINCO depois da revisão da alçada:** o gate de `gerir_contratos` da seção 5 **não
ganha pura nova** — ele reusa `podeGerirContrato` (`lib/contratos.ts:142`), que a
fase 1 criou e a ficha já calcula uma vez em `FichaDoContrato.tsx:111`. **Uma
sexta pura que juntasse alçada e estado seria a quinta cópia divergente do
predicado de setor**, e a primeira mudança em `posso_gerir_contrato` quebraria a
cópia em silêncio.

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

// 3. O ESPELHO DA GUARDA 5 DO ADITIVO (secao 6.2) -- O ESTADO DO CONTRATO,
//    E NAO A ALCADA. Quem chama compoe: `podeGerir && podeAditarContrato(...)`.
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

🔴 **E o docblock diz uma segunda coisa: `podeAditarContrato` NÃO OLHA ALÇADA.**
Ela responde *"este contrato aceita aditivo hoje?"*, não *"esta pessoa pode
aditá-lo?"* — a segunda é `podeGerirContrato`, e a tela **compõe as duas**
(§9.2). Sem essa frase, o nome convida à leitura errada, e quem lesse `podeAditar
=== true` como "pode" mostraria o botão a quem leva `42501` da guarda 4. **É o
achado que esta revisão fechou, e o docblock é o que impede que ele volte.**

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
    🔴 **E a mudança tem TRÊS degraus, não um** — o corpo hoje
    (`lib/services/contratos.ts:352-365`) faz `const { error } = await
    supabase.rpc(...)` e **descarta o `data`**. Trocar só a anotação de tipo
    devolveria `undefined` tipado como `number`: (1) o destructuring passa a ser
    `{ data, error }`, (2) a assinatura passa a `Promise<number>`, (3) o `return`
    devolve o `data`.
- **Hooks:** `useAditivosDoContrato(contratoId)` e
  `useCobrancasDoContrato(contratoId)`, no molde de `useAssinaturasDoContrato`
  (`FichaDoContrato.tsx:18`). ⚠️ **`useCobrancasDoContrato` tem DOIS consumidores
  na ficha** — o bloco A da seção 5 e **`SecaoDesfecho`**, que precisa da lista
  para a prévia de §9.2.1. A chave é a mesma, então o segundo consumidor **não
  custa consulta nova**. As duas RPCs são `useMutation` próprios, **sem
  update otimista** (mostrar "aditivo registrado" e reverter depois que o banco
  recusou por alçada seria mentir sobre autorização — a mesma regra das cinco
  RPCs da fase 1).
  🔴 **O `onSuccess` de `registrarAditivo` invalida TRÊS chaves:** a de aditivos,
  a de **contratos** (o aditivo muda `valor_periodo`/`data_fim` na linha) e a de
  **cobranças** (o aviso de B13 é calculado sobre elas). Esquecer a segunda
  deixa a ficha mostrando o valor **antigo** ao lado do aditivo que acabou de
  mudá-lo.
  ⚠️ **O de `encerrarContrato` passa a invalidar a de cobranças também.**
- 🔴 **`useEncerrarContrato` CONSOME o retorno novo, e sem esta linha a §5.6
  inteira não tem efeito visível.** Hoje (`lib/hooks/useContratos.ts:280-300`) o
  `onSuccess` é `(_dado, variaveis) => ...` — ele **descarta o primeiro
  argumento** e mostra uma **mensagem fixa** (*"Contrato encerrado"* /
  *"Contrato cancelado"*). ⚠️ **A versão anterior desta spec justificava a troca
  de assinatura da RPC dizendo que a tela mostraria *"N cobranças canceladas"* —
  e não previa mexer no único lugar que poderia mostrá-la.** O `drop function` +
  `create` + reconceder grant de §5.6, com toda a sua janela de risco (§10.6,
  passo 3), seria pago para nada.
  **A forma:** `onSuccess: (canceladas, variaveis) => ...`, e o aviso é composto
  de **duas metades independentes**:
  - **a base continua saindo de `variaveis.desfecho`** — *"Contrato cancelado"*
    quando ele é `'cancelar'`, *"Contrato encerrado"* nos demais. **É a linha que
    já está lá hoje** (`useContratos.ts:297`), e ela **não muda**;
  - **o sufixo sai de `canceladas`**, e só existe quando o número é maior que
    zero: *"— 3 cobranças canceladas"*.

  Composto: *"Contrato cancelado — 12 cobranças canceladas"*, *"Contrato
  encerrado — 3 cobranças canceladas"*, e **"Contrato encerrado"** puro quando
  não houve nenhuma.
  ⚠️ **Com `canceladas === 0` some o SUFIXO, e não a distinção**: *"0 cobranças
  canceladas"* é ruído para o caso mais comum de todos — contrato sem plano
  (§10.2, caso 7, a âncora que devolve zero).
  🔴 **Por que esta redação, e por que a anterior estava errada.** Ela mandava,
  em uma linha só, *"com `canceladas === 0` a mensagem volta a ser a fixa
  (**Contrato encerrado**)"* — e **a mensagem fixa de hoje são DUAS**, escolhidas
  por `variaveis.desfecho`. Escrita assim, ela manda **sobrescrever** a distinção
  encerrado × cancelado toda vez que o número for zero, que é justamente o caso
  do **contrato natimorto sem plano**: o operador cancelaria um contrato e leria
  *"Contrato encerrado"*. ⚠️ **Essa distinção é da fase 1, é do domínio e é do
  banco** (`v_ja_vigorou` decide o status, `contratos.ts:348-350`), e a decisão
  de §4.1 inteira está assentada nela — **um toast que a apaga mente sobre o
  status jurídico que o contrato acabou de receber.** E o defeito é pior no
  contrato **com** plano: lá o número não é zero, e a versão anterior nem
  mencionava qual base usar, deixando *"Contrato encerrado — 12 cobranças
  canceladas"* como leitura natural para um cancelamento.
  ⚠️ **Duas metades independentes é a forma que impede a volta disto:** o número
  nunca decide a palavra, e a palavra nunca decide o número.
  🔴 **E o `_` do nome do parâmetro sai junto**: `_dado` é o que faz o oxlint
  aceitar o argumento ignorado, e deixá-lo esconderia a mudança do próximo leitor.
- **`traduzirErroDeContrato`** (`lib/services/contratos.ts:410`) ganha as frases
  novas. 🔴 **Uma por MENSAGEM — isto é, uma por constante `c_*` de `22023` —, e
  NÃO uma por guarda.** `TEXTOS_22023` (`:379`) é um mapa cujas chaves são o
  `message` **cru e exato** que a RPC levanta (`TEXTOS_22023[bruta]`, `:421`):
  toda mensagem sem chave própria cai no genérico *"Não foi possível salvar:
  verifique os dados informados"*, **sem erro nenhum que denuncie a falta**.
  ⚠️ **"Uma por guarda" contaria errado para menos:** a guarda 7 do aditivo tem
  **três** mensagens e a guarda 8 tem **quatro** (§6.2), e sete das nove frases
  sumiriam. ⚠️ **"Uma por negativa do caso 3" contaria errado para mais:** as
  duas negativas da guarda 6 dividem `c_tipo_invalido` (§5.4).
  **São QUATORZE chaves novas:** **nove** do aditivo (1 da guarda 6, 3 da 7,
  4 da 8, 1 da 9 — a aritmética de §5.4), **quatro** de
  `gerar_plano_de_cobranca` (guardas 6 a 9, §7.2) e **a do `raise` de
  periodicidade desconhecida** (§7.3), que não é guarda mas usa o mesmo código.
  **Sem elas o usuário lê o texto genérico**, que é o que a função existe para
  evitar.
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
3. 🔴 **As guardas de argumento do aditivo — DEZ negativas, uma por `if` com
   mensagem própria** (a régua está em §5.4), todas no contrato em curso, todas
   com `erroDe(...)` comparando **`22023`** e todas seguidas de **`count(*) = 0`
   em `contrato_aditivos`**:
   `p_tipo = null` · `p_tipo = 'renovacao'` (fora da lista) ·
   `p_vigencia = null` · 🔴 **`p_vigencia` ANTERIOR a `vigente_desde`** ·
   🔴 **`p_vigencia` POSTERIOR a `data_fim`** (as duas pernas de data da guarda
   7, §6.2) · `'reajuste'` sem percentual · `'valor'` sem valor ·
   `'prazo'` sem data · `'escopo'` com `'   '` (só espaços) ·
   🔴 **`'prazo'` com `p_data_fim_nova` ANTERIOR a `p_vigencia`** (a guarda 9,
   §6.2).
   🔴 **As duas de data são NOVAS nesta revisão, e a lacuna delas era do mesmo
   tipo da guarda 9:** a única negativa da guarda 7 era a do **nulo**, e ela
   dispara no `if` de cima — com as duas pernas de data **invertidas ou
   ausentes**, a suíte continuava **verde** e o banco passava a aceitar aditivo
   retroagindo para antes de o contrato existir, ou começando a valer depois de
   ele acabar. ⚠️ **A âncora das duas é o caso 2** (o aditivo com `p_vigencia`
   entre `vigente_desde` e `data_fim`, que passa) — sem ela, uma guarda que
   recusasse **toda** vigência passaria nas duas.
   ⚠️ **A do escopo é o par que um `is not null` não pega**, e é o mesmo molde do
   parecer do caso 6 da fase 1.
   🔴 **A da guarda 9 entrou na revisão anterior, e a lacuna que ela fechou era
   a pior da lista até então:** a guarda 9 era a **única** sem negativa
   própria. Omitida ou
   com o limite errado (`<=` no lugar de `<`, `data_inicio` no lugar de
   `p_vigencia`), **a suíte ficava verde** e o defeito aparecia em produção como
   `23514` de `contratos_periodo_coerente` — erro de constraint com nome de
   constraint, onde a pessoa deveria ler *"o novo fim é anterior ao início do
   aditivo"*. ⚠️ **A negativa mira a perna `< p_vigencia`, e a perna
   `< data_inicio` da mesma guarda não ganha uma segunda**: as duas moram no
   mesmo `if`, com o mesmo `22023` e a mesma mensagem, e uma negativa já prova
   que o `if` existe e dispara. 🔴 **Se o plano separar a guarda 9 em dois `if`
   com mensagens diferentes, ela passa a precisar de DUAS negativas** — e a
   contagem deste caso sobe para **onze**. ⚠️ **É a mesma régua que cobrou as
   duas de data da guarda 7**, e por isso ela está escrita uma vez só, em §5.4:
   *uma negativa por `if` com mensagem própria*. 🔴 **O cabeçalho anterior deste
   caso dizia "uma por PERNA" e se contradizia com este parágrafo três linhas
   acima** — a guarda 9 tem duas pernas e uma negativa. **Foi a leitura pela
   letra ("uma por perna") que deixou passar as duas pernas de data da guarda 7,
   e a leitura pelo fundamento que as cobrou.**
   ⚠️ **A âncora positiva das dez é o caso 2**, em que o aditivo válido devolve
   `1` e depois `2` — sem ela, uma RPC que recusasse **tudo** passaria nas dez.
   🔴 **É `erroDe(...)` comparando o código, nunca `toBeTruthy()`:** sem as
   guardas, as chamadas falham do mesmo jeito — a de tipo com `23514`, as
   de nulo com `23502` —, e um teste escrito como *"deu erro"* **passa verde com
   as guardas todas ausentes**.
4. 🔴 **O efeito do aditivo, e as CINCO asserções que o definem.** Reajuste de
   **10%** num contrato de **5.000**: `contratos.valor_periodo` passa a
   **5.500,00**; o aditivo grava `valor_anterior = 5000.00` **e**
   `valor_novo = 5500.00` (🔴 **o par do snapshot** — sem `valor_anterior`, um
   `select` posterior gravaria 5.500 nos dois e ninguém veria);
   **`data_fim` NÃO muda**; 🔴 **e o aditivo grava `data_fim_nova` IGUAL a
   `data_fim_anterior`, as duas com a `data_fim` do contrato — nenhuma delas
   nula** (§5.4: o snapshot é do momento, não do campo; a quinta asserção, **nova
   nesta revisão**. ⚠️ **Sem ela, um executor que gravasse o `p_data_fim_nova`
   cru — `null` fora do tipo `'prazo'` — passava em todas as outras, e a ficha
   lia *"prazo: 31/12/2027 → indeterminada"* num aditivo de reajuste**; o
   contrato do caso base tem `data_fim`, e é isso que torna a asserção capaz de
   falhar); e num aditivo de **`'escopo'`**, 🔴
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
     🔴 **a competência POSTERIOR ao fim → `22023` (a guarda 9), com a sua
     âncora do outro lado: num contrato com `data_fim` no dia 20, a competência
     do DIA 1 DAQUELE MÊS é ACEITA** — é a última do plano;
     num contrato `'rascunho'` → `42501`, e num `'aprovado'` → **passa** (âncora
     da guarda 5).
     🔴 **O par da guarda 9 é NOVO nesta revisão, e a ausência dele era a pior
     desta lista:** era a **única** das nove guardas sem negativa nenhuma, e a
     omissão da guarda **não produz erro** — sem ela o laço simplesmente não
     roda, a RPC devolve **`0`** e a tela diz *"plano gerado"* sobre nada
     (§7.2). ⚠️ **Zero linhas é o mesmo resultado que uma recusa produz**, então
     um teste que só contasse linhas ficaria verde com a guarda inteira
     faltando: **é o `erroDe(...)` comparando `22023` que separa os dois**, e é
     a âncora que separa `>` de `>=`.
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
   - 🔴 **a regeneração POR CIMA DE UMA FATURADA** (§7.5): com **uma** das 12
     cobranças **carimbada à mão** com `faturada_em` (por `postgres`, fora de
     policy — nada na aplicação escreve essa coluna), gerar plano de novo com a
     **mesma** primeira competência. As **quatro** asserções, e são quatro porque
     a perna do `update` e o salto do laço são defeitos independentes:
     a RPC **devolve 11** (e não 12 — a competência faturada foi pulada);
     🔴 **a linha faturada continua com `cancelada_em` NULA** (a perna
     `faturada_em is null` do `update` de §7.5);
     as **outras 11** antigas ficam com `cancelada_em` **não nula**;
     🔴 **e a competência da faturada tem EXATAMENTE UMA linha viva** — a
     faturada, com o valor **antigo**.
     ⚠️ **A última é a asserção decisiva**: sem o salto do laço, ela vira **duas**
     linhas vivas para o mesmo mês, e é aí que a dupla cobrança nasce. **É a
     única prova que a fronteira de §4.2 tem hoje**, e sem ela as três pernas de
     `faturada_em` são "simplificadas" fora no primeiro refactor por parecerem
     inertes.
     ⚠️ **E a contagem 11 é a âncora positiva do mesmo caso** — um implementador
     que pulasse **tudo**, ou que não pulasse **nada**, erraria o número.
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
- 🔴 **O gate de `podeGerir` nos botões da seção 5** (§9.2). Ele **não ganha teste
  próprio**, e a decisão é consciente: `podeGerirContrato` já tem unit da fase 1
  (o par `aprovar_desconto` × `gerir_contratos`), o lado do banco tem a negativa
  do caso 2 (§10.2), e o que sobra é a **composição em JSX** — que só um segundo
  smoke, com um segundo mock de vínculo, alcançaria. ⚠️ **A política é UM smoke
  por fase**, e as quatro seções da fase 1 gateiam por `podeGerir` sem teste
  próprio pela mesma razão. **A defesa é a revisão**, e é por isso que está
  escrito aqui em vez de omitido — **omitir seria supor cobertura que não
  existe**.
- 🔴 **A ordem do `if` do bloco A em contrato `encerrado`/`cancelado`** (§9.2).
  O smoke abre **uma** ficha, de um contrato em curso, e o caso do encerrado
  **com plano** exigiria um segundo mock e uma segunda navegação. **A política é
  UM smoke, um clique**, e a alternativa — extrair a decisão para uma sexta pura
  — está descartada em §9.3 pelo mesmo motivo de sempre (mais uma cópia do
  predicado). ⚠️ **É a lacuna mais cara desta lista**, porque foi exatamente
  aqui que a revisão anterior quebrou um vizinho: o botão *"Gerar plano de
  novo"* apareceu em contrato encerrado e **nada na suíte teria pego**. **A
  defesa é a forma** — cada linha da tabela de §9.2 carrega o estado no próprio
  predicado, em vez de depender da linha de cima —, **e o roteiro manual do dono
  (§14, passo 4)**, que abre a ficha de um contrato encerrado.
- 🔴 **O espelho de B9 na tela** (§9.2, a linha `periodicidade = 'unica'`): a
  frase *"cobrança única de R$ X — contrato sem plano recorrente"* e a **ausência
  dos botões** naquele contrato. Pela mesma razão dos dois itens acima — o smoke
  abre **uma** ficha, e o mock dela é **mensal** porque as asserções 1 e 2
  dependem das quatro cobranças; um contrato `'unica'` exigiria um segundo mock e
  uma segunda navegação. ⚠️ **Esta lacuna estava ESCONDIDA numa asserção do
  §10.4** que ninguém conseguiria escrever no arquivo; declará-la aqui é o
  conserto. **A defesa é tripla e nenhuma é a tela:** a negativa de banco do caso
  5 (§10.2, `'unica'` → `22023`, zero linhas) prova que a RPC recusa; **a forma
  da tabela de §9.2** põe a periodicidade **acima** das duas linhas que oferecem
  botão, entre os vetos; e o roteiro manual do dono (§14, passo 2) olha a ficha
  de um contrato `'unica'`. 🔴 **O que fica sem prova é só a composição em JSX**,
  como nos dois itens acima — nunca a regra.
- **A renderização das duas prévias** (§9.2.1 e a do "Gerar plano de novo").
  `cobrancasAtingidasPor` tem **seis provas de unidade** nos dois modos (§10.1);
  o que fica sem teste é a **composição em JSX** e o recálculo ao mexer no campo
  de data, que é a mesma classe do item acima. ⚠️ **Um segundo smoke para abrir
  o diálogo de desfecho seria o segundo smoke que a política proíbe**, e o
  roteiro manual do dono (§14, passos 4 e 5) passa pelos dois diálogos.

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
5. 🔴 **os botões da seção 5 APARECEM nesta ficha** — *"Gerar plano de novo"* e
   *"Registrar aditivo"* —, que é a linha *"com cobranças, `aprovado`/`vigente`,
   com `podeGerir`"* de §9.2 na tela. ⚠️ **É a âncora POSITIVA das duas lacunas
   de §10.3** (o gate de `podeGerir` e a ordem do `if` em contrato encerrado):
   as negativas delas não têm teste, e sem esta asserção uma seção 5 que **nunca**
   mostrasse botão nenhum ficaria indistinguível de uma que os esconde certo.

🔴 **A quinta asserção MUDOU nesta revisão, e a que saiu era inexequível.** Ela
dizia *"num contrato `'unica'`, a seção mostra 'cobrança única' e não o botão"* —
e **este arquivo abre UMA ficha, de UM contrato**, cujo mock é mensal e tem as
quatro cobranças de que as asserções 1 e 2 dependem. Aferir a antiga exigiria um
segundo mock e uma **segunda navegação**, que é literalmente o que §10.3 recusa
duas vezes (*"a política é UM smoke, um clique"*). **O espelho de B9 na tela
virou lacuna declarada em §10.3**, com a defesa escrita — e não uma asserção que
o implementador descobriria impossível no meio da tarefa.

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
| `encerrarContrato` devolve `number` — e o corpo para de descartar o `data` | `lib/services/contratos.ts:352-365` |
| 🔴 **`useEncerrarContrato` CONSOME o retorno** — `onSuccess: (canceladas, …)`, mensagem composta | `lib/hooks/useContratos.ts:280-300` |
| 🔴 **A seção 5 recebe e respeita `podeGerir`** — nenhum dos três botões sem alçada | `FichaDoContrato.tsx:111` e a seção nova |
| 🔴 **`SecaoDesfecho` lê as cobranças e `DialogoDesfecho` mostra a PRÉVIA** — o modo `'encerrar'` de `cobrancasAtingidasPor` ganha consumidor | `FichaDoContrato.tsx:867` e `:1030` (§9.2.1) |
| `0057_down.sql` ganha os dois `drop table` no topo | `supabase/migrations/rollback/` |
| `database.ts` ganha 2 tabelas + 2 RPCs + o retorno trocado | `app/src/types/` |

⚠️ **A tabela cresceu de quatro para SEIS na revisão anterior e para SETE
nesta**, e as três que entraram são as três que o compilador **não** denuncia:
um retorno ignorado, um botão sem alçada e **uma prévia prometida em três
seções e desenhada em nenhuma**. **Era isso que a fazia parecer curta.**
🔴 **A sétima é a que fecha a promessa de B16**: sem ela, o modo `'encerrar'` de
`cobrancasAtingidasPor` nasce **sem um único chamador** — código morto com teste
unitário verde, que é a forma de código morto que ninguém remove porque a suíte
atesta que ele funciona.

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
   escritor, e as três pernas que a leem (as duas de cancelamento e o **salto de
   competência** do laço) parecem código morto. **O primeiro "simplificador" as
   tira** — e o defeito só aparece meses depois, na fase 10, como fatura viva de
   contrato cancelado, ou como **duas linhas vivas para o mesmo mês**. **Defesa:**
   o `comment on column`, a dívida 174, e as asserções do teste que carimbam
   `faturada_em` à mão (casos 6 e 7) — **são elas que fazem as pernas terem
   consequência hoje**. ⚠️ **A defesa que NÃO se usa é proibir a regeneração**:
   uma décima guarda fazia isso e saiu em 06/09 (§7.2), porque o custo era matar
   a única remediação do aditivo depois da primeira fatura.
3. 🔴 **O laço sem o `if v_passo is null then raise`** (§7.3). É a única forma de esta fase **travar**
   uma transação em produção em vez de errar. **Defesa:** o `raise` explícito e
   a asserção da periodicidade `'trimestral'` no caso 5 — que prova o `case`
   funcionando, mas **não** prova o ramo de nulo. ⚠️ **Esse ramo não tem teste
   possível** (exigiria um valor que o `check` da `0057` recusa): a defesa é a
   revisão, e por isso ele está nomeado aqui. 🔴 **E a forma importa tanto quanto
   a existência**: `else raise ...` **dentro** de um `case` escalar não compila
   (`raise` é comando, não expressão) — a versão anterior desta spec chamava uma
   função inexistente ali, e a migration morreria com `42883` antes de qualquer
   laço rodar.
4. 🔴 **A dupla contagem `pedido → contrato → fatura`** (dívida 173). O banco
   **não bloqueia, por escolha**, e as três defesas são a guarda B9, o aviso no
   campo de periodicidade e o aviso **no momento de gerar**. **A terceira é a que
   se esquece**, e é a única que alcança quem gera o plano numa segunda-feira
   sobre um campo trocado na sexta.
5. 🔴 **A regeneração total** (§7.5, dívida 186). Regerar reescreve as
   competências **passadas** com o valor de hoje, e a pessoa que reajustou em
   janeiro descobre em fevereiro que o histórico mudou. **Defesa:** a prévia com
   o número de vencidas **em destaque**, e nada mais — o banco permite.
   ⚠️ **A única exceção é a competência já FATURADA**, que o laço pula e o
   cancelamento não alcança (§7.5): ela mantém o valor com que foi emitida. **Hoje
   isso não protege nada** — nada escreve `faturada_em` —, e é por isso que a
   defesa contra o risco 5 continua sendo a prévia, e não a fronteira.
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
| 174 | 🔴 **`contrato_cobrancas` não é fatura.** `uq_contrato_cobrancas_espaco_id` nasce **sem uso** (alvo da FK de Faturamento) e **`faturada_em` nasce sem escritor** — mas **com três leitores**: os dois cancelamentos (§5.6, §7.5) e o **salto de competência** do laço de geração (§7.5). ⚠️ **Quem implementar Faturamento carimba `faturada_em` no mesmo ato em que emite**, e a nota de crédito (cobrança já paga) é **do setor 10**, não daqui |
| 175 | **A primeira cobrança pode vencer antes de `data_inicio`** (B5): competência é rótulo de mês, então um contrato que começa em 20/09 com vencimento dia 10 gera `01/09` vencendo em `10/09`. A tela avisa e deixa escolher o mês seguinte; **o banco não distingue mensalidade antecipada de erro de operação** |
| 176 | **A prévia de "N cobranças serão canceladas" é calculada na tela** (B16). O número pode divergir se alguém gerar plano noutra aba; o retorno da RPC mostra o número real depois. ⚠️ **ESTENDIDA em 06/09 (a faixa 170–186 está cheia):** as **duas** prévias têm lugar de renderização escrito — a do desfecho em `DialogoDesfecho` (§9.2.1) e a da regeneração na confirmação do *"Gerar plano de novo"* (§9.2) —, e **nenhuma das duas tem teste de browser**: `cobrancasAtingidasPor` tem unit nos dois modos, a composição em JSX não (§10.3). 🔴 **A do desfecho recalcula quando o campo de data muda**; congelada na abertura, ela fabricaria a divergência que esta dívida descreve **dentro da própria tela**, em vez de entre abas |
| 177 | **Precisão de coluna × teto de `check`** (B12): *coluna com teto escrito precisa de precisão maior que o teto, senão o tipo fala primeiro e fala errado*. Acima de 99.999,99 o `22003` volta, e a defesa passa a ser o `max` do campo no diálogo |
| 178 | 🔴 **O "escopo vigente" não é coluna** (B11): o escopo de hoje é `objeto` + os aditivos de escopo, montado **na ficha**. Quem consultar `contratos.objeto` em SQL — relatório, exportação, Faturamento — lê o texto **original** e **não há `comment on column` dizendo isso**, porque a `0057` é imutável |
| 179 | ✅ **RESOLVIDA em 06/09** — contrato natimorto com cobranças vencidas ativas. A saída (a): o alcance do cancelamento depende de `v_ja_vigorou`. Fica registrada como resolvida, com o fundamento em §4.1, para ninguém "consertar" de novo |
| 180 | 🔴 **Aditivo com `vigencia` futura tem efeito HOJE** — não há agendador (dívidas 145/146/167 pela quarta porta). *"Reajuste a partir de 01/01"* registrado em dezembro muda `valor_periodo` em dezembro. O que compensa é o plano, que guarda o valor antigo (B13) |
| 181 | **`contrato_aditivos.tipo` tem quatro valores, e faltam três reais:** `'suspensao'`, `'renovacao'` e `'cessao'`. É `text` + `check` exatamente para que acrescentá-los custe **uma** migration |
| 182 | 🔴 **Aditivo exige contrato EM CURSO, não só `'vigente'`** (§6.2, guarda 5 — extensão de B10). Um contrato assinado hoje para começar dia 1, com o valor errado, **não tem conserto nenhum**: nem RLS (o `USING` exige rascunho), nem aditivo. A saída é cancelar e redigir outro. **Reduz a dívida 162 sem eliminá-la** |
| 183 | **Não há como tornar a vigência INDETERMINADA por aditivo** — `p_data_fim_nova` nula é recusada pela guarda 8, para não sobrecarregar o nulo com um segundo significado (o custo que a dívida 168 registra). **Uma sobrecarga de nulo por fase é o teto**. ⚠️ **ESTENDIDA em 06/09 (a faixa 170–186 está cheia):** o outro lado da mesma decisão é que **`data_fim_nova` é SNAPSHOT nos três tipos que não mexem no prazo** (§5.4) — ela recebe `v_contrato.data_fim`, nunca `null`. 🔴 **Logo `contrato_aditivos.data_fim_nova` NUNCA é nula num contrato com prazo**, e um leitor futuro que interpretar nulo ali como *"virou indeterminado"* estará certo pela regra e nunca verá o caso: **o nulo só aparece quando o contrato já era indeterminado antes** (as duas colunas nulas juntas). Quando a `'renovacao'` da dívida 181 entrar, é esta regra que decide o que ela grava |
| 184 | **Não existe defasagem entre competência e vencimento** (B3): *"mensalidade de setembro vencendo em 10/10"* é arranjo real e **este desenho não o suporta** — exigiria uma coluna `meses_de_defasagem` que ninguém pediu |
| 185 | 🔴 **Regerar PRESERVA as cobranças faturadas e PULA a competência delas** (§7.5) — a linha faturada sobrevive intacta, com o valor **antigo**, e o laço não cria uma segunda para o mesmo mês. ⚠️ **O que fica aberto é o valor errado já emitido**: se a fatura saiu com o valor de antes do reajuste, regerar **não a conserta**, e o conserto é **nota de crédito**, que é do setor 10. ⚠️ **Uma versão anterior desta spec recusava a regeneração por inteiro** (uma décima guarda em `gerar_plano_de_cobranca`) — ela contradizia cinco seções e, pior, **deixaria todo contrato sem regeneração para sempre depois da primeira fatura**, matando a única remediação que B13/dívida 171 oferecem. **Saiu em 06/09**; o porquê está em §7.2 |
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
· Assumido: **coluna**, nascendo sem escritor e com **três leitores**: as duas
instruções de cancelamento (§5.6, §7.5) e o salto de competência do laço (§7.5).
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
· 🔴 **E há UMA exceção ao "total", assumida em 06/09 nesta revisão: a
competência já FATURADA.** O cancelamento não a alcança (`faturada_em is null`) e
o laço **não a recria** (§7.5), então ela sobrevive com o valor emitido.
· Por quê: a alternativa era **recusar a regeneração inteira** quando houvesse
qualquer faturada — uma décima guarda, que esta revisão removeu. Ela contradizia
cinco seções (§4.2, §5.2, §7.5, §9.3, §10.1), tornava a perna `faturada_em is
null` do `update` **código morto**, fazia a prévia da tela prometer o que a RPC
recusava e — o custo decisivo — **deixava todo contrato sem regeneração para
sempre depois da primeira fatura**, matando a única remediação que B13 oferece
para o aditivo (dívida 171).
· ⚠️ Custo: uma competência faturada com valor errado só se conserta por **nota
de crédito**, no setor 10 (dívida 185).
· Custo de reverter: **baixo hoje** — a guarda volta como um `if exists` e o
salto do laço sai. **Alto depois de Faturamento**, quando a volta dela travaria a
regeneração de toda a base.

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
   🔴 **E abra a ficha de um contrato de periodicidade `'unica'`** (todo contrato
   vindo de pedido nasce assim): a seção 5 tem de dizer *"cobrança única … —
   contrato sem plano recorrente"* e **não oferecer botão de gerar plano**. **Se
   o botão aparecer, pare** — ele leva `22023` da guarda 6, e esta é uma das
   quatro lacunas de tela declaradas em §10.3, todas sem teste automático.
3. **Reajuste, e veja o que NÃO muda** (`6.5`, B1/B13). Registre um aditivo de
   **reajuste de 10%**. O valor do contrato sobe; 🔴 **as doze cobranças já
   geradas continuam com o valor ANTIGO**, e a tela tem de avisar que há N
   futuras com o valor anterior. **Se as cobranças mudarem sozinhas, pare a
   fase** — um plano que muda sozinho não é plano.
   E registre um aditivo de **escopo**: o texto entra no aditivo e 🔴 **o
   "Objeto" do contrato continua exatamente o mesmo**. Se ele for substituído ou
   concatenado, pare — é B11 sendo desfeita.
4. **Encerre um contrato EM CURSO** (`6.7` + §4.1). Com um plano que tenha
   cobranças **vencidas** e **futuras**, encerre com data de hoje: 🔴 **o
   diálogo diz, ANTES de confirmar, quantas serão canceladas** (§9.2.1) — e o
   número tem de **mudar** se você recuar o campo de data. Confirme: o aviso diz
   quantas foram canceladas, **as futuras ficam canceladas e as vencidas NÃO**.
   **Se as vencidas sumirem, pare a fase** — elas cobriram serviço que existiu.
   🔴 **E agora reabra a ficha desse contrato encerrado**: a seção 5 mostra o
   plano em leitura, com as canceladas marcadas, e **nenhum botão** — nem
   *"Gerar plano de novo"*, nem *"Registrar aditivo"*. **Se algum botão aparecer,
   pare**: ele devolve `42501` da guarda 5, e é o defeito que a segunda auditoria
   desta spec pegou (§9.2).
5. 🔴 **Cancele um contrato que NUNCA vigorou** (§4.1, a decisão de 06/09). Crie
   um contrato para começar **no mês que vem**, aprove, gere o plano com a
   primeira competência **no mês corrente**, e cancele-o hoje. 🔴 **A prévia do
   diálogo tem de dizer TODAS** (a data é travada em hoje e o contrato nunca
   vigorou), e **o aviso depois tem de dizer "Contrato cancelado"**, nunca
   *"encerrado"* (§9.4). **TODAS as
   cobranças têm de ficar canceladas — inclusive as que já venceram.** ⚠️ **Se
   sobrar uma cobrança vencida ativa, pare a fase**: é exatamente o achado que
   sumiu com o corte de 05/09 e voltou com esta fase, e é a razão de a primeira
   pergunta ter ido a pesquisa em vez de palpite.
