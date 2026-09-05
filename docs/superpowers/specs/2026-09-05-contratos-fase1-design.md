# Contratos — fase 1: o ciclo de vida (geração, aprovação, assinatura, vigência, encerramento)

**Data:** 2026-09-05 · **Setor do mapa:** `6` Contratos (vigência e SLA),
`docs/MAPA-DE-PROCESSOS.md:61-62` · **Microprocessos desta fase:** **cinco** —
`6.1` geração · `6.2` análise e aprovação · `6.3` assinatura eletrônica ·
`6.4` vigência e SLA · `6.7` encerramento e rescisão · **Fora desta fase, na
fase 2:** `6.5` reajuste e aditivos · `6.6` plano de cobrança
(`docs/superpowers/specs/2026-09-05-contratos-fase2-design.md`) ·
**Caminho:** arquitetural (**duas** migrations — `0056` com o `alter type`
sozinho e `0057` com o resto —, **duas** tabelas novas, **um** enum novo,
**cinco** RPCs `security definer`, **um** gatilho `BEFORE UPDATE` em
`contratos`, **uma** função auxiliar de alçada, **uma** aba nova no Volt
Empresa e **um** verbo novo em `permissao_cargo`) · **Base:** as quatro
decisões do dono de 04/09 e o **corte em duas fases** de 05/09 (§2), sobre a
fase 2 de Vendas já entregue e **aplicada em produção**
(`supabase/migrations/0055_vendas_fase2.sql`, dívidas 120–140,
`docs/ROADMAP-EMPRESA.md:2536-2573`).

> ## ⚠️ Por que esta spec foi CORTADA em duas, e o que o corte removeu
>
> A spec única de 05/09 (`2026-09-05-contratos-design.md`, 3.100 linhas, os
> **sete** microprocessos) passou por **três** auditorias externas: **12**, **5**
> e **5** achados. A curva **parou de cair** — e, por **três** vezes, o conserto
> de um achado quebrou uma regra vizinha, sempre no **mesmo cruzamento**:
> **cobrança × encerramento × pré-vigência**. Na terceira rodada, um conserto da
> segunda contradizia um caso de teste que a **própria segunda** havia escrito.
>
> 🔴 **O corte não é organização de documento: é a remoção da dimensão que
> produzia os defeitos.** Com `contrato_cobrancas` fora, o encerramento deixa de
> ter efeito colateral sobre dinheiro previsto, a pré-vigência deixa de
> interagir com competências, e as três regras que se atropelavam viram duas que
> não se tocam. **O dono decidiu o corte em 05/09**, e a fase 2 (`6.5` e `6.6`) é
> desenhada depois, tendo esta como pré-requisito.
>
> **Nada foi implementado.** Nenhum teste rodou, nenhuma migration escrita.
> Esta spec **não** é o plano — o plano vem depois, em
> `docs/superpowers/plans/`.

> ## ⚠️ As três coisas que fazem esta fase diferente de todas as anteriores
>
> **1. Ela acrescenta um VERBO ao enum, e isso custa DUAS migrations.** A
> `0053` existe inteira por esse motivo e diz por quê no cabeçalho
> (`0053:4-11`): o Postgres recusa **usar** um valor de enum na mesma transação
> em que ele foi acrescentado (`55P04`). A `0056` tem **só** o `alter type`; a
> `0057` tem todo o resto. Isto não é preferência — é o erro estourando no meio
> da aplicação em produção, no pior momento possível.
>
> **2. Ela é a primeira fase a nascer DEPOIS da correção do privilégio padrão.**
> A `0055` (Bloco 0, `0055:78-109`) tirou `insert`, `update` e `delete` do
> `alter default privileges`. **Toda tabela desta fase destinada à escrita pelo
> cliente TEM de declarar o grant explicitamente**, ou falha em **tempo de
> execução** com `42501` — não na aplicação da migration. É a dívida 130
> (`docs/ROADMAP-EMPRESA.md:2563`) sendo cobrada pela primeira vez, e §4.9
> existe para isso.
>
> **3. Ela abre o SEGUNDO setor da cadeia de valor a partir do zero.** A cadeia é
> `pedido → contrato → fatura`, e esta fase entrega **o meio dela como
> entidade**: o compromisso, com prazo, partes e desfecho. O que ela
> deliberadamente **não** entrega é a régua de dinheiro (o plano de cobrança) —
> essa é a fase 2, e é ela que Faturamento (`10`) vai ler. §8.6 é onde a junta
> fica desenhada sem ser construída.

**Mapa das seções:** §1 por quê · §2 as decisões · §3 o que já existe · §4
schema · §5 `6.1` · §6 `6.2` e `6.3` · §7 `6.4` · §8 `6.7` e o histórico · §9 UI
· §10 verificação e aplicação · §11 riscos · §12 dívidas · §13
assumido-revisar · §14 fecho e roteiro manual.

---

## 1. Por que

O setor **6 — Contratos** está **zerado**. O retrato de cobertura de 04/09
(`docs/MAPA-DE-PROCESSOS.md:115`) o lista entre os seis setores sem uma linha de
código, e a ordem da fila do dono (03/09, `:119-120`) o põe **em primeiro**:
*Contratos → Faturamento → Fiscal → Suporte → Renovação e CS*.

Um `grep` por `contrato` em `supabase/` inteiro devolve **duas** ocorrências, e
as duas são prosa: o `2.4` *"rentabilidade por contrato"* citado como **proxy
declarado** na tabela de abas (`docs/MAPA-DE-PROCESSOS.md:33`) e o comentário da
`0052` sobre cadastro. **Não existe entidade contrato neste banco.**

| O que falta hoje | Consequência medida | Fase |
|---|---|---|
| **`6.1` geração** | Um pedido aprovado vira **conta a receber** (`0054`), **comissão** (`0055`) e **projeto** (`0055`) — e **nada** que diga por quanto tempo aquilo vale. A venda tem número; o compromisso não tem | **1** |
| **`6.2` análise e aprovação** | Não há ponto de conferência entre "vendeu" e "assinou". A alçada de desconto (`aprovar_desconto`, `0053`) governa **o preço**; nada governa **a cláusula** | **1** |
| **`6.3` assinatura** | O documento assinado vive no e-mail de alguém. Não há registro de **quem** assinou, **quando** e **por qual via** | **1** |
| **`6.4` vigência e SLA** | Ninguém sabe qual contrato vence em 60 dias. O `9.3` do mapa (*alerta D-90 do vencimento*) não tem de onde ler, e o `8.2` (SLA do chamado) também não | **1** |
| **`6.7` encerramento e rescisão** | Não há como dizer que um compromisso acabou — nem por que | **1** |
| **`6.5` reajuste e aditivos** | Reajuste anual é retrabalho manual, e a alteração de valor **não deixa rastro** | 2 |
| **`6.6` plano de cobrança** | 🔴 **É a lacuna que trava a fila inteira.** `10.1` e `10.2` precisam de uma **régua**: o que cobrar, de quem, quando | 2 |

**A lacuna concreta que ESTA fase fecha.** Hoje, vendido um serviço de
R$ 5.000/mês por 12 meses, o Volt sabe **quatro** coisas: que houve um pedido,
quanto de comissão ele gerou, que projeto nasceu dele e quais parcelas foram
lançadas. Não sabe **até quando** o serviço é devido, **quem assinou**, **em que
estado** o compromisso está nem **o que sobrevive** se o cliente sair. Ao fim
desta fase, sabe as quatro.

⚠️ **O que ela deliberadamente NÃO fecha:** *"quanto ainda falta cobrar"* e *"o
que acontece em janeiro"* (o reajuste). São a fase 2, e o motivo do adiamento
está no bloco de abertura — não é escopo demais, é **acoplamento** demais.

**E uma quinta coisa, que não é microprocesso:** a `0057` é a **primeira
migration a viver sob o regime do Bloco 0 da `0055`**. Se ela esquecer um
`grant`, a tela salva e o usuário leva `42501` — sem nenhum erro na aplicação da
migration. §4.9 é a resposta, e a asserção do Bloco I é a prova.

---

## 2. As decisões do dono — **fechadas, não re-litigar**

### 2.1 As quatro de 04/09

| # | Decisão | Consequência que a spec carrega |
|---|---|---|
| **D1** | **O contrato nasce dos DOIS caminhos.** Do **pedido aprovado** (herdando cliente, valores e condição, como o handoff de projeto da fase anterior) **E avulso** (cliente escolhido, valores digitados) | 🔴 **Dobra as regras de validação, e o dono sabe disso.** O caminho do pedido é uma **RPC `security definer`** (`criar_contrato_do_pedido`) que garante coerência lendo a linha travada; o caminho avulso é um **insert sob RLS**, onde a mesma coerência tem de vir de `check`, FK composta, policy e **grant de coluna** — quatro mecanismos em vez de um bloco de guardas. §5 inteira |
| **D2** | **O setor 6 INTEIRO** — os sete microprocessos, ⚠️ **agora em duas fases** (§2.2) | Nesta fase: duas tabelas (§4.3, §4.5), cinco RPCs (§4.7) e uma aba nova. O que ficar de fora **dos sete** continua sendo dívida nomeada, não "próxima fase" — o que foi **adiado** está nomeado na spec da fase 2, que é outra coisa |
| **D3** | **Encerramento vira HISTÓRICO e nunca some** — e **não** em aba separada: a lista nasce filtrada em "em andamento", com **seletor** para ver encerrados. Um lugar só, dois recortes. Carrega **motivo** (vencimento, rescisão, distrato), **data** e **obrigações que sobrevivem** | Fundamento pesquisado e aceito pelo dono: a prescrição geral do Código Civil é de **10 anos** (art. 205) e a prática de guarda é **vigência + 10 anos**; a literatura de CLM insiste que obrigações (confidencialidade, garantia, não-aliciamento) **sobrevivem ao contrato**. Governa: `status = 'encerrado'` é estado, **nunca** `delete`; o recorte é `?situacao=` na URL, no molde de `?aba=` (§9.2); e `obrigacoes_sobreviventes` é **texto livre**, porque cláusula não cabe em enum |
| **D4** | **Verbo novo no cargo: `gerir_contratos`** | 🔴 **Obriga DUAS migrations** (`55P04`, `0053:4-11`). A `0056` tem **só** o `alter type`; a `0057`, o resto. E cobra o preço documentado da `0050`: **o Admin protegido precisa do verbo nos dois lugares** — o backfill dos que existem e a função que cria os novos (§4.1). Mais **três** asserções de contagem no frontend e **uma** lista no teste de migração (§10.5) |

### 2.2 A decisão de 05/09 — **o corte em duas fases**

| Lado | Microprocessos | O que entrega |
|---|---|---|
| **Fase 1 — o ciclo de vida** (esta spec) | `6.1`, `6.2`, `6.3`, `6.4`, `6.7` | O contrato como **entidade**: nasce, é analisado, é assinado, vigora, vence e se encerra. Duas tabelas, cinco RPCs |
| **Fase 2 — o dinheiro do contrato** | `6.5`, `6.6` | Aditivos (reajuste, valor, prazo, escopo) e o plano de cobrança. **Duas tabelas e duas RPCs a mais**, sobre o que esta fase deixar pronto |

🔴 **A fase 1 é pré-requisito da 2, e não o contrário.** Um aditivo altera um
contrato **vigente** — a máquina de estados tem de existir antes. Um plano de
cobrança é gerado para um contrato **aprovado ou vigente** e cancelado no
**encerramento** — as duas pontas são desta fase.

⚠️ **E o que o corte torna VERDADEIRO nesta spec, que na anterior era falso:**
`encerrar_contrato` **não tem efeito colateral nenhum** fora da linha do
contrato. Ela devolve `void`, não `integer`; não há prévia para calcular, não há
cobrança para cancelar, não há "quantas foram". Três dos cinco achados da
terceira auditoria viviam nesse efeito colateral. **A fase 2 devolve o efeito, e
o desenha do zero** — está registrado lá.

### 2.3 O que estas decisões **não** decidiram

Tudo o mais nesta spec é meu, está marcado **assumido, revisar** no ponto e
reunido em §13. As cinco de maior consequência, para o dono não descobrir lendo
código:

1. **O contrato carrega SETOR** (`contratos.setor_id`), como o pedido (D5 da
   fase 1 de Vendas) e **ao contrário** de `projetos` e `oportunidades`, que são
   transversais por decisão dele em 03/09 (§4.3, §13 item 1). É a decisão de
   maior alcance: ela põe o eixo de setor em **cinco** RPCs e **três** policies.
2. **`gerir_contratos` cria E aprova** — não há segregação entre quem redige e
   quem aprova (§6.2, §13 item 2). Um segundo verbo custaria **outro** par de
   migrations.
3. **`contratos.valor_periodo` é o valor de CADA cobrança**, não o total do
   contrato (§4.3, §13 item 4). É a ambiguidade mais cara deste domínio, e ela
   se resolve no **nome da coluna**, não num comentário. ⚠️ **Quem vai LER essa
   coluna é a fase 2** — ela nasce aqui, com o significado já fixado, para a
   fase 2 não ter de renomear coluna com dado dentro.
4. **O status é um ENUM**, contra a doutrina explícita da `0051:34-37`
   (*"SEM enum de status: a UI deriva 'encerrado' de `data_fim`"*) — §4.2 e §13
   item 3.
5. **O documento assinado exige um bucket novo no Storage** (`contratos`), que é
   **gate próprio do dono**, igual ao que o bucket `notas` foi em 25/08 (§6.5,
   §13 item 7, dívida 143).

---

## 3. O que já existe, é imutável, e como esta fase encaixa

Toda afirmação abaixo vem de arquivo aberto.

| Fato | Evidência | O que a fase de Contratos faz com ele |
|---|---|---|
| `pedidos` existe, com `numero`, `status`, `desconto_pct`, `condicao_dias` e `setor_id` | `0054:111-165` | **Lê**, nunca escreve — §5.2 |
| Pedido não-rascunho é **imutável**: `update` em linha `aprovado` devolve `42501` | `0054:365-388`, gatilho em `:424-427` | **Molde do gatilho desta fase** (§4.6) e a razão de o vínculo do contrato morar em `contratos.pedido_id`, e não numa coluna nova em `pedidos` |
| A GUC **local à transação** `vendas.motor` é o que distingue o motor do usuário | `0054:355-363`, `:695`, `:871` | **Copiada como `contratos.motor`** — mesmo idioma, nome próprio (§4.6) |
| `uq_pedidos_espaco_id` é alvo de FK composta | `0054:238-242` | **Alvo de `fk_contrato_pedido`** (§4.4) |
| `pedido_parcelas.valor` é o valor **materializado** de cada parcela | `0054:296-302` | **É a fonte do valor herdado** no caminho D1-A (§5.2) — a mesma fonte que a comissão (`0055`, §6.2 daquela spec) e a receita do projeto (`0055:477-482`) usam |
| `clientes` tem endereço, `tem_documento` e a tabela irmã do documento | `0055:618-800` | **Cliente do contrato é o mesmo cadastro** — FK composta para `uq_clientes_espaco_id` (`0052:96-97`); esta fase **não** toca em `clientes` |
| `projetos` existe e nasce do handoff do pedido | `0051`, `0055:370-510` | **Não é tocado.** Contrato e projeto são irmãos, não pai e filho — §5.4 |
| `abrir_projeto_do_pedido` é o molde de RPC de handoff, com **seis** guardas | `0055:378-507` | **Molde literal** das cinco RPCs desta fase (§4.7) |
| O predicado de setor tem **quatro** cópias no repo | `0054:568-573`, `:826-831`, a trava do `WITH CHECK` de `pedidos`, `0055:459-464` | 🔴 Esta fase acrescentaria **oito**. §4.7.1 extrai **uma** função para as RPCs e explica por que as policies continuam copiando |
| Tabela nova nasce **só com `select`** desde a `0055` | `0055:98-99`, dívida 130 | **Todo grant desta fase é declaração explícita** (§4.9) |
| Em produção existem **DOIS** default ACL de tabela em `public` (`postgres` e `supabase_admin`); no PGlite, um | `0055:1094-1101` (o comentário que a correção `e7deb96` deixou) | **A asserção de catálogo desta fase mira `postgres`** — §4.10, asserção 9 |
| `alter table ... add constraint` **não** aceita `if not exists` no PG 17 | `0055:67-70` | **Toda** constraint desta fase vai em `do $$ ... if not exists (select 1 from pg_constraint) ...` (§4.4) |
| Toda função nasce com `EXECUTE` para `PUBLIC` | `0055:1017-1044` (o bloco que a fase anterior teve de escrever) | **As SETE funções desta fase** (cinco RPCs + `posso_gerir_contrato` + o gatilho) levam `revoke`/`grant` explícitos, e a asserção derruba a migration se faltar (§4.9, §4.10) |
| `criar_espaco_empresa` monta o Admin com `enum_range`, não com lista literal | `0054:1167-1168` | 🔴 **O verbo novo entra sozinho nos espaços FUTUROS.** O que **não** entra sozinho é nos Admins que **já existem** — §4.1 |
| O enum `permissao_cargo` tem **dez** valores | `0030` + `0042` + `0053:24`; espelho em `app/src/lib/permissoes.ts:43-54` | **Passa a ter onze** (§4.1) |
| `ehTabelaAusente` já reconhece `PGRST202` e `42883` | `app/src/lib/tabelaAusente.ts:27-36` | **Reusada sem mudança** — as RPCs desta fase degradam por ela (§9.6) |
| A nav do Empresa tem **11** itens | `app/src/features/empresa/itensDeNavegacao.ts:71-83` | **Passa a ter 12**, e isso quebra **22 asserções de contagem em 9 arquivos**, mais um limite de laço e duas asserções de posição (§9.1) |

---

## 4. Schema — **duas** migrations: `0056_verbo_gerir_contratos.sql` e `0057_contratos.sql`

### 4.0 Por que DUAS, e por que a ordem não é negociável

A regra está escrita literalmente no cabeçalho da `0053` (`0053:4-11`) e repetida
no da `0042`:

> *"O Postgres NAO permite USAR um valor de enum na MESMA transacao em que ele
> foi acrescentado (erro 55P04, 'unsafe use of new value of enum type')."*

A `0057` **usa** `gerir_contratos` em três policies e em seis funções. Logo o
`alter type` tem de estar numa migration **anterior**, sozinho.

```sql
-- 0056_verbo_gerir_contratos.sql -- O ARQUIVO INTEIRO.
alter type public.permissao_cargo add value if not exists 'gerir_contratos';
```

⚠️ **Não acrescente NADA a esse arquivo** — nem o `update` do Admin, nem um
`comment`. Qualquer instrução que **mencione** o valor novo quebra a aplicação.
É a instrução literal de `0053:9-11`, e ela vale de novo palavra por palavra.

**O que a `0057` NÃO faz, e isto é a espinha dorsal do desenho:**

- **não** republica `aprovar_pedido`, `cancelar_pedido`,
  `abrir_projeto_do_pedido` nem `comissoes_do_espaco` — as quatro funções que
  escrevem ou leem dinheiro;
- **não** altera **nenhuma** linha de `pedidos`, `pedido_itens`,
  `pedido_parcelas`, `pedido_comissoes`, `pedido_projetos`, `clientes`,
  `projetos` ou `transacoes`. **Nem uma coluna, nem uma policy, nem um grant**;
- **não** insere, atualiza nem apaga nada em `transacoes` — logo o gatilho
  `trg_preencher_setor` (`0031:113-159`) **não é acionado por esta fase**, e a
  guarda 9a (`0054:665-690`) não tem irmã aqui. ⚠️ **Faturamento vai precisar
  dela**, e a fase 2 também;
- 🔴 **não cria nenhuma tabela de dinheiro do contrato.** `contrato_cobrancas` e
  `contrato_aditivos` **não existem** ao fim desta migration. É o corte de §2.2,
  e ele tem de ser visível no arquivo: quem procurar por elas aqui não as acha, e
  o cabeçalho da `0057` diz em que spec elas moram;
- **não** mexe no `alter default privileges`: o Bloco 0 da `0055` já é o regime
  vigente, e esta fase apenas **obedece** a ele.

**O único ponto em que a `0057` toca em coisa antiga** é o `update` do cargo
Admin protegido (§4.1) — e ele é `where protegido`, exatamente como
`0054:1105-1109`, para nunca sobrescrever escolha de cargo do cliente.

**Arquivo em ASCII puro**, sem acento em lugar nenhum — inclusive nos
`comment on`. Cuidado herdado da `0018`. E:

⚠️ **`raise exception U&'...'` NÃO compila** (a gramática do `RAISE` exige
literal simples como formato; `42601`, medido no PGlite em 04/09). Todo texto
acentuado mora numa **constante `declare`** — `c_x constant text := U&'...'` — e
sai por `'%'`. Molde literal de `0055:385-392`.

**Os blocos da `0057`, em ordem:** **A** enum · **B** `contratos` · **C** FKs e
índices · **D** `contrato_assinaturas` · **E** o gatilho de congelamento ·
**F** as cinco RPCs e a auxiliar · **G** RLS · **H** grants · **I**
auto-verificação.

### 4.1 O verbo novo — e os QUATRO lugares que ele obriga a tocar

O custo do verbo foi **declarado por escrito** pela `0050` e **cobrado** pela
`0053`. Está tudo em `0054:1078-1097`, e vale de novo:

| # | Lugar | O que muda | Evidência do precedente |
|---|---|---|---|
| 1 | **A `0056`** | `alter type ... add value if not exists 'gerir_contratos'` | `0053:24` |
| 2 | **O backfill na `0057`** | `update public.cargos set permissoes = permissoes \|\| 'gerir_contratos' where protegido and not (... = any (permissoes))` | `0054:1105-1109`, literal |
| 3 | **`criar_espaco_empresa`** | 🔴 **NADA.** A `0054` já trocou a lista literal por `enum_range(null::public.permissao_cargo)` (`0054:1167-1168`), e a razão está escrita lá: *"para conceder UM verbo, seria preciso REPUBLICAR ESTA FUNCAO DE 170 LINHAS byte a byte, em producao, de novo, a cada verbo novo, para sempre"*. **Esta fase é a primeira a colher esse investimento** | `0054:1140-1168` |
| 4 | **`app/src/lib/permissoes.ts`** | `PERMISSOES` ganha `'gerir_contratos'` no fim (a ordem é contrato de apresentação) e `ROTULO_PERMISSAO` ganha **"Criar e aprovar contratos"** — o rótulo descreve o que a pessoa **pode**, nunca o nome técnico (`permissoes.ts:67`) | `permissoes.ts:43-79` |

✅ **E o verbo cai sozinho no grupo certo da tela de cargo.** `CamposDeCargo.tsx:66`
monta o grupo *"Gestão e equipe"* por **descarte**
(`PERMISSOES.filter(p => !PERMISSOES_DE_LANCAMENTO.includes(p))`), então nenhum
arquivo de UI precisa de mudança — só os rótulos.

⚠️ **E o verbo é UM SÓ para as duas fases.** A fase 2 (`6.5`, `6.6`) **não**
acrescenta verbo nenhum: aditar e gerar plano de cobrança são atos de quem
**gere contrato**, e um segundo verbo custaria outro par de migrations pelo
`55P04`. Fica escrito aqui para a fase 2 não redecidir, e no `comment on type`.

🔴 **E o que QUEBRA, que é o outro lado da mesma moeda** (§10.5 detalha):

- `app/tests/migration-0050.spec.ts:78` — `VERBOS_DO_ADMIN_HOJE` tem de ganhar
  `'gerir_contratos'`. O comentário de `:74-76` **antecipa este dia por escrito**:
  *"Quem acrescentar o décimo primeiro verbo ao enum tem de vir aqui e à
  migration que o concede"*. O teste `os verbos do Admin cobrem o enum INTEIRO`
  (`:268`) fica vermelho até isso ser feito — **e é para isso que ele existe**;
- `app/tests/visual-empresa/criar-cargo-uma-etapa.spec.ts:173` e
  `app/tests/visual/hierarquia.spec.ts:122` — as **duas** contagens de checkbox
  (`toHaveCount(10)`) viram `11`;
- `app/tests/permissoes.spec.ts` — o teste *"todo verbo tem ponto de aplicação"*
  (`:246`) exige que `gerir_contratos` seja **consultado** em
  `supabase/migrations/`, `supabase/functions/` ou `app/src/lib/`. A `0057` o
  consulta em três policies e seis funções: **passa sem entrar em
  `MOTOR_PENDENTE`**, e `MOTOR_PENDENTE` continua **vazia**. Reabri-la aqui
  seria regressão de processo;
- ⚠️ **`0055:1058-1068` afirma que o enum tem DEZ valores.** Ela **não quebra**:
  o teste aplica as migrations **em ordem**, e quando a `0055` roda o enum ainda
  tem dez. **Mas reaplicar a `0055` sozinha num banco já com a `0056`
  derruba a transação** — é o preço de uma asserção de contagem exata, e ele
  vale a pena. Fica **escrito no cabeçalho da `0056`**, para quem for reaplicar
  não descobrir por exceção.

### 4.2 Bloco A — **um** enum novo, e quatro `check (x in (...))` que deliberadamente não são enums

```sql
-- CREATE TYPE novo + uso na MESMA transacao e PERMITIDO -- a 0052 cria
-- `estagio_oportunidade` em :53 e usa em :119, mesmo arquivo. O 55P04 e sobre
-- ALTER TYPE ADD VALUE em enum EXISTENTE (0052:40-43). Por isso o enum abaixo
-- fica na 0057 e so o VERBO foi para a 0056.
--
-- A ORDEM DOS VALORES E CONTRATO DE APRESENTACAO -- a UI ordena por ela e nao
-- guarda uma segunda lista (mesma advertencia de 0052:45-49). Acrescentar
-- valor NO MEIO depois exige `add value ... before`, e ai sim vale o 55P04.
do $$ begin
  create type public.status_contrato as enum
    ('rascunho', 'em_analise', 'aprovado', 'vigente', 'encerrado', 'cancelado');
exception when duplicate_object then null;
end $$;
```

🔴 **Os seis valores são os DEFINITIVOS, e a fase 2 não acrescenta nenhum.**
Aditivo e plano de cobrança acontecem **dentro** de `'vigente'` — não são
estados do contrato. Fica escrito aqui porque acrescentar valor a este enum
depois custa **um par de migrations** (`55P04`), e a fase 2 nasceria devendo isso
se a lista estivesse errada agora.

**Por que `status` é ENUM aqui, e era proibido em `projetos`.** A `0051:34-37`
diz, com todas as letras: *"SEM enum de status: a UI deriva 'encerrado' de
`data_fim is not null and data_fim <= hoje`. Estado derivado nunca diverge do
dado; um enum exigiria gatilho de reconciliação, como `metas.status` já
exigiu"*. **Aquilo estava certo lá e está errado aqui**, e o motivo é uma
frase:

> 🔴 **Um contrato pode acabar ANTES da data de fim.** Rescisão em 10/09 num
> contrato com vigência até 12/2027 é um fato que **nenhuma data expressa**.
> Derivar "encerrado" das datas tornaria a rescisão **inexprimível**, e a D3 —
> que exige motivo, data e obrigações sobreviventes — **impossível de gravar**.

E o inverso também: um contrato **vencido** cuja renovação está em conversa não
está encerrado. §7.1 separa os dois — **"vencido" é derivado** (`data_fim <
hoje and status = 'vigente'`, mais a perna de `vigente_desde`) e **"encerrado"
é gravado**. É a mesma distinção que a `0051` fez, só que aqui ela precisa **dos
dois lados**, não de um só.

**Os quatro que NÃO viram enum**, com `check (x in (...))` no molde de
`cliente_documentos.tipo` (`0055:657`):

| Coluna | Valores | Por que não é enum |
|---|---|---|
| `contratos.motivo_encerramento` e `contratos.aviso_encerramento_motivo` | `'vencimento'`, `'rescisao'`, `'distrato'` | Não há ordem de apresentação a contratar, e a lista **vai crescer** ("cessão", "falência"). `alter type add value` custa um par de migrations; `alter ... drop constraint` + `add constraint` custa **uma**. ⚠️ **As duas colunas usam a MESMA lista** (§8.2), e é por isso que ela não pode ser enum sem virar acoplamento de tipo entre um fato e uma intenção |
| `contrato_assinaturas.parte` | `'empresa'`, `'cliente'` | Dois valores fixos. Um enum de dois valores é cerimônia |
| `contrato_assinaturas.via` | `'presencial'`, `'email'`, `'whatsapp'`, `'correios'`, `'outro'` | Idem, e `'outro'` já é a válvula |
| `contratos.periodicidade` | `'unica'`, `'mensal'`, `'trimestral'`, `'semestral'`, `'anual'` | ⚠️ **É o caso limite**, e nesta fase ele é **só registro**: nada no banco lê essa coluna até a fase 2 (§4.3, dívida 169). Fica em `text` + `check` pelo mesmo motivo dos outros, e a fase 2, que vai lê-la num `case` em plpgsql, herda o `else raise` como requisito escrito |

**Assumido, revisar (§13 item 5).**

### 4.3 Bloco B — `contratos`

```sql
create table if not exists public.contratos (
  id                uuid        primary key default gen_random_uuid(),
  espaco_id         uuid        not null references public.espacos (id) on delete cascade,

  -- Nulo em rascunho; carimbado na APROVACAO (6.2), sob unique parcial.
  -- Mesmo raciocinio de `pedidos.numero` (0054:131-133): numerar na criacao
  -- obrigaria a "consumir" um numero por rascunho abandonado, e sequencia de
  -- contrato com buraco e a primeira coisa que um auditor pergunta.
  numero            integer,

  -- O CLIENTE E OBRIGATORIO NOS DOIS CAMINHOS (D1). FK composta -> clientes.
  cliente_id        uuid        not null,

  -- NULO = CONTRATO AVULSO (D1, caminho B). Nao-nulo = nasceu de um pedido
  -- aprovado (caminho A). NAO e "opcional": e a coluna que DISTINGUE os dois
  -- caminhos, e §5.3 depende dela para nao contar dinheiro duas vezes.
  pedido_id         uuid,

  -- O SETOR DO CONTRATO -- mesma doutrina da D5 de `pedidos` (0054:116-129).
  -- NULLABLE, porque autor sem setor (o caso do DONO, 0029:338-339) e estado
  -- legitimo. Assumido, revisar (§13 item 1).
  setor_id          uuid,

  titulo            text        not null,
  -- O OBJETO E TEXTO LIVRE, e nao uma lista de itens. Espelho deliberado de
  -- `pedido_itens.descricao` (0054:279), que tambem e texto livre: nao ha
  -- catalogo de produtos neste banco (divida 123). Divida 156.
  objeto            text,

  status            public.status_contrato not null default 'rascunho',

  -- ===================================================================
  -- 🔴 O NOME DESTA COLUNA E UMA DECISAO, NAO UM DETALHE.
  -- E o valor de CADA COBRANCA, nao o total do contrato. Para
  -- `periodicidade = 'unica'`, os dois coincidem. Para 'mensal', o total e
  -- `valor_periodo * numero de competencias` -- e essa conta NAO EXISTE NESTA
  -- FASE: quem a faz e o plano de cobranca, que e a fase 2.
  -- Chamar isto de `valor_total` seria a ambiguidade mais cara deste dominio:
  -- metade dos usuarios digitaria a mensalidade e metade o total do periodo,
  -- e nenhum erro apareceria ate a primeira cobranca sair errada.
  -- A COLUNA NASCE AGORA, COM O SIGNIFICADO JA FIXADO, para a fase 2 nao ter
  -- de renomear coluna com dado real dentro. Divida 169.
  -- ===================================================================
  valor_periodo     numeric(14,2) not null default 0
                      check (valor_periodo >= 0)
                      check (valor_periodo <> 'NaN'::numeric),

  periodicidade     text        not null default 'unica'
                      check (periodicidade in ('unica','mensal','trimestral','semestral','anual')),
  -- TETO 28, E ISSO E DELIBERADO: dia 29, 30 e 31 NAO EXISTEM em todo mes, e
  -- um vencimento "dia 31" viraria 28/02 em fevereiro sem ninguem decidir.
  -- Limitar aqui e honesto; deixar passar e um bug que so aparece em fevereiro.
  -- A tela normaliza ANTES de enviar (`normalizarDiaDeVencimento`, §10.1) para
  -- o usuario nao levar 23514 na cara. Divida 147.
  dia_vencimento    integer     not null default 10
                      check (dia_vencimento between 1 and 28),

  -- === VIGENCIA E SLA (6.4) ==========================================
  data_inicio       date        not null default current_date,
  -- NULO = VIGENCIA INDETERMINADA, e e estado legitimo (contrato de suporte
  -- "ate que alguem cancele" e o caso comum de uma consultoria).
  data_fim          date,
  renovacao_automatica boolean  not null default false,
  -- Quantos dias antes do fim a lista acende o aviso (o D-90 do 9.3 do mapa).
  -- Coluna, e nao constante: 90 dias e o costume, mas contrato anual de
  -- fornecedor as vezes pede 120.
  aviso_dias        integer     not null default 90
                      check (aviso_dias between 0 and 365),
  -- SLA em horas. NULO = este contrato nao promete prazo de atendimento.
  -- Quem vai LER isto e o setor 8 (`8.2` classificacao e SLA) -- aqui ele so
  -- e registrado. Divida: nada mede o cumprimento (§7.2).
  sla_horas         integer     check (sla_horas > 0),

  -- === O INDICE DO REAJUSTE (6.5, LIDO SO NA FASE 2) =================
  -- TEXTO LIVRE ('IPCA', 'IGP-M', 'sem reajuste'). Nao ha tabela de indices
  -- neste banco e nao ha de onde puxar serie historica -- inventar um enum
  -- daria a impressao de que o sistema CALCULA o reajuste, e ele nao calcula.
  -- NESTA FASE E SO REGISTRO DO COMBINADO: nenhuma funcao le esta coluna.
  -- Dividas 155 e 169.
  indice_reajuste   text,

  -- === A TRILHA (6.2, 6.3, 6.7) ======================================
  -- Todas escritas SO por RPC -- nenhuma esta no grant de coluna (§4.9).
  parecer           text,
  analisado_por     uuid,
  analisado_em      timestamptz,
  aprovado_por      uuid,
  aprovado_em       timestamptz,
  vigente_desde     date,
  encerrado_por     uuid,
  encerrado_em      date,
  motivo_encerramento text
                      check (motivo_encerramento is null
                             or motivo_encerramento in ('vencimento','rescisao','distrato')),
  obrigacoes_sobreviventes text,

  -- === O AVISO DE ENCERRAMENTO (6.7) =================================
  -- 🔴 QUATRO COLUNAS QUE NAO SAO O DESFECHO: sao a INTENCAO de desfecho,
  -- registrada com antecedencia (a rescisao com aviso previo de 60 dias).
  -- ELAS NAO MUDAM `status` E NAO MUDAM `encerrado_em` -- e disso depende
  -- todo o §8.2. Escritas so por `programar_encerramento`, limpas por ela e
  -- por `encerrar_contrato`.
  aviso_encerramento_em          date,
  aviso_encerramento_motivo      text
                      check (aviso_encerramento_motivo is null
                             or aviso_encerramento_motivo in ('vencimento','rescisao','distrato')),
  aviso_encerramento_obrigacoes  text,
  aviso_encerramento_por         uuid,

  criado_por        uuid        default auth.uid(),
  criado_em         timestamptz not null default now(),

  constraint contratos_titulo_nao_vazio check (length(btrim(titulo)) > 0),
  constraint contratos_periodo_coerente
    check (data_fim is null or data_fim >= data_inicio),

  -- 🔴 O CHECK QUE PRENDE A D3: desfecho tem motivo e data; quem ainda nao
  -- desfechou nao tem nenhum dos dois. Sem ele, um contrato desfechado com
  -- motivo nulo e um historico que nao responde "por que acabou" -- que e
  -- METADE do que a D3 pediu.
  --
  -- 🔴 SAO OS DOIS STATUS TERMINAIS, E NAO SO 'encerrado'. Ver o paragrafo
  -- abaixo: `encerrar_contrato` grava 'cancelado' com data e motivo tambem.
  constraint contratos_encerramento_coerente
    check ( (status in ('encerrado'::public.status_contrato,
                        'cancelado'::public.status_contrato))
            = (encerrado_em is not null and motivo_encerramento is not null) ),

  -- O AVISO tem data e motivo juntos, ou nenhum dos dois.
  constraint contratos_aviso_coerente
    check ( (aviso_encerramento_em is null) = (aviso_encerramento_motivo is null) ),

  -- 🔴 E ELE NAO SOBREVIVE AO DESFECHO. Um contrato encerrado com um aviso
  -- pendurado mostraria "encerra em DD/MM" numa ficha que ja diz "encerrado
  -- em DD/MM" -- duas datas do mesmo fato, e a tela nao teria como escolher.
  -- `encerrar_contrato` limpa as quatro colunas na MESMA instrucao (§8.2).
  constraint contratos_sem_aviso_apos_desfecho
    check ( status not in ('encerrado'::public.status_contrato,
                           'cancelado'::public.status_contrato)
            or aviso_encerramento_em is null )
);
```

**São 34 colunas**, e a conta importa: **15** entram no `grant insert`, **14** no
`grant update`, e **19** ficam fora dos dois (§4.9).

🔴 **Por que o `check` do desfecho cita DOIS status, e a versão que citava só
`'encerrado'` estava errada.** A redação anterior era
`(status = 'encerrado') = (encerrado_em is not null and motivo_encerramento is not null)`,
e ela **matava todo cancelamento pré-vigência com `23514`**: `encerrar_contrato`
(§8.2) grava `status = 'cancelado'` **junto com** `encerrado_em` e
`motivo_encerramento` quando o contrato nunca vigorou — o lado esquerdo dava
`false`, o direito `true`, e a instrução morria. O caminho quebrado é o mais
comum dos dois: contrato que o cliente desistiu antes de assinar.

🔴 **E é por isso que o aviso de encerramento tem COLUNAS PRÓPRIAS, em vez de
usar `encerrado_em` com data futura.** Essa foi a tentação, e ela é o defeito
que a terceira auditoria pegou: gravar o desfecho na hora e datá-lo no futuro
faz `status` virar `'encerrado'` **no ato**, e o contrato some do filtro "em
andamento" e vira somente-leitura **meses antes** de a prestação acabar. Com
colunas próprias, **nada muda de estado**: o contrato continua `'vigente'`,
continua em andamento, continua faturável — porque **durante o aviso prévio ele
está mesmo em vigor** — e o que existe é um **selo** dizendo até quando. §8.2 é
onde a regra inteira está.

🔴 **E NÃO existe `check (encerrado_em >= data_inicio)`, deliberadamente.** A
tentação é óbvia — "a data do desfecho não pode ser anterior ao início" — e ela
**mataria o cancelamento pré-vigência pela segunda vez**, por outra porta:
`data_inicio` de um contrato que nunca vigorou está **no futuro**, e o
cancelamento é datado **hoje** (§8.2, guarda 7). O `check` daria `23514` em cima
do caminho que o `check` acima acabou de abrir. **A regra de data é do desfecho,
não da linha**, porque ela depende de *qual* desfecho é — e um `check` de tabela
não sabe distinguir encerramento de cancelamento sem repetir o predicado
`vigente_desde <= current_date`, que **não é imutável** e por isso é proibido
dentro de `check` (`current_date` é `stable`, não `immutable`). Quem guarda a
data é a RPC, em §8.2, e é o único lugar onde ela pode ser guardada.

⚠️ **Conserta-se a RESTRIÇÃO, nunca a função.** A distinção
`encerrado`/`cancelado` é **do domínio** (§8.2): um compromisso que nunca vigorou
não foi encerrado, e apagar essa diferença faria o relatório de rescisões mentir
sobre a saúde da carteira. Quem tinha de mudar era o `check`, que descrevia
*um* desfecho quando o desenho sempre teve **dois**.

⚠️ **Este `check` acopla `status` a duas colunas, e a `0052:104-107` avisa que
isso é perigoso** — lá, um `check` acoplando `estagio` a `data_fechamento`
devolveria `23514` na cara do usuário, *"porque o idioma de UPDATE parcial deste
repo grava CAMPO A CAMPO"*. **Aqui é seguro, e o motivo é mecânico:** os **dois**
status terminais só são alcançáveis **dentro de `encerrar_contrato`** (§8.2), que
grava as colunas **na mesma instrução**. O cliente **não consegue** escrever
`'encerrado'` nem `'cancelado'` — nem pela policy (§4.8, cujo `WITH CHECK` só
admite `rascunho` e `em_analise`) nem pelo grant de coluna (§4.9). O update
parcial que quebraria o check **não existe como caminho**.

⚠️ **E é exatamente por isso que a versão anterior do check era um bug de
produção esperando:** o mecanismo que a torna segura — *só a RPC escreve status
terminal* — é o mesmo que garantia que **ninguém** descobriria o defeito antes de
o primeiro cliente desistir de um contrato não assinado.

⚠️ **Sem `atualizado_em`**, nas **duas** tabelas novas. O gatilho
`set_atualizado_em` é aplicado por **lista fixa** em `supabase/schema.sql:449`,
que não inclui tabela nova; coluna sem gatilho é coluna que mente. Mesma escolha
da `0051`, `0052`, `0054` e `0055` (dívidas 75, 84, 109 — e agora 152).

### 4.4 Bloco C — as FKs e os índices de `contratos`

**Todas as constraints em bloco idempotente de catálogo**, no molde que a
`0055:67-70` fixou para a migration inteira — `alter table ... add constraint`
não aceita `if not exists` no PG 17, e reaplicar o arquivo em dev/teste é
rotina.

```sql
do $$
begin
  -- CLIENTE -- `restrict`, e nao cascade: apagar um cliente NAO pode apagar o
  -- historico contratual dele (mesma escolha de `fk_pedido_cliente`,
  -- 0054:184-190, e de `fk_oportunidade_cliente`, 0052:158-164).
  -- ATENCAO: o erro e `23001` (restrict_violation), NAO `23503` -- medido em
  -- PGlite em 03/09 e traduzido por `mensagemDoBanco` pelo NOME da constraint
  -- (0052:154-157). O nome abaixo entra naquela lista.
  if not exists (select 1 from pg_constraint where conname = 'fk_contrato_cliente') then
    alter table public.contratos
      add constraint fk_contrato_cliente
      foreign key (espaco_id, cliente_id) references public.clientes (espaco_id, id)
      on delete restrict;
  end if;

  -- PEDIDO -- `set null`, e nao cascade nem restrict. As tres razoes:
  --  (a) cascade apagaria o CONTRATO se o pedido sumisse -- e um contrato
  --      assinado nao depende da existencia do papel que o originou;
  --  (b) restrict impediria apagar um rascunho de pedido que ja gerou
  --      contrato (situacao que nao ocorre hoje, mas o custo de errar e alto);
  --  (c) `set null` degrada para "contrato avulso", que e um estado que a
  --      tabela JA SABE representar (D1, caminho B). A tela mostra
  --      "pedido removido" -- nunca um uuid orfao.
  -- ALVO: `uq_pedidos_espaco_id` (0054:242), que ja existe.
  if not exists (select 1 from pg_constraint where conname = 'fk_contrato_pedido') then
    alter table public.contratos
      add constraint fk_contrato_pedido
      foreign key (espaco_id, pedido_id) references public.pedidos (espaco_id, id)
      on delete set null (pedido_id);
  end if;

  -- SETOR -- forma identica a `fk_pedido_setor` (0054:210-217): apagar um setor
  -- nao pode apagar o contrato; ele fica sem setor e some da visao de escopo
  -- `setor`, exatamente como a D5 da fase 1 aceitou para o pedido.
  if not exists (select 1 from pg_constraint where conname = 'fk_contrato_setor') then
    alter table public.contratos
      add constraint fk_contrato_setor
      foreign key (espaco_id, setor_id) references public.setores (espaco_id, id)
      on delete set null (setor_id);
  end if;

  -- AS CINCO PARA `auth.users`, todas `set null` e SEM composta (auth.users
  -- nao tem espaco_id para casar -- 0054:221-224). `not null` em qualquer uma
  -- QUEBRARIA `auth.admin.deleteUser` (a armadilha do Bloco B2 da 0032,
  -- 0032:451-463).
  -- 🔴 E ATENCAO: `set null` E UM UPDATE, e portanto passa pelo gatilho de
  -- congelamento (§4.6). As SETE colunas zeradas por FK nesta tabela --
  -- pedido_id, setor_id e estas cinco -- estao nomeadas em `c_vinculos` la;
  -- FK `set null` nova sem entrada naquela lista faz `deleteUser` voltar a
  -- falhar com 42501. Divida 161.
  if not exists (select 1 from pg_constraint where conname = 'fk_contrato_criado_por') then
    alter table public.contratos add constraint fk_contrato_criado_por
      foreign key (criado_por) references auth.users (id) on delete set null;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'fk_contrato_analisado_por') then
    alter table public.contratos add constraint fk_contrato_analisado_por
      foreign key (analisado_por) references auth.users (id) on delete set null;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'fk_contrato_aprovado_por') then
    alter table public.contratos add constraint fk_contrato_aprovado_por
      foreign key (aprovado_por) references auth.users (id) on delete set null;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'fk_contrato_encerrado_por') then
    alter table public.contratos add constraint fk_contrato_encerrado_por
      foreign key (encerrado_por) references auth.users (id) on delete set null;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'fk_contrato_aviso_por') then
    alter table public.contratos add constraint fk_contrato_aviso_por
      foreign key (aviso_encerramento_por) references auth.users (id) on delete set null;
  end if;
end $$;
```

**São OITO FKs em `contratos`** (cliente, pedido, setor e as **cinco** de
`auth.users`) e **SETE colunas de vínculo** zeráveis por `set null` — a lista de
`c_vinculos` em §4.6 tem de nomear exatamente estas sete.

**Os índices, e cada um com o consumidor nomeado:**

```sql
-- 1. A NUMERACAO, por espaco, sobre linha numerada -- o nulo do rascunho nao
--    pode colidir. Molde literal de `uq_pedidos_numero` (0054:246-247).
--    Colisao concorrente devolve 23505 e o app RETENTA (§6.2).
create unique index if not exists uq_contratos_numero
  on public.contratos (espaco_id, numero) where numero is not null;

-- 2. 🔴 UM CONTRATO VIVO POR PEDIDO. Parcial em `status <> 'cancelado'` de
--    proposito, no molde de `uq_pedidos_oportunidade_viva` (0054:249-253):
--    cancelar libera o pedido para um contrato novo, e o cancelado nao
--    atrapalha. E o unico mecanismo que impede o clique duplo de §5.2 criar
--    dois contratos para a mesma venda -- a guarda da RPC e a PRIMEIRA linha
--    de defesa, esta e a ultima.
--    ⚠️ E COMO ELE E PARCIAL, UM PEDIDO PODE TER DOIS CONTRATOS: um cancelado
--    e um vivo. Quem consome a relacao TEM de filtrar pelo vivo, nunca
--    indexar posicao -- §9.5 e a divida 166.
create unique index if not exists uq_contrato_por_pedido_vivo
  on public.contratos (espaco_id, pedido_id)
  where pedido_id is not null and status <> 'cancelado'::public.status_contrato;

-- 3. ALVO DE FK COMPOSTA -- usado AGORA por `contrato_assinaturas` (§4.5), e
--    sera o alvo de `contrato_aditivos` e `contrato_cobrancas` na FASE 2, e de
--    `faturas.contrato_id` na fase de Faturamento (§8.6).
create unique index if not exists uq_contratos_espaco_id
  on public.contratos (espaco_id, id);

-- 4. A LISTA. O recorte default e por SITUACAO (D3), e a coluna lider e o
--    espaco -- mesma forma de `idx_pedidos_status` (0054:267).
create index if not exists idx_contratos_status on public.contratos (espaco_id, status);

-- 5. O AVISO DE VENCIMENTO (6.4). Sem ele, cada abertura da aba varre a tabela
--    para achar quem vence nos proximos 90 dias.
create index if not exists idx_contratos_data_fim on public.contratos (espaco_id, data_fim);

-- 6, 7, 8. MANUTENCAO DAS FKs de restrict/set null -- mesmo raciocinio de
--    0031:105-111 e 0052:188-192: sem eles, cada delete em
--    clientes/pedidos/setores varre `contratos` inteira. NAO sao para policy.
create index if not exists idx_contratos_cliente on public.contratos (espaco_id, cliente_id);
create index if not exists idx_contratos_pedido  on public.contratos (espaco_id, pedido_id);
create index if not exists idx_contratos_setor   on public.contratos (espaco_id, setor_id);
```

**São OITO índices em `contratos`.** ⚠️ **Não há índice para
`aviso_encerramento_em`**, e é deliberado: quem lê essa coluna é a **ficha** (uma
linha por vez) e o selo da lista, que já veio na varredura de `idx_contratos_status`.
Um índice para uma coluna que quase sempre é nula seria custo de escrita sem
leitor.

### 4.5 Bloco D — `contrato_assinaturas` (`6.3`)

```sql
-- UMA LINHA POR PARTE. A PK (espaco_id, contrato_id, parte) e o que impede
-- duas assinaturas da mesma parte -- e o que faz a RPC ser IDEMPOTENTE por
-- construcao (§6.4). SELADA: nenhuma policy de escrita, molde literal de
-- `pedido_comissoes` (0055:866-875) e de `pedido_parcelas` (0054:1049-1062).
create table if not exists public.contrato_assinaturas (
  espaco_id       uuid        not null references public.espacos (id) on delete cascade,
  contrato_id     uuid        not null,
  parte           text        not null check (parte in ('empresa','cliente')),
  -- QUEM assinou, como texto. NAO e FK para auth.users: quem assina pelo
  -- CLIENTE nao tem conta neste sistema, e quem assina pela empresa e um
  -- representante legal, que pode nao ser o usuario que registrou.
  nome_signatario text        not null,
  -- POR QUAL VIA -- o "sem provedor" da D2 vive aqui (§6.4).
  via             text        not null
                    check (via in ('presencial','email','whatsapp','correios','outro')),
  -- QUANDO -- a data do ATO, digitada, e nao `now()`: um contrato assinado na
  -- semana passada e registrado hoje tem duas datas diferentes, e as duas sao
  -- fatos. `registrado_em` guarda a outra.
  assinado_em     timestamptz not null,
  -- O CAMINHO do objeto no bucket `contratos`, nunca uma URL (bucket privado,
  -- mesma doutrina de `transacoes.boleto_url`, services/anexos.ts:26-30).
  -- NULO enquanto o gate do Storage nao abrir -- divida 143.
  arquivo_path    text,
  observacao      text,
  -- QUEM REGISTROU no sistema -- ESTE sim e usuario, e e a trilha de auditoria.
  registrado_por  uuid,
  registrado_em   timestamptz not null default now(),
  primary key (espaco_id, contrato_id, parte),
  constraint contrato_assinaturas_nome_nao_vazio check (length(btrim(nome_signatario)) > 0)
);
```

**FKs, no bloco idempotente** — e elas são **duas**:

```sql
do $$ begin
  -- COMPOSTA para `contratos (espaco_id, id)`, `on delete cascade` -- a
  -- assinatura nao existe fora do contrato, mesma escolha de
  -- `pedido_itens`/`pedido_parcelas` (0054:318-335).
  if not exists (select 1 from pg_constraint where conname = 'fk_assinatura_contrato') then
    alter table public.contrato_assinaturas
      add constraint fk_assinatura_contrato
      foreign key (espaco_id, contrato_id) references public.contratos (espaco_id, id)
      on delete cascade;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'fk_assinatura_registrado_por') then
    alter table public.contrato_assinaturas
      add constraint fk_assinatura_registrado_por
      foreign key (registrado_por) references auth.users (id) on delete set null;
  end if;
end $$;
```

🔴 **A FK composta não é ornamento, e a fase 2 herda a regra.** Sem ela,
`contrato_id` seria um `uuid` solto: a tabela aceitaria uma linha apontando para
contrato **inexistente** ou **de outro espaço**, e apagar **um contrato**
deixaria assinaturas órfãs que a ficha nunca mais mostraria e que nenhum
`select` reconciliaria. Hoje só a RPC escreve, o que torna a linha órfã
improvável; **a FK é o que faz disso impossível em vez de improvável**, que é a
diferença que este repo cobra em toda tabela filha desde a `0054:318-335`.
⚠️ **As duas tabelas filhas da fase 2 (`contrato_aditivos`, `contrato_cobrancas`)
nascem com a mesma FK composta** — está escrito na spec da fase 2, porque foi
exatamente essa omissão que a segunda auditoria pegou.

### 4.6 Bloco E — o gatilho de congelamento, e a GUC `contratos.motor`

```sql
create or replace function public.contrato_congelado()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_congelado constant text :=
    U&'um contrato que saiu do rascunho s\00F3 muda por a\00E7\00E3o do sistema';
  c_troca_cliente constant text :=
    U&'contrato gerado de um pedido n\00E3o troca de cliente';
  -- AS SETE COLUNAS QUE UMA FK `on delete set null` ZERA (§4.4). Se esta lista
  -- divergir das FKs, apagar usuario/setor/pedido volta a falhar com 42501.
  c_vinculos constant text[] := array[
    'pedido_id','setor_id','criado_por','analisado_por','aprovado_por',
    'encerrado_por','aviso_encerramento_por'];
  v_so_apagou_vinculo boolean;
begin
  -- 🔴 PERNA 0 -- E A UNICA QUE CORRE ANTES DA SAIDA DO RASCUNHO, de proposito.
  -- Um contrato NASCIDO DE PEDIDO (`pedido_id` nao nulo) NAO troca de cliente,
  -- nem em rascunho. Contrato AVULSO troca a vontade -- ver §4.9.
  if coalesce(pg_catalog.current_setting('contratos.motor', true), '') <> 'on'
     and old.pedido_id is not null
     and new.cliente_id is distinct from old.cliente_id then
    raise exception '%', c_troca_cliente using errcode = '42501';
  end if;

  if old.status = 'rascunho'::public.status_contrato
     or coalesce(pg_catalog.current_setting('contratos.motor', true), '') = 'on' then
    return new;
  end if;

  -- 🔴 A SEGUNDA PERNA: o `set null` de uma FK E UM UPDATE, e ele chega aqui
  -- SEM a GUC -- ninguem "chamou" nada, foi o Postgres desfazendo um vinculo.
  -- Deixo passar UM caso e so um: a linha e identica em tudo, menos numa ou
  -- mais das sete colunas de vinculo, e cada uma que mudou virou NULA.
  v_so_apagou_vinculo :=
       (pg_catalog.to_jsonb(new) - c_vinculos) = (pg_catalog.to_jsonb(old) - c_vinculos)
   and (new.pedido_id     is null or new.pedido_id     is not distinct from old.pedido_id)
   and (new.setor_id      is null or new.setor_id      is not distinct from old.setor_id)
   and (new.criado_por    is null or new.criado_por    is not distinct from old.criado_por)
   and (new.analisado_por is null or new.analisado_por is not distinct from old.analisado_por)
   and (new.aprovado_por  is null or new.aprovado_por  is not distinct from old.aprovado_por)
   and (new.encerrado_por is null or new.encerrado_por is not distinct from old.encerrado_por)
   and (new.aviso_encerramento_por is null
        or new.aviso_encerramento_por is not distinct from old.aviso_encerramento_por);

  if v_so_apagou_vinculo then
    return new;
  end if;

  raise exception '%', c_congelado using errcode = '42501';
end $$;

drop trigger if exists trg_contrato_congelado on public.contratos;
create trigger trg_contrato_congelado
  before update on public.contratos
  for each row execute function public.contrato_congelado();
```

**As quatro diferenças em relação ao molde de `pedido_aprovado_e_imutavel`
(`0054:365-388`), e cada uma tem motivo:**

1. **A segunda perna do `and not (...)` não existe aqui.** Lá, a exceção é a
   forma **exata** `aprovado → cancelado` (`0054:381-384`), porque só existe
   **uma** transição legítima sobre linha não-rascunho. Aqui há **cinco**
   (analisar, devolver, assinar, avisar, encerrar), e escrever as cinco no
   gatilho seria manter **duas** cópias da máquina de estados — a das RPCs e a
   do gatilho — que divergem no primeiro dia. **A GUC sozinha é a perna**, e
   quem define o que é legítimo são as guardas de cada RPC.
   ⚠️ **O preço, dito por extenso:** um bug futuro dentro de uma RPC desta fase
   que mexesse **noutro** contrato passaria batido — exatamente a fraqueza que
   `0054:355-362` nomeia. Aceito, e o motivo é que a alternativa (cinco formas
   no gatilho) tem probabilidade **maior** de erro, não menor. Dívida 161.
   ⚠️ **E a fase 2 acrescenta MAIS DUAS escritas sob a mesma GUC** (o aditivo
   aplicando valor/prazo e o encerramento cancelando cobranças): o gatilho **não
   muda**, e é justamente por ser genérico que ele não muda.
2. **`current_setting(..., true)` com `coalesce`** e `<> 'on'`, não `= 'on'`
   invertido: a GUC ausente devolve `null`, e `null <> 'on'` é `null`, que num
   `if` **não** dispara. O `coalesce` para string vazia é o que torna o
   fail-closed real. Cópia literal de `0054:381`.
3. **`set_config('contratos.motor', 'on', true)`** — o `true` final é o que a
   torna **local à transação** (`0054:355-359`). Uma GUC de sessão ficaria
   ligada depois do `commit`, e o pooler em **session mode** (`CLAUDE.md`)
   reaproveita conexão: a próxima requisição de **outro usuário** herdaria o
   motor ligado. **Isto não é hipótese — é o modo de operação do pooler deste
   projeto.**
4. 🔴 **A exceção do `set null`, que a versão anterior deste gatilho NÃO tinha —
   e essa ausência era a armadilha do Bloco B2 da `0032` voltando por outra
   porta.** Lá (`0032:451-463`), um `not null` numa FK para `auth.users` fazia
   `auth.admin.deleteUser` falhar; aqui o `not null` não existe, mas o efeito é
   o mesmo por um caminho diferente: **`on delete set null` É UM UPDATE.** Três
   destinos desta fase são `set null` — `pedidos`, `setores` e as **cinco** para
   `auth.users` (§4.4). Com o gatilho recusando todo `update` em linha
   não-rascunho sem a GUC, **apagar um usuário, um setor ou um pedido passaria a
   devolver `42501`** sempre que existisse um contrato `aprovado`, `vigente`,
   `encerrado` ou `cancelado` apontando para ele — e ninguém liga GUC de motor
   ao deletar um usuário no painel do Supabase, porque **não há função nossa
   nesse caminho**.

   **A saída, e por que é esta.** Descartadas duas: (a) ligar a GUC — não há
   onde, o `delete` vem do GoTrue ou de um `delete` cru em `setores`; (b) trocar
   as FKs para `restrict` — transformaria "apagar um usuário" em erro
   permanente, que é **exatamente** o que a `0032` proibiu. Sobra reconhecer o
   `set null` **pela forma da linha**: se tudo, fora as sete colunas de vínculo,
   é idêntico, e cada uma que mudou virou **nula**, então o que passou por aqui
   foi o Postgres desfazendo um vínculo — não uma edição. O `to_jsonb(new) -
   c_vinculos` é o que torna isso uma comparação de **linha inteira**, e não uma
   lista de `if`s que envelhece com a próxima coluna.

   ⚠️ **O preço, dito por extenso:** uma função `definer` que quisesse burlar o
   congelamento conseguiria **zerar** um dos sete vínculos sem a GUC (nunca
   trocá-lo por outro valor, nunca mexer em valor, status ou data). É uma brecha
   de *apagar rastro de autoria*, não de *mudar compromisso* — e o mesmo
   `delete` de usuário que o gatilho tem de deixar passar já apagaria esse
   rastro de qualquer jeito. **Dívida 161**, que também registra o acoplamento:
   `c_vinculos` tem de listar **exatamente** as colunas com FK `set null`, e uma
   FK nova sem entrada na lista ressuscita o `42501`.

🔴 **E a PERNA 0, que não é congelamento e por isso não está na lista acima:
o cliente de um contrato gerado de pedido não troca.**

**O buraco que ela fecha, e a versão anterior o tinha aberto.** `cliente_id`
está nas **duas** listas de grant (§4.9) e a policy `contratos_update` (§4.8) só
olha `status = 'rascunho'`, alçada e setor — **nenhuma das três pernas olha para
`cliente_id` nem para `pedido_id`**. E `pedido_id` **não é atualizável** (§4.9),
o que aqui joga contra: quem tem `gerir_contratos` gerava o contrato do pedido
do **Cliente A** pelo botão, e num segundo `update` no rascunho trocava
`cliente_id` para o **Cliente B** — **mantendo o `pedido_id` do A**. O resultado
é uma linha que **não viola FK nenhuma** (`fk_contrato_cliente` é composta com
`espaco_id`, e B é do mesmo espaço) e que diz duas coisas incompatíveis: *a
venda é de A, o compromisso é de B*. ⚠️ **O dano é de dinheiro e de rastro:** o
`valor_periodo` herdado é o das parcelas de **A**, a cadeia `pedido → contrato →
fatura` (§8.6) passa a apontar para o cliente errado, e nada no banco reclama —
nem hoje, nem quando Faturamento ler a junta.

**A saída escolhida é a ASSIMETRIA, e as duas descartadas estão nomeadas:**

| Saída | Por que não / por que sim |
|---|---|
| **(a)** Tirar `cliente_id` do `grant update` | Resolve o buraco **e quebra o caminho avulso legítimo**: no contrato digitado do zero, escolher o cliente errado no diálogo e corrigi-lo no rascunho é **operação normal** — é a razão de o campo ser editável. Sem ela, o único conserto seria apagar o rascunho e redigir outro. Descartada: paga o caso comum pelo caso raro |
| **(b)** Uma perna no `WITH CHECK` da policy | **Impossível**: `WITH CHECK` vê **só a linha nova**. "O cliente mudou" é uma comparação `old` × `new`, e policy não tem `old` no `WITH CHECK` |
| **(c)** ✅ **Perna no gatilho, condicionada a `pedido_id is not null`** | É o único lugar que enxerga `old` e `new`. O contrato **avulso** não é tocado (`old.pedido_id is null` → a perna nem avalia); o contrato **do pedido** fica com o cliente que a RPC herdou da linha travada (§5.2) |

⚠️ **É `old.pedido_id`, e não `new.pedido_id`** — senão o `set null` da FK de
`pedidos` (item 4 acima) daria uma janela: apagar o pedido zeraria `pedido_id` e
**liberaria a troca de cliente na mesma instrução**. Lendo `old`, a origem do
contrato é o que decide, e ela não se apaga.

⚠️ **E a perna se cala com a GUC ligada**, como todo o resto deste gatilho:
nenhuma RPC desta fase escreve `cliente_id`, e a fase 2 também não — mas a
doutrina do arquivo é *"a GUC é o que separa o sistema do cliente"*, e abrir uma
exceção incondicional aqui obrigaria uma fase futura a alterar o gatilho para
fazer uma correção legítima.

⚠️ **O custo, dito por extenso:** um rascunho gerado a partir do **pedido
errado** não se conserta trocando o cliente — a saída é **apagar o rascunho**
(a policy permite, ele nunca foi analisado, §4.8) e clicar "Gerar contrato" no
pedido certo. É mais trabalho do que editar um campo, e é o preço de a linha
nunca poder mentir sobre de quem é a venda. Fica registrado na **dívida 161**,
junto com a outra exceção deste mesmo gatilho.

🔴 **E o gatilho continua sendo UM só** (§10.3): a perna nova mora **dentro** de
`contrato_congelado`, não num segundo `trg_`. Um segundo gatilho `before update`
em `contratos` criaria a pergunta "qual roda antes" — que §10.3 diz não existir
aqui, e que só se responde por ordem alfabética de nome.

⚠️ **O gatilho é a SEGUNDA perna, não a primeira.** A primeira é a policy de
`update` (§4.8), que prende `status = 'rascunho'` no `USING`. As duas juntas
significam: cliente só edita rascunho; qualquer outra transição só existe dentro
de função `definer` que ligou a GUC.

### 4.7 Bloco F — as cinco RPCs

Todas: `security definer`, `set search_path = ''`, **um único parâmetro de
identidade** — o `id` do contrato (ou do pedido), **nunca** um `espaco_id`.
A razão está em `0054:449-451` e vale palavra por palavra: **parâmetro de
espaço é a superfície por onde um chamador escolheria onde escrever.**

| RPC | Micro | Assinatura | O que devolve |
|---|---|---|---|
| `criar_contrato_do_pedido` | `6.1` | `(p_pedido uuid)` | `uuid` do contrato — novo **ou** o já existente (noop do clique duplo, §5.2) |
| `analisar_contrato` | `6.2` | `(p_contrato uuid, p_aprovado boolean, p_parecer text)` | `void` |
| `registrar_assinatura_de_contrato` | `6.3` | `(p_contrato uuid, p_parte text, p_nome text, p_via text, p_assinado_em timestamptz, p_arquivo text, p_observacao text)` | `text` — o status resultante do contrato (`'aprovado'` ou `'vigente'`), para a tela não precisar de um segundo `select` |
| `programar_encerramento` | `6.7` | `(p_contrato uuid, p_motivo text, p_data date, p_obrigacoes text)` | `void` — e `p_data` **nula** DESFAZ o aviso (§8.3) |
| `encerrar_contrato` | `6.7` | `(p_contrato uuid, p_motivo text, p_data date, p_obrigacoes text)` | `void` |

🔴 **`encerrar_contrato` devolve `void` NESTA FASE, e isso é consequência direta
do corte.** Na spec única ela devolvia `integer` — *quantas cobranças futuras
foram canceladas* —, e desse retorno saíam três dos cinco achados da terceira
auditoria (a prévia que não podia chamar a própria RPC, o que fazer com
cobranças vencidas de contrato natimorto, o cancelamento em cima de competência
já faturada). **Sem `contrato_cobrancas`, não há o que contar.** ⚠️ **A fase 2
muda a assinatura para `integer`** — está registrado lá como a **primeira** coisa
que ela faz, para ninguém supor que a mudança é gratuita: trocar o tipo de
retorno de uma função exige `drop function` + `create`, e `drop` de função
citada em grant precisa reconceder.

**As guardas comuns, na ordem exata** (molde literal de `0055:400-464`) — as
cinco RPCs abrem **iguais**:

```
GUARDA 1 -- sessao ausente (`auth.uid()` nulo) -> 28000. Fail-closed.
GUARDA 2 -- a linha, com `for update`. Nao existe -> P0002.
           DAQUI EM DIANTE, TODO espaco_id VEM DESTA LINHA.
GUARDA 3 -- vinculo ATIVO no espaco da linha -> 42501.
GUARDA 4 -- ALCADA E SETOR, numa chamada so:
           if not public.posso_gerir_contrato(v_espaco, v_setor) then 42501.
GUARDA 5 -- O ESTADO EXIGIDO POR ESTA RPC (a unica que difere entre elas).
```

**E a guarda 5 das cinco, em um lugar só** — porque "o estado exigido por esta
RPC" **não é uma especificação** enquanto não estiver escrito:

| RPC | Guarda 5 | Onde o porquê está |
|---|---|---|
| `criar_contrato_do_pedido` | `v_pedido.status <> 'aprovado'` → `42501` | §5.2 |
| `analisar_contrato` | `status <> 'em_analise'` → `42501` | §6.2 |
| `registrar_assinatura_de_contrato` | `status not in ('aprovado','vigente')` → `42501` | §6.4 |
| `programar_encerramento` | `not v_ja_vigorou` → `42501` (só um contrato **em curso** recebe aviso) | §8.3 |
| `encerrar_contrato` | `status in ('encerrado','cancelado')` → `42501` | §8.2 |

#### 4.7.0 🔴 A DOUTRINA DO NULO — escrita uma vez, para as fases futuras herdarem

**A regra, em uma linha: guarda escrita como comparação NÃO barra nulo, e um
`if` trata o `NULL` que ela devolve como falso — a guarda não roda.**

Em Postgres, `null > current_date`, `null not in ('a','b')` e
`null <> 'x'` **não** avaliam para `true` nem para `false`: avaliam para
**`NULL`**. E `if NULL then ... end if;` **não entra no ramo**. O efeito prático
é o pior possível: a guarda existe, está escrita, passa em revisão de código — e
**o parâmetro nulo escorrega por baixo dela** até o efeito.

⚠️ **Isto não é teoria: foi o molde de TRÊS achados desta spec numa auditoria
só** — `analisar_contrato` sem barrar `p_aprovado` nulo (§6.2), e as guardas 6 e
7 de `encerrar_contrato` (§8.2), ambas escritas como comparação. Nos três, a
redação anterior parecia completa.

**As três regras que saem daqui, e valem para toda RPC desta fase e das
seguintes:**

1. **Todo parâmetro que uma guarda compara ganha uma perna `is null`
   EXPLÍCITA** — `if p_x is null or p_x <op> ... then`. A perna de nulo vem
   **primeiro**, para o leitor ver que ela existe;
2. **A perna de nulo devolve o MESMO código de erro da guarda que ela
   completa** (`22023` para argumento inválido), e **nunca** deixa o nulo cair
   num `23514` da constraint ou num `23502` do `not null`. ⚠️ **O motivo é a
   mensagem:** a camada de serviço traduz `22023` para a frase do domínio (*"a
   análise precisa de parecer"*); um `23514` chega ao usuário como
   *"contratos_aviso_coerente"*. **Constraint é rede, não porta** — quando a
   constraint fala primeiro, a guarda falhou;
3. **Para texto, a perna é `coalesce(btrim(p_x), '') = ''`, não `is null`** —
   ela cobre o nulo **e** a string de dois espaços, que é como a tela devolve um
   campo apagado (§6.2). Para `boolean` e `date`, `is null` basta, porque não há
   "vazio" no tipo.

🔴 **A exceção, e ela é UMA:** `programar_encerramento` (§8.3), onde `p_data`
nula **é um modo declarado** — desfazer o aviso. Lá o nulo é testado
**primeiro e de propósito** (`if p_data is null then`), e a sobrecarga está
nomeada como **dívida 168**. A diferença entre a exceção e o defeito é escrita:
**nulo que o desenho previu é um `if` no topo; nulo que ninguém previu é um
ramo que executa sem que ninguém tenha decidido nada.**

⚠️ **E a prova mora no teste, não na revisão:** cada perna de nulo acrescentada
tem uma negativa própria em §10.2 (casos 6, **7** e 8), com a âncora positiva ao
lado. ⚠️ **O caso 7 entrou nesta lista depois**, e a ausência dele era a própria
doutrina descumprida: `registrar_assinatura_de_contrato` não tinha guarda de
argumento nenhuma (§6.4, guardas 6–9) **nem** negativa no teste.
Sem a negativa, remover a perna num refactor deixa a suíte **verde**.

#### 4.7.1 A função auxiliar `posso_gerir_contrato` — e por que ela existe aqui e não nas policies

```sql
create or replace function public.posso_gerir_contrato(p_espaco uuid, p_setor uuid)
returns boolean
language sql
stable
security invoker          -- INVOKER: ela so agrega funcoes que o chamador ja
set search_path = ''      -- pode chamar; `definer` aqui seria privilegio sem
as $$                     -- necessidade nenhuma.
  select
    -- PERNA 1 -- alcada. A perna do dono e redundante (`espacos_onde_posso` ja
    -- curto-circuita para dono, 0032:108-109) e fica como blindagem, no molde
    -- de 0055:443-448.
    ( p_espaco in (select public.espacos_meus_como_dono())
      or p_espaco in (select public.espacos_onde_posso('gerir_contratos'::public.permissao_cargo)) )
    and
    -- PERNA 2 -- alcance de setor. `null is not distinct from null` e
    -- verdadeiro: quem tambem nao tem setor passa; quem tem setor X nao
    -- decide sobre contrato sem setor. Borda identica a 0055:457-458.
    ( p_espaco in (select public.espacos_escopo_tudo())
      or p_setor is not distinct from (select public.meu_setor_no(p_espaco)) );
$$;

revoke all    on function public.posso_gerir_contrato(uuid, uuid) from public, anon;
grant execute on function public.posso_gerir_contrato(uuid, uuid) to authenticated;
```

🔴 **Por que extrair, se a doutrina deste repo é copiar o predicado.** A
doutrina (`0055:11-14`: *"predicado COPIADO em vez de predicado alterado"*) é
sobre **não tocar em código que já está em produção** — e não sobre proibir uma
função nova. Esta fase teria **cinco** cópias do mesmo predicado dentro das RPCs
(e a fase 2 acrescentaria mais duas, sobre o mesmo eixo); com a extração, tem
**uma**. O comentário de `0055:454-456` já dizia *"SE UM MUDAR, OS QUATRO
MUDAM"* com quatro cópias; com nove, aquela frase deixa de ser um aviso e passa a
ser uma profecia.

⚠️ **E é a peça que a fase 2 REUSA sem republicar** — as duas RPCs dela chamam
esta função como está. Foi por isso que ela nasceu com nome genérico
(`posso_gerir_contrato`, e não `posso_analisar_contrato`).

🔴 **E por que as POLICIES continuam copiando, o que parece incoerente e não é.**
As policies deste repo usam `espaco_id in (select public.espacos_meus())` — a
forma **set-returning dentro de `in (select ...)`**, que o planejador avalia
**uma vez** por consulta (InitPlan) e não uma vez por linha. Uma função booleana
que recebe `(espaco_id, setor_id)` **da linha** é, por definição, avaliada **por
linha** — e cada avaliação dispara as quatro subconsultas de dentro dela. Numa
lista de 300 contratos, é a diferença entre quatro varreduras e mil e duzentas.
**A extração é certa onde a chamada é única (as RPCs) e errada onde ela é por
linha (as policies).** Dívida 151 registra a assimetria para quem for
"simplificar" depois.

#### 4.7.2 Privilégio das SETE funções

```sql
-- A DE GATILHO: ninguem executa como RPC. Gatilho nao precisa de grant, e
-- conceder EXECUTE numa funcao de gatilho `security definer` e abrir uma porta
-- que ninguem pediu.
revoke all on function public.contrato_congelado() from public, anon, authenticated;

-- AS CINCO QUE O CLIENTE CHAMA, MAIS A AUXILIAR: fecha tudo, abre so para
-- `authenticated`. A ORDEM IMPORTA -- `revoke` ANTES do `grant`. Molde literal
-- de 0055:1036-1039 e licao que a 0046 teve de existir para consertar
-- (0047:52-56).
-- ATENCAO: A ASSINATURA VAI COMPLETA em cada linha -- sem ela o comando falha
-- se houver sobrecarga, e falha silenciosa e o que este bloco evita.
revoke all on function public.criar_contrato_do_pedido(uuid)                    from public, anon, authenticated;
revoke all on function public.analisar_contrato(uuid, boolean, text)            from public, anon, authenticated;
revoke all on function public.registrar_assinatura_de_contrato(uuid, text, text, text, timestamptz, text, text) from public, anon, authenticated;
revoke all on function public.programar_encerramento(uuid, text, date, text)    from public, anon, authenticated;
revoke all on function public.encerrar_contrato(uuid, text, date, text)         from public, anon, authenticated;
grant execute on function public.criar_contrato_do_pedido(uuid)                 to authenticated;
grant execute on function public.analisar_contrato(uuid, boolean, text)         to authenticated;
grant execute on function public.registrar_assinatura_de_contrato(uuid, text, text, text, timestamptz, text, text) to authenticated;
grant execute on function public.programar_encerramento(uuid, text, date, text) to authenticated;
grant execute on function public.encerrar_contrato(uuid, text, date, text)      to authenticated;
```

🔴 **Sem estas linhas a migration ABORTA**, e não por hipótese: no Postgres
**toda função nasce com `EXECUTE` para `PUBLIC`** e não há `alter default
privileges` neste repo que desligue isso. A asserção 6 do Bloco I encontra o que
ela proíbe e derruba a transação — **foi exatamente o que aconteceu com a `0055`
em 04/09** (`0055:1017-1027`).

⚠️ **`programar_encerramento` e `encerrar_contrato` têm a MESMA lista de tipos
`(uuid, text, date, text)`, e isso não é sobrecarga** — são nomes diferentes.
Mas é a razão de as duas linhas acima serem lidas com atenção: trocar o nome numa
delas e não na outra deixa uma função **com `EXECUTE` para `PUBLIC`** e a outra
sem grant nenhum, e só a asserção 6 pega.

### 4.8 Bloco G — RLS

```sql
alter table public.contratos            enable row level security;
alter table public.contrato_assinaturas enable row level security;
```

**1. `contratos` — ler todo mundo do espaço; escrever, só rascunho e só com
alçada.**

```sql
-- LER: por espaco, como `pedidos_select` (0054:905-908), `projetos_select`
-- (0051:104-106) e `clientes_select` (0052:218-221). O contrato NAO tem dado
-- pessoal na linha (o documento do cliente mora em `cliente_documentos`, com
-- RLS propria desde a 0055) -- entao a regra dura "RLS e por LINHA, nao por
-- coluna" nao obriga a recortar aqui.
-- CONSEQUENCIA ASSUMIDA POR ESCRITO, no molde de 0051:94-100: um funcionario
-- de escopo `setor` VE TODOS OS CONTRATOS DA EMPRESA, com valores. Divida 157.
create policy contratos_select on public.contratos
  for select to authenticated
  using (espaco_id in (select public.espacos_meus()));

-- INSERIR (D1, caminho AVULSO). TRES pernas, e nenhuma e decorativa:
create policy contratos_insert on public.contratos
  for insert to authenticated
  with check (
    -- (a) alcada
    ( espaco_id in (select public.espacos_meus_como_dono())
      or espaco_id in (select public.espacos_onde_posso('gerir_contratos'::public.permissao_cargo)) )
    -- (b) 🔴 A TRAVA DE SETOR NO `WITH CHECK`. Sem ela, quem tem escopo
    --     `proprios` empurra contrato para dentro de QUALQUER setor pela porta
    --     do cadastro -- e o texto de 0054:126-129 diz exatamente isso sobre
    --     `pedidos.setor_id`: "A COLUNA SO E SEGURA COM A TRAVA DO WITH CHECK".
    and ( espaco_id in (select public.espacos_escopo_tudo())
          or setor_id is not distinct from (select public.meu_setor_no(espaco_id)) )
    -- (c) nasce RASCUNHO, sempre. Sem esta perna, o caminho avulso criaria
    --     contrato ja 'vigente', pulando analise, aprovacao e assinatura --
    --     as tres etapas que a D2 mandou construir.
    and status = 'rascunho'::public.status_contrato
  );

-- ATUALIZAR: o `USING` ve a linha VELHA e o `WITH CHECK` ve a NOVA. E dessa
-- assimetria que sai a maquina de estados do lado do cliente:
--   USING  status = 'rascunho'                 -> so rascunho e editavel;
--   CHECK  status in ('rascunho','em_analise') -> a UNICA transicao que o
--          cliente faz e "enviar para analise" (§6.1).
-- De 'em_analise' em diante o cliente nao alcanca a linha por nenhuma via --
-- o `USING` a RECORTA antes de o gatilho precisar falar. E RECORTAR NAO E
-- RECUSAR: o comando volta com ZERO LINHAS AFETADAS e SUCESSO, nunca 42501.
-- Quem levanta e o WITH CHECK. Ver §10.2, caso 3, e o CLAUDE.md.
create policy contratos_update on public.contratos
  for update to authenticated
  using (
    status = 'rascunho'::public.status_contrato
    and ( espaco_id in (select public.espacos_meus_como_dono())
          or espaco_id in (select public.espacos_onde_posso('gerir_contratos'::public.permissao_cargo)) )
    and ( espaco_id in (select public.espacos_escopo_tudo())
          or setor_id is not distinct from (select public.meu_setor_no(espaco_id)) )
  )
  with check (
    status in ('rascunho'::public.status_contrato, 'em_analise'::public.status_contrato)
    and ( espaco_id in (select public.espacos_meus_como_dono())
          or espaco_id in (select public.espacos_onde_posso('gerir_contratos'::public.permissao_cargo)) )
    and ( espaco_id in (select public.espacos_escopo_tudo())
          or setor_id is not distinct from (select public.meu_setor_no(espaco_id)) )
  );

-- APAGAR: so rascunho NUNCA ANALISADO, so com alcada, so no setor. Contrato
-- que passou da analise NAO SE APAGA -- ele se cancela (status), e isso e a D3
-- aplicada antes do encerramento: o historico comeca quando o compromisso
-- comeca.
create policy contratos_delete on public.contratos
  for delete to authenticated
  using (
    status = 'rascunho'::public.status_contrato
    -- 🔴 A PERNA QUE FALTAVA: rascunho DEVOLVIDO nao se apaga. Ver abaixo.
    and analisado_em is null
    and ( espaco_id in (select public.espacos_meus_como_dono())
          or espaco_id in (select public.espacos_onde_posso('gerir_contratos'::public.permissao_cargo)) )
    and ( espaco_id in (select public.espacos_escopo_tudo())
          or setor_id is not distinct from (select public.meu_setor_no(espaco_id)) )
  );
```

🔴 **Por que `analisado_em is null`, e por que a versão anterior — só
`status = 'rascunho'` — apagava o parecer da reprovação.** O ramo devolvido de
`analisar_contrato` (§6.2) grava **`status = 'rascunho'`** junto com `parecer`,
`analisado_por` e `analisado_em`. Sem esta perna, o autor que recebeu *"reprovado:
a cláusula de multa está acima da alçada"* **apagava a linha** e criava outra
igual, limpa — e a reprovação, que é o único registro de que alguém disse não,
sumia sem deixar rastro em lugar nenhum (a trilha mora **na própria linha**,
§4.3; não há tabela de histórico). É a D3 furada uma etapa antes do
encerramento: *o histórico começa quando alguém se pronuncia*, não quando o
contrato vigora.

**É `analisado_em`, e não `parecer is null`:** o parecer é texto e poderia vir
vazio de uma RPC futura; `analisado_em` é carimbado pela função em **todo**
desfecho da análise, positivo ou negativo. Um rascunho que nunca foi analisado
tem os três nulos e continua apagável — que é o caso comum, e o caso 3 de §10.2
o prova como âncora positiva.

⚠️ **O custo:** um rascunho devolvido **nunca mais some da lista** por vontade do
autor — o caminho para se livrar dele é `encerrar_contrato`, que o deixa
`'cancelado'` com motivo e data (§8.2) e o manda para o recorte "Encerrados".
Isso é mais ritual do que apagar, e é de propósito: *o que foi analisado vira
histórico*. A tela troca o botão **"Apagar"** por **"Cancelar contrato"** quando
`analisado_em` não é nulo — nunca um botão que devolve zero linhas afetadas.
⚠️ **E a troca é literalmente de LUGAR, não só de rótulo:** o "Apagar" mora na
**seção 1** da ficha e o "Cancelar contrato" na **seção 4**, e quem decide qual
dos dois existe é **uma** função — `desfechoDoContrato` (§9.3, §10.1). Escrever
a regra da policy uma segunda vez no JSX da seção 1 é o que faz a tela e o banco
divergirem. **Dívida 164.**

**2. `contrato_assinaturas` — ler todo mundo, escrever ninguém.**

```sql
-- UMA policy, e ela e de SELECT. NENHUMA de escrita, de proposito: so a RPC
-- escreve. E o molde LITERAL de `pedido_parcelas` (0054:1049-1062) e de
-- `pedido_comissoes`/`pedido_projetos` (0055:866-880), e A CONTAGEM E A
-- PROTECAO REAL -- e ela que a assercao 3 do Bloco I verifica.
create policy contrato_assinaturas_select on public.contrato_assinaturas
  for select to authenticated
  using (espaco_id in (select public.espacos_meus()));
```

⚠️ **Uma assinatura editável à mão seria a porta lateral para dizer que alguém
assinou o que não assinou** — é o mesmo raciocínio que selou `pedido_comissoes`
(*"uma comissão editável a mão é a porta lateral para mudar quanto a empresa
deve"*, `0055`), e num registro de assinatura **sem provedor** ele é ainda mais
forte: a integridade do registro é **tudo** o que temos (§6.3).

**São CINCO policies ao todo:** quatro em `contratos`, uma em
`contrato_assinaturas`.

### 4.9 Bloco H — grants, e é aqui que a dívida 130 é cobrada pela primeira vez

```sql
-- ===================================================================
-- 🔴 REGIME NOVO (desde a 0055 Bloco 0, 0055:98-99): TABELA NOVA NASCE SO COM
-- `select`. Sem as declaracoes abaixo, a tela salva e o usuario leva 42501 --
-- e a MIGRATION APLICA SEM ERRO NENHUM. E a divida 130, cobrada pela primeira
-- vez nesta fase.
-- E vale a ordem de sempre: GRANT FINO DEPOIS DO MARTELO. Um
-- `grant ... on all tables in schema public` futuro desfaz o recorte de coluna
-- abaixo SEM ERRO (CLAUDE.md; divida 131 e, agora, 148).
-- ===================================================================

-- LEITURA das duas.
grant select on public.contratos            to authenticated;
grant select on public.contrato_assinaturas to authenticated;

-- 🔴 A ESCRITA DE `contratos` E POR COLUNA, e a lista e a coisa mais facil de
-- errar desta migration -- o erro e silencioso NOS DOIS SENTIDOS, exatamente
-- como as listas de `clientes` da 0055 (0055:789-800).
-- O caminho e o da 0021:215-218: derrubar o amplo e reconceder a LISTA.
revoke insert, update, delete on table public.contratos from authenticated;
revoke all                    on table public.contratos from anon;

-- INSERT -- QUINZE colunas. `espaco_id` ENTRA (criar exige dizer em qual
-- empresa, e a policy valida qual). `pedido_id` NAO ENTRA -- ver o bloco
-- vermelho logo abaixo: o vinculo nasce na RPC ou nao nasce, NOS DOIS VERBOS.
grant insert (espaco_id, cliente_id, setor_id, titulo, objeto,
              status, valor_periodo, periodicidade, dia_vencimento,
              data_inicio, data_fim, renovacao_automatica, aviso_dias,
              sla_horas, indice_reajuste)
  on table public.contratos to authenticated;

-- UPDATE -- QUATORZE. `espaco_id` SAI (mover contrato de empresa nao e
-- operacao que exista -- mesma assimetria de 0055:842-846 para `clientes`) e
-- `pedido_id` SAI pela mesma razao do insert.
grant update (cliente_id, setor_id, titulo, objeto, status, valor_periodo,
              periodicidade, dia_vencimento, data_inicio, data_fim,
              renovacao_automatica, aviso_dias, sla_horas, indice_reajuste)
  on table public.contratos to authenticated;

-- DELETE de tabela inteira (nao existe delete de coluna); quem recorta e a
-- policy, que so deixa apagar rascunho nunca analisado.
grant delete on table public.contratos to authenticated;

-- CINTO E SUSPENSORIO na SELADA. O Bloco 0 da 0055 ja a faz nascer sem
-- escrita, entao estes revokes sao NO-OP hoje -- e e por isso que ficam: se
-- alguem reaplicar a 0016 ou o bloco de grants do schema.sql, sao eles a
-- diferenca entre a tabela selada e uma repeticao do defeito de
-- `pedido_parcelas`. A assercao 8 do Bloco I prova o resultado nos dois casos.
revoke insert, update, delete on public.contrato_assinaturas from authenticated;
revoke all on public.contrato_assinaturas from anon;
```

🔴 **As DEZENOVE colunas que ficam de fora das duas listas, nomeadas uma a uma**
— porque incluir qualquer uma delas por engano transforma a trilha de auditoria
numa ficção que ninguém consegue distinguir de um registro verdadeiro:

`id` e `criado_em` (têm `default`) · `criado_por` (o `default auth.uid()` é
quem preenche; nomeá-la no insert seria forjar autoria) · **`pedido_id`** (o
vínculo com a venda; ver o bloco abaixo) · `numero` (carimbado na aprovação) ·
`parecer`, `analisado_por`, `analisado_em` (a RPC de análise) ·
`aprovado_por`, `aprovado_em` (idem) · `vigente_desde` (a RPC de assinatura) ·
`encerrado_por`, `encerrado_em`, `motivo_encerramento`,
`obrigacoes_sobreviventes` (a RPC de encerramento) · `aviso_encerramento_em`,
`aviso_encerramento_motivo`, `aviso_encerramento_obrigacoes`,
`aviso_encerramento_por` (a RPC de aviso, §8.3).

🔴 **`pedido_id` FORA DO INSERT — e a redação anterior, que o incluía, era um
buraco de autorização, não um detalhe de estilo.** Com ele na lista, quem tem
`gerir_contratos` criava, **por chamada direta ao PostgREST**, um contrato
avulso já vinculado a **um pedido qualquer**: cancelado, de outro setor, de
outro cliente, ou de um pedido que já tinha contrato — porque a policy
`contratos_insert` (§4.8) valida espaço, setor e `status = 'rascunho'`, e
**nada** naquelas três pernas olha para `pedido_id`. Todas as guardas de
`criar_contrato_do_pedido` (§5.2) — pedido `aprovado`, setor herdado **do
pedido**, valor somado das parcelas, noop do clique duplo — ficavam
**contornáveis por quem não usasse o botão**. E a própria migration já se
contradizia: o `grant update` **excluía** `pedido_id` dizendo *"o vínculo nasce
na RPC ou não nasce"*, o que só é verdade se ele estiver fora **dos dois**
verbos.

⚠️ **O que sobra de defesa depois do conserto, e por que basta:** a única porta
para `pedido_id` passa a ser `criar_contrato_do_pedido`, que é `security
definer` e lê o pedido da **linha travada**; o índice
`uq_contrato_por_pedido_vivo` (§4.4) continua sendo a última linha; e o caminho
avulso perde **exatamente nada** — ele nunca soube herdar valor, setor nem
título (§5.3). Um contrato avulso que "deveria" apontar para um pedido é um
contrato que deveria ter nascido pelo botão.

🔴 **`cliente_id` FICA nas duas listas — e quem o protege NÃO é o grant, é a
perna 0 do gatilho (§4.6).** Tirá-lo do `grant update` seria a defesa óbvia e
está descartada por escrito: no **caminho avulso**, corrigir o cliente de um
rascunho é operação **normal** — o contrato foi digitado do zero e o campo
existe para isso. O que **não** é normal é um contrato **nascido de pedido**
trocar de cliente mantendo o `pedido_id`, e essa é a única forma que o gatilho
recusa. **A assimetria é a regra:** contrato com `pedido_id` **não** troca de
cliente; contrato avulso troca. ⚠️ **A prova está no caso 3 de §10.2, com as
duas pernas** — sem a âncora positiva (o avulso trocando), uma defesa larga
demais passaria verde e quebraria o caminho B inteiro.

⚠️ **`status` ENTRA nas duas listas, e isso é deliberado** — é a única forma de
o cliente executar "enviar para análise" sem uma sexta RPC. Quem o contém é a
**policy**, não o grant: `WITH CHECK` só admite `rascunho` e `em_analise`, e o
`USING` do update só admite sair de `rascunho`. **Tirar `status` da lista
quebraria o envio para análise; deixar a policy frouxa deixaria o cliente
escrever `'vigente'` direto.** As duas coisas juntas são a defesa, e o caso 3 de
§10.2 prova as duas.

⚠️ **E `valor_periodo`, `periodicidade`, `dia_vencimento` e `indice_reajuste`
ficam nas DUAS listas mesmo sem consumidor nesta fase.** Elas são o **combinado
comercial** e quem digita é a pessoa, no rascunho; a fase 2 apenas **lê**. Deixá-las
de fora agora obrigaria a fase 2 a mexer no grant de coluna de uma tabela em
produção — que é exatamente o tipo de operação que a `0021:212` manda evitar.

### 4.10 Bloco I — auto-verificação no fim da `0057`

Molde de `0055:955-1127`. Aplicar migration **não é prova** de que ela fez
efeito — a `0018` respondeu `COMMIT ok` e não mudou nada (`CLAUDE.md`).

1. as **duas** tabelas novas existem e têm `relrowsecurity` ligado;
2. `contratos` tem **exatamente 4** policies (select, insert, update, delete);
3. `contrato_assinaturas` tem **exatamente 1** policy, e ela é de `select` — a
   contagem que a `0054:1370-1375` e a `0055:975-989` usam, e que **é a proteção
   real**;
4. o enum `status_contrato` tem **seis** valores, e `'encerrado'` está entre
   eles (**âncora positiva** na mesma verificação — sem ela, um enum que
   perdesse valores por um `create type` divergente passaria);
5. o enum `permissao_cargo` tem **onze** valores **e** `'gerir_contratos'` está
   entre eles. ⚠️ **É a asserção que prova que a `0056` rodou antes** — se
   alguém aplicar a `0057` sozinha, ela morre aqui, com a mensagem certa, em vez
   de morrer com `55P04` no meio;
6. as **SETE** funções novas existem, e os dois grupos têm regras **opostas**:
   as **seis** que se chamam — as **cinco** RPCs **mais** `posso_gerir_contrato`
   — têm `EXECUTE` para `authenticated` e **não** para `PUBLIC`/`anon`; a de
   **gatilho** (`contrato_congelado`) **não tem EXECUTE para ninguém**.

   🔴 **A conta é `5 + 1 + 1`, e ela tem de ser refeita a cada corte.** Na spec
   única eram **oito** (`6 + 1 + 1`), e uma redação anterior dizia **sete** — o
   que faria a migration **abortar a si mesma**, porque um `count(*) = 7` sobre
   `pg_proc` encontraria oito. Não é hipótese: é **exatamente** o que a `0055`
   fez em produção em 04/09, uma asserção de contagem exata matando a própria
   migration que ela deveria proteger (`0055:1017-1027`). A asserção fica
   **exata** (contagem, não `>=`), porque é ela que pega função esquecida; o que
   muda é o número estar certo. ⚠️ **A fase 2 sobe este número para nove** — e a
   asserção dela é uma linha nova, não uma edição desta;
7. o gatilho `trg_contrato_congelado` existe em `contratos`, `before update`;
8. **os privilégios**, com as duas pernas, por `has_table_privilege` e
   `has_column_privilege`:
   - **âncora positiva** — `authenticated` **tem** `select` nas duas tabelas,
     **tem** `insert` em `contratos.titulo` e **tem** `update` em
     `contratos.valor_periodo`. Sem esta perna, um `revoke` largo demais
     passaria verde e quebraria a aba inteira (é o mesmo par que `0055:1050-1056`
     teve de acrescentar);
   - **perna negativa** — `authenticated` **não** tem `insert` nem `update` em
     `contratos.numero`, `contratos.aprovado_por`,
     `contratos.motivo_encerramento`, **`contratos.pedido_id`** (esta é a que
     fecha o buraco de §4.9: sem ela, `pedido_id` volta ao `grant insert` no
     primeiro refactor e nada grita) e **`contratos.aviso_encerramento_em`**;
     **não** tem `insert`/`update`/`delete` em `contrato_assinaturas`; e `anon`
     **não** tem `select` em nenhuma das duas;
9. **o default privileges continua como a `0055` deixou**, lido em
   `pg_default_acl` — e ⚠️ **mirando o papel `postgres`**:

   ```sql
   select count(*) from pg_default_acl d
     cross join unnest(d.defaclacl) as acl
    where d.defaclnamespace = 'public'::regnamespace
      and d.defaclobjtype   = 'r'
      and d.defaclrole      = 'postgres'::regrole      -- 🔴 ESTA LINHA
      and acl::text like 'authenticated=%';
   ```

   🔴 **Sem o filtro por papel, a asserção passa no PGlite e ABORTA em
   produção.** Em produção existem **dois** default ACL de tabela em `public` —
   o do papel `postgres` (o nosso) e o do `supabase_admin` (da plataforma); no
   PGlite só existe o primeiro. Foi exatamente esse o defeito que derrubou a
   `0055` na primeira tentativa de aplicação, em 04/09, e que o commit `e7deb96`
   consertou (`0055:1094-1101`). **Esta fase copia a versão corrigida, não a
   original** — e este parágrafo existe para ninguém "simplificar" o filtro
   depois;
10. **a asserção que só esta fase tem:** **zero** cargos `protegido` sem
    `gerir_contratos` — molde literal de `0054:1376-1383`. Sem ela, o backfill
    de §4.1 pode não ter rodado e ninguém percebe até o primeiro Admin descobrir
    que não pode criar contrato.

**São DEZ asserções.** Cada divergência aborta a transação com o verbo e a
tabela na mensagem — `raise exception` com `%`, **nunca** texto acentuado.

---

## 5. `6.1` A geração — os DOIS caminhos (D1)

### 5.1 O que o microprocesso pede

O mapa chama de *"geração"* (`docs/MAPA-DE-PROCESSOS.md:62`). O que esta fase
entrega: um contrato em **rascunho**, com cliente, objeto, valor, periodicidade
e vigência — nascido de um pedido aprovado **ou** do zero.

### 5.2 Caminho A — do pedido aprovado (`criar_contrato_do_pedido`)

**A ação:** no pedido **aprovado**, ao lado de "Abrir projeto"
(`PedidosDoEspaco.tsx`, a linha de ações da fase anterior): **"Gerar
contrato"**, com `ConfirmDialog`.

**O que ele herda, e de onde** — cada linha com a razão:

| Coluna do contrato | Valor | Por quê |
|---|---|---|
| `cliente_id` | `pedidos.cliente_id` | O contrato é com quem comprou |
| `setor_id` | `pedidos.setor_id` | 🔴 **Do PEDIDO, nunca de quem clicou.** É a D5 da fase 1 aplicada aqui: clicar em "Gerar contrato" não pode **mover** o compromisso de setor. Mesmo raciocínio de `0054:116-121` |
| `titulo` | `'Contrato do pedido #' \|\| numero \|\| ' - ' \|\| nome do cliente` | Molde literal do nome do projeto (`0055:495`), inclusive o `coalesce` para número nulo e para cliente sem nome |
| `objeto` | 🔴 **as descrições dos `pedido_itens` do pedido, uma por linha, na `ordem`** — `string_agg(i.descricao, chr(10) order by i.ordem)`, e **`null` quando o pedido não tem item** | ⚠️ **A linha que faltava, e a omissão contradizia §5.1.** A §5.1 promete um contrato *"com cliente, **objeto**, valor, periodicidade e vigência"*, e esta tabela — que é a especificação do caminho A — **não dizia o que fazer com a coluna**: cada implementador decidiria sozinho entre deixá-la nula, copiar o `titulo` ou inventar um texto. **`objeto` e `pedido_itens.descricao` são a MESMA coisa por decisão** (§4.3, dívida 156: os dois são texto livre porque não há catálogo de produtos, dívida 123), então herdar é copiar, não traduzir. ⚠️ **É `chr(10)`, não `'\n'`** — a regra de acentos/escapes da `0018` vale para todo literal desta migration. ⚠️ **E o nulo é estado legítimo:** a coluna é `nullable` (§4.3), pedido sem item existe, e quem edita o rascunho preenche. **Nada de `coalesce(..., titulo)`**: repetir o título dentro do objeto é dado falso com cara de dado |
| `valor_periodo` | **a soma de `pedido_parcelas.valor`** | Mesma fonte da base da comissão (`0055`) e da receita do projeto (`0055:477-482`): é o dinheiro **que de fato foi lançado**, já com o desconto aplicado pela guarda 7 de `aprovar_pedido` (`0054:597-602`). **Não** recalculo nada — seria a quarta implementação da mesma regra (dívida 103) |
| `periodicidade` | **`'unica'`** | O pedido tem `condicao_dias` (parcelamento), **não** periodicidade. Parcelar não é recorrer: "30/60" são duas cobranças de **uma** venda; "mensal" são doze vendas. §5.3 e a fase 2 dependem disso |
| `dia_vencimento` | o **dia** do vencimento da **primeira** parcela, **limitado a 28** | E quando a parcela vence dia 31, o contrato grava 28. ⚠️ Isso é uma **divergência silenciosa** entre o pedido e o contrato, e vai escrita na dívida 147 e na tela |
| `data_inicio` | `current_date` | O aceite é hoje. Mesma doutrina da data-base das parcelas (`0054:613-618`) |
| `data_fim` | `null` | Prazo não está no pedido. Quem preenche é quem edita o rascunho |
| `pedido_id` | o do pedido | O elo da cadeia `pedido → contrato → fatura` (§8.6) |
| `status` | `'rascunho'` | 🔴 **A RPC NÃO aprova.** Ela gera o rascunho e para — `6.2` é um microprocesso **separado**, e pular a análise porque a venda foi aprovada seria confundir aprovar **preço** com aprovar **cláusula** |

**As guardas** são as cinco comuns (§4.7) com duas particularidades:

- **Guarda 2** lê `pedidos`, não `contratos` — e o `for update` na linha do
  pedido é o que **serializa dois cliques** (idêntico a `0055:407-413`);
- **Guarda 5 (status)**: `if v_pedido.status <> 'aprovado' then 42501`.
  ⚠️ **É `<> aprovado`, e NÃO `= rascunho`** — escrita da outra forma, a guarda
  passaria no cancelado e **deixaria gerar contrato a partir de venda
  cancelada**. É o mesmo erro que `0055:423-426` documenta, e o caso 5 de §10.2
  o prova com os três status;
- **Guarda 6 — o clique duplo, e é NOOP deliberado:**

  ```sql
  select c.id into v_contrato from public.contratos c
   where c.espaco_id = v_espaco and c.pedido_id = p_pedido
     and c.status <> 'cancelado'::public.status_contrato;
  if found then return v_contrato; end if;
  ```

  Mesma divergência da fase anterior, pelo mesmo motivo (`0055:466-469`): o dano
  do clique duplo aqui seria **um segundo contrato**, e a resposta certa para
  "gere o contrato deste pedido" quando ele já existe é **o contrato**. E, como
  lá, **três camadas fecham**: o `for update`, esta guarda, e o índice
  `uq_contrato_por_pedido_vivo` devolvendo `23505`.

  🔴 **E note que a guarda filtra `status <> 'cancelado'` — exatamente como o
  índice.** Um pedido cujo primeiro contrato foi cancelado **gera outro**, e a
  partir daí o pedido tem **dois** contratos. Quem consome a relação do lado do
  app tem de fazer o mesmo filtro, e é a dívida 166 (§9.5).

**A alçada é `gerir_contratos`, não `aprovar_desconto`.** ⚠️ **Não copiar o
predicado da fase anterior**, apesar de o botão morar na mesma tela: quem aprova
desconto decide **preço**; quem gera contrato assume **compromisso**. São eixos
diferentes, e a `0055:432-441` já ensinou que *"o molde é literal só enquanto o
que ele protege é o mesmo"*. **Consequência prática:** um gerente com
`aprovar_desconto` e sem `gerir_contratos` **vê** o botão desabilitado (§9.4) e
levaria `42501` se o forçasse.

### 5.3 Caminho B — avulso, e por que ele dobra as regras (D1)

O caminho avulso é um **insert direto** sob RLS, vindo do diálogo de criação.
Tudo o que a RPC garantiria por guarda, aqui tem de vir de **outro mecanismo**:

| O que a RPC garante | Como o caminho avulso garante o mesmo |
|---|---|
| O espaço vem da linha travada | **Policy** `contratos_insert`, perna (a) — e `espaco_id` está no grant de insert justamente porque o cliente precisa dizer qual |
| O cliente é do mesmo espaço | **FK composta** `fk_contrato_cliente` (§4.4). Sem ela, um `cliente_id` de outra empresa entraria |
| O setor é alcançável | **Policy**, perna (b) — a trava do `WITH CHECK` |
| Nasce rascunho | **Policy**, perna (c) |
| `numero` nulo, trilha vazia, aviso vazio | **Grant de coluna** (§4.9) — as dezenove colunas fora da lista |
| **O contrato avulso NÃO se vincula a um pedido** | **Grant de coluna** — `pedido_id` está entre as dezenove de fora. É o que impede o caminho avulso de fingir ser o caminho A sem passar por nenhuma das guardas dele (§4.9) |
| **O cliente do contrato é o cliente da VENDA** | 🔴 **Só no caminho A, e quem garante é a perna 0 do gatilho** (§4.6): `cliente_id` é editável em rascunho — o que o avulso **precisa** —, e o gatilho recusa a troca **apenas** quando `pedido_id` não é nulo. **Aqui as duas linguagens da D1 divergem de propósito**, e a divergência é a resposta certa: no avulso, quem digita pode ter digitado errado; no caminho A, o cliente veio da linha travada e trocá-lo é desmentir a venda |
| A autoria é de quem criou | `default auth.uid()` **mais** a ausência de `criado_por` no grant |
| Valores coerentes | Os **`check`** da tabela (§4.3) — `valor_periodo >= 0` e `<> 'NaN'`, `data_fim >= data_inicio`, `dia_vencimento between 1 and 28`, `periodicidade in (...)` |

🔴 **É por isso que a D1 "dobra as regras", e o dono escolheu assim sabendo.**
Não são duas implementações da mesma regra — são **duas linguagens** para a
mesma regra: guardas plpgsql de um lado, policy + FK + check + grant do outro.
A prova de que as duas concordam é o **caso 2 de §10.2**, que roda o mesmo
cenário pelos dois caminhos e compara a linha resultante coluna a coluna.

⚠️ **O que o caminho avulso NÃO tem, e é bom que não tenha:** ele não sabe somar
parcelas, não sabe herdar setor, não sabe montar título e **não sabe montar
objeto**. Quem digita, digita. A
tentação de "unificar" fazendo a RPC aceitar `p_pedido null` foi recusada: uma
função `definer` com todos os campos por parâmetro é **exatamente** a superfície
que `0054:449-451` manda não construir.

⚠️ **E as TRÊS colunas que o caminho A monta e o avulso digita são
`titulo`, `objeto` e `pedido_id`** — a terceira é a que o avulso **não pode**
ter (grant de coluna), e as duas primeiras são as que ele **tem de** preencher à
mão, porque não há de onde herdar. É a lista exata que o caso 2 de §10.2 exclui
da comparação coluna a coluna.

### 5.4 O que o contrato NÃO é

- **Não é o projeto.** `projetos` (`0051`) é a ficha de investimento × retorno
  da execução; o contrato é o compromisso comercial. Um pedido aprovado pode
  gerar **os dois**, e eles **não se referenciam**. ⚠️ **Ligar contrato a
  projeto é tentador e fica de fora**: seria uma tabela de vínculo para uma
  pergunta que ninguém fez ainda.
- **Não é a proposta.** `oportunidades` (`0052`) morre em `ganho`.
- **Não é a minuta.** Cláusula padrão, versão de texto e revisão jurídica são o
  setor **17**, que o dono pôs **fora de escopo** (`MAPA:116`). Dívida 159.
- 🔴 **Não é a régua de cobrança.** O que cobrar, quando e quanto é o `6.6`, e
  ele é a **fase 2**. Nesta fase, `valor_periodo` e `periodicidade` são
  **registro do combinado** e nada os lê (§4.3, dívida 169).

---

## 6. `6.2` Análise e aprovação · `6.3` Assinatura sem provedor

### 6.1 A máquina de estados, inteira, em sete linhas

```
rascunho  --(cliente, policy)-->  em_analise
em_analise --(analisar_contrato, p_aprovado = true)-->  aprovado   [+ numero]
em_analise --(analisar_contrato, p_aprovado = false)--> rascunho   [+ parecer]
aprovado  --(registrar_assinatura_de_contrato, 2 partes)--> vigente [+ vigente_desde]
qualquer um antes de 'vigente'      --(encerrar_contrato, motivo)--> cancelado
vigente com vigente_desde  > hoje   --(encerrar_contrato, motivo)--> cancelado
vigente com vigente_desde <= hoje   --(encerrar_contrato, motivo)--> encerrado
```

🔴 **Toda seta acima é uma RPC, exceto a primeira.** A primeira é a policy
(§4.8). Não há oitava transição, e o gatilho de §4.6 é o que garante isso.

🔴 **E `programar_encerramento` NÃO ESTÁ AQUI, de propósito** — ela não é uma
seta. O aviso de encerramento (§8.3) escreve quatro colunas e **não muda
`status`**; o contrato continua exatamente no estado em que estava. É a
diferença entre *dizer que vai acabar* e *acabar*, e foi confundi-las que
produziu o defeito que a terceira auditoria pegou (§4.3).

🔴 **As três últimas linhas são a MESMA RPC com desfechos diferentes.** Um
contrato assinado para começar no mês que vem já é `'vigente'`; desistir dele
antes da largada é **cancelamento**, não encerramento. **Quem decide é
`vigente_desde`, não o `status`** — a regra inteira, com o porquê e as guardas
de data que ela arrasta, está em §8.2.

### 6.2 `analisar_contrato` — uma RPC para os dois desfechos

```sql
create or replace function public.analisar_contrato(
  p_contrato uuid, p_aprovado boolean, p_parecer text) returns void ...
```

**Por que UMA função e não duas** (`aprovar_contrato`/`devolver_contrato`): as
guardas são idênticas, o parecer é obrigatório nos dois casos, e duas funções
seriam duas cópias de cinco guardas para diferir em três linhas de `if`. E o
desfecho **negativo é tão registro quanto o positivo** — devolver sem parecer
seria o mesmo que não registrar.

**Guarda 5:** `if v_contrato.status <> 'em_analise' then 42501`. Aprovar direto
do rascunho **não existe**: a etapa de análise é o microprocesso.

🔴 **Guarda 6 — O PARECER É OBRIGATÓRIO, E AGORA ELE É OBRIGATÓRIO NO BANCO:**

```
if coalesce(pg_catalog.btrim(p_parecer), '') = '' then
  raise exception '%', c_sem_parecer using errcode = '22023';
end if;
```

com a mensagem *"a análise precisa de parecer"*. **Vale para os DOIS ramos** —
aprovado e devolvido.

⚠️ **Por que isto é um conserto e não uma guarda a mais.** O texto desta seção e
a tela (§9.3, seção 2: *"ambos exigindo parecer"*) já diziam que o parecer é
obrigatório — **e nada no banco cobrava**. Uma chamada direta ao PostgREST com
`p_parecer` nulo, ou com dois espaços, **gravava aprovação sem justificativa**:
`status = 'aprovado'`, `aprovado_por` preenchido, `numero` carimbado e
`parecer = null`. O contrato ficava aprovado e **a linha não dizia por quê** — e
a ficha, que mostra o parecer, exibiria um campo vazio ao lado de uma aprovação
válida, que é a forma mais convincente de trilha falsa: tudo certo, menos a
razão. **Regra obrigatória só existe onde ela é recusada**, e a tela não recusa
nada — ela só evita pedir.

⚠️ **É `btrim`, e não `is not null`:** o campo da tela devolve string vazia
quando o usuário apaga o que digitou, e dois espaços passam por qualquer teste de
nulidade. É o mesmo molde do `check` de `titulo` (§4.3) e da guarda de
`nome_signatario`.

🔴 **Guarda 7 — O DESFECHO É OBRIGATÓRIO: `p_aprovado` NULO É RECUSADO.** Vem
logo depois da guarda 6, e é a aplicação literal da doutrina do nulo (§4.7.0):

```
if p_aprovado is null then
  raise exception '%', c_sem_desfecho using errcode = '22023';
end if;
```

com a mensagem *"a análise precisa dizer se aprova ou devolve"*.

🔴 **Por que a versão anterior estava errada, e por que este era o achado mais
caro dos nove.** O corpo desta RPC é `if p_aprovado then <ramo aprovado> else
<ramo devolvido> end if;` — e em plpgsql **`if null then` cai no `else`**. Com
`p_aprovado` nulo (uma chamada direta ao PostgREST que omitisse o campo, ou um
serviço que mandasse `undefined`), a função **não recusava nada**: ela ia
**silenciosamente para o ramo de devolução**, gravava `status = 'rascunho'`,
`parecer`, `analisado_por` e — o dano permanente — **`analisado_em`**.

⚠️ **E `analisado_em` carimbado é irreversível pela própria policy desta spec.**
`contratos_delete` (§4.8) exige `status = 'rascunho'` **e `analisado_em is
null`**. A partir daquele carimbo, o contrato **não pode mais ser apagado por
ninguém, nunca** — e a única saída documentada é `encerrar_contrato`, que o
manda para `'cancelado'` com motivo, data e registro permanente (dívida 164).
Ou seja: **um ato involuntário — um campo que não foi enviado — condenava o
rascunho a existir para sempre no histórico da empresa**, com um parecer de
reprovação que ninguém escreveu. Nenhum outro nulo desta fase produz efeito que
não se desfaz.

⚠️ **Por que não `coalesce(p_aprovado, false)`:** seria transformar "não disse"
em "reprovou", que é exatamente o defeito, só que assumido. E por que não um
`default` no `create function`: `default` não é decisão do usuário, é decisão do
autor da assinatura — e a decisão aqui **é o ato**.

⚠️ **As duas guardas de argumento (6 e 7) correm ANTES de qualquer `update`**, e a
asserção que prova isso no teste é *"o contrato continua `'em_analise'` e sem
número"* (§10.2, caso 6).

🔴 **`set_config('contratos.motor', 'on', true)` vem ANTES do `if` do ramo, e
não dentro do ramo aprovado.** A redação anterior o punha como primeiro passo do
ramo aprovado, e o ramo **devolvido** ficava sem ele: devolver atualiza um
contrato que está em **`'em_analise'`** — não-rascunho — e o gatilho de §4.6
recusaria a instrução com **`42501`**. Ou seja, **metade do microprocesso `6.2`
não funcionava**: aprovar passava, devolver morria. O ramo negativo é *tão
registro quanto o positivo* (é o que esta mesma seção diz para justificar uma
função só), e ligar o motor é condição dos **dois**.

⚠️ **E a regra geral que sai daqui, para as outras quatro RPCs:** o motor liga-se
**uma vez, no começo do efeito**, nunca por ramo. Toda RPC desta fase que
escreva em `contratos` sob qualquer condição liga a GUC antes de decidir **o
quê** vai escrever. Custa nada quando o ramo não escreve — a GUC é local à
transação (§4.6, item 3) e morre no `commit`. ⚠️ **A ordem entre as guardas 6/7
e o `set_config` é indiferente** — o `raise` aborta a transação e a GUC morre com
ela; o que **não** é indiferente é as guardas virem antes de qualquer `update`.

**No ramo aprovado**, e nesta ordem:

1. `numero := coalesce(max(numero), 0) + 1` **por espaço**, e o `insert` corre
   sob `uq_contratos_numero`. ⚠️ **Colisão concorrente devolve `23505` e o app
   RETENTA** — molde e advertência literais de `pedidos.numero`
   (`0054:133-135`). O comentário da coluna diz isso, para o próximo leitor não
   "consertar" a corrida com um `lock table`;
2. `status = 'aprovado'`, `aprovado_por = auth.uid()`, `aprovado_em = now()`,
   `parecer = p_parecer`, `analisado_por`, `analisado_em`.

**No ramo devolvido:** `status = 'rascunho'`, `parecer`, `analisado_por/em` — e
**`numero` continua nulo**. Um contrato devolvido que já tivesse número deixaria
buraco na sequência, que é a primeira coisa que um auditor pergunta.

⚠️ **Não há segregação de funções**: quem tem `gerir_contratos` **redige e
aprova**. Assumido (§13 item 2), dívida 142. O conserto é um segundo verbo — e
um segundo verbo é **outro par de migrations**, pelo `55P04`. A tela mostra
*"redigido por X · aprovado por Y"* justamente para que a ausência do controle
seja **visível**, que é o que a fase 2 de Vendas fez com o teto de desconto
(controle detectivo, não preventivo).

### 6.3 O que "assinatura eletrônica" significa AQUI (D2)

🔴 **O dono NÃO contratou provedor de assinatura eletrônica, e esta fase não
inventa um.** Não há Clicksign, D4Sign, DocuSign, Autentique nem ICP-Brasil.
O que existe é **registro de assinatura**: quem, quando, por qual via, com o
documento anexado e a trilha de quem registrou.

**O que isso NÃO dá, dito antes de qualquer coisa** (é a dívida 144, e ela é a
mais importante desta fase):

- **não há prova de integridade** — nada garante que o PDF anexado é o mesmo que
  foi assinado, porque não há hash nem carimbo de tempo;
- **não há prova de autoria** — o nome do signatário é **texto digitado por
  quem registrou**;
- **não há prova de não-repúdio** — o cliente pode negar, e o sistema não tem o
  que opor;
- **não vale como assinatura eletrônica qualificada** para nada que a exija.

**O que ele dá, e é o que a empresa não tem hoje:** saber **quais** contratos
estão assinados, **por quem**, **desde quando**, e **onde está o papel** — que é
a diferença entre um contrato vigente e um e-mail perdido.

**O que mudaria quando o provedor de verdade chegar** (a fase própria, dívida
144), para o desenho de hoje não atrapalhar:

| Peça de hoje | O que acontece com ela |
|---|---|
| `contrato_assinaturas` | **Fica**, e ganha colunas: `provedor`, `documento_externo_id`, `hash`, `status_provedor` |
| `via` | Ganha o valor `'provedor'` — é um `check`, não enum: uma migration, sem `55P04` (§4.2) |
| `registrar_assinatura_de_contrato` | **Continua sendo a porta** — o webhook do provedor chamaria a mesma função por um caminho de serviço |
| `arquivo_path` | **Fica**: o provedor devolve um PDF, e ele vai para o mesmo bucket |
| A transição `aprovado → vigente` | **Não muda** — ela já é consequência de "as duas partes assinaram", venha isso de onde vier |

**É por isso que este desenho não é desperdício:** ele é a metade do problema
que **não** depende de provedor nenhum.

### 6.4 `registrar_assinatura_de_contrato` — a mecânica

**Guarda 5:** `if v_contrato.status not in ('aprovado','vigente') then 42501`.
Assinar rascunho não existe; assinar encerrado, menos ainda. `'vigente'` entra
para o caso de **correção** (re-registrar a assinatura da mesma parte com a via
certa), que o `on conflict` abaixo resolve.

🔴 **Guardas 6 a 9 — OS ARGUMENTOS, e elas correm ANTES do `insert`.** São a
aplicação literal da doutrina do nulo (§4.7.0) a esta RPC, e a ordem é a da
doutrina: **a perna de nulo primeiro, em cada uma.**

```
-- 6. A PARTE, e ela vem primeiro porque e ela que decide QUAL LINHA o
--    `on conflict (espaco_id, contrato_id, parte)` acerta.
if p_parte is null or p_parte not in ('empresa','cliente') then
  raise exception '%', c_parte_invalida using errcode = '22023';
end if;
-- 7. O NOME DE QUEM ASSINOU -- `btrim`, nao `is not null` (§4.7.0, regra 3):
--    a tela devolve string vazia quando o usuario apaga o campo.
if coalesce(pg_catalog.btrim(p_nome), '') = '' then
  raise exception '%', c_sem_signatario using errcode = '22023';
end if;
-- 8. A VIA -- a mesma lista do `check` de §4.5, e `outro` ja e a valvula.
if p_via is null
   or p_via not in ('presencial','email','whatsapp','correios','outro') then
  raise exception '%', c_via_invalida using errcode = '22023';
end if;
-- 9. A DATA DO ATO. `is null` basta -- date/timestamptz nao tem "vazio".
if p_assinado_em is null then
  raise exception '%', c_sem_data using errcode = '22023';
end if;
```

com as mensagens *"a assinatura precisa dizer qual parte assinou"*, *"a
assinatura precisa de quem assinou"*, *"a assinatura precisa da via"* e *"a
assinatura precisa da data do ato"*.

🔴 **Por que a versão anterior estava errada — e ela era uma promessa quebrada
dentro da própria spec.** A §6.2 justifica o `btrim` do parecer dizendo que ele
é *"o mesmo molde do `check` de `titulo` (§4.3) e **da guarda de
`nome_signatario`**"* — e **essa guarda não existia**: esta RPC ia da guarda 5
direto para o `insert`. O efeito, argumento por argumento: `p_nome` nulo morria
no `not null` da coluna com **`23502`**; `p_nome = '  '` morria no `check`
`contrato_assinaturas_nome_nao_vazio` com **`23514`**; `p_parte` e `p_via`
inválidos morriam nos `check` de §4.5 com **`23514`**, e nulos com **`23502`**;
`p_assinado_em` nulo, **`23502`**. É exatamente o que a doutrina proíbe na regra
2: **constraint é rede, não porta.** Quando a constraint fala primeiro, o
usuário lê *"contrato_assinaturas_nome_nao_vazio"* onde deveria ler *"a
assinatura precisa de quem assinou"*, e a camada de serviço não tem `22023`
nenhum para traduzir — ela traduz `22023`, não `23514`.

⚠️ **E não é só mensagem: `p_parte` decide a identidade da linha.** A transição
para `'vigente'`, logo abaixo, é disparada por `count(*) = 2` em
`contrato_assinaturas`. A parte é a terceira coluna da PK, e é ela que garante
que essas duas linhas sejam **a da empresa e a do cliente** — nunca duas de
qualquer outra coisa. Deixar a validação só no `check` da coluna é amarrar o
gatilho da vigência a uma constraint que uma migration futura pode afrouxar sem
ninguém olhar para esta RPC. A guarda 6 é o lugar onde a regra fica ao lado de
quem depende dela.

⚠️ **As quatro guardas correm antes de qualquer escrita**, e a asserção que
prova isso é *"zero linhas em `contrato_assinaturas` e o contrato continua
`'aprovado'`"* (§10.2, caso 7).

```
insert into public.contrato_assinaturas
  (espaco_id, contrato_id, parte, nome_signatario, via, assinado_em,
   arquivo_path, observacao, registrado_por)
values (...)
on conflict (espaco_id, contrato_id, parte) do update set
  nome_signatario = excluded.nome_signatario,
  via             = excluded.via,
  assinado_em     = excluded.assinado_em,
  arquivo_path    = coalesce(excluded.arquivo_path, contrato_assinaturas.arquivo_path),
  observacao      = excluded.observacao,
  registrado_por  = excluded.registrado_por,
  registrado_em   = now();
```

⚠️ **`do update` aqui, e `do nothing` na apuração de comissão da fase
anterior** — a divergência é deliberada. Lá, a segunda chamada tentaria
reescrever **um valor devido**, e o valor certo é o do primeiro instante. Aqui,
a segunda chamada é **a correção de um registro digitado à mão**, e recusá-la
deixaria o erro de digitação preso para sempre numa tabela sem policy de
`update`. **O `coalesce` do `arquivo_path` é a exceção dentro da exceção:** uma
correção que não reenvia o arquivo **não pode apagar** o arquivo que já estava
lá.

**Depois do insert, a transição:**

```
if (select count(*) from public.contrato_assinaturas
     where espaco_id = v_espaco and contrato_id = p_contrato) = 2
   and v_contrato.status = 'aprovado' then
  perform pg_catalog.set_config('contratos.motor', 'on', true);
  update public.contratos
     set status = 'vigente', vigente_desde = greatest(data_inicio, current_date)
   where id = p_contrato;
end if;
return (select status::text from public.contratos where id = p_contrato);
```

⚠️ **`greatest(data_inicio, current_date)`, e não `current_date` puro:** um
contrato com início em 01/10 assinado em 20/09 **passa a vigorar em 01/10**, não
em 20/09. Gravar a data de hoje faria a régua de cobrança da fase 2 começar um
mês antes do combinado — e ninguém perceberia até a primeira fatura.

🔴 **E é `vigente_desde` — não `status` — que responde "desde quando".**
`status` vira `'vigente'` no ato da segunda assinatura, e todo o recorte de §7.1
(**"vencido"**, **"a vencer"**) leria `status` se não houvesse a outra coluna: o
contrato assinado em 20/09 para começar em 01/10 apareceria como **vigente hoje**
por onze dias.

**A escolha: o estado derivado, e NÃO um valor novo no enum.** O enum ganharia
`'a_iniciar'` de graça (ele nasce nesta mesma migration, sem `55P04`), e ainda
assim a resposta é não: **quem faria a transição `a_iniciar → vigente` no dia
01/10?** Não há agendador neste projeto — nenhum cron, nenhuma Edge Function
periódica (§7.1) — e um contrato ficaria `'a_iniciar'` **para sempre**, até
alguém clicar em algo. Seria a mesma armadilha de `metas.status`
(`CLAUDE.md`): estado materializado sem quem o reconcilie. O derivado, ao
contrário, muda sozinho quando o calendário vira.

**Como fica, concretamente:**

- `status` continua `'vigente'` no ato da segunda assinatura, e `vigente_desde`
  guarda **quando** — as duas colunas dizem coisas diferentes, e é isso que se
  espera delas;
- `situacaoDoContrato` (§10.1) tem **`'a_iniciar'`**, derivado de
  `status = 'vigente' and vigente_desde > hoje`, com o selo **"inicia em
  DD/MM"** na lista e na ficha;
- **"vencido"** e **"a vencer"** têm a mesma perna (`vigente_desde <= hoje`),
  senão um contrato que ainda nem começou apareceria "a vencer";
- o recorte **"em andamento"** (§8.5) **não muda** — quem vai começar está em
  andamento, e é justamente o que precisa aparecer.

⚠️ **O custo, dito por extenso:** `status = 'vigente'` deixa de ser lido
literalmente. **Todo** consumidor — a **fase 2**, que vai gerar plano de
cobrança, e **Faturamento** depois dela — tem de olhar `vigente_desde` antes de
tratar o contrato como ativo hoje; um `where status = 'vigente'` cru numa fase
futura fatura um contrato que ainda não começou. Fica no `comment on column` de
`vigente_desde` e na **dívida 163**.

### 6.5 O documento assinado — e o gate do Storage

**Bucket `contratos`, privado**, com as três policies de `storage.objects` no
molde exato do bucket `notas` (aplicado em produção em 25/08, `ROADMAP:962`) —
caminho `<espaco_id>/<contrato_id>/<arquivo-sanitizado>`.

🔴 **Isto é um GATE DO DONO, separado da migration.** Bucket e policies de
Storage **não** vão no arquivo de migration deste repo (o `notas` também não
foi): é SQL aplicado à parte, com autorização explícita na conversa. **Dívida
143.**

**Enquanto o gate não abrir:** `arquivo_path` fica nulo, a ficha mostra
*"documento não anexado"* e o campo de upload **não aparece** — nunca um botão
que devolve erro. É a mesma disciplina de `ehTabelaAusente` aplicada ao Storage.

**A ordem das duas operações, e a compensação:** o upload acontece **antes** da
RPC (o cliente precisa do caminho para passar em `p_arquivo`). Se a RPC falhar,
o serviço **remove o objeto** — molde literal de `services/anexos.ts:57-69`,
inclusive o `.catch(() => {})` na limpeza, *"para não deixar um objeto órfão no
bucket, sem NENHUMA linha apontando para ele"*.

---

## 7. `6.4` Vigência e SLA

### 7.1 O que é gravado e o que é derivado

| Coisa | Onde vive | Por quê |
|---|---|---|
| Início, fim, renovação automática, dias de aviso, SLA | **colunas** (§4.3) | São o combinado |
| **"a iniciar"** | **derivado**: `status = 'vigente' and vigente_desde > hoje` | Contrato assinado hoje para começar em 01/10 **não** está em vigor hoje (§6.4). Um sétimo valor no enum exigiria alguém para virar a chave em 01/10 — e **não há agendador** |
| **"vencido"** | **derivado**: `status = 'vigente' and vigente_desde <= hoje and data_fim < hoje` | Vencer é consequência do calendário. Materializar exigiria um gatilho que ninguém dispara |
| **"a vencer"** | **derivado**: `status = 'vigente' and vigente_desde <= hoje and data_fim between hoje and hoje + aviso_dias` | O D-90 do `9.3` do mapa. A perna de `vigente_desde` impede que um contrato que ainda não começou apareça "a vencer" |
| **"encerramento avisado"** | **derivado**: `aviso_encerramento_em is not null` (§8.3) | O aviso é uma **intenção datada**, e ela não muda estado nenhum. O selo diz **"encerra em DD/MM"**, ou **"encerramento vencido — efetive"** quando a data já passou e ninguém efetivou |
| **"encerrado"** | **coluna `status`** | §4.2 — rescisão é decisão, não data |
| 🔴 **"rascunho", "em análise", "aprovado" e "cancelado"** | **coluna `status`** — `situacaoDoContrato` **devolve o próprio valor de `status`** | Nenhum dos quatro depende do calendário: não há derivado possível, e por isso o gravado passa reto. É a **mesma** regra da linha acima (o gravado vence o derivado, §4.2), escrita para os quatro que faltavam |

🔴 **Os SEIS estados têm retorno fixado, e a versão anterior fixava DOIS.**
`situacaoDoContrato` só tinha comportamento escrito para `'vigente'` (com os
cinco derivados) e para `'encerrado'`. Os outros quatro ficavam sem contrato de
retorno — e uma implementação que caísse num `default` errado, ou devolvesse
`'vigente'` para um rascunho, **passaria a suíte inteira**, porque não havia
asserção sobre eles. É o mesmo buraco que §10.1 acabou de fechar em
`desfechoDoContrato` (o caso `'em_analise'` que faltava): *estado sem prova é
estado sem comportamento*. Os quatro casos novos estão em §10.1.

🔴 **Não há agendador neste projeto.** Nenhum cron, nenhuma Edge Function
periódica, nenhum `pg_cron`. **Consequência dita por extenso, para o dono não
esperar por algo que não vem:** o aviso D-90 aparece **quando alguém abre a
aba** e nada é enviado por e-mail; **nada encerra contrato sozinho no
vencimento** — um contrato vencido fica `vigente` com o selo "vencido" até uma
pessoa encerrá-lo; e **nada efetiva um encerramento avisado** — chegada a data,
o selo muda de "encerra em DD/MM" para "encerramento vencido", e alguém tem de
clicar. **Dívidas 145, 146 e 167.**

⚠️ **`renovacao_automatica` é um booleano que HOJE não renova nada.** Ele é
registro do combinado (e insumo do `9.4`, diagnóstico de renovação, que é setor
9). Um booleano que promete comportamento e não entrega é a mesma espécie de
mentira que `permissoes.spec.ts` existe para barrar — por isso ele aparece na
tela como **texto informativo na ficha**, nunca como uma ação. Dívida 158.

⚠️ **`sla_horas` é registrado e não medido.** Quem vai medir é o setor `8`
(`8.2` classificação e SLA), que não existe. Idem: informativo.

### 7.2 O que esta fase NÃO faz com a vigência

- **Não reajusta.** `indice_reajuste` é registro; o `6.5` é a fase 2.
- **Não prorroga.** Mudar `data_fim` de um contrato vigente é um **aditivo de
  prazo**, e aditivo é a fase 2. ⚠️ **Consequência dura, e ela é a maior
  restrição prática do corte:** entre esta fase e a fase 2, **um contrato
  vigente tem prazo imutável** — o cliente não alcança a linha (o `USING` da
  policy exige `rascunho`) e nenhuma RPC desta fase escreve `data_fim`. Quem
  precisar prorrogar antes da fase 2 encerra e redige outro. **Dívida 162**, e é
  a primeira coisa que a fase 2 desfaz.
- **Não avisa ninguém.** Ver o bloco vermelho de §7.1.

---

## 8. `6.7` Encerramento — e o histórico que nunca some (D3)

### 8.1 Os dois atos, e por que são dois

| Ato | RPC | O que muda | O que NÃO muda |
|---|---|---|---|
| **Encerrar** — o compromisso acabou | `encerrar_contrato` | `status` (terminal), `encerrado_em`, `motivo_encerramento`, `obrigacoes_sobreviventes`, `encerrado_por`; **limpa o aviso** | — |
| **Avisar** — o compromisso vai acabar em DD/MM | `programar_encerramento` | as quatro colunas `aviso_encerramento_*` | 🔴 **`status`, `encerrado_em` e o recorte da lista.** O contrato continua **em andamento**, porque durante o aviso prévio **ele está em vigor** |

🔴 **Por que dois atos e não um com data futura — o achado que o corte
herdou.** A redação anterior tinha **um** ato: `encerrar_contrato` com `p_data`
livre, *"pode ser futura (encerramento programado é comum)"*. E o status virava
`'encerrado'` **no ato da chamada**. O efeito, em produção, seria: uma rescisão
com aviso prévio de 60 dias, registrada hoje, tiraria o contrato do filtro "Em
andamento" **hoje**, deixaria a ficha somente-leitura **hoje**, e faria o
relatório de carteira mostrar um contrato encerrado que ainda vai ser prestado e
faturado por dois meses. **A data futura era gravada como se fosse passado.**

**As três saídas consideradas, e por que esta:**

| Saída | Por que não / por que sim |
|---|---|
| **(a)** Proibir data futura, e ponto | Resolve o defeito **removendo a necessidade**: quem avisou hoje registra o encerramento daqui a 60 dias. ⚠️ Descartada porque **perde o fato** — durante os 60 dias, ninguém no sistema sabe que aquele contrato está de saída, e é justamente o período em que alguém precisa saber (renovação, alocação, cobrança) |
| **(b)** Gravar o desfecho com data futura e **derivar** o status | Faria `status` deixar de ser lido literalmente pela **segunda** vez (a primeira é a dívida 163), e o recorte da lista, que é `status`, teria de virar um `or` de três condições. Descartada: cada estado derivado a mais é um consumidor a mais que erra |
| **(c)** ✅ **Colunas próprias para o aviso, e nenhuma mudança de estado** | O aviso é **outra coisa** que o desfecho, e passa a ter outro lugar. `status`, `encerrado_em` e o `check` de §4.3 continuam **exatamente** com o significado que tinham; o selo aparece na lista e na ficha; e o dia em que a coisa acontece de verdade continua sendo o dia em que alguém a registra |

⚠️ **O preço, dito por extenso:** **ninguém efetiva o aviso sozinho** — não há
agendador. Chegada a data, o selo vira **"encerramento vencido — efetive"** e o
contrato continua vigente até alguém clicar. É a dívida **167**, e ela é irmã da
145 e da 146: as três dizem a mesma frase de três jeitos — *neste sistema, o
calendário não age; ele só muda o que a tela mostra*.

### 8.2 `encerrar_contrato`

```sql
create or replace function public.encerrar_contrato(
  p_contrato uuid, p_motivo text, p_data date, p_obrigacoes text)
returns void ...
```

**Guarda 5:** `if v_contrato.status in ('encerrado','cancelado') then 42501` —
com a mensagem *"este contrato já foi encerrado"*. ⚠️ **É `in (...)`, e não
`= 'encerrado'`**: escrita da outra forma, um contrato **cancelado** poderia ser
"encerrado" por cima, e o histórico ganharia um segundo desfecho para o mesmo
compromisso.

🔴 **Antes das guardas 6 e 7, UM predicado — e ele NÃO é o `status`.** Calculado
uma vez, logo depois da guarda 5, porque **as duas guardas seguintes e o efeito
dependem dele**:

```
v_ja_vigorou := (v_contrato.status = 'vigente'
                 and v_contrato.vigente_desde <= current_date)
```

⚠️ **É `vigente_desde`, e a dívida 163 é exatamente o motivo.** `status =
'vigente'` **não quer dizer "em vigor hoje"** (§6.4): um contrato assinado em
20/09 para começar em 01/10 fica `'vigente'` no ato da segunda assinatura, com
`vigente_desde` onze dias à frente. Ler só o `status` faria esse contrato — que
não cobrou nada, não prestou nada e não vigorou um dia — ser gravado como
**`'encerrado'`**, e o relatório de rescisões contaria como contrato perdido em
operação o que foi desistência antes da largada.

**Guarda 6 — o motivo é obrigatório e fechado:**

```
-- 🔴 A PERNA DE NULO VEM PRIMEIRO (§4.7.0). `null not in (...)` e NULL, e um
--    `if` NAO entra no ramo: sem ela, a guarda simplesmente NAO RODA.
if p_motivo is null
   or p_motivo not in ('vencimento','rescisao','distrato') then 22023
```

com a mensagem *"o encerramento precisa de motivo"* no nulo e *"motivo de
encerramento inválido"* na lista.

🔴 **Por que a redação anterior — só `not in (...)` — estava errada.** Com
`p_motivo` nulo, `p_motivo not in ('vencimento','rescisao','distrato')` avalia
para **`NULL`**, o `if` não dispara, e a chamada **atravessa a guarda inteira**.
Ela morria mais adiante, no `update`, contra o `check` da coluna — e o usuário
recebia **`23514`** com o nome da constraint em vez do **`22023`** que a camada
de serviço traduz. ⚠️ **A diferença não é cosmética:** a spec inteira decidiu que
argumento inválido fala `22023` (é o que §9.3 promete traduzir); um `23514`
chega à tela como texto de catálogo, e o próximo leitor "conserta" a mensagem
mexendo na constraint em vez de na guarda. **Constraint é rede, não porta.**

**E uma segunda perna:** `if p_motivo = 'vencimento' and not v_ja_vigorou then
22023`, com a mensagem *"um contrato que nunca vigorou não pode encerrar por
vencimento"*. Um compromisso que não começou não tem prazo para vencer, e deixar
o motivo passar faria o relatório de encerramentos contar como "vencimento" o
que foi desistência. ⚠️ **Esta perna não precisa de teste de nulo próprio** — a
perna de cima já abortou; ela só é alcançada com `p_motivo` não-nulo.

**Guarda 7 — a data. Uma perna de nulo, um teto COMUM e dois pisos:**

```
-- 🔴 O NULO PRIMEIRO, PELA MESMA RAZAO DA GUARDA 6 (§4.7.0): `null > x` e
--    `null < x` sao NULL, e as TRES comparacoes abaixo ficariam inertes.
--    Sem esta perna, `encerrado_em` -- que e a data do UNICO fato que a D3
--    existe para guardar -- seria gravado NULO, e o `check`
--    contratos_encerramento_coerente (§4.3) devolveria 23514.
if p_data is null then 22023   -- "o encerramento precisa de data"

-- O TETO, PARA OS DOIS DESFECHOS: nao existe desfecho datado no futuro.
-- Quem vai acabar em DD/MM usa `programar_encerramento` (§8.3).
if p_data > current_date then 22023

if v_ja_vigorou then
    -- ENCERRAMENTO: o piso e o inicio REAL da vigencia, nao `data_inicio`.
    if p_data < v_contrato.vigente_desde then 22023
else
    -- CANCELAMENTO PRE-VIGENCIA: `data_inicio` aqui e PLANO, nao fato.
    if p_data < v_contrato.criado_em::date then 22023
end if;
```

🔴 **O teto é COMUM, e isso é a mudança desta rodada.** Na redação anterior o
teto existia só na perna do cancelamento — *"encerramento programado faz
sentido, cancelamento programado não"* —, e era essa assimetria que produzia o
defeito de §8.1: uma data futura em `encerrado_em` é, nos **dois** casos, a data
de um fato que não aconteceu. `encerrado_em` é `date`, não tem gatilho e ninguém
o corrige depois. Agora há **uma** regra de teto, e a antecipação tem **uma**
porta: o aviso.

🔴 **E por que o piso não é `data_inicio`, que era a redação anterior.** Um
contrato que nunca vigorou tem `data_inicio` **no futuro** por construção — é
redigido dia 05 para começar dia 01 do mês seguinte. O cliente desiste dia 10, a
tela chama `encerrar_contrato` com `p_data = hoje`, e um piso em `data_inicio`
devolveria **`22023`** no caminho **mais comum dos dois**. O piso do
cancelamento é `criado_em`: **não se desiste do que ainda não existia**.

⚠️ **E a saída errada, dita por extenso para ninguém a tomar:** gravar
`p_data = data_inicio` (a data futura) para satisfazer uma guarda escreveria em
`encerrado_em` um dia em que **nada aconteceu**, e o histórico da D3 passaria a
mentir a data do único fato que ele existe para guardar.

🔴 **E a assimetria com §8.3, dita aqui para ninguém "unificar" as duas.** Nesta
função `p_data` nula é **erro** (`22023`); em `programar_encerramento` ela é
**modo declarado** (desfazer o aviso). As duas têm a mesma lista de tipos
`(uuid, text, date, text)` e nomes vizinhos — e é exatamente por isso que a
diferença fica escrita nas duas seções. O critério é o de §4.7.0: **um contrato
"encerrado em data nenhuma" não existe no domínio; um aviso desfeito existe.**
Copiar o `if p_data is null then` de lá para cá — ou daqui para lá — inverte o
significado das duas RPCs de uma vez.

**O efeito, em UMA instrução sob a GUC:**

```
perform pg_catalog.set_config('contratos.motor', 'on', true);
update public.contratos set
  status = case when v_ja_vigorou then 'encerrado'::public.status_contrato
                else 'cancelado'::public.status_contrato end,
  encerrado_em = p_data,
  motivo_encerramento = p_motivo,
  obrigacoes_sobreviventes = p_obrigacoes,
  encerrado_por = auth.uid(),
  -- 🔴 O AVISO MORRE COM O DESFECHO -- e o `check`
  -- contratos_sem_aviso_apos_desfecho (§4.3) TORNA ISSO OBRIGATORIO:
  -- esquecer estas quatro linhas devolve 23514 e derruba o encerramento.
  aviso_encerramento_em = null,
  aviso_encerramento_motivo = null,
  aviso_encerramento_obrigacoes = null,
  aviso_encerramento_por = null
where id = p_contrato;
```

🔴 **A distinção `encerrado`/`cancelado` importa e é do domínio:** um compromisso
que nunca vigorou não foi *encerrado* — ele foi *cancelado*, e chamar os dois
pelo mesmo nome faria o relatório de rescisões mentir sobre a saúde da carteira.

🔴 **E a função devolve `void`.** Nesta fase ela não tem efeito nenhum fora da
linha do contrato: não há plano de cobrança para cancelar, não há número para
devolver, **não há prévia para a tela calcular**. Três dos cinco achados da
terceira auditoria viviam nesse efeito colateral (§2.2). ⚠️ **A fase 2 devolve
`integer` e volta a cancelar cobranças futuras** — e o desenho disso é dela,
não daqui.

### 8.3 `programar_encerramento` — o aviso, e como se desfaz

```sql
create or replace function public.programar_encerramento(
  p_contrato uuid, p_motivo text, p_data date, p_obrigacoes text)
returns void ...
```

**Guarda 5:** `if not v_ja_vigorou then 42501`, com a mensagem *"só um contrato
em curso pode receber aviso de encerramento"* — o **mesmo** predicado de §8.2,
calculado do mesmo jeito. Um contrato que ainda não começou não se avisa: se o
cliente desistiu, ele se **cancela**, hoje, e isso é `encerrar_contrato`.

**Guarda 6 — os dois modos, e o nulo é o que os separa:**

```
if p_data is null then
    -- DESFAZER: limpa as quatro colunas e retorna. p_motivo e p_obrigacoes
    -- sao IGNORADOS -- desfazer nao registra motivo de desfazer.
else
    -- AVISAR: motivo obrigatorio e fechado -- A GUARDA 6 DE §8.2 INTEIRA,
    -- INCLUSIVE A PERNA `p_motivo is null` (§4.7.0). Um aviso sem motivo
    -- deixaria `aviso_encerramento_em` preenchido e o motivo nulo, e o
    -- `check` contratos_aviso_coerente (§4.3) devolveria 23514 -- a mesma
    -- troca de codigo que a guarda 6 de §8.2 existe para evitar.
    if p_data <= current_date then 22023
end if;
```

⚠️ **A perna de nulo de `p_data` NÃO existe aqui, e é a única exceção da
doutrina de §4.7.0** — porque o nulo é o **primeiro `if`** deste bloco, testado
de propósito. A comparação `p_data <= current_date` só é alcançada com `p_data`
não-nula, então ela não tem o defeito de §8.2.

🔴 **`p_data <= current_date` é recusado, e é o espelho do teto de §8.2.** Um
aviso "para hoje" ou "para ontem" **não é um aviso** — é o encerramento, e ele
tem função própria. Sem esta guarda, os dois atos passariam a se sobrepor no
único ponto em que o sistema não saberia qual dos dois o usuário quis: a
mensagem é *"para encerrar hoje, use Encerrar; o aviso é para uma data futura"*.

⚠️ **`p_data is null` como "desfazer" é sobrecarga de parâmetro, e eu sei.** A
alternativa era uma **sexta** RPC (`cancelar_aviso_de_encerramento`) — mais uma
função, mais um grant, mais uma linha na asserção 6 do Bloco I, para um ato que é
literalmente `update ... set aviso_* = null`. Escolhi a sobrecarga e a nomeei:
**dívida 168**, com o critério que a torna aceitável — o nulo aqui **não é um
valor válido do domínio** (um aviso sem data não existe), então não há caso
legítimo em que o chamador queira "avisar para data nenhuma" e receba a limpeza
por engano. A tela chama os dois modos por **dois botões diferentes** e nunca
passa nulo por acidente (§9.3, seção 4).

**O efeito, sob a GUC** — porque o contrato é `'vigente'`, isto é, não-rascunho,
e sem `set_config` o gatilho de §4.6 mata a instrução com `42501`:

```
perform pg_catalog.set_config('contratos.motor', 'on', true);
update public.contratos set
  aviso_encerramento_em         = p_data,          -- nulo desfaz
  aviso_encerramento_motivo     = case when p_data is null then null else p_motivo end,
  aviso_encerramento_obrigacoes = case when p_data is null then null else p_obrigacoes end,
  aviso_encerramento_por        = case when p_data is null then null else auth.uid() end
where id = p_contrato;
```

⚠️ **O `case` nas três colunas não é cerimônia:** o `check`
`contratos_aviso_coerente` (§4.3) exige que data e motivo sejam **nulos
juntos**. Escrever só a data como nula deixaria o motivo pendurado e a instrução
morreria com `23514` — que é o mecanismo funcionando, mas com a mensagem errada
para o usuário que só quis desfazer.

⚠️ **Avisar duas vezes REPROGRAMA**, e é deliberado: o aviso prévio pode ser
antecipado ou adiado por acordo, e não há registro histórico de avisos (só o
vigente). O que **não** existe é histórico de reprogramação — quem avisou em
01/09 para 01/11 e depois mudou para 01/12 deixa só o segundo. **Dívida 168**,
mesma linha.

**E o que o aviso NÃO faz, para não haver dúvida:**

- não muda `status`, `encerrado_em` nem nenhuma outra coluna do desfecho;
- não tira o contrato do recorte "Em andamento" (§8.5);
- não impede editar, assinar nem encerrar — é **informação**, não trava;
- não gera notificação nenhuma (§7.1, não há agendador);
- 🔴 **e na fase 2, não cancela cobrança nenhuma.** Cancelar cobrança é efeito
  do **encerramento**, que continua sendo o ato datado de hoje. Fica escrito
  aqui e na spec da fase 2, porque é a primeira pergunta que ela vai fazer.

### 8.4 As obrigações que sobrevivem — por que texto livre

> ⚠️ **Nota de renumeração, e ela é um conserto desta rodada.** Na spec única,
> **§8.4 era o recorte da lista** e **§8.5 era a junta com Faturamento**. O corte
> em duas fases (§2.2) inseriu esta seção no meio e empurrou as duas para **§8.5**
> e **§8.6** — mas **cinco apontamentos ficaram para trás** (o preâmbulo, o
> comentário de `uq_contratos_espaco_id` em §4.4, a tabela de herança de §5.2, a
> lista de §6.4 e a de §8.3), e todos os cinco mandavam o leitor para **esta**
> seção, que fala de obrigações sobreviventes. Um ponteiro que aterrissa no
> assunto errado é pior que ponteiro nenhum: ele parece verificado. Os cinco
> foram corrigidos — **três para §8.6** (a junta), **dois para §8.5** (o recorte).
> **Referência de seção é dado, e corte de spec é o momento em que ela envelhece
> em silêncio.**

`obrigacoes_sobreviventes` é `text`, e a tela oferece **três sugestões
clicáveis** que preenchem o campo (confidencialidade, garantia,
não-aliciamento), sem restringi-lo.

**Por que não uma tabela de cláusulas, nem um enum:** as obrigações que
sobrevivem estão **na cláusula do contrato**, com prazo próprio ("sigilo por 5
anos após o término"), e reduzi-las a uma lista fixa perderia o prazo — que é
justamente a informação que alguém vai procurar em 2029. **A literatura de CLM é
unânime em que obrigações sobrevivem ao contrato**, e o valor prático de
registrar isso é: quando o contrato encerrado for aberto três anos depois, a
resposta está no mesmo lugar do motivo.

⚠️ **Ninguém é lembrado dessas obrigações** — não há agendador (§7.1). O campo é
memória, não alerta.

### 8.5 O histórico, e o recorte (D3)

**A lista nasce em "em andamento" e tem um seletor para "encerrados". Um lugar
só, dois recortes** — a decisão do dono, literal.

| Recorte | O que entra |
|---|---|
| **Em andamento** (padrão) | `status in ('rascunho','em_analise','aprovado','vigente')` |
| **Encerrados** | `status in ('encerrado','cancelado')` |
| **Todos** | tudo |

🔴 **O recorte é por `status` e SÓ por `status`, e isso é consequência de §8.1.**
Um contrato com aviso de encerramento continua em **"Em andamento"** — com selo.
Se o aviso mudasse o recorte, o filtro precisaria de um `or` com data, e a
promessa da D3 (*um lugar só, dois recortes*) viraria três condições que
divergem entre a lista e a contagem.

⚠️ **"Em andamento" inclui rascunho**, e isso é escolha: um rascunho parado há
duas semanas é justamente o que precisa aparecer. Assumido (§13 item 10).

**O que garante que nunca some**, mecanicamente, e não por promessa:

- **nenhum caminho da aplicação apaga contrato encerrado** — nem contrato que
  **alguém já analisou**: a policy de `delete` exige `status = 'rascunho'`
  **e `analisado_em is null`** (§4.8). A segunda perna é o que impede o autor
  de apagar a própria reprovação — 🔴 **e o que ela deixa sem saída, o botão
  "Cancelar contrato" resolve** (§9.3, seção 4): a linha vira `'cancelado'`,
  com motivo e data, e muda de recorte em vez de sumir. **Recortar não é
  apagar**, e é isso que faz a D3 se sustentar sem prender ninguém a uma lista
  que só cresce;
- **`fk_contrato_cliente` é `restrict`**: apagar um cliente com histórico
  contratual devolve `23001` — a tela traduz para *"este cliente tem contratos e
  não pode ser removido"*;
- **`fk_contrato_pedido` é `set null`**: apagar o pedido degrada o contrato para
  avulso, **nunca** o apaga;
- **o único `cascade` é o de `espacos`** — apagar a empresa leva tudo, como em
  toda tabela deste repo.

**Retenção:** vigência + **10 anos** é a prática, e o fundamento é a prescrição
geral do Código Civil (art. 205). **Nada neste sistema apaga por idade**, e nada
deveria: o custo de guardar uma linha por dez anos é irrelevante, e o custo de
não tê-la é uma discussão jurídica sem prova.

### 8.6 A junta com a fase 2 e com Faturamento, deixada pronta

| O que vai precisar | Quem precisa | O que esta fase deixa |
|---|---|---|
| A qual contrato o aditivo/a cobrança pertence | **fase 2** | `uq_contratos_espaco_id` — **alvo de FK composta**, criado (§4.4) |
| O valor de cada cobrança e a periodicidade | **fase 2** | `contratos.valor_periodo`, `periodicidade`, `dia_vencimento` (§4.3), com o significado já fixado |
| O índice do reajuste | **fase 2** | `contratos.indice_reajuste` |
| Quem pode aditar e gerar plano | **fase 2** | `gerir_contratos` **e** `posso_gerir_contrato(espaco, setor)` (§4.7.1), reusadas sem republicar |
| Em que estado o aditivo/o plano é permitido | **fase 2** | O enum `status_contrato` **fechado em seis valores** e `vigente_desde` para distinguir "vigente" de "em vigor hoje" |
| Quando o contrato acabou, para parar de cobrar | **fase 2** | `encerrar_contrato` — que ela **estende** para cancelar as cobranças futuras |
| A qual contrato a fatura pertence | Faturamento (`10`) | `uq_contratos_espaco_id` |
| O endereço e o documento do cliente | Faturamento | `clientes` + `cliente_documentos`, entregues pela `0055` |
| ⚠️ O que **falta** | Faturamento | O **código IBGE do município** (dívida 129, ainda aberta) e a regra de retenção (`11.3`) |

🔴 **O que esta fase deliberadamente NÃO deixa pronto:**
`uq_contrato_cobrancas_espaco_id`, o alvo de FK que Faturamento usaria para
amarrar fatura a cobrança. Ele não existe porque a **tabela** não existe.
Criá-lo "de carona" seria índice sobre tabela ausente — e o precedente de criar
alvo antes do uso (`0030:71-72`, `0054:238-242`) vale para **coluna de tabela que
existe**, não para tabela inteira. **É a fase 2 que o cria**, e está escrito lá.

---

## 9. UI

### 9.1 A aba nova — e o preço exato dela

**Uma aba nova no `AppShellEmpresa`**, a **12ª**: `paths.empresaContratos =
'/empresa/contratos'` e `paths.previewEmpresaContratos =
'/__preview/empresa-contratos'`; item de nav no **fim do grupo `operacao`**,
depois de Vendas (`itensDeNavegacao.ts:76`), com rótulo **"Contratos"**.

🔴 **Por que aba própria e não sub-aba de Vendas.** Contrato é **setor 6**, não
5: ele nasce **sem** pedido em metade dos casos (D1), sobrevive à venda por anos
e é lido por Faturamento. Enfiá-lo como `?aba=contratos` dentro de Vendas faria
o caminho avulso — metade da D1 — morar dentro da tela do pedido.

⚠️ **E a aba é a MESMA nas duas fases.** A fase 2 não cria aba nenhuma: ela
acrescenta **uma seção à ficha** (§9.3) e um selo à lista. As 22 asserções
abaixo são pagas **uma vez**, agora.

⚠️ **E o preço é real, ao contrário da fase anterior** (que se gabava de quebrar
zero asserções): **22 asserções de contagem em 9 arquivos**, todas medidas uma a
uma:

| Arquivo | Linhas | De → para |
|---|---|---|
| `app/tests/visual-empresa/nav-retratil.spec.ts` | 40, 61, 180, 252 | 11 → **12** |
| `app/tests/visual-empresa/cadastro-pendente.spec.ts` | 171, 281 | 11 → **12** |
| `app/tests/visual-empresa/espaco-ativo-admin.spec.ts` | 243, 265 | 11 → **12** |
| `app/tests/visual-empresa/nav-gaveta.spec.ts` | 164, 275 | 11 → **12** |
| `app/tests/visual-empresa/primeira-pessoa.spec.ts` | 234, 251, 263 | 11 → **12** |
| `app/tests/visual-empresa/topbar-durante-resolucao-nav.spec.ts` | 98 | 11 → **12** |
| `app/tests/visual-empresa/nav-por-permissao.spec.ts` | 71, 103 | 10 → **11**, 11 → **12** |
| `app/tests/visual-empresa/paleta.spec.ts` | 185, 200, 222, 229 | 10 → **11**, 11 → **12** |
| `app/tests/visual/empresa-shell.spec.ts` | 47, 144 | 11 → **12** |

⚠️ **E um LIMITE DE LAÇO que nenhuma busca por `toHaveCount` acha:**
`empresa-shell.spec.ts:48` é `for (let i = 0; i < 11; i += 1)` — atualizar só a
contagem da linha 47 deixaria o **12º item sem asserção de visibilidade**, e o
teste continuaria verde. (A linha 144 usa `total` da própria contagem e o laço
dela não precisa de mudança.)

🔴 **E DUAS asserções de POSIÇÃO, que uma contagem atualizada não pega:**
`paleta.spec.ts:224` (`rotulosDaBarra[10] === 'Hierarquia'`) e `:232`
(`destinos.nth(10)`) viram **11**, porque Contratos entra **antes** de
Hierarquia. ⚠️ **`paleta.spec.ts:193` (`rotulosDaBarra[4] === 'Comercial'`) NÃO
muda** — Contratos entra depois de Vendas, no índice 6. **Conferido item a
item**, e não presumido: trocar o índice de Comercial "por simetria" deixaria o
teste verde sobre a coisa errada.

**Nada disso é regressão** — é uma contagem de contrato que existe justamente
para obrigar quem acrescenta aba a passar por aqui. Vai no plano como **tarefa
própria**, e o vermelho pré-conserto vai colado no relatório (regra 1 do
`docs/HARNESS.md:144`). **Dívida 150.**

### 9.2 `ContratosPage` — a lista, e o seletor da D3

Sem sub-abas. A página tem: um **seletor de situação** (`?situacao=andamento`
por padrão, `encerrados`, `todos`), a lista e o botão **"Novo contrato"**.

O mecanismo de `?situacao=` é o mesmo `useSearchParams` + `{ replace: true }` de
`?aba=` em `VendasPage.tsx:63-79` — **copiar aquele bloco, não inventar outro**,
e o `ehSituacao` valida os três valores como `ehAbaId` valida os três de lá.

**As colunas:**

| Coluna | Conteúdo |
|---|---|
| Nº | `#numero`, ou **"sem número"** em rascunho/análise — nunca vazio |
| Contrato | `titulo` + nome do cliente |
| Situação | **um** selo, e quem o decide é `situacaoDoContrato` (§7.1, §10.1) — nunca um `if` no JSX. Nos quatro estados que não dependem do calendário (`'rascunho'`, `'em_analise'`, `'aprovado'`, `'cancelado'`) e no `'encerrado'`, ela devolve **o próprio `status`** e o selo é `rotuloDeSituacao(status)`; só em `'vigente'` entram os derivados: **"inicia em DD/MM"** (`vigente_desde` no futuro), **"vence em N dias"** (dentro de `aviso_dias`), **"vencido"**, e **"encerra em DD/MM"** / **"encerramento vencido"** quando há aviso (§7.1) |
| Vigência | `data_inicio` – `data_fim`, ou **"indeterminada"** |
| Valor | `formatBRL(valor_periodo)` + a periodicidade por extenso (*"/mês"*), `font-dado`, à direita |
| Setor | nome do setor, ou "sem setor" |

⚠️ **A coluna Valor mostra `valor_periodo` e a periodicidade LADO A LADO, e
nunca um total.** Nesta fase não existe total previsto — quem o calcularia é o
plano de cobrança, que é a fase 2. Mostrar `valor_periodo` sozinho num contrato
mensal seria a mesma ambiguidade que o nome da coluna existe para matar (§4.3).

**Rótulo de rastreabilidade** (`RotuloDeMicroprocesso`, molde de
`PedidosDoEspaco.tsx:249`): `codigo="6.1"` `texto="geração de contrato"`, cor
`text-text-muted` — ⚠️ **e ela não muda**: `contraste-tokens.spec.ts` mede este
componente sobre `bg-base` exigindo 4,5:1.

**Estados**, na disciplina de `ProjetosDoEspaco.tsx:122-145`: `isPending` →
skeleton `role="status" aria-live="polite"`; `isError` **com lista vazia** →
`role="alert"` com **duas frases distintas** (área não publicada × rede); vazio
→ frase. Refetch que falha **não** apaga uma lista já carregada.

### 9.3 A ficha do contrato — quatro seções

Um diálogo (molde do que a fase anterior usa para a ficha de parcelas), com:

1. **Identificação e vigência** (`6.1`, `6.4`) — cliente, objeto, setor, datas,
   SLA, renovação automática, índice, valor e periodicidade. Editável **só em
   rascunho**; nos demais status vem `readOnly`, no molde "mesma tela, dois
   modos" da aba Política (`0055`, §9.3 daquela spec).
   ⚠️ **O campo de periodicidade tem um texto sob ele:** *"o plano de cobrança
   ainda não existe nesta versão"* — porque um usuário que escolhe "mensal"
   espera ver doze cobranças em algum lugar, e não há. É o corte de §2.2 dito na
   tela, não escondido dela.
2. **Análise e aprovação** (`6.2`) — quem redigiu, quem analisou, quando, o
   parecer. Em `em_analise`, os dois botões: **"Aprovar"** e **"Devolver"**,
   ambos com o campo de parecer **obrigatório na tela** — e agora **também no
   banco** (§6.2, guarda 6). O botão fica desabilitado com o campo vazio, e o
   `22023` que voltaria é traduzido para *"a análise precisa de parecer"*.
   ⚠️ **E os dois botões passam `p_aprovado` LITERAL (`true`/`false`), nunca uma
   variável de estado que possa estar `undefined`** — a guarda 7 (§6.2) recusa o
   nulo com `22023`, e essa é a rede; a porta é a tela não ter um terceiro
   caminho. Um único botão "Analisar" com um `select` de desfecho **fica
   proibido aqui**, porque é ele que produz o `undefined`.
3. **Assinaturas** (`6.3`) — duas linhas fixas (empresa e cliente), cada uma
   *"assinada por X, em DD/MM, via e-mail"* ou **"não registrada"**; o anexo,
   quando o gate do Storage estiver aberto; o botão **"Registrar assinatura"**;
   e a frase que a dívida 144 exige: *"registro interno — não substitui
   assinatura eletrônica qualificada"*.
   ⚠️ **E o diálogo espelha as guardas 6–9 (§6.4), como a seção 2 espelha as 6/7
   de §6.2:** parte vem de **dois botões fixos** (empresa/cliente), via de um
   `select` com **os cinco valores da lista**, e nome e data são obrigatórios,
   com o botão desabilitado enquanto o nome estiver em branco. O `22023` que
   voltaria é traduzido para a frase do domínio — *"a assinatura precisa de quem
   assinou"* —, e essa é a rede; a porta é a tela não oferecer um caminho que
   produza nulo.
4. **Desfecho** (`6.7`) — 🔴 **a seção existe em TODO status, e tem quatro
   caras.** A regra que decide qual é literalmente a de §8.2, para o botão nunca
   prometer o que a RPC recusa:

   **Quem decide é `desfechoDoContrato(contrato, hoje)`** (§10.1), pura e
   testada — não um `if` no JSX:

   | Estado da linha | `desfechoDoContrato` devolve | O que a seção 4 mostra | O que a seção 1 mostra |
   |---|---|---|---|
   | `'vigente'` com `vigente_desde <= hoje` | `'encerrar'` | botão **"Encerrar"** — **e**, ao lado, **"Avisar encerramento"** (§8.3) | — |
   | `'vigente'` com `vigente_desde` no futuro, `'aprovado'`, `'em_analise'`, e **rascunho com `analisado_em` não nulo** | `'cancelar'` | botão **"Cancelar contrato"** | — |
   | rascunho **nunca analisado** (`analisado_em is null`) | `'apagar'` | 🔴 **nada aqui — a seção 4 não renderiza botão nenhum** | o botão **"Apagar"**, e ele é gated **por este mesmo retorno** |
   | `'encerrado'` / `'cancelado'` | `'registro'` | o **registro**, `readOnly` | — |

   🔴 **A terceira linha é um conserto, e a versão anterior gerava DUAS ações
   destrutivas na mesma tela.** A tabela dizia *"nada aqui"* e mandava o leitor
   para o "Apagar" da seção 1; a pura (§10.1), porém, devolve **`'apagar'`** — e
   um componente que renderizasse a seção 4 **pelo retorno da pura**, que é
   literalmente o que esta seção manda fazer (*"não um `if` no JSX"*), mostraria
   um segundo botão **"Apagar"** dentro do Desfecho, ao lado do da seção 1. Duas
   ações destrutivas, com a mesma consequência, em lugares diferentes da mesma
   ficha — e nenhuma das duas dizendo qual é a "de verdade".

   ⚠️ **O conserto é dizer onde cada retorno mora, e não inventar um quinto
   valor.** A pura responde **"qual é a saída deste contrato"** — e a saída
   `'apagar'` **tem endereço na seção 1**, porque apagar não é um desfecho: é a
   ausência de um. Um quinto valor (`'nada'`) obrigaria a seção 1 a decidir o
   "Apagar" por um segundo predicado — a duplicata da regra da policy
   `contratos_delete` (§4.8) que esta pura existe para evitar. **Uma regra, uma
   função, dois lugares que a leem — e apenas UM deles renderiza botão para cada
   retorno.**

   ⚠️ **A regra para quem implementar, em uma linha:** a seção 4 renderiza
   `'encerrar'`, `'cancelar'` e `'registro'`; para `'apagar'` ela renderiza
   **`null`**. A seção 1 renderiza o "Apagar" **se e somente se**
   `desfechoDoContrato(contrato, hoje) === 'apagar'`. O `switch` do componente
   tem o caso `'apagar'` escrito **explicitamente com `return null`** — não caído
   no `default` —, senão o próximo leitor o "completa" com um botão.

   **"Encerrar"** abre `ConfirmDialog` pedindo motivo (os três), data (**hoje ou
   uma data passada** — o campo tem `max` em hoje, §8.2) e obrigações.
   ⚠️ **O campo de data não aceita futuro, e o `max` é a defesa da tela** contra
   o `22023` que a guarda 7 devolveria; ao lado dele, a frase: *"para registrar
   um encerramento futuro, use Avisar encerramento"*.

   🔴 **"Avisar encerramento"** — só aparece no contrato **em curso**, e abre o
   mesmo diálogo com **duas diferenças**: a data tem `min` em **amanhã** (§8.3,
   guarda 6) e o texto diz o que vai acontecer: *"o contrato continua vigente e
   em andamento; a ficha e a lista passam a mostrar 'encerra em DD/MM'"*.
   Quando já existe aviso, a seção mostra **"encerra em DD/MM, por rescisão —
   avisado por X"** com dois botões: **"Alterar aviso"** (reprograma) e
   **"Desfazer aviso"**. ⚠️ **"Desfazer aviso" é o ÚNICO lugar que chama a RPC
   com `p_data` nulo** (§8.3) — nenhum outro caminho da tela passa nulo, e o
   serviço tem uma função própria (`desfazerAvisoDeEncerramento`) em vez de um
   parâmetro opcional, para não haver chamada acidental.
   🔴 **E quando `aviso_encerramento_em` já passou**, o selo vira
   **"encerramento vencido — efetive"** e o botão **"Encerrar"** vem
   **pré-preenchido** com o motivo e as obrigações do aviso, e com a data
   travada no **dia do aviso** (que é passado, e portanto aceito pela guarda 7).
   É o que fecha o ciclo sem agendador: o sistema não age, mas **entrega o
   formulário pronto**.

   **"Cancelar contrato"** chama **a mesma RPC do encerrar**, com três
   diferenças que as guardas de §8.2 impõem e que a tela tem de espelhar para não
   gerar `22023` na cara do usuário: **(a)** a data vem **travada em hoje**;
   **(b)** o motivo oferece **só `'rescisao'` e `'distrato'`** — `'vencimento'`
   some, porque o que não começou não vence (guarda 6); **(c)** o campo de
   obrigações continua lá, mas **vazio por padrão e sem as três sugestões** da
   §8.4 — contrato que não vigorou raramente deixa obrigação sobrevivente. O
   diálogo diz, em uma linha, o que vai acontecer: *"o contrato passa a
   'cancelado' e some da lista de em andamento; ele continua no recorte
   'Encerrados'"*.

   **O registro**, nos dois status terminais: motivo, data, quem, e as
   obrigações — que é o que a D3 existe para preservar. ⚠️ **O rótulo segue o
   status**: *"Encerrado em DD/MM"* × *"Cancelado em DD/MM"*. Escrever
   "encerrado" na ficha de um cancelado desfaria na tela a distinção que §8.2
   pagou uma guarda inteira para gravar no banco.

🔴 **Por que a seção 4 existe em todo status, e não só no vigente.** Duas outras
seções desta spec prometem uma saída que sem ela não teria endereço: a §7.2 diz
que um contrato `'aprovado'` com valor errado só sai por `encerrar_contrato`
(dívida 162), e a §4.8 diz que a tela *"troca o botão 'Apagar' por 'Cancelar
contrato' quando `analisado_em` não é nulo"* (dívida 164). **Sem o botão, as
duas promessas ficariam sem lugar**: o contrato aprovado com o valor errado e o
rascunho devolvido ficariam presos na lista para sempre — visíveis, não
editáveis, não apagáveis e sem desfecho —, e a única saída documentada exigiria
um `curl` na RPC.

⚠️ **E a seção 5 desta ficha é a fase 2** (plano de cobrança, aditivos). A
numeração fica com **quatro** aqui, e a spec da fase 2 acrescenta a quinta —
**não** renumera as quatro.

### 9.4 Gating — e o predicado que NÃO se reusa

🔴 **`podeGerirContrato(vinculo, contrato)` é função nova**, em
`app/src/lib/contratos.ts`, com **duas** pernas de alçada (dono **ou**
`gerir_contratos`) e a **mesma** perna de setor de `podeAbrirProjeto`
(`lib/vendas.ts:265-285`).

⚠️ **Não reusar `podeAgirSobrePedido` nem `podeAbrirProjeto`**: os dois olham
`aprovar_desconto`, que é **outro verbo**. Reusar mostraria o botão habilitado a
quem levaria `42501` — o defeito exato que a fase anterior já pagou uma vez (o
achado C4 citado em `PedidosDoEspaco.tsx:173`). O docblock da função nova diz,
em uma linha, por que ela existe separada — senão o próximo leitor "simplifica"
as três num predicado só.

⚠️ **Conveniência, não segurança** (`PedidosDoEspaco.tsx:59-62`): quem decide é
o banco. Gating errado não abre brecha; ele **mente para o usuário**.

### 9.5 Serviços e hooks

- **`app/src/lib/services/contratos.ts`** — `listarContratos(espacoId,
  situacao)`, `criarContrato`, `atualizarContrato`, `apagarContrato`
  (rascunho), e as cinco RPCs por `supabase.rpc(...)`, mais
  `desfazerAvisoDeEncerramento(contratoId)`, que é a **única** que passa
  `p_data: null` (§9.3). **Nenhuma checagem de permissão do lado do app** —
  molde do docblock de `services/projetos.ts:8-16`.
- **`services/pedidos.ts`** ganha `criarContratoDoPedido(pedidoId)` e o `select`
  de `listarPedidos` ganha **um** nível aninhado para o contrato — **e as
  colunas vão NOMEADAS**, no fim da constante `COLUNAS`
  (`services/pedidos.ts:135`), depois de `projeto:pedido_projetos(...)`:

  ```
  , contrato:contratos(id, numero, status)
  ```

  🔴 **A lista de três colunas é um conserto: a redação anterior dizia "ganha um
  nível aninhado" e NÃO dizia quais colunas.** Uma especificação de `select` sem
  a lista deixa duas saídas erradas abertas, e as duas já aconteceram neste repo:
  **(a)** alguém escreve `contratos(*)`, e a linha do pedido passa a trafegar
  `valor_periodo`, `parecer` e `motivo_encerramento` de todo contrato numa tela
  que só quer saber **se existe** — dado sensível (dívida 157) viajando para uma
  tela que não o mostra; **(b)** alguém omite `status`, e aí
  `contratoVivoDoPedido` (logo abaixo) **não tem o campo pelo qual filtra** —
  `find((c) => c.status !== 'cancelado')` sobre objetos sem `status` devolve o
  **primeiro** elemento, que é exatamente o `[0]` que esta seção existe para
  proibir, e **em silêncio**.
  ⚠️ **E o custo de tipo é imediato:** o `.select<Query extends string>` do
  PostgREST-js faz o parse da query **em tempo de compilação**
  (`services/pedidos.ts:126-134`); uma projeção sem colunas nomeadas não dá erro
  — ela **infere errado** e só quebra quando alguma anotação tenta casar contra
  o resultado. **As três colunas são o mínimo e o máximo:** `status` é o que a
  pura lê, `numero` é o que o rótulo mostra (*"contrato #12"*), `id` é para onde
  o link vai.

  🔴 **E ele volta como ARRAY, não como objeto** — a relação é reversa a partir
  de chave composta, e o PostgREST serializa como lista. Quem tipar como objeto
  recebe `undefined` **em tempo de execução, com o TypeScript verde**. É a
  armadilha literal que `0055` documentou para `pedido_projetos` (§9.5 daquela
  spec).
  ⚠️ **A string do `select` é UMA literal, sem concatenação com `+`**
  (`services/pedidos.ts:126-136`).

  🔴 **E o consumo é `contratoVivoDoPedido(p.contrato)`, NUNCA `p.contrato[0]`.**
  Este é um conserto, e o defeito era real: `uq_contrato_por_pedido_vivo` é um
  índice **parcial** (`status <> 'cancelado'`, §4.4), então **um pedido pode ter
  dois contratos** — um cancelado e um vivo — e o array vem com os dois, **em
  ordem não especificada**. `[0]` pegaria **arbitrariamente** o cancelado, e a
  tela do pedido mostraria *"contrato #12 — cancelado"* ao lado de um contrato
  vigente que ela não sabe que existe; pior, o botão **"Gerar contrato"** ficaria
  escondido (*"já tem contrato"*) apontando para o errado, ou reapareceria e a
  RPC devolveria o vivo por noop — os dois comportamentos incoerentes com o que
  o usuário vê. **Não existe cláusula `order by` que resolva isso do lado do
  PostgREST sem uma segunda decisão** (qual ordem? por criação? e se houver dois
  cancelados?), e é por isso que a resposta é um **filtro por predicado**, no
  mesmo idioma da regra do banco:

  ```ts
  // app/src/lib/contratos.ts -- pura, testada em §10.1.
  export function contratoVivoDoPedido<T extends { status: StatusContrato }>(
    contratos: readonly T[] | null | undefined,
  ): T | undefined {
    return contratos?.find((c) => c.status !== 'cancelado');
  }
  ```

  ⚠️ **`find`, e não `filter(...)[0]`:** o índice único garante que existe **no
  máximo um** vivo, então o primeiro que casa **é** o único; escrever `filter`
  sugeriria que pode haver dois e convidaria alguém a decidir qual. **A função é
  a única leitora da relação** — nenhum componente indexa o array direto, e a
  dívida 166 registra que só o teste dela protege isso.
- 🔴 **`criarHooksCrud` SERVE aqui, ao contrário da fase anterior.**
  `contratos` tem PK `id` de coluna única, então satisfaz
  `T extends ComId` (`app/src/lib/hooks/crud.ts:6-8`) — o problema da `0055` era
  chave composta. **Mas `montarOtimista` é próprio, não `baseOtimistaEspaco`**:
  o helper (`crud.ts:51-59`) preenche `atualizado_em`, que esta tabela não tem
  (§4.3).
- ⚠️ **As cinco RPCs NÃO passam por `criarHooksCrud` e não têm update
  otimista**: mostrar "aprovado" e reverter depois que o banco recusou por
  alçada seria mentir sobre autorização — mesma regra que a fase 1 de Vendas
  aplicou a aprovar/cancelar. São `useMutation` próprios, invalidando a chave de
  contratos **e** a de pedidos no `onSuccess` (a de pedidos porque o botão da
  outra tela muda de estado).
- **`app/src/types/database.ts`** ganha as duas tabelas e as cinco RPCs.
  ⚠️ **Escrito à mão** — dívidas 93/110/153 se repetindo. Registrada de novo,
  não consertada.

### 9.6 Antes de a migration ser aplicada

As telas degradam por **`ehTabelaAusente`**, que **já reconhece os cinco
códigos** (`tabelaAusente.ts:27-36`), inclusive `PGRST202`/`42883` de função
ausente — a fase anterior pagou esse conserto e esta apenas colhe. **Nenhuma
mudança é necessária ali**, e o caso do §10.1 é uma reafirmação, não uma
extensão.

O cartão honesto é o de sempre: *"Esta área ainda não foi publicada nesta
empresa. Fale com quem cuida do sistema."*, com os botões escondidos.

---

## 10. Verificação e aplicação em produção

Política vigente (`CLAUDE.md`, `docs/HARNESS.md`, memória
`feedback-testes-de-fumaca-volt`): **unit nas puras + um teste de migração
enxuto + UM smoke de browser por fase.** Nada de simular ponteiro, arrasto ou
hover.

⚠️ **Regra dura em todo `expect` negativo: âncora positiva na mesma prova**
(cinco verdes falsos numa noite, 29/08). "Foi recusado" só vale acompanhado de
"e quem devia conseguir, conseguiu".

🔴 **E uma regra nova, que nasceu de um defeito medido nesta spec: NENHUMA DATA
FIXA NOS TESTES DESTA FASE.** A redação anterior tinha um caso que encerrava um
contrato em **`25/09`** — uma data escrita à mão — e a guarda 7, escrita na
mesma rodada, recusa `p_data > current_date` com `22023`. **O caso e a guarda
que a rodada acabara de escrever se contradiziam**, e o teste passaria ou
falharia **conforme o dia em que fosse executado**: verde até 25/09, vermelho
depois, e verde de novo no ano seguinte por quatro meses. Toda data destes
testes é **relativa ao relógio do teste** — `current_date - interval '1 day'`,
`current_date + interval '30 days'`, `date_trunc('month', current_date)` — e a
tela usa `page.clock.setFixedTime` no smoke, como `vendas.spec.ts` já faz.
⚠️ **Vale também para as fixtures**: `data_inicio`, `data_fim` e
`vigente_desde` de cada cenário são construídos a partir de `current_date`, e o
docblock do arquivo diz isso na primeira linha.

### 10.1 Unit das puras — `app/tests/contratos.spec.ts`

- **`normalizarDiaDeVencimento(n)`**: `31` → **`28`**; `10` → `10` (âncora);
  `0` → `1`; `null` → `10` (o default). 🔴 **O par `31 → 28` contra `10 → 10` é
  a prova inteira** — sem ele, um clamp que devolvesse 28 sempre passaria.
- **`situacaoDoContrato(contrato, hoje)`**: `'vigente'` com `data_fim` daqui a
  200 dias → `'vigente'`; daqui a 30 (com `aviso_dias = 90`) → `'a_vencer'`;
  ontem → `'vencido'`; `status = 'encerrado'` com `data_fim` no futuro →
  **`'encerrado'`** (o gravado vence o derivado — é §4.2 inteira); `data_fim`
  nulo → `'vigente'`, **nunca** `'vencido'`.
  🔴 **E o par de `vigente_desde` (§6.4):** `'vigente'` com `vigente_desde`
  daqui a 11 dias → **`'a_iniciar'`**, e o **mesmo** contrato com
  `vigente_desde = hoje` → `'vigente'` (âncora). Mais a borda que o derivado
  existe para pegar: `vigente_desde` no futuro **e** `data_fim` dentro do
  `aviso_dias` → **`'a_iniciar'`**, nunca `'a_vencer'`.
  🔴 **E o par do AVISO (§8.3):** o **mesmo** contrato vigente e em curso, com
  `aviso_encerramento_em` daqui a 30 dias → **`'encerramento_avisado'`**; com
  `aviso_encerramento_em` **ontem** → **`'encerramento_vencido'`**; e **sem
  aviso** → `'vigente'` (âncora). ⚠️ **O aviso vence os outros derivados na
  mesma linha** — um contrato que vence em 30 dias **e** tem aviso para daqui a
  10 mostra o aviso, porque é a informação que muda o que alguém faz hoje. O
  teste fixa essa precedência com um contrato que satisfaz os dois.
  🔴 **E os QUATRO ESTADOS QUE FALTAVAM, um caso cada** (§7.1): `'rascunho'` →
  **`'rascunho'`**; `'em_analise'` → **`'em_analise'`**; `'aprovado'` →
  **`'aprovado'`**; `'cancelado'` → **`'cancelado'`**. Em todos, **com
  `data_fim` ONTEM na mesma linha** — é essa metade que faz a asserção valer
  alguma coisa: sem ela, uma implementação que calculasse o derivado antes de
  olhar o `status` devolveria `'vencido'` para um rascunho e o caso passaria
  igual.
  ⚠️ **Por que a versão anterior estava errada:** ela fixava o retorno de
  **dois** dos seis estados — `'vigente'` (com os cinco derivados) e
  `'encerrado'`. Nos outros quatro a função não tinha comportamento
  especificado **nem prova**, e um `switch` sem os `case` (ou um `default`
  devolvendo `'vigente'`) passaria a suíte inteira — o defeito só apareceria na
  coluna Situação da lista (§9.2), com um contrato cancelado exibindo selo de
  vigência. É literalmente o buraco que o caso `'em_analise'` de
  `desfechoDoContrato` fechou logo abaixo, e a irmã dele tinha **quatro**.
  🔴 **Com estes quatro, `situacaoDoContrato` passa a ter os SEIS estados do
  enum fixados**, no mesmo padrão que `desfechoDoContrato` já cumpria — e é essa
  simetria entre as duas puras que o próximo leitor confere quando o enum
  crescer.
- **`podeGerirContrato(vinculo, contrato)`** (§9.4): membro comum → `false`;
  o mesmo com `gerir_contratos` → `true` (âncora); dono → `true`; **quem tem
  `aprovar_desconto` e NÃO `gerir_contratos` → `false`** 🔴 (é o par que impede
  a regressão de reusar o predicado de Vendas); com o verbo, em contrato de
  **outro setor** → `false`.
- 🔴 **`desfechoDoContrato(contrato, hoje)`** — a tabela da seção 4 da ficha
  (§9.3) como função pura, devolvendo `'encerrar' | 'cancelar' | 'apagar' |
  'registro'`. ⚠️ **Ela responde "qual é a saída deste contrato", não "o que a
  seção 4 desenha"** — e por isso `'apagar'` é o retorno que faz a **seção 4
  renderizar `null`** e a **seção 1** mostrar o botão (§9.3). Um teste que
  esperasse `'nada'` aqui estaria testando o componente, não a regra.
  **Ela existe porque a regra tem quatro ramos e é a MESMA de §8.2**
  — deixá-la solta no JSX é o convite para a tela e a RPC divergirem, que é o
  defeito que §9.4 chama de *"mentir para o usuário"*. Provas, uma por ramo
  **mais** as duas bordas que importam: `'vigente'` com `vigente_desde` ontem →
  `'encerrar'`; **o mesmo contrato com `vigente_desde` amanhã → `'cancelar'`**
  🔴 (o par que prende a dívida 163 na tela, espelho do que §10.2 caso 8 prende
  no banco); `'aprovado'` → `'cancelar'`; 🔴 **`'em_analise'` → `'cancelar'`**;
  rascunho com `analisado_em` preenchido → `'cancelar'`; rascunho com
  `analisado_em` **nulo** → `'apagar'` (âncora: sem ela, um `return 'cancelar'`
  para todo rascunho passaria); `'encerrado'` e `'cancelado'` → `'registro'`.

  🔴 **O caso `'em_analise'` é um conserto, e a ausência dele era um buraco de
  regressão.** A tabela da §9.3 exige **"Cancelar contrato"** nesse estado desde
  sempre — é um dos quatro que a linha do meio nomeia —, e a lista de provas
  **não o exercitava**. Uma implementação que esquecesse o `case 'em_analise'`
  (ou um `switch` que o deixasse cair num `default` errado) passaria **verde**, e
  o defeito só apareceria na tela: um contrato em análise **sem nenhuma saída**,
  travado até alguém analisá-lo — enquanto a policy de `delete` já o proíbe de
  ser apagado (§4.8) e a RPC de encerrar o aceita (guarda 5 de §8.2 só recusa
  `'encerrado'` e `'cancelado'`). ⚠️ **É o par exato de "a tela recusa o que a
  RPC permite"**, o inverso do defeito de §9.4 — e igualmente uma mentira ao
  usuário.

  ⚠️ **E os SEIS estados do enum têm prova aqui, não cinco** — `'rascunho'` (nos
  dois modos), `'em_analise'`, `'aprovado'`, `'vigente'` (nos dois modos),
  `'encerrado'` e `'cancelado'`. É a checagem que o próximo leitor faz quando o
  enum crescer: **estado sem prova é estado sem desfecho na tela.**
- 🔴 **`contratoVivoDoPedido(contratos)`** (§9.5) — **o conserto do `[0]`**, e as
  provas são as quatro que separam as duas implementações: `[cancelado, vigente]`
  → **o vigente** (é este que um `[0]` erraria, e por isso o cancelado vem
  **primeiro** no arranjo); `[vigente]` → o vigente (âncora positiva);
  `[cancelado]` → **`undefined`**; `[]` e `null` → `undefined`. ⚠️ **O primeiro
  caso é a prova inteira** — sem ele, `return contratos?.[0]` passa nos outros
  três.
- **`rotuloDePeriodicidade`**, **`rotuloDeMotivo`** e **`rotuloDeSituacao`**:
  cada valor → o texto; um valor desconhecido → o **próprio valor**, nunca
  string vazia (a tela não esconde dado que não entendeu).
- **`ehTabelaAusente`** — reafirmação: os cinco códigos → `true`, **e** um erro
  de rede genérico → `false` (âncora, sem a qual uma função que respondesse
  `true` sempre passaria).

⚠️ **O que NÃO está aqui, e é o corte:** `totalPrevistoDoContrato` e
`cobrancasAtingidasPor` — as duas puras que a spec única tinha para o plano de
cobrança. Elas **não existem nesta fase**, porque não há cobrança. A spec da
fase 2 as retoma **com o desenho refeito** (a segunda delas nasceu de um achado
de auditoria, e o que ela resolve some junto com o plano).

### 10.2 Migração em PGlite — `app/tests/migration-0057.spec.ts`

Molde de `app/tests/migration-0055.spec.ts`, com `bancoComMigrationsReais`,
`criarUsuario`, `comoUsuario`, `erroDe` de `app/tests/helpers/pglite-rls.ts`,
tudo sob o papel `authenticated`. Cenário base **igual ao da fase anterior**
(dono, um vendedor sem verbo, um gerente com verbo, dois setores) **mais** um
gerente com `gerir_contratos` — reusar a montagem é o que mantém o teste enxuto.

⚠️ **Todas as datas são relativas ao relógio do teste** (a regra do topo de
§10).

**Oito casos, e o teto é este.**

1. 🔴 **O verbo existe e o Admin o tem.** `enum_range(permissao_cargo)` tem
   **onze** valores e `'gerir_contratos'` está entre eles; **zero** cargos
   `protegido` sem o verbo; **e a âncora positiva:** um cargo **não** protegido
   criado antes continua **sem** o verbo (o backfill é `where protegido` — sem
   esta perna, um `update` sem `where` passaria verde e sobrescreveria escolha
   de cargo do cliente, que é o I3 da `0050`).
2. 🔴 **Os dois caminhos da D1 dão a MESMA linha.** Pedido de R$ 30.000
   aprovado, 30/60 → `criar_contrato_do_pedido` devolve um uuid e a linha tem
   `valor_periodo = 30000.00` (= `sum(pedido_parcelas.valor)`, a asserção que
   prova que **não** houve recálculo), `periodicidade = 'unica'`,
   `setor_id` = o **do pedido**, `status = 'rascunho'`, `numero` **nulo**.
   🔴 **E `objeto` = as descrições dos `pedido_itens` juntadas na `ordem`**
   (§5.2) — com o pedido montado com **dois** itens, para que a asserção prove a
   junção **e a ordem**, não só "não é nulo".
   **E o avulso:** um insert com os mesmos valores produz linha equivalente em
   todas as colunas menos `pedido_id`, `titulo` e `objeto` — **as três que o
   caminho A monta e o avulso digita** (§5.3). **Sem este par, as duas
   linguagens da D1 divergem e ninguém percebe.**
3. 🔴 **A máquina de estados, pelo lado do cliente** (nasce vermelho):
   - `update contratos set status = 'em_analise'` num rascunho, com o verbo →
     **passa** (é a única transição do cliente);
   - `update ... set status = 'vigente'` num rascunho → **`42501`** (o
     `WITH CHECK`), e o status continua `'rascunho'`;
   - 🔴 **`update` qualquer coisa numa linha `em_analise` → ZERO LINHAS
     AFETADAS e SUCESSO** (o `USING` **recorta a linha**), **e a releitura na
     mesma prova mostra o campo com o valor ANTIGO**;
     ⚠️ **a redação anterior esperava `42501` aqui, e ela nasceria vermelha na
     primeira execução.** RLS **filtra** em `update` e `delete` — o `USING` tira
     a linha do alcance do comando e o Postgres responde sucesso com
     `affectedRows = 0`; **só o `WITH CHECK` levanta**. Está registrado como
     armadilha do projeto no `CLAUDE.md` (05/09) porque o mesmo erro apareceu
     **duas vezes em dois dias, em specs diferentes**. E as **duas** metades são
     obrigatórias: sem a releitura, um `update` que falhou por **outro** motivo
     (coluna fora do grant, predicado de setor, gatilho) também devolve zero
     linhas e o teste passa verde pela razão errada. É exatamente o par que o
     `delete` de contrato `vigente`, abaixo, já escrevia certo;
   - `update contratos set numero = 7` num rascunho → **`42501`** (grant de
     coluna), **e** o mesmo usuário **consegue** editar `titulo` na mesma prova
     (âncora — sem ela, a lista de quatorze colunas pode estar errada nos dois
     sentidos e a suíte passa verde);
   - `insert` citando `aprovado_por` → **`42501`**; **e** o mesmo insert **sem**
     citá-la → **passa** (âncora);
   - 🔴 **`insert` citando `pedido_id` → `42501`** (grant de coluna, §4.9),
     **e** o mesmo insert sem citá-la → passa (âncora). ⚠️ **É a prova de que a
     porta lateral está fechada:** sem ela, quem tem `gerir_contratos` cria um
     avulso vinculado a pedido arbitrário e pula todas as guardas de
     `criar_contrato_do_pedido`;
   - 🔴 **`update contratos set aviso_encerramento_em = <amanhã>` num rascunho →
     `42501`** (grant de coluna). O aviso é da RPC, e sem esta prova a coluna
     nova entra no `grant update` num refactor e nada grita;
   - 🔴 **A TROCA DE CLIENTE, e ela é um PAR — a perna 0 do gatilho (§4.6):**
     num rascunho **gerado de pedido** (`pedido_id` não nulo), `update contratos
     set cliente_id = <outro cliente do mesmo espaço>` → **`42501`**, e
     `cliente_id` **continua o do pedido**; no **mesmo** `update` sobre um
     rascunho **avulso** (`pedido_id` nulo) → **passa**, e a linha fica com o
     cliente novo. ⚠️ **As duas metades são obrigatórias**: sem a negativa, um
     contrato do Cliente A vira contrato do Cliente B **guardando o `pedido_id`
     de A** e nenhuma FK reclama; sem a âncora positiva, uma defesa escrita larga
     demais (um `revoke update (cliente_id)`, a saída óbvia e errada) **passa
     verde e quebra o caminho avulso**, onde corrigir o cliente do rascunho é o
     uso normal do campo;
   - `delete` de rascunho → passa; de contrato `vigente` → **zero linhas
     afetadas** (a policy recorta) **e** a linha continua lá;
   - 🔴 **`delete` de rascunho DEVOLVIDO** (o que voltou de
     `analisar_contrato(false)`, com `parecer` e `analisado_em` preenchidos) →
     **zero linhas afetadas**, e a linha — **com o parecer** — continua lá. O
     par que prende a perna nova da policy é este contra o `delete` de rascunho
     nunca analisado, que passa.
4. 🔴 **O gatilho de congelamento, e o sinal de verde falso.** Com a GUC
   desligada, um `update` numa linha `aprovado` **por dentro do banco** (fora de
   policy, como `postgres`) → **`42501`**; a mesma instrução **com**
   `set_config('contratos.motor','on',true)` → **passa** (âncora).
   ⚠️ **Apague o corpo do gatilho e este caso tem de ficar vermelho.**
   - 🔴 **E a exceção do `set null`, que é o outro lado do mesmo gatilho:**
     com um contrato **`vigente`** apontando para um pedido, um setor e um
     usuário, **e sem GUC nenhuma**, `delete from setores where id = ...`,
     `delete from pedidos where id = ...` e o `delete` da linha de `auth.users`
     **todos passam**, e a linha do contrato fica com as três colunas **nulas**,
     com valor, status e datas **intactos**. Contra eles, a âncora negativa na
     mesma prova: um `update contratos set setor_id = <outro setor>` sem GUC na
     mesma linha → **`42501`**. 🔴 **Sem este par, o gatilho volta a quebrar
     `auth.admin.deleteUser`** — a armadilha do Bloco B2 da `0032` por outra
     porta (§4.6, item 4).
   - ⚠️ **E a sétima coluna de vínculo tem prova própria:** apagar o usuário que
     **avisou** o encerramento (`aviso_encerramento_por`) → passa, e
     `aviso_encerramento_em` **continua lá**. Sem ela, `c_vinculos` pode
     esquecer a coluna nova e ninguém descobre até um `deleteUser` em produção.
5. 🔴 **`criar_contrato_do_pedido`, e as quatro provas no mesmo caso:**
   - **o status, e são TRÊS:** sobre um **rascunho** → `42501`; sobre um
     **cancelado** → `42501`; sobre o **aprovado** → sucede (âncora).
     ⚠️ **O cancelado é o que pega o erro provável** — a guarda escrita como
     `= 'rascunho'` em vez de `<> 'aprovado'` passa nos outros dois;
   - **o clique duplo:** a segunda chamada devolve **o mesmo uuid** e
     `count(*) from contratos = 1`;
   - 🔴 **e o pedido com DOIS contratos, que é a borda do índice parcial:**
     depois de cancelar o contrato gerado (`encerrar_contrato`), uma terceira
     chamada **cria um segundo contrato** — `count(*) = 2` para o mesmo pedido,
     um `'cancelado'` e um `'rascunho'` —, e o índice **não** reclama. É a
     situação que o `[0]` de §9.5 erraria, provada no banco;
   - **a alçada, e o caso que PROVA a divergência de verbo:** o gerente que tem
     **`aprovar_desconto` e não `gerir_contratos`** chama a RPC no pedido do
     setor dele → **`42501`**, zero contratos; o gerente com `gerir_contratos` →
     sucede (âncora). 🔴 **É este cenário, e não outro:** testar com "vendedor
     sem verbo nenhum" daria verde mesmo se o implementador copiasse o predicado
     de Vendas;
   - **o setor:** gerente com `gerir_contratos` e escopo `setor` chama num
     pedido de **outro setor** → `42501`, **e** sucede no do setor dele (âncora).
6. 🔴 **A numeração, a aprovação e o parecer obrigatório.**
   `analisar_contrato(c, true, 'ok')` num contrato `em_analise` →
   `status = 'aprovado'`, `numero = 1`, `aprovado_por` = o chamador; um segundo
   contrato aprovado → `numero = 2`; **um contrato DEVOLVIDO (`false`) volta a
   `'rascunho'` com `parecer` preenchido e `numero` NULO** — e o próximo aprovado
   ganha `numero = 3`? **Não: ganha `2`** se o devolvido nunca foi numerado.
   🔴 **É esta a asserção:** a sequência **não** tem buraco. E aprovar um
   `rascunho` direto → `42501`.
   ⚠️ **A devolução tem de SUCEDER, e isso é asserção própria** — não um efeito
   colateral do caso: ela atualiza uma linha `em_analise`, que é **não-rascunho**,
   e sem `set_config('contratos.motor','on',true)` **antes do `if`** (§6.2) o
   gatilho a mata com `42501`. Um teste que só exercitasse o ramo aprovado
   passaria verde com metade do `6.2` quebrada.
   - 🔴 **O PARECER, nos DOIS ramos** (guarda 6, §6.2): `analisar_contrato(c,
     true, null)` → **`22023`**, e o contrato continua `'em_analise'` **sem
     número** (a asserção do número é o que prova que a guarda correu **antes**
     do efeito); `analisar_contrato(c, true, '   ')` (só espaços) → **`22023`**;
     `analisar_contrato(c, false, null)` → **`22023`**, e o contrato continua
     `'em_analise'` (não voltou a rascunho). Contra os três, a âncora que já está
     no caso: com parecer, **passa**. ⚠️ **Sem o caso dos espaços, um
     `p_parecer is not null` passa verde** e a aprovação sem justificativa entra
     por dois espaços.
   - 🔴 **O DESFECHO NULO** (guarda 7, §6.2 — a doutrina de §4.7.0):
     `analisar_contrato(c, null, 'parecer valido')` → **`22023`**, e as **três**
     asserções que provam que nada aconteceu: o contrato continua
     `'em_analise'`, `numero` continua **nulo** e **`analisado_em` continua
     NULO**. ⚠️ **A asserção sobre `analisado_em` é a que importa mais**, e não é
     redundante com a do status: sem a guarda, o nulo caía no ramo **`else`**, o
     contrato voltava a `'rascunho'` **com `analisado_em` carimbado**, e a policy
     `contratos_delete` (§4.8) o tornava **inapagável para sempre**. Contra ela,
     a âncora na mesma prova: `analisar_contrato(c, false, 'parecer valido')` →
     **`'rascunho'` com `analisado_em` preenchido** — que é o mesmo efeito, mas
     **decidido por alguém**.
7. 🔴 **Assinatura, vigência e o `greatest`.** Registrar a assinatura da
   `'empresa'` num contrato `aprovado` → status continua `'aprovado'`;
   registrar a do `'cliente'` → `'vigente'`, e `vigente_desde` = **`data_inicio`
   quando ela é futura** (âncora: com `data_inicio` no passado, é
   `current_date`). Re-registrar a `'empresa'` com outra via → **uma** linha
   (o `on conflict`), com a via nova **e o `arquivo_path` antigo preservado**
   quando o novo vem nulo. `insert` direto em `contrato_assinaturas` por
   qualquer um dos atores → **`42501`** (nenhuma policy de escrita, e `insert`
   sem policy **levanta** — é o `WITH CHECK` ausente, não um `USING`), **e** o
   `select` funciona para os três (âncora: a tabela existe e é legível).
   - 🔴 **AS NEGATIVAS DE ARGUMENTO — quatro guardas, CINCO provas** (guardas
     6–9 de §6.4, a doutrina de §4.7.0), todas no contrato `'aprovado'`:
     `p_parte = 'testemunha'` → **`22023`**; `p_nome = null` → **`22023`**;
     `p_nome = '   '` (só espaços) → **`22023`**; `p_via = 'pombo'` →
     **`22023`**; `p_assinado_em = null` → **`22023`**. **O nome tem duas
     provas** porque a guarda é `btrim`, e sem a dos espaços um
     `p_nome is not null` passa verde — é o mesmo par que o parecer do caso 6.
     Em todas as cinco, **`count(*) = 0` em `contrato_assinaturas` e o contrato
     continua `'aprovado'`** — é essa segunda metade que prova que a guarda
     correu **antes** do `insert`. A âncora positiva é a primeira asserção deste
     caso, que já está aqui.
     ⚠️ **É `erroDe(...)` comparando `22023`, nunca `toBeTruthy()`:** sem as
     guardas as cinco chamadas falham do mesmo jeito — o nome nulo e a data nula
     com **`23502`**, o nome em branco e as duas listas inválidas com
     **`23514`** —, e um teste escrito como *"deu erro"* **passa verde com as
     quatro guardas ausentes**. É o código do erro que prende o conserto.
     🔴 **Por que este caso precisava disto:** ele era o único da suíte **sem
     negativa nenhuma de parâmetro**, num arquivo cujo §4.7.0 exige *"cada perna
     de nulo com negativa própria em §10.2, senão remover a perna num refactor
     deixa a suíte verde"*. A spec violava a própria doutrina no caso 7.
8. 🔴 **Encerramento, cancelamento e o aviso — o caso que concentra o que a
   terceira auditoria pegou.** ⚠️ **Nenhuma data literal aqui:** `hoje` é
   `current_date`, e tudo o mais é `hoje ± interval`.
   - **encerrar um contrato vigente e em curso** (`vigente_desde = hoje - 90`,
     `data_fim = hoje + 90`), com `p_data = hoje - 5` e
     `p_motivo = 'rescisao'` → `status = 'encerrado'`, `encerrado_em = hoje - 5`,
     `motivo_encerramento = 'rescisao'`, `encerrado_por` = o chamador;
   - 🔴 **encerrar um contrato `aprovado` que nunca vigorou, E COM
     `data_inicio` NO FUTURO** — que é a forma do caso real: redigido hoje para
     começar dia 1 do mês que vem, cliente desiste hoje.
     `data_inicio = hoje + 20`, `p_data = hoje` (**anterior** a `data_inicio`) →
     `status = 'cancelado'`, não `'encerrado'` (§8.2), **e a instrução SUCEDE**,
     com `encerrado_em = hoje` e `motivo_encerramento` preenchidos.
     ⚠️ **A data futura em `data_inicio` é a metade da asserção, não cenário
     decorativo:** com `data_inicio` no passado o caso passaria verde **por cima
     de uma guarda 7 quebrada**. Este caso prende **duas** coisas de uma vez: o
     `check` `contratos_encerramento_coerente` (§4.3), que escrito só sobre
     `'encerrado'` mata isto com `23514`, e o piso da guarda 7 (§8.2), que
     escrito sobre `data_inicio` mata com `22023`;
   - 🔴 **a terceira porta do mesmo caminho: um contrato `'vigente'` com
     `vigente_desde` no FUTURO** (assinado hoje para começar em `hoje + 11`),
     encerrado com `p_data = hoje` → **`'cancelado'`**, não `'encerrado'`
     (§8.2, §6.1). ⚠️ **É a asserção que prende a dívida 163 dentro desta RPC:**
     quem lesse `status = 'vigente'` literalmente gravaria `'encerrado'` num
     contrato que não vigorou um único dia. Contra ela, a âncora: o **mesmo**
     contrato com `vigente_desde` no passado → **`'encerrado'`**;
   - **as três negativas de COMPARAÇÃO da guarda 7, uma por perna** (a perna de
     nulo tem prova própria, logo abaixo)**:** no contrato **vigente e
     em curso**, `p_data = hoje + 30` → **`22023`** (o **teto comum**: não
     existe desfecho datado no futuro, §8.2); no mesmo contrato, `p_data`
     **anterior a `vigente_desde`** → **`22023`**; no contrato que **nunca
     vigorou**, `p_data` **anterior a `criado_em`** → **`22023`**. E as duas
     âncoras positivas na mesma prova: `p_data = hoje` **passa** nos dois tipos
     de contrato;
   - **a segunda perna da guarda 6:** `p_motivo = 'vencimento'` num contrato
     `'aprovado'` → **`22023`**, e o mesmo `'vencimento'` num contrato vigente e
     em curso → **passa** (âncora);
   - 🔴 **AS DUAS NEGATIVAS DE NULO** (§4.7.0), no contrato vigente e em curso:
     `p_motivo = null` (com `p_data = hoje`) → **`22023`**, e `p_data = null`
     (com `p_motivo = 'rescisao'`) → **`22023`**. Em ambas, o contrato continua
     `'vigente'` com `encerrado_em` **nulo**. ⚠️ **E a asserção é sobre o CÓDIGO,
     não só sobre "falhou":** as duas chamadas falham de um jeito ou de outro —
     sem as pernas de nulo, o motivo morre com **`23514`** (o `check` da coluna)
     e a data com **`23514`** do `contratos_encerramento_coerente`. **Um teste
     escrito como `expect(erro).toBeTruthy()` passaria verde com as duas guardas
     ausentes**; é `erroDe(...)` comparando `22023` que prende o conserto. A
     âncora positiva é a primeira asserção deste caso, que já está aqui;
   - **encerrar duas vezes** → **`42501`** na segunda, e a primeira intacta;
   - 🔴 **O AVISO (`programar_encerramento`), e as cinco provas dele:**
     - num contrato vigente e em curso, `p_data = hoje + 60`,
       `p_motivo = 'rescisao'` → **`status` continua `'vigente'`**,
       `encerrado_em` continua **nulo**, e as quatro colunas de aviso estão
       preenchidas. ⚠️ **A asserção sobre `status` e `encerrado_em` é o caso
       inteiro** — é ela que separa este desenho do defeito que ele conserta
       (§8.1);
     - `p_data = hoje` → **`22023`** (aviso é para data futura, §8.3), e
       `p_data = hoje - 1` → **`22023`** (âncora da mesma guarda);
     - num contrato **`'aprovado'`** (nunca vigorou) → **`42501`** (guarda 5), e
       no vigente em curso → passa (âncora);
     - **avisar duas vezes** reprograma: a segunda chamada com `hoje + 90` deixa
       `aviso_encerramento_em = hoje + 90` e **uma** linha, sem erro;
     - **desfazer:** `p_data = null` → as **quatro** colunas voltam a nulas, e o
       contrato continua `'vigente'` com `encerrado_em` nulo (âncora: desfazer
       não desfecha nada);
   - 🔴 **e o aviso morre com o desfecho:** num contrato **com aviso**,
     `encerrar_contrato` → `status = 'encerrado'` **e as quatro colunas de aviso
     nulas**. ⚠️ **Sem esta asserção, o `check`
     `contratos_sem_aviso_apos_desfecho` derruba o encerramento com `23514`** e
     o teste diria só "falhou" — a asserção existe para o próximo leitor saber
     **por quê** as quatro linhas do `update` de §8.2 não são opcionais.

⚠️ **Os casos 3, 4, 5, 6, 7 e 8 DEVEM nascer vermelhos** — asserção antes da
guarda existir. Regra 1 do `docs/HARNESS.md:144`; o vermelho pré-guarda vai
**colado literalmente** no relatório da fase.

**O que este arquivo NÃO prova, de propósito** (dívida 69, corte do dono em
03/09, mantido): isolamento entre espaços, cascade de `espacos`, os arquivos de
rollback, e **o `alter default privileges`** — `pg_default_acl` depende dos
papéis do Supabase e não sobrevive ao PGlite (§4.10, asserção 9). **Escrito no
docblock**, para ninguém supor cobertura que não existe.

### 10.3 O que **não** ganha teste, e por quê

- **A ordem dos gatilhos em `contratos`.** Há **um** só.
- **`permissoes.spec.ts`.** Ele já cobre o verbo novo sem mudança nenhuma: o
  teste *"todo verbo tem ponto de aplicação"* varre as pastas e acha
  `gerir_contratos` na `0057`. **`MOTOR_PENDENTE` continua vazia.**
- **O bucket do Storage.** Não há como testar policy de `storage.objects` em
  PGlite (o schema `storage` não existe lá). Fica no roteiro manual, passo 4.

### 10.4 UM smoke de browser — `app/tests/visual-empresa/contratos.spec.ts`

Rede mockada no molde de `vendas.spec.ts` (`page.clock.setFixedTime` +
`page.route` por endpoint), com `**/rest/v1/contratos*` e
`**/rest/v1/contrato_assinaturas*`. `goto` em `/__preview/empresa-contratos`.
**Nenhum clique de mutação** — as ações são RPC, e a política de fumaça desta
casa não cobre mutação nem formulário.

⚠️ **`setFixedTime` não é conforto, é a regra do topo de §10 aplicada ao
navegador:** os selos derivados (**"vence em N dias"**, **"encerra em DD/MM"**)
são função do relógio, e um mock com datas fixas sem relógio fixo é um teste que
muda de resultado sozinho.

Asserções:

1. a lista monta e mostra os contratos do mock, com número, cliente e valor;
2. 🔴 **o seletor da D3, que é o elemento memorável da fase:** o padrão mostra
   **só os em andamento** (o encerrado do mock **não** aparece);
   `?situacao=encerrados` mostra **o encerrado** e **não** os em andamento
   (âncora positiva na mesma prova). **Render puro a partir do mock e da URL,
   sem interação nenhuma**;
3. 🔴 **os selos derivados:** um contrato com `data_fim` dentro do `aviso_dias`
   mostra **"vence em N dias"**; outro, com `data_fim` folgado, **não** mostra
   (âncora). É o `6.4` inteiro provado sem agendador nenhum;
4. 🔴 **o selo do aviso:** um contrato com `aviso_encerramento_em` no futuro
   mostra **"encerra em DD/MM"** e **continua aparecendo no recorte "em
   andamento"** (as duas coisas na mesma asserção — é §8.1 na tela); um contrato
   com aviso **no passado** mostra **"encerramento vencido"**;
5. o item **Contratos** está na nav, nomeado — **e sem asserção de contagem
   aqui**: quantos itens a nav tem depende de `espacos_onde_posso('gerir_pessoas')`
   (11 sem Hierarquia, 12 com — `nav-por-permissao.spec.ts:71,103`), e repetir a
   contagem num arquivo que não controla aquela RPC é como se cria a 23ª
   asserção frágil de §9.1.
   ⚠️ **A dívida 87** registra que `__preview` nunca casa
   `pathname.startsWith(item.para)`, então a **topbar não é prova de nada aqui**
   — não repetir a asserção que a fase Comercial teve de mover.

### 10.5 Portão de fecho, que não se corta

`npm run lint` (zero avisos `jsx-a11y`), `npm run build`, e as três suítes **em
série, uma por vez** — **nunca `npm test`**, que roda as três juntas: a contenção
pelo mesmo dev server produziu 174 e 128 falsas falhas em 27/08 e **uma** falha
sensível a tempo em 28/08 (`CLAUDE.md`). Ler a linha `N failed` e **nunca** o
exit code de um `| tail`.

**E a lista de atualizações obrigatórias** — cada uma é um teste que **fica
vermelho até ser feita**, e isso é o sinal certo:

| O quê | Onde |
|---|---|
| `VERBOS_DO_ADMIN_HOJE` ganha `'gerir_contratos'` | `app/tests/migration-0050.spec.ts:78` |
| Checkboxes de verbo: 10 → **11** | `criar-cargo-uma-etapa.spec.ts:173`, `visual/hierarquia.spec.ts:122` |
| Contagens de nav, o limite de laço e os 2 índices | as 22 + 1 + 2 de §9.1 |
| `PERMISSOES` e `ROTULO_PERMISSAO` | `app/src/lib/permissoes.ts:43-79` |

⚠️ **A dívida 118** registra que `visual-empresa` precisou de **cinco rodadas**
para vir limpa no fecho da fase 1 de Vendas. **Orçar isso no plano** — é tempo de
relógio, não regressão.

Mais a **sonda de compilação** do `docs/HARNESS.md:106-133`: listar todo
`as unknown as` e todo `as X` sobre resultado de consulta nos arquivos da fase,
removê-los, rodar `npx tsc -b` de dentro de `app/`, colar o que gritou e
restaurar, **com âncora positiva na mesma rodada**. Alvo garantido aqui:
`contratos.ts` consome **cinco RPCs** e o `select` de `pedidos.ts` ganha **mais
um nível** de aninhamento — que é exatamente o lugar do array de §9.5.

### 10.6 Aplicação em produção — e ela tem DUAS transações

**As migrations NÃO vão a produção com a fase.** Aplicar exige autorização
explícita do dono **na hora, naquela conversa** (dívidas 70/77).

Quando ele autorizar, o rito não tem atalho:

1. **Ensaio a seco primeiro** — imprimir a lista de instruções que o aplicador
   separou e conferir **uma a uma** contra o arquivo. Foi assim que se pegou a
   `0019` descartando em silêncio todo comando precedido de comentário (14
   reportadas, 24 reais).
2. 🔴 **DUAS transações, nesta ordem, e a segunda só depois de a primeira
   COMMITAR.** `0056` (uma instrução) e **depois** `0057`. Rodar as duas na
   mesma transação devolve **`55P04`** no meio da aplicação — é o motivo de a
   `0053` existir, e a `0057` só descobriria isso na primeira policy que cita o
   verbo.
3. **Instrução por instrução**, conferindo `rowCount` de cada uma, dentro de
   `BEGIN/COMMIT` (o pooler 5432 é session mode). **Nunca o arquivo inteiro numa
   query só** — a `0018` respondeu `COMMIT ok` sem mudar nada.
4. **Prova por comportamento, não por log:** reler o banco (as **duas** tabelas,
   `relrowsecurity` ligado, as policies contadas em `pg_policy` — **quatro** em
   `contratos` e **uma** em `contrato_assinaturas` —, o gatilho em `pg_trigger`,
   as **sete** funções: **seis** com `EXECUTE` só para `authenticated` e a de
   gatilho **sem `EXECUTE` para ninguém**) e, pelo PostgREST, um `select`
   que devolve lista e um `rpc('encerrar_contrato')` como não-autorizado que
   devolve `42501`.
5. 🔴 **As duas provas que só esta fase precisa:**
   - **o enum, antes e depois:** `select unnest(enum_range(null::public.permissao_cargo))`
     traz **dez** antes da `0056` e **onze** depois. Sem a foto de antes, "onze"
     não prova nada;
   - **o Admin de uma empresa REAL:** `select permissoes from public.cargos
     where protegido` — todas as linhas contêm `gerir_contratos`. É o backfill,
     e nenhum `select` de catálogo prova que ele rodou.
6. **A prova do grant de coluna**, que é o defeito mais provável desta fase:

   ```sql
   select grantee, privilege_type, column_name
     from information_schema.column_privileges
    where table_schema = 'public' and table_name = 'contratos'
      and grantee in ('authenticated','anon')
    order by privilege_type, column_name;
   ```

   **Espera-se:** `INSERT` em **15** colunas, `UPDATE` em **14**, e
   **`numero`, `aprovado_por`, `motivo_encerramento`, `pedido_id` e as quatro
   `aviso_encerramento_*` em nenhuma das duas**. `anon` não aparece.
7. **Arquivos em ASCII puro**, pooler `aws-1-sa-east-1`, credenciais pelo
   `tail -1` do arquivo de credenciais (o primeiro `sbp_` é o revogado).
8. **O gate do Storage é SEPARADO** (§6.5) e pode ficar para depois — a fase
   funciona sem ele, com o campo de anexo escondido.

⚠️ **`pgcrypto` vive em `extensions` na produção e em `public` no PGlite**
(`CLAUDE.md`): as funções desta fase **não** geram uuid por dentro (os defaults
das tabelas fazem isso) — mas se alguma passar a gerar, é `extensions.`.

---

## 11. Riscos, em ordem de dano

1. 🔴 **A ordem das duas migrations.** Aplicar a `0057` sem a `0056`, ou as duas
   na mesma transação, devolve `55P04` **no meio da aplicação em produção**.
   Defesa: a asserção 5 do Bloco I (que morre com mensagem legível em vez de
   `55P04`), o cabeçalho dos dois arquivos, e o passo 2 de §10.6.
2. 🔴 **Cinco RPCs `security definer`, e uma delas encerra compromisso.** Se uma
   guarda sumir num refactor, a função vira operação universal. Defesa: as cinco
   guardas comuns na **mesma ordem** nas cinco, o **parâmetro único de
   identidade** (`0054:449-451`), a função de alçada extraída (§4.7.1) e os
   casos 5–8 do teste.
   🔴 **E a forma de sumiço que já se repetiu TRÊS vezes nesta spec: a guarda
   que está escrita e não roda, porque o parâmetro veio nulo.** Ela é pior que a
   guarda ausente — passa em revisão. Defesa: a **doutrina do nulo (§4.7.0)**,
   que manda a perna `is null` vir explícita e primeiro, e as negativas de nulo
   dos casos 6, 7 e 8, que comparam o **código** do erro (`22023`) e não só
   "falhou".
3. 🔴 **O grant de coluna de `contratos`**, e ele falha **silenciosamente nos
   dois sentidos**: coluna esquecida na lista → o campo para de salvar com
   `42501`; coluna a mais → a trilha de auditoria vira ficção. Defesa: a
   asserção 8 do Bloco I (com as duas pernas), o caso 3 do teste e o passo 6 de
   §10.6. ⚠️ **E ele evapora com um `grant ... on all tables`** — dívida 148,
   irmã da 131, sem nenhuma defesa em código.
4. 🔴 **O desfecho datado, que já produziu um defeito** (§8.1). A tentação de
   deixar `encerrar_contrato` aceitar data futura volta a cada leitor que achar o
   aviso "burocracia demais" — e ela reintroduz exatamente o bug: contrato
   encerrado meses antes de acabar. Defesa: o teto **comum** da guarda 7, a
   guarda 5 de `programar_encerramento`, o `check`
   `contratos_sem_aviso_apos_desfecho`, e as três negativas de comparação **mais
   as duas de nulo** do caso 8.
5. **O gatilho com uma perna só** (§4.6): a GUC sozinha autoriza qualquer
   alteração vinda de qualquer função `definer` desta fase. Um bug dentro de uma
   delas que mexesse noutro contrato passa. Defesa: as cinco RPCs mexem **só** na
   linha que travaram com `for update`, e o caso 4 prova a fronteira.
   ⚠️ **E ele tem uma segunda saída, pequena e nomeada:** a exceção do
   `set null` (item 4 de §4.6), sem a qual apagar usuário, setor ou pedido
   devolveria `42501`. Ela deixa passar **zerar** um dos sete vínculos, nunca
   trocá-lo nem mexer em valor, status ou data. Dívida 161, e o caso 4 prova os
   dois lados.
6. **O registro de assinatura sem provedor** (§6.3) pode ser **lido como prova**
   por quem não leu esta spec. Defesa: a dívida 144, o texto **na própria tela**
   (*"registro interno — não substitui assinatura eletrônica qualificada"*) e o
   `comment on table`.
7. 🔴 **A junta com a fase 2, que é o risco novo do corte.** Quatro colunas
   (`valor_periodo`, `periodicidade`, `dia_vencimento`, `indice_reajuste`)
   nascem **sem nenhum leitor**, e coluna sem leitor é coluna que ninguém
   percebe estar errada. Se a fase 2 demorar, o cliente terá meses de dado
   digitado que nada valida além do `check`. Defesa: o significado fixado no
   `comment on column`, o teste do caminho A que prova a herança
   (`valor_periodo = sum(parcelas)`), e a **dívida 169** — que é a que eu levaria
   ao dono se a fase 2 for adiada mais de uma fase.
8. **`contratos` é legível por todo membro do espaço**, com valores (§4.8).
   É a dívida 72/82/157 de novo, e continua sendo desenho — mas aqui a linha traz
   `valor_periodo` de **todos** os clientes da empresa.
9. **`supabase/schema.sql` continua desatualizado** (reflete até a `0025`) e a
   lacuna cresce com duas tabelas. PARTE 7 do roadmap; não bloqueia.
10. **`gate-frontend-design.sh` não foi encontrado em 01/09** (dívida 7).
    Escrever `impeccable` no brief das tarefas de UI (`docs/HARNESS.md:338-355`);
    **não confiar no hook**.

---

## 12. Dívidas que esta fase registra

Entram em `docs/ROADMAP-EMPRESA.md` na numeração **141–169** (a última hoje é a
140, `ROADMAP:2573`), em seção nova *"Da fase Contratos 1 — o ciclo de vida
(05/09)"*. **A fase 2 continua em 170**, e a lista dela já está escrita na spec
própria — as duas numerações não se cruzam.

⚠️ **As 165–169 nasceram do corte e da terceira auditoria**: são o **preço** dos
consertos desta rodada, não defeitos remanescentes.

| # | Resumo |
|---|---|
| 141 | **As `0056`/`0057` não estão aplicadas em produção**, e **a ordem entre elas é obrigatória** (`55P04`). A prova de que o verbo entrou no Admin é comportamental (§10.6, passo 5), não de catálogo |
| 142 | 🔴 **`gerir_contratos` cria E aprova (`6.2`)** — não há segregação entre quem redige e quem aprova. O conserto é um segundo verbo, e um segundo verbo é **outro par de migrations**. É a primeira pergunta que eu levaria ao dono |
| 143 | 🔴 **O bucket `contratos` do Storage é gate próprio do dono** — bucket + 3 policies, molde do `notas` (aplicado em 25/08). Sem ele, `arquivo_path` fica nulo e o anexo do documento assinado **não existe** |
| 144 | 🔴 **Não há provedor de assinatura eletrônica (`6.3`)** — sem hash, sem carimbo de tempo, sem certificado, sem não-repúdio. O que existe é registro interno. A fase própria e **exatamente o que mudaria** estão em §6.3 |
| 145 | **Não há agendador:** o aviso D-90 (`6.4`) é derivado na leitura e **ninguém é notificado**. Nenhum e-mail, nenhum push |
| 146 | **Nada encerra contrato sozinho no vencimento** (`6.7`): "vencido" é selo derivado; encerrar é ato humano com motivo |
| 147 | **`dia_vencimento` é limitado a 28**, e um contrato vindo de pedido cuja primeira parcela vence dia 31 grava 28 — divergência silenciosa entre a parcela e o combinado. ⚠️ **Ela só produz efeito na fase 2**, quando alguém gerar cobrança |
| 148 | 🔴 **Os grants de COLUNA de `contratos` evaporam com um `grant ... on all tables in schema public`**, sem erro nenhum — irmã da 131 e da advertência da `0021:212`. **Nenhum código impõe isso**; a defesa é a proibição escrita |
| 149 | **A dívida 119 foi cobrada de novo:** o verbo novo obrigou a mexer na lista do Admin (`migration-0050.spec.ts:78`) e nas duas contagens de checkbox. Continua sem fonte única |
| 150 | **22 asserções de contagem de nav em 9 arquivos, mais 1 limite de laço e 2 de posição** (§9.1) — o preço fixo de cada aba nova. Um helper `TOTAL_DE_ITENS_DA_NAV` resolveria; não foi feito aqui |
| 151 | **O predicado de alçada+setor foi EXTRAÍDO para as RPCs e CONTINUA COPIADO nas policies** (§4.7.1), por performance (`in (select ...)` é InitPlan; função por linha não é). A assimetria é deliberada e tem de sobreviver ao próximo "simplificador" |
| 152 | **Sem `atualizado_em`** nas duas tabelas novas — mesma razão das dívidas 75, 84, 109 |
| 153 | **Os tipos das duas tabelas e das cinco RPCs em `database.ts` são escritos à mão** — dívidas 93/110 repetidas |
| 154 | **Editar rascunho não deixa rastro.** A trilha começa na análise: quem mudou o valor de um rascunho três vezes antes de enviar não aparece em lugar nenhum |
| 155 | **`indice_reajuste` é texto livre** — não há tabela de índices nem série histórica; o sistema **não calcula** reajuste. ⚠️ **Nesta fase nem registra percentual**: só o nome do índice, e nada o lê |
| 156 | **Contrato não tem itens** — o objeto é texto livre, espelho de `pedido_itens.descricao` (dívida 123: não há catálogo de produtos neste banco) |
| 157 | **`contratos` é legível por todo membro do espaço, com valores** — transversal como `projetos` e `oportunidades`, mas com o valor de cada cliente à vista |
| 158 | **`renovacao_automatica` é um booleano que não renova nada** — registro do combinado, insumo do `9.4` (setor 9, fora desta fase) |
| 159 | **Não há versionamento de minuta nem cláusula padrão** (`17.1`) — o setor 17 (Jurídico) está **fora de escopo** por decisão do dono |
| 160 | **`supabase/schema.sql` continua desatualizado** e a lacuna cresce com duas tabelas |
| 161 | 🔴 **O gatilho de congelamento tem uma exceção para o `set null` das FKs (§4.6, item 4)**, e ela é acoplada por lista: `c_vinculos` precisa nomear **exatamente** as sete colunas com FK `on delete set null`. FK nova sem entrada lá faz `auth.admin.deleteUser`, apagar setor e apagar pedido voltarem a falhar com `42501`. A brecha aceita em troca: uma função `definer` pode **zerar** um vínculo sem a GUC (nunca trocá-lo, nunca mexer em valor ou status). ⚠️ **E o gatilho ganhou uma SEGUNDA responsabilidade, a perna 0:** contrato com `pedido_id` não troca de `cliente_id` (§4.6, §4.9). O custo é operacional e fica registrado aqui — **um rascunho gerado a partir do pedido errado não se conserta editando o cliente**: apaga-se o rascunho e gera-se de novo pelo pedido certo. E o custo de desenho é que o gatilho deixou de fazer uma coisa só; o preço de separá-lo em dois seria uma pergunta de ordem de gatilho que §10.3 diz não existir |
| 162 | 🔴 **Contrato que passou do rascunho não tem conserto de valor nem de prazo** (§7.2, §9.3): o cliente não alcança a linha (o `USING` exige `rascunho`) e **não há aditivo nesta fase**. A saída é **cancelar e redigir outro**, perdendo o número e a trilha. ⚠️ **É a maior restrição prática do corte**, e a fase 2 a desfaz com `registrar_aditivo_de_contrato`; o conserto do contrato `'aprovado'` (que nem aditivo resolve) continua sendo uma transição `aprovado → rascunho` com parecer, numa fase futura |
| 163 | 🔴 **`status = 'vigente'` não quer dizer "em vigor hoje"** (§6.4, §7.1): quem começa no futuro fica `'vigente'` com `vigente_desde` à frente, e "a iniciar" é **derivado** porque não há agendador para virar a chave. **Todo consumidor — a fase 2 e Faturamento inclusive — tem de ler `vigente_desde`**; um `where status = 'vigente'` cru fatura contrato que ainda não começou |
| 164 | **Rascunho devolvido não se apaga** (§4.8): a policy de `delete` exige `analisado_em is null`, para o autor não apagar a própria reprovação. Livrar-se dele exige `encerrar_contrato` (vira `'cancelado'`), e a tela troca "Apagar" por "Cancelar contrato" (§9.3, seção 4). O que resta de dívida é o ritual: sair de um rascunho devolvido custa motivo e data, e o registro fica para sempre |
| 165 | 🔴 **Não existe desfecho datado no futuro** (§8.2, guarda 7, teto comum): nem encerramento nem cancelamento aceitam `p_data > hoje`, porque `encerrado_em` é a data de um **fato**. A antecipação tem uma porta só — `programar_encerramento` (§8.3) —, e ela **não desfecha nada**. Quem tentar registrar hoje um encerramento de amanhã leva `22023` |
| 166 | 🔴 **A relação `pedido → contrato` volta como ARRAY e pode ter DUAS linhas** — um cancelado e um vivo, porque `uq_contrato_por_pedido_vivo` é índice **parcial** (§4.4). O consumo é `contratoVivoDoPedido` (§9.5), **nunca `[0]`**, e a única coisa que impede o `[0]` de voltar num refactor é o teste dela (§10.1). Nada no banco nem no PostgREST recorta isso por nós |
| 167 | 🔴 **Ninguém efetiva um encerramento avisado** (§8.3): chegada a data, o selo vira *"encerramento vencido — efetive"* e o contrato continua **vigente** até alguém clicar. É a dívida 145/146 pela terceira porta — **neste sistema o calendário não age**. A tela compensa entregando o formulário pré-preenchido |
| 168 | **`programar_encerramento(p_contrato, ..., p_data := null)` DESFAZ o aviso** — sobrecarga de parâmetro em vez de uma sexta RPC (§8.3). Aceitável porque "aviso sem data" não é caso legítimo do domínio, e a tela chama os dois modos por funções de serviço diferentes. ⚠️ **E não há histórico de avisos**: reprogramar sobrescreve, e quem avisou duas vezes só deixa o segundo |
| 169 | 🔴 **Quatro colunas nascem SEM LEITOR:** `valor_periodo`, `periodicidade`, `dia_vencimento` e `indice_reajuste` são registro do combinado, e **nada no banco as lê** até a fase 2 (`6.5`/`6.6`). Coluna sem leitor é coluna que ninguém percebe estar errada. Se a fase 2 for adiada mais de uma fase, isto vira a pergunta ao dono: *guardar dado que nada usa, ou esconder os campos até lá?* |

---

## 13. Assumido, revisar — o que o dono **não** decidiu

> Cada bloco é uma pergunta que teria ido a `AskUserQuestion`. Reverter antes da
> implementação é barato; o custo depois está anotado.

**1. O contrato carrega SETOR?**
· Assumido: **sim** — `contratos.setor_id`, herdado do pedido ou escolhido no
avulso, com a perna de setor em cinco RPCs e três policies.
· Por quê: sem ele, um gerente de escopo `setor` enxerga e **encerra** contrato
de outro setor — e a fase 1 de Vendas fechou esse eixo em quatro lugares
justamente porque *"as duas brechas já medidas neste repo nasceram de um eixo
que existia e que uma policy não olhava"*.
· Descartado: transversal, como `projetos` e `oportunidades` (`0051:94-100`,
`0052:25-28`), que é o precedente **mais recente** e vai na direção oposta.
· Custo de reverter: **médio hoje** (uma coluna, uma perna em oito lugares),
**alto depois** — e mais alto ainda depois da fase 2, que herda o mesmo eixo em
mais duas RPCs.

**2. Quem aprova é quem redige?**
· Assumido: **sim** — `gerir_contratos` faz as duas coisas, **e a fase 2 não
acrescenta verbo nenhum** (§4.1).
· Por quê: um segundo verbo custa **outro par de migrations** (`55P04`), e a
revelação de preferência do dono na fase anterior foi *"menos risco de travar
venda legítima"* (D2 daquela fase). O controle fica **detectivo**: a tela mostra
quem redigiu e quem aprovou, lado a lado.
· Custo de reverter: **médio** — o verbo novo é barato em SQL e caro em ritual
(duas migrations, três listas de teste, dois contadores de checkbox).

**3. `status` é enum, contra a doutrina da `0051`?**
· Assumido: **sim**, enum `status_contrato` de seis valores — e **os seis são
definitivos**, a fase 2 não acrescenta nenhum.
· Por quê, em uma frase: **rescisão é inexprimível por datas** (§4.2).
· Custo de reverter: **alto** — a máquina de estados inteira depende dele.

**4. `valor_periodo` é o valor de cada cobrança, não o total?**
· Assumido: **sim**, e o **nome da coluna** é a defesa.
· ⚠️ **E ela nasce nesta fase sem nenhum leitor** (dívida 169). A alternativa
era deixar as quatro colunas de dinheiro para a fase 2 — descartada porque
significaria `alter table` numa tabela com dado real e, pior, mexer no **grant
de coluna** em produção (`0021:212`).
· Descartado: `valor_total` com uma coluna `numero_de_parcelas` (duas fontes
para o mesmo número, e a terceira é a vigência) e `valor_total` com a
mensalidade derivada (divisão com resto, o problema do centavo de novo).
· Custo de reverter: **baixo hoje** (renomear coluna com a tabela vazia),
**alto depois** (dado real gravado sob duas interpretações).

**5. Um enum novo e quatro `check (x in (...))`?**
· Assumido: enum só para `status_contrato`; `periodicidade`, os **dois** motivos
(desfecho e aviso), `parte` e `via` em `text` + `check`.
· Por quê: acrescentar valor a um `check` é **uma** migration; a um enum, um
par. E as listas vão crescer.
· Custo de reverter: baixo nos dois sentidos.

**6. A assinatura tem duas partes fixas (empresa e cliente)?**
· Assumido: **sim**, PK `(espaco_id, contrato_id, parte)`.
· Por quê: cobre o caso normal com integridade de graça (uma assinatura por
parte, correção por `on conflict`).
· ⚠️ **Não cobre**: testemunhas, interveniente-anuente, contrato com três
partes. Os três existem no mundo.
· Custo de reverter: **médio** — trocar a PK por `id` + unique parcial, e a RPC
ganha um parâmetro.

**7. O documento assinado exige bucket novo (gate do dono)?**
· Assumido: **sim**, bucket `contratos`, molde do `notas`.
· Descartado: reusar o bucket `notas` (as policies dele são por transação —
`<espaco>/<transacao>/`, `services/anexos.ts:41-52` — e um contrato não é
transação; reusar exigiria reescrever policy de Storage em produção, que é
justamente o que não se faz de carona).
· Custo de reverter: baixo (a coluna fica nula e a UI esconde o campo).

**8. "Em andamento" inclui rascunho — e inclui contrato com aviso?**
· Assumido: **sim aos dois** — o recorte é por `status`, e só (§8.5).
· Por quê: rascunho parado é o que precisa aparecer; e contrato avisado **está
em vigor** durante o aviso prévio.
· Custo de reverter: baixo (é uma lista de status no serviço).

**9. "A iniciar" é derivado, e não um sétimo valor do enum?** (§6.4, §7.1)
· Assumido: **derivado** de `status = 'vigente' and vigente_desde > hoje`.
· Por quê, em uma frase: **não há agendador** para virar a chave no dia do
início, e estado materializado sem quem o reconcilie é a armadilha de
`metas.status`.
· Custo de reverter: **baixo hoje** (o enum nasce nesta migration; acrescentar
valor antes de aplicar não custa nada), **alto depois** (`alter type add value`
= outro par de migrations, `55P04`) — **e continuaria sem quem virasse a
chave**, que é a objeção de fundo. Dívida 163.

> As **quatro** abaixo entraram em 05/09, com o corte em duas fases e a terceira
> auditoria. A **10** é a que mais muda a cara do dado, e é a que eu levaria
> primeiro depois da 2.

**10. 🔴 O encerramento programado vira um AVISO com colunas próprias?** (§8.1)
· Assumido: **sim** — quatro colunas `aviso_encerramento_*`, uma RPC própria, e
**nenhuma mudança de estado**; `encerrar_contrato` passa a recusar data futura
nos dois desfechos.
· Por quê: gravar o desfecho com data futura fazia `status` virar `'encerrado'`
**no ato**, e o contrato sumia do filtro "Em andamento" e virava somente-leitura
**meses antes** de a prestação acabar — durante um período em que ele está,
de fato, em vigor.
· Descartado: **(a)** proibir data futura e não ter aviso nenhum (resolve o
defeito perdendo o fato: durante os 60 dias ninguém sabe que o contrato está de
saída); **(b)** gravar o desfecho e **derivar** o status a partir da data (faria
`status` deixar de ser lido literalmente pela segunda vez, e o recorte da lista
viraria um `or` de três condições).
· ⚠️ Custo: **ninguém efetiva o aviso** (dívida 167) e **não há histórico de
reprogramação** (dívida 168).
· Custo de reverter: **baixo hoje** (quatro colunas, uma RPC, um selo), **médio
depois** — as colunas seriam abandonadas com dado dentro.

**11. `p_data` nula desfaz o aviso, em vez de uma sexta RPC?** (§8.3)
· Assumido: **sim**, e a tela chama esse modo por uma função de serviço própria.
· Por quê: uma RPC a mais para um `update ... set aviso_* = null` custa função,
grant, asserção de contagem e teste; e "aviso sem data" **não é caso legítimo do
domínio**, então não há chamada honesta que caia na limpeza por engano.
· Custo de reverter: **baixo** — a RPC nova é vinte linhas, e a antiga passa a
recusar nulo.

**12. 🔴 O parecer passa a ser obrigatório NO BANCO?** (§6.2, guarda 6)
· Assumido: **sim**, `22023` quando `btrim(p_parecer)` é vazio, **nos dois
ramos**.
· Por quê: o texto e a tela já diziam "obrigatório" e **nada cobrava** — uma
chamada direta gravava aprovação sem justificativa, com a ficha exibindo um
parecer vazio ao lado de uma aprovação válida. **Regra obrigatória só existe
onde ela é recusada.**
· Descartado: deixar como regra de tela (é o estado que a auditoria pegou); e
`check (parecer is not null)` na tabela, que quebraria todo rascunho — o parecer
só existe **depois** da análise.
· ⚠️ Custo: uma devolução apressada agora exige texto. É o ponto.
· Custo de reverter: baixo (é um `if` na função).

**13. `contratoVivoDoPedido` filtra no cliente, e não no PostgREST?** (§9.5)
· Assumido: **sim** — função pura, `find(status !== 'cancelado')`.
· Por quê: o filtro embarcado do PostgREST exigiria um segundo parâmetro de
consulta fora da string literal do `select` (`services/pedidos.ts:126-136`), e
mudaria o comportamento do pai conforme o `!inner`; a função pura é **testável
sem rede** e diz a regra no mesmo idioma do índice parcial.
· ⚠️ Custo: nada no banco impede um `[0]` de voltar; só o teste dela. Dívida 166.
· Custo de reverter: baixo.

---

## 14. Fecho

Portão verde (§10.5), `RETOMAR-AQUI.md` e a memória da temporada atualizados, as
dívidas 141–169 registradas (§12), a divergência de plano (se houver) numa seção
própria do relatório (regra 4 do `docs/HARNESS.md:147`). **Push e aplicação em
produção só com o dono mandando.**

E, antes de qualquer implementação: **a §13, uma pergunta por vez** — começando
pela **2** (quem aprova é quem redige, dívida 142), pela **10** (o aviso de
encerramento), pela **1** (o contrato carrega setor) e pela **4** (o significado
de `valor_periodo`), que são as quatro que mais mudam o produto e as mais caras
de reverter depois.

⚠️ **E a fase 2 não emenda nesta sozinha.** O dono escolhe a próxima fase
(`CLAUDE.md`, regra 2). O que esta spec garante é que, quando ele escolher, a
fase 2 encontra o terreno pronto — e o que ela precisa saber está em
`docs/superpowers/specs/2026-09-05-contratos-fase2-design.md`, não aqui.

### Roteiro manual do dono — 6 passos, um por microprocesso

1. **Gerar dos dois jeitos** (`6.1`, D1). Em **Vendas → Pedidos**, num pedido
   aprovado, clicar **"Gerar contrato"**: o rascunho nasce em **Contratos** com
   o cliente, o **valor já descontado** (confira: é o total das parcelas, não o
   cheio) e o **setor do pedido**. Depois, em Contratos, **"Novo contrato"** e
   criar um **avulso**, escolhendo o cliente e digitando os valores. **Os dois
   têm de aparecer na mesma lista, com a mesma cara.** Se o avulso pedir um
   pedido, pare a fase — a D1 diz que ele nasce sozinho.
2. **A análise que devolve, e o parecer que não se pula** (`6.2`). No rascunho,
   **"Enviar para análise"**; depois **"Devolver"** com um parecer. O contrato
   **volta para rascunho**, o parecer aparece na ficha e **ele continua sem
   número**. Reenviar e **"Aprovar"**: agora ele ganha **o número 1**.
   **Se o devolvido tiver consumido um número, pare a fase** — sequência de
   contrato com buraco é a primeira coisa que um auditor pergunta.
   ⚠️ **E tente aprovar com o parecer em branco:** o botão tem de estar
   desabilitado, e se você conseguir gravar, **pare a fase** — é a guarda 6 de
   §6.2 ausente, e aprovação sem justificativa é trilha falsa.
3. **A assinatura, e o que ela não é** (`6.3`). Registrar a assinatura da
   **empresa** (nome, via "e-mail", data de ontem): o contrato continua
   **aprovado**. Registrar a do **cliente**: ele vira **vigente**. Confira que a
   ficha diz, em algum lugar visível, que **isto é registro interno e não
   substitui assinatura eletrônica qualificada** — se não disser, pare: é a
   dívida 144 virando promessa falsa.
4. **O anexo** (`6.3`, só se o gate do Storage estiver aberto). Anexar um PDF
   qualquer na assinatura do cliente e reabrir a ficha: o arquivo abre. **Se o
   gate não estiver aberto, o campo não pode nem aparecer** — botão que devolve
   erro é pior que botão ausente.
5. **A vigência e o aviso de vencimento** (`6.4`). Pôr `data_fim` para daqui a
   **60 dias** (com aviso de 90): a lista mostra **"vence em 60 dias"**. Pôr
   para daqui a **300**: o aviso **some**. **Se o aviso aparecer nos dois casos,
   pare** — o selo não está olhando `aviso_dias`.
6. **O encerramento que não some, e o aviso que não encerra** (`6.7`, D3).
   Primeiro o **aviso**: no contrato vigente, **"Avisar encerramento"** com
   motivo **rescisão** e data daqui a **60 dias**. O contrato tem de **continuar
   na lista de "Em andamento"**, com o selo **"encerra em DD/MM"**, e a ficha
   tem de continuar mostrando o botão **"Encerrar"**. 🔴 **Se ele sumir da lista
   ou virar "encerrado", pare a fase** — é exatamente o defeito que este desenho
   existe para consertar. Clique em **"Desfazer aviso"**: o selo some e nada
   mais muda.
   Depois o **encerramento de verdade**: **"Encerrar"** com motivo **rescisão**,
   **data de hoje** (o campo não pode aceitar data futura) e a obrigação
   *"confidencialidade por 5 anos"*. Depois: o contrato **sai da lista padrão**
   e aparece em **"Encerrados"** com motivo, data e as obrigações. **Se o
   contrato desaparecer da busca, pare a fase** — é a D3 sendo desfeita.
   ⚠️ **E note o que NÃO acontece nesta fase:** não há plano de cobrança para
   cancelar, e a caixa de confirmação **não** promete número nenhum de
   cobranças. Isso é a fase 2.
