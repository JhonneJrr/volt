# Fiscal — o regime, o tributo do documento e a retenção na fonte

> **Setor 11 do `docs/MAPA-DE-PROCESSOS.md`** — *Fiscal (tributos e NFS-e) → NFS-e
> e tributos apurados*.
> **Escopo desta fase: `11.1` parametrização fiscal · `11.2` cálculo de tributos ·
> `11.3` retenções na fonte.**
> `11.4` (emissão da NFS-e), `11.5` (escrituração e apuração) e `11.6` (obrigações
> acessórias) ficam **fora**, com o motivo escrito na seção 1.2.
>
> **Fase anterior:** Faturamento (`10.1`–`10.5`), migrations `0059`+`0060`,
> **implementada e ainda NÃO aplicada em produção na hora em que esta spec foi
> escrita** — a aplicação está marcada para a noite de 07/09. Esta spec trata a
> `0060` como **imutável**: nenhuma linha daquele arquivo é reescrita. O que esta
> fase faz com as quatro RPCs dela é **republicar por `create or replace` numa
> migration NOVA**, e a seção 4.10 é inteira sobre o preço disso.
>
> **HEAD em que esta spec foi escrita:** `594f238`.
> **Data:** 07/09/2026. ⚠️ **A data importa mais nesta fase do que em qualquer
> outra do projeto:** estamos dentro do primeiro ano da transição da reforma
> tributária, e uma alíquota escrita como constante hoje nasce com prazo de
> validade de três meses. Ver a seção 2.1.

---

## Sumário

| § | Assunto |
|---|---|
| 1 | Escopo — as quatro decisões do dono, e o que a fase acrescentou por necessidade |
| 2 | 🔴 A pesquisa de mercado, com fonte — é ela que decide o desenho |
| 3 | A arquitetura, e as três perguntas que ela responde |
| 4 | Schema — o par `0061` + `0062`, bloco a bloco |
| 5 | `11.1` Parametrização fiscal |
| 6 | `11.2` Cálculo de tributos |
| 7 | `11.3` Retenções na fonte |
| 8 | UI |
| 9 | Verificação — asserções, PGlite, unit e fumaça |
| 10 | Aplicação em produção — a janela, e a foto de antes e depois |
| 11 | Riscos, em ordem de dano |
| 12 | Dívidas que a fase abre |
| 13 | Assumido, revisar |
| 14 | O que o dono **não** decidiu |
| 15 | Roteiro manual do dono, com condições de parada |

---

## 1. Escopo — as decisões do dono, fechadas em 07/09

### 1.0 As quatro, literais

**F1 — O Volt NÃO emite NFS-e.** Ele calcula os tributos, monta os dados e, no
futuro, registra a nota emitida por fora. **Zero certificado digital, zero
credencial fiscal dentro do produto.**

**F2 — 🔴 O regime é parâmetro do espaço.** O Volt atende empresas de regimes
diferentes na mesma base e **a conta se ramifica**. Simples Nacional e Lucro
Presumido calculam de formas incompatíveis. Espaço **sem regime configurado**
é **fail-closed**, e a mensagem tem de ensinar o que fazer.

**F3 — Escopo `11.1` + `11.2` + `11.3`.**

**F4 — As retenções são calculadas e destacadas.** O dono pediu *"o título nasce
com o líquido"*; a pesquisa mostrou que o mercado faz diferente, **e o mercado
vence**. O desenho tem de entregar **o efeito que o dono quer** — o Painel não
promete dinheiro que não vai entrar — **sem perder o bruto**. Resposta na
seção 3.2.

### 1.1 🔴 A regra que governa tudo aqui

`CLAUDE.md`, primeira seção, ordem do dono de 06/09:

> **TUDO neste projeto segue o modelo de mercado atual.** […] **Se o caminho de
> mercado for mais caro, ele é o escolhido.** A fase fica maior e isso é aceito:
> **diga o tamanho, não corte o escopo sozinho.**
> ⚠️ **O sintoma de que a escolha está errada:** a justificativa fala de esforço,
> migration, tabela ou linha de código em vez de falar do negócio.

Esta spec foi escrita com essa régua na mão. **Toda justificativa da seção 13
("assumido, revisar") fala de negócio ou de norma citada — nenhuma fala de custo
de construir.** Onde o custo aparece, ele aparece como **tamanho declarado**
(seção 1.3), nunca como motivo.

### 1.2 O que fica FORA, e o motivo de cada um

| Microprocesso | Situação | Motivo — e ele é de domínio |
|---|---|---|
| `11.4` emissão da NFS-e | **NÃO COBERTO** | **F1.** Emitir NFS-e exige certificado digital A1/A3 da empresa dentro do produto, credencial do webservice de **cada município** (não há padrão nacional em vigor para NFS-e de todos os municípios), e responsabilidade por documento fiscal. O Volt não guarda credencial fiscal de ninguém. O documento é emitido no portal do município ou pelo contador. |
| `11.4` **registro** da nota emitida alhures | **FORA DESTA FASE**, e é decisão desta spec | F1 diz que o registro "entra **se couber no escopo F3**". **Não cabe:** número, data e link da NFS-e são atributos do **documento fiscal**, e o documento é o objeto do `11.4`. Nada em `11.1`–`11.3` precisa dele para calcular: a base de cálculo é a fatura, não a nota. Registrar a nota agora obrigaria a decidir **antes da hora** o que acontece quando o número da nota diverge da fatura, que é o problema central do `11.5`. **Dívida 214**, e é a primeira candidata da próxima fase Fiscal. |
| `11.5` escrituração e apuração | **NÃO COBERTO** | Apuração é **por período**, não por documento: exige fechamento mensal, compensação de créditos, DAS do Simples e DARF acumulado. Esta fase calcula o tributo **do documento**; somar os documentos do mês e fechar é outro processo, e ele depende de `13.3` (fechamento mensal), que também não existe. |
| `11.6` obrigações acessórias | **NÃO COBERTO** | EFD-Reinf, DCTFWeb, DIRF e — a partir de 2026 — as obrigações do IBS/CBS são **entregas a órgão público com layout, prazo e certificado**. Mesma família do `10.6` (envio ao cliente): o dado existe, quem entrega é a pessoa. ⚠️ Ver o risco R5: em 2026 **a dispensa de recolhimento do IBS/CBS é condicionada ao cumprimento da obrigação acessória**, e o Volt não a cumpre nem promete cumprir. |

### 1.3 🔴 O que a fase acrescentou por necessidade — e o tamanho, declarado

Três coisas não estavam no enunciado e **entram porque sem elas o escopo F3 não
fecha**. Cada uma vem com o tamanho, não com um pedido de corte.

**(a) 🔴 O documento do cliente JÁ EXISTE, e mora em `cliente_documentos` — é de
lá que o Fiscal lê.** 🔴 **A retenção federal só existe quando o tomador é pessoa
jurídica** (Lei 10.833/2003, art. 30: *"pagamentos efetuados por pessoas
jurídicas a outras pessoas jurídicas"*). Sem saber se o tomador é PJ, o `11.3`
não tem como decidir nada — **e quem responde é `public.cliente_documentos`**,
criada pela `0055` (`0055:653`, Vendas fase 2, **aplicada em produção**): tabela
irmã de `clientes`, com o documento **normalizado e validado por dígito
verificador** num gatilho `security definer`, índice único por
`(espaco_id, documento)`, e a coluna **`tipo`, `check (tipo in ('cpf','cnpj'))`**.

🔴 **NENHUMA coluna de documento nasce em `clientes`, e isso é decisão fechada.**
O cabeçalho da `0055` diz por quê, literalmente: *"Tabela irma de clientes porque
RLS e por LINHA, nao por coluna: aqui a leitura e so de quem tem escopo tudo.
Divida 78 fechada."* `clientes_select` (`0052:218-221`) libera a **linha inteira**
a todo membro do espaço — pôr o CPF numa coluna de `clientes` o exporia a
**todos**, reabrindo a dívida 78 e quebrando a condição de parada do roteiro
manual de Vendas (*"se o CPF aparecer para o funcionário de escopo `setor`, PARE
A FASE"*). **A RPC de cálculo é `security definer`: ela lê `cliente_documentos`
sem que o alcance de leitura pela TELA mude em nada.**

O que entra em `clientes` são **três colunas de POLÍTICA fiscal** — `municipio_ibge`,
`retencao_federal`, `iss_retido` (§4.5) —, **nenhuma delas dado pessoal**.
**Tamanho:** um `alter table` de três colunas nuláveis sem default (não reescreve
a tabela), três campos novos na ficha do cliente — **o campo de documento já
existe na tela** (`AddClienteDialog.tsx`, `salvarDocumento`) — e um teste.

**(b) O parâmetro fiscal é versionado por vigência.** Não é zelo: **a alíquota
muda todo ano da transição** (§2.1), e uma fatura emitida em dezembro de 2026
apurada com a alíquota de 2027 fica errada para sempre. **Tamanho:** a tabela de
parâmetros é *append-only* com `vigencia_inicio`, a leitura é sempre "a linha em
vigor **na data do fato gerador**", e a tela mostra o histórico.

**(c) As quatro RPCs da fase anterior são republicadas.** `emitir_fatura`,
`previa_de_fatura`, `cancelar_fatura` e `emitir_credito_de_fatura` passam a
conhecer tributo. Não há caminho que evite isso e mantenha a verdade: uma fatura
emitida sem apurar retenção cria um título a receber que promete dinheiro que
não vai entrar — **é exatamente o defeito que F4 existe para acabar**. §4.10 e
§10 tratam o preço, inclusive a janela de aplicação.

**O tamanho total da fase, declarado:** duas migrations (uma delas de ~1.400
linhas), **duas tabelas novas** (`parametros_fiscais`, `fatura_tributos`), **uma
tabela de referência** (`simples_faixas`), **dois enums**, **três colunas** em
`clientes`, **dois verbos** novos com concessão retroativa (`parametrizar_fiscal`
e `gerir_clientes` — §4.5), **quatro auxiliares**, **duas RPCs novas**, **quatro
RPCs republicadas**, **QUATRO policies de escrita republicadas** (duas da `0052`,
em `clientes`, e duas da `0055`, em `cliente_documentos` — §4.5), **uma página
nova** (sem aba nova — §8.1), e um bloco de retenção que multiplica lançamentos
por fatura. **Isto é maior que Faturamento.** Está declarado.

---

## 2. 🔴 A pesquisa de mercado, com fonte

Esta seção não é contexto: **é ela que decide o desenho**. Cada subseção termina
no que muda no schema.

### 2.1 🔴 Onde a reforma tributária está em setembro de 2026

**O ano de 2026 é o ano-teste.** A EC 132/2023 e a LC 214/2025 puseram em vigor,
já em 01/01/2026, alíquotas-teste de **CBS 0,9%** e **IBS 0,1%**, com **destaque
no documento fiscal de caráter informativo**.

🔴 **E o recolhimento é DISPENSADO em 2026** — LC 214/2025, **art. 348**: o
contribuinte fica dispensado do recolhimento desses valores em relação aos fatos
geradores ocorridos ao longo de 2026, **desde que cumpra corretamente as
obrigações acessórias** previstas na legislação (destaque de IBS e CBS no
documento e preenchimento correto de **CST** e **cClassTrib**). Quem não cumpre
**perde a dispensa e passa a recolher**.

O calendário que importa ao desenho:

| Ano | CBS | IBS | PIS/COFINS | ISS/ICMS |
|---|---|---|---|---|
| **2026** | 0,9% **informativa**, recolhimento dispensado (art. 348) — 🔴 **o Simples fica FORA** | 0,1% **informativa**, idem — 🔴 **idem** | **integrais** | **integrais** |
| 2027 | entra em vigor de fato; PIS/COFINS **extintos** | 0,05% estadual + 0,05% municipal | **extintos** | integrais |
| 2029–2032 | plena | sobe em degraus | — | ISS/ICMS caem em degraus |
| 2033 | plena | plena | — | extintos |

**O que isso decide no schema, e é o ponto inteiro:**

1. 🔴 **Nenhuma alíquota é constante no código.** `0,0065`, `0,03`, `0,009`,
   `0,001` e a alíquota do ISS são **colunas de uma linha de parâmetro com data
   de vigência**. Um `case when` com número literal dentro de uma função nasce
   errado em 01/01/2027, e o erro é silencioso: a conta continua fechando.
2. 🔴 **A leitura do parâmetro é pela DATA DO FATO GERADOR, nunca por `now()`.**
   Uma fatura de dezembro de 2026 creditada em fevereiro de 2027 apura pela linha
   de 2026. Uma função que leia "o parâmetro atual" reescreve a história a cada
   virada de ano.
3. 🔴 **CBS e IBS de 2026 são gravados com `recolhimento = 'informativo'` — no
   Lucro Presumido e no Lucro Real, e SÓ neles.** 🔴 **O Simples Nacional está
   FORA do ano-teste:** o art. 348 da LC 214/2025 exclui o optante do Simples do
   recolhimento e da apuração da alíquota-teste em 2026, e o destaque de IBS e
   CBS no documento fiscal só passa a ser exigido do Simples e do MEI em
   **04/01/2027**, pelo cronograma da **NT 2025.002** da NF-e. Em 2026 esses
   tributos continuam **dentro do DAS**, sem linha separada e sem guia própria.
   Calculá-los para o Simples inventaria uma obrigação que a lei não criou. A
   UI diz isso com todas as letras. Somá-los ao que a empresa deve pagar em 2026
   seria inventar uma dívida; omiti-los seria esconder do dono que a partir de
   2027 aquele número vira dinheiro. Os dois erros são graves e a coluna
   `recolhimento` é o que separa um do outro.
4. ⚠️ **A dispensa é condicionada, e o Volt não cumpre a condição** (`11.6` está
   fora). A tela **avisa**, não promete. Texto exato em §8.4.

**Fontes:**
[Agência Brasil — Reforma tributária entra em fase de testes em 2026](https://agenciabrasil.ebc.com.br/economia/noticia/2026-01/reforma-tributaria-entra-em-fase-de-testes-em-2026) ·
[Planning — Dispensa de recolhimento do IBS e CBS em 2026 (LC 214/2025, art. 348)](https://planning.com.br/dispensa-recolhimento-ibs-cbs-2026/) ·
[EY Brasil — IBS e CBS 2026: a importância do compliance nas obrigações acessórias](https://www.ey.com/pt_br/insights/tax/ibs-e-cbs-a-importancia-do-compliance) ·
[ConJur — O peso do descumprimento das obrigações acessórias da reforma em 2026](https://www.conjur.com.br/2025-out-08/peso-do-descumprimento-das-obrigacoes-acessorias-da-reforma-tributaria-em-2026) ·
[SEFAZ-ES — Ato Conjunto RFB/CG-IBS define as obrigações acessórias de IBS e CBS em 2026](https://sefaz.es.gov.br/Noticia/ato-conjunto-da-receita-federal-e-comite-gestor-do-ibs-define-obrigacoes-acessorias-para-ibs-e-cbs-em-2026) ·
[Tax Group — Alíquota-teste de IBS e CBS: guia completo](https://www.taxgroup.com.br/solutions/aliquota-teste-de-ibs-e-cbs-guia-completo-de-como-vai-funcionar/) ·
🔴 **sobre a exclusão do Simples do ano-teste:**
[e-Auditoria — DAS no Simples Nacional 2026: o que muda com IBS e CBS](https://www.e-auditoria.com.br/blog/das-no-simples-nacional-2026-o-que-muda-com-ibs-e-cbs/) ·
[Contmatic Simplifique — IBS e CBS na NF-e: campos obrigatórios e alíquotas 2026 (cronograma da NT 2025.002: Simples e MEI só em 04/01/2027)](https://simplifique.contmatic.com.br/blogs/ibs-cbs-nfe-campos-obrigatorios-agosto-2026) ·
[eSimples Auditoria — IBS e CBS no Simples Nacional](https://www.esimplesauditoria.com/ibs-e-cbs-simples-nacional)

⚠️ **Uma janela que fecha em 30/09/2026** e não é desta fase, mas é do dono:
empresas do Simples que quiserem recolher IBS/CBS pelo **regime regular** no 1º
semestre de 2027 têm o período de opção **de 1º a 30 de setembro de 2026**
(Resolução CGSN 186/2026). **Isso é uma decisão do dono com prazo de 23 dias**, e
está em §14.
Fonte: [CRC-SP — regras de transição para IBS e CBS](https://online.crcsp.org.br/portal/noticias/noticia.asp?c=9044) ·
[Contmatic Simplifique — Simples Nacional, IBS e CBS](https://simplifique.contmatic.com.br/blogs/simples-nacional-ibs-cbs-reforma-tributaria-2026)

### 2.2 As retenções federais — CSRF e IRRF

**CSRF — 4,65% (PIS 0,65% + COFINS 3% + CSLL 1%).** Lei 10.833/2003, arts. 30 a
36: os pagamentos efetuados **por pessoas jurídicas a outras pessoas jurídicas**
pela prestação de serviços profissionais (e da lista do art. 30) sofrem retenção
de 4,65% sobre o valor do pagamento, em **código único de DARF (5952)** desde a
Lei 13.137/2015.

**IRRF — 1,5%** sobre serviços caracterizadamente de natureza profissional
(RIR/2018, art. 714, lista de 40 itens), e **1%** sobre **limpeza, conservação,
segurança, vigilância e locação de mão de obra** (RIR/2018, art. 716).

🔴 **Os fatos geradores são DIFERENTES, e é isso que muda o desenho:**

| Retenção | Fato gerador | Consequência no Volt |
|---|---|---|
| **IRRF** | **pagamento OU crédito, o que ocorrer primeiro.** "Crédito" é o **registro contábil da obrigação** — a emissão da fatura já o produz. | O IRRF **nasce na emissão**. `fatura_tributos.fato_gerador = faturas.emitida_em::date`, regra `'credito_ou_pagamento'`. |
| **CSRF** | **só o pagamento efetivo.** | A CSRF é **previsão** na emissão e vira fato na baixa. `fato_gerador = vencimento` (previsto), regra `'pagamento'`. §7.3 diz como a baixa corrige. |

🔴 **A dispensa dos R$ 10,00 é uma GUARDA, não um detalhe.**
Lei 10.833/2003, **art. 31, §3º**, com a redação da Lei 13.137/2015: *"fica
dispensada a retenção de valor igual ou inferior a R$ 10,00, exceto na hipótese
de DARF eletrônico efetuado por meio do Siafi"*. Aplica-se à **soma das três
contribuições** (o 4,65% em código único), não a cada uma.
🔴 **E o valor comparado é o do PAGAMENTO efetuado pelo tomador** (arts. 30 e 31,
*caput*: *"pagamentos efetuados por pessoas jurídicas a outras pessoas
jurídicas"*), **não o de nenhuma fatia interna do prestador.** O tomador não
conhece o rateio por setor de quem lhe presta serviço: ele soma o que vai pagar
naquela data ao mesmo CNPJ e retém sobre isso. **O que isso decide:** o teste do
piso corre por `vencimento`, e o setor entra depois, só no rateio — §7.2.
⚠️ **Para o IRRF a norma é outra e a leitura de mercado diverge** — Lei
9.430/1996, art. 68, §1º veda **DARF de valor inferior a R$ 10,00**, o que na
prática produz **acumulação** e não dispensa. As duas leituras convivem no
mercado. **A spec não escolhe por intuição: vira parâmetro** (§5.2,
`irrf_regra_minimo`) e vai para §13 com as duas fontes, para o contador do dono
decidir.

**Fontes:**
[Jettax — Fato gerador das retenções federais](https://www.jettax.com.br/blog/fato-gerador-das-retencoes-federais/) ·
[Contábil Carlos — Retenção 4,65% (CSLL/PIS/COFINS) e 1,5% de IRF sobre serviços](https://www.contabilcarlos.com.br/boletim/retencao-465-csslpiscofins-e-finsocial-e-retencao-15-irf-sobre-servicos-62) ·
[Grupo King — IRRF prestação de serviços PJ: quando reter e como calcular](https://grupoking.com.br/irrf-prestacao-de-servicos-pj-quando-reter-e-como-calcular/) ·
[CRC-PI — Apuração de impostos retidos na fonte (PDF)](https://crcpi.org.br/wp-content/uploads/2023/08/APURACAO-DE-IMPOSTOS-RETIDOS-NA-FONTE.pdf) ·
[Contabeis.com.br — Serviços prestados por PJ: retenções de impostos](https://www.contabeis.com.br/artigos/738/servicos-prestados-pessoa-juridica-retencoes-de-impostos/)

### 2.3 Simples Nacional — a ramificação de F2 alcança F4

🔴 **Prestador optante pelo Simples Nacional NÃO sofre as retenções federais.**

- **IRRF:** dispensado — **IN RFB 765/2007, art. 1º**: é dispensada a retenção do
  imposto de renda sobre importâncias pagas ou creditadas a **pessoa jurídica
  optante pelo Simples Nacional**.
- **CSRF:** afastada — **Lei 10.833/2003, art. 32, inciso II** (não se aplica às
  optantes do Simples), coerente com a LC 123/2006, art. 13, §1º.
- **ISS:** 🔴 **a exceção.** *Mesmo* optante do Simples, **o ISS pode ser retido**
  pelo tomador quando a LC 116/2003, art. 3º (local da prestação) e art. 6º
  (responsabilidade tributária) e a lei do município assim determinarem. E quando
  há retenção de ISS, ela é **abatida do DAS** — não é tributo a mais.
- **A conta do Simples é outra bicho:** não há PIS, COFINS, ISS e CSLL separados —
  há **uma alíquota efetiva** aplicada sobre a receita bruta do mês, derivada da
  tabela do **Anexo** (III ou V para serviços) e da **RBT12** (receita bruta dos
  12 meses anteriores):
  `aliquota_efetiva = (RBT12 × aliquota_nominal − parcela_a_deduzir) / RBT12`.
  E **qual anexo** depende do **Fator R** = folha de salários dos 12 meses ÷
  RBT12: **≥ 28% → Anexo III**, **< 28% → Anexo V**.

**O que isso decide:** o parâmetro do Simples **não é uma alíquota**, é
`{anexo, rbt12, folha12}` — e a alíquota é **derivada**, por uma função pura, da
tabela de faixas do anexo (§4.4). ⚠️ E **RBT12 e folha12 mudam todo mês**: por
isso a linha de parâmetro é versionada e o contador cria uma nova a cada
competência. É a mesma versão por vigência da §2.1 servindo a outro dono.

**Fontes:**
[Econet — Retenção indevida de tributos na fonte pelo Simples Nacional](https://blog.econeteditora.com.br/retencao-indevida-de-tributos-na-fonte-pelo-simples-nacional/) ·
[Qive — Retenções do Simples Nacional: INSS, IRRF, CSLL e mais](https://qive.com.br/blog/simples-nacional-quais-as-retencoes-em-geral) ·
[Abordin — Empresas do Simples sofrem retenção na fonte quando prestam serviços?](https://www.abordin.com.br/post/empresas-do-simples-nacional-sofrem-retencao-na-fonte-quando-prestam-servicos) ·
[Contabilizei — Empresa do Simples Nacional retém IR?](https://www.contabilizei.com.br/contabilizei-responde/empresa-do-simples-nacional-retem-ir/)

### 2.4 ISS — municipal, por serviço, e por isso parametrizado

O ISS é de competência **municipal**: alíquota entre **2% e 5%** (LC 116/2003,
art. 8º-A, com a EC 37/2002 no piso), definida por **lei de cada município** e
variável **por item da lista anexa à LC 116** (o item `1.06`, `17.01`, etc.).
Não existe tabela nacional a embutir. **Quem parametriza é o contador da
empresa**, uma vez, com histórico por vigência.

O local do recolhimento é o do **estabelecimento prestador** (art. 3º, caput),
com **22 exceções** em que é o do tomador — e é nessas que a **retenção de ISS**
aparece.

**Fontes:**
[A Casa de Alice — ISS retido pelo tomador: regra, cálculo e responsabilidades](https://acasadealice.com.br/iss-retido-pelo-tomador/) ·
[Pedro Reis Consultoria — Retenção de impostos, empresas do Simples Nacional](https://pedroreisconsultoria.com.br/retencao-de-impostos-empresas-do-simples-nacional/)

### 2.5 🔴 Bruto × líquido — o que os ERPs realmente fazem (F4)

O dono pediu *"o título nasce com o líquido"*. **A prática de mercado é a
oposta, e a fonte é explícita:**

> O campo **"Valor retido"** exibe o total dos tributos retidos, e o **"Valor
> líquido"** do título já considera a dedução das retenções. **O valor bruto da
> operação deve ser mantido** para fins fiscais e contábeis. Ao emitir/receber
> uma nota com tributos retidos, o sistema gera **(a) o título principal**, em
> Contas a Pagar/Receber, **exibindo o valor original e o valor retido**, e
> **(b) o título de retenção**, gerado **separadamente**, com o valor dos
> tributos retidos.
> — [Maxiprod — Retenções a receber e a pagar](https://maxiprod.com.br/ajuda/financeiro/retencoes-a-receber-e-a-pagar/)

Idem no [Senior ERP — Contas a receber](https://documentacao.senior.com.br/seniorxplatform/manual-do-usuario/erp/financas/contas-receber/contas-receber.htm),
que lista "impostos retidos no recebimento" como controle **do título**, não como
substituição do valor dele.

**Por que o mercado faz assim, em linguagem de negócio:**

1. **A nota fiscal é do bruto.** O documento que o cliente recebeu, escriturou e
   vai declarar tem o valor cheio. Um recebível de valor diferente **não
   reconcilia com o documento fiscal** — e reconciliar é a razão de o recebível
   existir.
2. **A retenção é dinheiro que a empresa pagou de tributo, não desconto.** Ela é
   **antecipação de tributo próprio** (IRRF antecipa IRPJ; a CSRF antecipa
   PIS/COFINS/CSLL) e vira **crédito compensável** na apuração. Nascendo líquido,
   esse crédito **some do registro** e a empresa paga duas vezes.
3. **A retenção pode não acontecer.** A dispensa dos R$ 10,00, um tomador que
   erra, um cliente que se recusa: se o título já nasceu líquido, a diferença
   entra como "recebimento a maior" e ninguém sabe o que era.

**E é por isso que a fonte descreve DOIS títulos** — é exatamente o mecanismo que
entrega o efeito que o dono quer sem perder o bruto. §3.2.

---

## 3. A arquitetura

### 3.1 🔴 F2 — a ramificação por regime, explícita

O regime é **coluna da linha de parâmetro do espaço**, e a conta se ramifica
antes de qualquer alíquota ser lida.

```
                       parametro_fiscal_vigente(espaco, data_do_fato_gerador)
                                        │
                     ┌──────────────────┴──────────────────┐
                     │                                     │
              NÃO EXISTE linha                       existe linha
                     │                                     │
        🔴 22023 fail-closed                    ┌──────────┴──────────┐
        "esta empresa ainda não tem      simples_nacional        presumido | real
         parâmetros fiscais para              │                        │
         <data>: abra Perfil da        alíquota efetiva do        ISS por município
         empresa > Fiscal e informe    Anexo (III/V pelo          + PIS/COFINS
         o regime tributário antes     Fator R) sobre a           cumulativos (0,65/3)
         de faturar"                   receita da fatura          ou não cumulativos
                                              │                   (1,65/7,6)
                                       SEM retenção federal              │
                                       (IN 765/2007;                COM retenção
                                        Lei 10.833 art.32)          federal, se o
                                              │                     tomador for PJ
                                       ISS retido SÓ se o                │
                                       município mandar                  │
                                              │                          │
                                    🔴 SEM CBS e SEM IBS                  │
                                    em 2026 — o art. 348 da     CBS 0,9% + IBS 0,1%
                                    LC 214/2025 EXCLUI o        em 2026, com
                                    Simples do ano-teste, e     recolhimento
                                    o destaque na nota só é     'informativo'
                                    exigido do Simples e do     (LC 214/2025 art.348)
                                    MEI em 04/01/2027
                                    (NT 2025.002 da NF-e)
```

**As três consequências que o desenho tem de honrar:**

1. **A ramificação é do PRESTADOR (o espaço), a retenção é do TOMADOR (o
   cliente).** Duas fontes de verdade diferentes, e as duas entram na conta.
   Confundi-las é o erro clássico: "empresa do Simples não retém" é falso — ela
   **não sofre** retenção quando presta; ela **retém** quando toma. O Volt só
   trata o lado prestador nesta fase (§14).
2. **Sem regime, nada é calculado e nada é faturado.** §3.5 defende o
   *fail-closed* bloqueante.
3. **O regime muda.** Uma empresa sai do Simples em 01/01. As faturas de
   dezembro continuam sendo do Simples. É a vigência que garante isso, e é por
   isso que o regime **não** é uma coluna em `espacos`.

### 3.2 🔴 F4 — a resposta: três lugares, e nenhum dos dois valores se perde

| Onde | O que guarda | Por quê |
|---|---|---|
| **`transacoes` do título principal** | **O BRUTO.** `valor` = soma dos itens daquele vencimento, exatamente como a `0060` já faz hoje. **Nada muda aqui.** | É o recebível que reconcilia com a nota fiscal (§2.5, motivo 1). |
| **`transacoes` do título de RETENÇÃO** | **O RETIDO**, um lançamento `tipo='saida'`, `efetivada=false`, **na mesma conta e na mesma data** do título principal, **um por tributo retido e por título principal** (§7.4) | É a linha que faz o **fluxo de caixa somar líquido sozinho**: `+bruto −retido`. **É ela que entrega o efeito que o dono pediu.** |
| **`fatura_tributos`** | **A CONTA INTEIRA**: base, alíquota, valor, natureza, regra do fato gerador, regime, **e qual linha de parâmetro produziu o número** | É o registro fiscal que sobrevive à mudança de alíquota e alimenta o `11.5`. |

🔴 **O líquido não é coluna de lugar nenhum. Ele é a soma.** Guardar `valor_liquido`
materializado seria um terceiro número para discordar dos outros dois — a mesma
armadilha de `metas.status` que o `CLAUDE.md` registra (estado derivado sem
reconciliador). O líquido aparece **na tela**, calculado, com as três linhas
visíveis: `bruto − retenções = líquido previsto`.

**Por que o título de retenção é uma SAÍDA e não um valor negativo:**
`transacoes.valor` tem `check (valor >= 0)` desde o `schema.sql`, e mexer nisso
reescreveria a semântica de dinheiro do produto inteiro. Mas a razão real é de
domínio: **a retenção é despesa tributária da empresa prestadora** — é o tributo
dela, pago por antecipação pelas mãos do cliente. Registrá-la como saída é o
que a faz aparecer na DRE gerencial (`2.3`) no lugar certo, e não como um "menos
receita" que apagaria o faturamento bruto do período.

🔴 **E o valor do enum é `'saida'`, NUNCA `'despesa'`.** `transacoes.tipo` é o
enum `public.tipo_transacao`, e ele tem **dois** valores: `('entrada', 'saida')`
(`schema.sql:68`, `0002_enums.sql:22`). **`'despesa'` pertence a OUTRO enum** —
`public.tipo_categoria`, que é `('despesa', 'receita')` e tipa
`categorias.tipo`. Os dois convivem no mesmo `insert` do §7.4 (a categoria é
`'despesa'`, a transação é `'saida'`) e trocá-los derruba a emissão inteira com
**`22P02`** em tempo de execução, sem que nada no arquivo pareça errado. **A
palavra "despesa" nesta spec é sempre a de negócio ou a da categoria; o valor
gravado em `transacoes.tipo` é `'saida'`.**

**Um título por tributo e por título principal, e não um agregado.** É o
mercado: cada retenção tem **código de DARF próprio** (IRRF de serviços
profissionais: **1708**; CSRF: **5952**; ISS: guia do município), prazo próprio
e comprovante próprio. Um lançamento agregado seria impossível de conciliar com
o comprovante de retenção que o cliente envia. **Tamanho declarado:** uma fatura
com 3 vencimentos que sofra IRRF + CSRF gera **3 títulos principais + 6 de
retenção = 9 lançamentos**, onde a `0060` gerava 3. ⚠️ **E a régua é a do título,
não a do vencimento:** a `0060` já emite **um título por `(vencimento,
setor_id)`**, então uma fatura de 3 vencimentos com **dois setores** em um deles
tem 4 títulos principais e **8** de retenção. §4.10.3 e §7.4.

**O que a categoria faz.** O título de retenção nasce numa categoria de despesa
**"Tributos retidos na fonte"**, criada *find-or-create* por espaço na primeira
emissão que precisar dela (§6.6). ⚠️ Sem categoria, ele cairia em "sem
categoria" na DRE e o dono veria um buraco sem nome no mês.

### 3.3 🔴 As DUAS datas, e por que elas não se colapsam

| Campo | Significado | Quem usa |
|---|---|---|
| `fatura_tributos.fato_gerador` | **quando o tributo nasce** — IRRF: a emissão (crédito); CSRF e ISS retido: o pagamento | a apuração (`11.5`, futuro), a DIRF/EFD-Reinf (`11.6`, futuro) |
| `transacoes.data` do título de retenção | **quando o caixa sente** — sempre o **vencimento do título principal**, porque a retenção acontece **no ato do pagamento** | o fluxo de caixa (`12.5`), o Painel, a DRE |

Colapsar as duas põe o IRRF no caixa na data da emissão — dinheiro saindo antes
de o cliente pagar. Colapsar ao contrário perde a data em que o IRRF é devido, e
a apuração de 11.5 nasce sem chão. **São duas colunas porque são dois fatos.**

### 3.4 Por que o parâmetro é *append-only* e não uma linha editável

Editar a alíquota de uma linha existente **reescreve a história**: toda fatura já
emitida passaria a "ter sido calculada" com um número que não existia na época,
e a diferença entre o que o cliente reteve e o que o Volt diz nunca fecharia.
Por isso `parametros_fiscais` é **selada** (nem `update` nem `delete` para
`authenticated`), escrita só pela RPC `definir_parametros_fiscais`, que **insere
uma linha nova** com nova `vigencia_inicio`. **Corrigir um erro de digitação é
criar uma vigência nova**, e a tela diz isso.

E `fatura_tributos.parametro_id` aponta para a linha exata que produziu cada
número. Três anos depois, com quatro vigências no histórico, ainda se responde
"por que esta fatura calculou 3% de COFINS?" sem adivinhar.

### 3.5 🔴 Fail-closed bloqueante, e a defesa dele é de negócio

**Decisão: sem linha de parâmetro em vigor na data, `emitir_fatura` RECUSA com
`22023`.** Não emite "sem apuração fiscal", não emite com aviso.

**A defesa, e ela não fala de código:** a emissão da fatura **cria o título a
receber**. Um título emitido sem apurar retenção afirma ao Painel que vão entrar
R$ 10.000 quando vão entrar R$ 9.385. **É exatamente a mentira que F4 existe para
acabar** — e emiti-la "com um aviso amarelo" é escolher que a mentira continue,
só que agora com o produto sabendo. Faturar é um ato de dinheiro; ele espera a
empresa dizer sob qual regime opera.

⚠️ **O preço, declarado: no dia em que a `0062` for aplicada, TODO espaço com
contrato vivo fica impedido de faturar até que alguém preencha um formulário.**
Isso não é efeito colateral — é o comportamento pedido. As três mitigações são:
(a) a mensagem **ensina o caminho exato**, (b) o **pré-voo** (§10.2) lista
nominalmente os espaços que vão bloquear **antes** da janela, e (c) a migration
**não semeia regime nenhum**: um regime chutado calcularia retenção errada em
silêncio, que é pior que bloquear em voz alta.

### 3.6 O que NÃO vira entidade nova

- **A NFS-e.** §1.2.
- **O município.** Guarda-se o **código IBGE** (`text`, 7 dígitos) e o nome
  digitado. Uma tabela de municípios seria dado de referência nacional para
  resolver um campo que o contador preenche uma vez.
- **A lista da LC 116.** Guarda-se o **código do item** (`'1.06'`) como texto com
  `check` de formato. Embutir os 40 grupos/193 itens é dado de referência que
  muda por lei complementar e não altera nenhuma conta desta fase.
- **O DAS.** É apuração de período (`11.5`).
- **O status "fiscalmente apurada" na fatura.** Derivado: existe `fatura_tributos`
  para aquela fatura, ou não existe. Nada de coluna de estado sem reconciliador.

---

## 4. Schema — o par `0061_verbo_fiscal.sql` + `0062_fiscal.sql`

### 4.0 🔴 Por que DUAS migrations, de novo

Mesmo motivo da `0059`/`0060`, e ele não tem contorno: **o Postgres não permite
usar um valor de enum na mesma transação em que ele foi acrescentado** (55P04,
*"unsafe use of new value of enum type"*). A `0062` **usa**
`'parametrizar_fiscal'` em `posso_no_setor(...)`, nas guardas e na concessão
retroativa aos cargos nível 1, e **usa `'gerir_clientes'`** nas **quatro**
policies de escrita que ela republica — as duas de `clientes` (`0052`) e as duas
de `cliente_documentos` (`0055`), §4.5 — e na concessão retroativa. Logo os
`alter type` ficam sozinhos na `0061`.

⚠️ **`0061` não ganha nada além dos dois `alter type`** — nem um `comment on`
que mencione os verbos novos. Instrução literal de `0059:9-11`, com precedente
em `0053`, `0056` e `0042`. **Dois valores no mesmo arquivo é o que a própria
`0059` fez**; o que o 55P04 proíbe é usá-los ali, não criá-los juntos.

⚠️ **A `0062` também cria DOIS enums novos** (`regime_tributario`,
`tributo_fiscal`). **Esses podem nascer na própria `0062`**: a restrição do 55P04
é sobre **acrescentar valor a enum preexistente**, não sobre `create type`
seguido de uso — um enum criado na mesma transação é usável nela. Medir isso no
PGlite é o **caso de teste 1** (§9.2). Se divergir, os dois enums descem para a
`0061` e o cabeçalho dela muda junto.

### 4.1 Bloco 0 — o pré-voo, e ele roda ANTES de tudo

Molde literal de `0060:1571-1625`. Um `do $$` que **aborta a transação inteira**
antes de qualquer `create` se o chão não for o esperado:

```sql
do $$
declare
  c_sem_060 constant text :=
    U&'0062: a 0060 n\00E3o est\00E1 aplicada -- fature antes de tributar';
  v_n integer;
begin
  -- 1. A 0060 aplicada: as tres tabelas e as quatro RPCs existem.
  if to_regclass('public.faturas')      is null
     or to_regclass('public.fatura_itens') is null then
    raise exception '%', c_sem_060 using errcode = '55000';
  end if;
  select count(*) into v_n
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname in ('emitir_fatura','cancelar_fatura',
                       'emitir_credito_de_fatura','previa_de_fatura');
  if v_n <> 4 then
    raise exception '0062: esperava as 4 RPCs da 0060, achei %', v_n;
  end if;

  -- 2. 🔴 NENHUMA delas pode estar DUPLICADA por sobrecarga. Se estiver, o
  --    `create or replace` do Bloco I republica UMA e deixa a outra viva, com
  --    a regra antiga, chamavel. A 0060 documenta essa armadilha (5.9); aqui
  --    ela e conferida ANTES de agir.
  select count(*) into v_n
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'emitir_fatura';
  if v_n <> 1 then
    raise exception '0062: emitir_fatura tem % assinaturas -- sobrecarga viva', v_n;
  end if;

  -- 3. OS DOIS verbos da 0061 existem. Sem isto todo posso_no_setor(...,
  --    'parametrizar_fiscal') morre em 22P02 e a fase inteira cai.
  --  🔴 A CONFERENCIA E POR `pg_enum`, NUNCA POR CAST. Escrever
  --    `'parametrizar_fiscal'::public.permissao_cargo` para TESTAR se o
  --    rotulo existe levanta 22P02 NO PROPRIO TESTE quando ele nao existe --
  --    a guarda morre com o erro cru que ela existe para traduzir, e quem le
  --    o log nao descobre que faltou a 0061.
  select count(*) into v_n
    from pg_enum e join pg_type t on t.oid = e.enumtypid
   where t.typname = 'permissao_cargo'
     and e.enumlabel in ('parametrizar_fiscal', 'gerir_clientes');
  if v_n <> 2 then
    raise exception
      '0062: a 0061 nao rodou -- achei % dos 2 verbos novos no enum', v_n;
  end if;

  -- 4. `clientes` existe (ancora de que a 0052 e a que esperamos).
  if to_regclass('public.clientes') is null then
    raise exception '0062: clientes nao existe -- a 0052 nao esta aplicada';
  end if;

  -- 5. 🔴 `cliente_documentos` EXISTE. E de onde o calculo le se o tomador e
  --    PF ou PJ (4.5). Sem a 0055 aplicada, `calcular_tributos_da_fatura`
  --    morreria com 42P01 na PRIMEIRA emissao fora do Simples -- em runtime,
  --    com a migration tendo aplicado verde.
  if to_regclass('public.cliente_documentos') is null then
    raise exception
      '0062: cliente_documentos nao existe -- a 0055 nao esta aplicada, e e dela que sai PF x PJ';
  end if;

  -- 6. E a coluna `tipo` dela e a REGUA de PF x PJ (4.5). Se ela sumir ou
  --    mudar de nome, o ramo de retencao passa a nao decidir nada.
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public'
                    and table_name  = 'cliente_documentos'
                    and column_name = 'tipo') then
    raise exception '0062: cliente_documentos sem a coluna tipo -- a regua de PF x PJ sumiu';
  end if;
end $$;
```

### 4.2 Bloco A — os dois enums

```sql
do $$ begin
  if not exists (select 1 from pg_type where typname = 'regime_tributario') then
    create type public.regime_tributario as enum
      ('simples_nacional', 'lucro_presumido', 'lucro_real');
  end if;
end $$;
```

**Três valores, e o MEI fica de fora de propósito** (§13, item 6): o MEI recolhe
DAS de valor fixo, não tem alíquota efetiva sobre receita e não sofre nenhuma das
retenções aqui. Modelá-lo como quarto valor faria a função de cálculo ter um ramo
que devolve zero em tudo — e "zero tributo" é uma resposta perigosa para quem lê
sem contexto. **Enquanto não houver ramo próprio, MEI não é um regime que este
módulo atende, e a tela diz isso.**

```sql
do $$ begin
  if not exists (select 1 from pg_type where typname = 'tributo_fiscal') then
    create type public.tributo_fiscal as enum
      ('iss', 'pis', 'cofins', 'csll', 'irpj', 'irrf', 'csrf', 'cbs', 'ibs', 'das');
  end if;
end $$;
```

⚠️ **`csrf` existe ao lado de `pis`/`cofins`/`csll` e isso é deliberado.** A CSRF
retida é **uma retenção única de código 5952**, não três; separá-la em três linhas
faria cada uma cair abaixo dos R$ 10,00 e a dispensa do §7.2 disparar errado. As
três entradas separadas existem para o tributo **incidente** (o que a empresa deve
sobre a receita), que é outro fato.
🔴 `irpj` está no enum e **não é produzido por esta fase** — apuração trimestral é
`11.5`. Ele existe para o enum não precisar crescer depois: acrescentar valor a
enum é migration própria (55P04), e prever isso agora custa uma linha.

### 4.3 Bloco B — `parametros_fiscais` (`11.1`)

```sql
create table if not exists public.parametros_fiscais (
  id                uuid primary key default gen_random_uuid(),
  espaco_id         uuid not null references public.espacos (id) on delete cascade,

  --  A VIGENCIA, e ela e o coracao da tabela. NAO HA `vigencia_fim`: a linha
  -- seguinte encerra a anterior. Duas colunas de intervalo abrem buraco
  -- (periodo sem linha) e sobreposicao (duas linhas na mesma data), e as duas
  -- so aparecem meses depois, num numero errado.
  vigencia_inicio   date not null,

  regime            public.regime_tributario not null,

  --  ISS (2.4). Nulo e DADO: empresa que so presta servico fora do municipio
  -- pode nao ter aliquota propria -- mas ai `iss_aliquota` nulo faz o calculo
  -- de ISS NAO ACONTECER, e a tela diz "ISS nao parametrizado".
  iss_municipio_ibge text  constraint parametros_fiscais_ibge_formato
                             check (iss_municipio_ibge is null
                                    or iss_municipio_ibge ~ '^[0-9]{7}$'),
  iss_municipio_nome text,
  iss_item_lc116     text  constraint parametros_fiscais_lc116_formato
                             check (iss_item_lc116 is null
                                    or iss_item_lc116 ~ '^[0-9]{1,2}\.[0-9]{2}$'),
  --  ALIQUOTA NAO E DINHEIRO. numeric(7,6): 0.050000 = 5%. Seis casas porque
  -- a aliquota efetiva do Simples e uma DIVISAO (secao 6.2) e truncar em
  -- quatro casas produz divergencia de centavos em base alta.
  iss_aliquota       numeric(7,6) constraint parametros_fiscais_iss_faixa
                       check (iss_aliquota is null
                              or (iss_aliquota >= 0 and iss_aliquota <= 0.05
                                  and iss_aliquota <> 'NaN'::numeric)),
  --  O TETO 0.05 E A LC 116 art. 8-A. NAO e zelo: aliquota digitada como `5`
  -- em vez de `0.05` cobraria 500% e o `check` e o unico lugar que enxerga.
  iss_regra_retencao text not null default 'nunca'
                       constraint parametros_fiscais_iss_retencao_conhecida
                       check (iss_regra_retencao in ('nunca','sempre','pelo_cliente')),

  --  AS CONTRIBUICOES INCIDENTES, todas parametrizadas (2.1, decisao 1).
  pis_aliquota     numeric(7,6) constraint parametros_fiscais_pis_faixa
                     check (pis_aliquota is null
                            or (pis_aliquota >= 0 and pis_aliquota <= 0.10
                                and pis_aliquota <> 'NaN'::numeric)),
  cofins_aliquota  numeric(7,6) constraint parametros_fiscais_cofins_faixa
                     check (cofins_aliquota is null
                            or (cofins_aliquota >= 0 and cofins_aliquota <= 0.15
                                and cofins_aliquota <> 'NaN'::numeric)),

  --  A REFORMA (2.1). As duas nascem preenchidas pelo contador com 0.009 e
  -- 0.001 em 2026, e MUDAM a cada vigencia dai em diante.
  cbs_aliquota     numeric(7,6) constraint parametros_fiscais_cbs_faixa
                     check (cbs_aliquota is null
                            or (cbs_aliquota >= 0 and cbs_aliquota <= 0.30
                                and cbs_aliquota <> 'NaN'::numeric)),
  ibs_aliquota     numeric(7,6) constraint parametros_fiscais_ibs_faixa
                     check (ibs_aliquota is null
                            or (ibs_aliquota >= 0 and ibs_aliquota <= 0.30
                                and ibs_aliquota <> 'NaN'::numeric)),
  --  🔴 E O QUE SEPARA "informativo" DE "dinheiro". Em 2026 vale
  -- 'informativo' (LC 214/2025 art. 348); em 2027 a vigencia nova poe
  -- 'devido'. Somar informativo ao que a empresa deve INVENTA DIVIDA.
  cbs_ibs_efeito   text not null default 'informativo'
                     constraint parametros_fiscais_cbs_ibs_efeito_conhecido
                     check (cbs_ibs_efeito in ('informativo','devido')),

  --  RETENCOES SOFRIDAS (11.3). Aliquota do IRRF: 0.015 profissional
  -- (RIR/2018 art. 714) ou 0.01 limpeza/conservacao/seguranca/vigilancia/
  -- locacao de mao de obra (art. 716). E PARAMETRO porque depende do SERVICO
  -- que a empresa presta, nao do cliente.
  irrf_aliquota    numeric(7,6) constraint parametros_fiscais_irrf_faixa
                     check (irrf_aliquota is null
                            or (irrf_aliquota >= 0 and irrf_aliquota <= 0.05
                                and irrf_aliquota <> 'NaN'::numeric)),
  csrf_aliquota    numeric(7,6) constraint parametros_fiscais_csrf_faixa
                     check (csrf_aliquota is null
                            or (csrf_aliquota >= 0 and csrf_aliquota <= 0.10
                                and csrf_aliquota <> 'NaN'::numeric)),
  --  O PISO DA DISPENSA (Lei 10.833 art. 31 par. 3, redacao da Lei
  -- 13.137/2015). E COLUNA e nao constante porque e NUMERO DE LEI: ele ja
  -- mudou uma vez e vai mudar de novo, e uma constante no corpo da funcao
  -- reescreveria a historia das faturas antigas quando mudar.
  retencao_valor_minimo numeric(10,2) not null default 10.00
                     constraint parametros_fiscais_minimo_faixa
                     check (retencao_valor_minimo >= 0
                            and retencao_valor_minimo <> 'NaN'::numeric),
  --  A DIVERGENCIA DE MERCADO DO IRRF (2.2), exposta como escolha do contador.
  irrf_regra_minimo text not null default 'acumula'
                     constraint parametros_fiscais_irrf_minimo_conhecida
                     check (irrf_regra_minimo in ('dispensa','acumula')),

  --  O SIMPLES (2.3): NAO e aliquota, sao TRES numeros de onde ela sai.
  simples_anexo    text constraint parametros_fiscais_anexo_conhecido
                     check (simples_anexo is null
                            or simples_anexo in ('III','IV','V')),
  --  DINHEIRO EM numeric(14,2), como todo dinheiro deste repo.
  simples_rbt12    numeric(14,2) constraint parametros_fiscais_rbt12_faixa
                     check (simples_rbt12 is null
                            or (simples_rbt12 >= 0 and simples_rbt12 <> 'NaN'::numeric)),
  simples_folha12  numeric(14,2) constraint parametros_fiscais_folha12_faixa
                     check (simples_folha12 is null
                            or (simples_folha12 >= 0 and simples_folha12 <> 'NaN'::numeric)),

  observacao       text,
  criado_em        timestamptz not null default now(),
  criado_por       uuid references auth.users (id) on delete set null,

  --  🔴 A COERENCIA POR REGIME, E ELA E `check` E NAO CONFIANCA. Sem isto um
  -- espaco de Lucro Presumido sem `pis_aliquota` calcula PIS zero e a
  -- diferenca so aparece na apuracao do contador, tres meses depois.
  constraint parametros_fiscais_simples_completo
    check ( regime <> 'simples_nacional'
            or (simples_rbt12 is not null and simples_folha12 is not null) ),
  constraint parametros_fiscais_presumido_completo
    check ( regime = 'simples_nacional'
            or (pis_aliquota is not null and cofins_aliquota is not null) ),
  --  E O ESPELHO: parametro de Simples em espaco que nao e do Simples e
  -- LIXO QUE ENGANA -- alguem le `simples_anexo` numa linha de Lucro Real e
  -- conclui coisa errada.
  constraint parametros_fiscais_simples_so_no_simples
    check ( regime = 'simples_nacional'
            or (simples_anexo is null and simples_rbt12 is null
                and simples_folha12 is null) ),
  --  RETENCAO SO EXISTE FORA DO SIMPLES (IN 765/2007; Lei 10.833 art. 32).
  constraint parametros_fiscais_retencao_so_fora_do_simples
    check ( regime <> 'simples_nacional'
            or (irrf_aliquota is null and csrf_aliquota is null) )
);

create unique index if not exists uq_parametros_fiscais_vigencia
  on public.parametros_fiscais (espaco_id, vigencia_inicio);
create unique index if not exists uq_parametros_fiscais_espaco_id
  on public.parametros_fiscais (espaco_id, id);
```

🔴 **`uq_parametros_fiscais_espaco_id` existe ANTES das FKs do Bloco F** —
armadilha 6: FK composta que referencia `(espaco_id, id)` sem índice único
prévio derruba a transação com **42830**. Molde literal de `uq_faturas_espaco_id`
(`0060:370`).

### 4.4 Bloco C — `simples_faixas`, a tabela de referência

A alíquota efetiva do Simples sai da **tabela do Anexo**, que é lei federal
(LC 123/2006, anexos III, IV e V). Ela **não é por espaço** — é nacional e tem
vigência própria.

```sql
create table if not exists public.simples_faixas (
  anexo             text not null check (anexo in ('III','IV','V')),
  vigencia_inicio   date not null,
  faixa             integer not null check (faixa between 1 and 6),
  receita_ate       numeric(14,2) not null check (receita_ate > 0),
  aliquota_nominal  numeric(7,6)  not null check (aliquota_nominal > 0
                                                  and aliquota_nominal < 1),
  parcela_deduzir   numeric(14,2) not null check (parcela_deduzir >= 0),
  primary key (anexo, vigencia_inicio, faixa)
);
```

**Semeada pela migration** com os anexos III e V vigentes (`vigencia_inicio =
DATE '2018-01-01'`, que é quando a LC 155/2016 pôs a tabela atual em vigor).
O anexo IV entra semeado também, ainda que nenhum ramo o consuma nesta fase
(construção civil e vigilância; ele não tem CPP na alíquota e a conta de retenção
muda — §13, item 7).

⚠️ **PK composta com `vigencia_inicio` e não `if not exists` no `insert`:** o
`seed` vai por `insert ... on conflict (anexo, vigencia_inicio, faixa) do
nothing`, para reaplicar o arquivo em dev não duplicar faixa nem sobrescrever
uma correção manual.

⚠️ **A tabela é global — sem `espaco_id` e sem RLS por espaço.** Ela ganha
`enable row level security` com **uma policy de `select` para `authenticated` sem
predicado de espaço**, porque é dado público de lei. `insert/update/delete`
revogados de `authenticated`: quem escreve é migration.

### 4.5 Bloco D — as TRÊS colunas de política em `clientes`, e a régua de PF × PJ (§1.3a)

#### 🔴 De onde sai "PF ou PJ" — e por que NÃO se conta dígito

**A régua é `cliente_documentos.tipo`, e ela é uma coluna declarada:**

```sql
-- Dentro de `calcular_tributos_da_fatura` (security definer, 4.9):
select cd.tipo into v_tipo_documento
  from public.cliente_documentos cd
 where cd.espaco_id = v_espaco and cd.cliente_id = v_cliente;

-- v_tipo_documento = 'cnpj' -> pessoa JURIDICA  -> a retencao federal alcanca
-- v_tipo_documento = 'cpf'  -> pessoa FISICA    -> nao alcanca (Lei 10.833 art.30)
-- v_tipo_documento IS NULL  -> NAO HA DOCUMENTO -> fail-closed, ver abaixo
```

🔴 **Nada nesta fase conta dígito, e a razão é dura.** `cnpj_dv_valido`
(`schema.sql:658-676`) aceita o **CNPJ alfanumérico** da IN RFB 2.229/2024 —
`'^[0-9A-Z]{12}[0-9]{2}$'`, doze posições alfanuméricas maiúsculas + dois
dígitos. Uma régua escrita como *"conte os dígitos: 11 é CPF, 14 é CNPJ"* seria
implementada como `length(regexp_replace(documento, '[^0-9]', '', 'g'))`, e num
CNPJ alfanumérico esse número **não é 14** — pode até ser 11. 🔴 **O resultado
seria classificar uma PESSOA JURÍDICA como pessoa física e deixar de reter
IRRF e CSRF, em silêncio, com a fatura aplicando verde.** É o defeito exato que
esta fase existe para não cometer.

⚠️ **`length(documento) = 14` funcionaria hoje** — o gatilho
`cliente_documento_valido()` (`0055:695-724`) normaliza para alfanumérico
maiúsculo e exige 11 para `'cpf'` e 14 para `'cnpj'` **antes** de conferir o DV.
**Ela ainda assim não é a régua**, porque seria uma **segunda** fonte da verdade
sobre um fato que a coluna `tipo` já afirma, e duas réguas divergem no primeiro
dia em que uma norma mudar o comprimento. **`tipo` é a única leitura.**

⚠️ **E `tipo` é confiável porque o gatilho a amarra ao documento:** não existe
linha com `tipo='cnpj'` e um CPF dentro, nem o contrário — o gatilho recusa com
`22023` antes de gravar. **Coerência garantida na escrita é o que dispensa
conferi-la na leitura.**

🔴 **E NÃO existe coluna `tipo_pessoa` em `clientes`.** Além de duplicar o que
`cliente_documentos.tipo` já diz, ela duplicaria também o enum
**`public.tipo_pessoa`** — que **já existe** (`schema.sql:94`,
`('fisica','juridica')`, usado por `perfis.tipo_pessoa`) e que a spec, num
rascunho anterior, ia sombrear com um `text` de valores `'pf'`/`'pj'`. **Três
vocabulários para o mesmo fato é como um deles começa a mentir.**

#### As três colunas que entram — e as três são POLÍTICA, não dado pessoal

```sql
alter table public.clientes add column if not exists municipio_ibge   text;
alter table public.clientes add column if not exists retencao_federal text;
alter table public.clientes add column if not exists iss_retido       text;
```

E as constraints, **cada uma dentro de `do $$ ... if not exists (select 1 from
pg_constraint ...)`** — armadilha 7, `add constraint` não aceita `if not exists`
no PG 17:

| Constraint | Regra |
|---|---|
| `clientes_retencao_federal_conhecida` | `retencao_federal is null or retencao_federal in ('automatico','nunca','sempre')` |
| `clientes_iss_retido_conhecido` | `iss_retido is null or iss_retido in ('automatico','nunca','sempre')` |
| `clientes_ibge_formato` | `municipio_ibge is null or municipio_ibge ~ '^[0-9]{7}$'` |

⚠️ **Nuláveis e SEM default, as três.** `add column` de coluna nulável sem
default **não reescreve a tabela** — `clientes` está viva em produção desde
03/09. E o nulo em `retencao_federal` **é lido como `'automatico'`** pela função
de cálculo, via `coalesce(cl.retencao_federal, 'automatico')`: um default no
schema e um `coalesce` na leitura discordariam no dia em que um deles mudasse.

⚠️ **Nenhum índice novo em `clientes`.** A busca por CNPJ já tem o seu:
`uq_cliente_documento_por_espaco`, em `cliente_documentos` (`0055:681`). Criar um
segundo aqui exigiria a coluna que esta fase recusa.

**`clientes` NÃO é selada** — a tela edita. É cadastro do tomador, e o erro nele
é visível no documento. **`parametros_fiscais` é selada** — é a identidade
fiscal do prestador, e o erro nela corrompe **todo** cálculo em silêncio. Duas
naturezas, dois regimes de escrita.

#### 🔴 Mas a policy que existe hoje NÃO serve, e é a fase que a conserta

`clientes_update` (`0052:231-236`) libera a escrita **só para o dono do
espaço**: `espaco_id in (select public.espacos_meus_como_dono())`. E não há
"verbo de Comercial": a `0052` **recusou** criar `gerir_comercial` — e as três
razões escritas lá (`0052:200-212`) são **(1)** que o 55P04 obrigaria uma
migration só para o enum, **(2)** que `permissoes.spec.ts` reprova verbo sem
ponto de aplicação e **(3)** que abrir a escrita depois seria "UMA migration
reescrevendo três policies". ⚠️ **As três falam de migration e de linha de
código, nenhuma fala do negócio** — é literalmente o sintoma que o `CLAUDE.md`
manda refazer. A própria `0052` já sabia: *"se o Volt for vendido a uma empresa
com equipe comercial de verdade, 'só o dono edita' é inviável na semana 1. É a
decisão com maior chance de o dono reverter."*

🔴 **Esta fase é o dia em que ela deixa de ser inviável e passa a ser
BLOQUEANTE.** Fora do Simples, `emitir_fatura` **RECUSA** enquanto o cliente
**não tiver linha em `cliente_documentos`** (§5.2). Sem abrir a escrita, o
caminho que a mensagem de erro ensina — *"abra o cadastro do cliente e informe o
CNPJ ou o CPF"* — **termina numa tela que o operador não pode salvar**. O
faturamento da empresa passa a depender de o dono estar disponível para digitar
um CNPJ. **Nenhum ERP faz o cadastro do tomador depender do sócio.**

🔴 **E é POR ISSO que `gerir_clientes` sobrevive à decisão de usar
`cliente_documentos`, em vez de sair com as colunas que não nasceram.** A
necessidade que criou o verbo **não era editar colunas**; era **desbloquear o
faturamento sem chamar o sócio**, e essa necessidade não se mexeu de lugar — só
o **endereço** do campo bloqueante mudou, de `clientes.documento` para
`cliente_documentos.documento`. ⚠️ **O sintoma que o `CLAUDE.md` manda caçar
apareceria aqui invertido:** cortar o verbo porque "as colunas dele não existem
mais" seria justificar uma decisão de alçada por **onde uma coluna foi parar** —
custo de construção, não negócio. **O que muda não é se o verbo existe: é o
alcance dele.**

⚠️ **E as duas objeções que restavam caíram sozinhas:** o 55P04 já é pago — esta
fase **já tem** a `0061` só para valores de enum (§4.0), que é exatamente o
*"conserto que ninguém procurou"* do `CLAUDE.md`; e o verbo nasce **com ponto de
aplicação**, nas **quatro** policies de escrita que esta fase republica, dentro
de `supabase/migrations`, que é zona de motor de `permissoes.spec.ts`.

**Portanto: `0061` cria também o verbo `gerir_clientes`, e a `0062` republica
QUATRO policies — `clientes_insert` e `clientes_update` (da `0052`) e
`cliente_documentos_insert` e `cliente_documentos_update` (da `0055`). Nas duas
tabelas, o `delete` FICA como está: só o dono apaga.**

```sql
drop policy if exists clientes_insert on public.clientes;
create policy clientes_insert on public.clientes
  for insert to authenticated
  with check (espaco_id in (select public.espacos_meus_como_dono())
              or coalesce(public.posso_no_setor(espaco_id, null, 'gerir_clientes'), false));

drop policy if exists clientes_update on public.clientes;
create policy clientes_update on public.clientes
  for update to authenticated
  using      (espaco_id in (select public.espacos_meus_como_dono())
              or coalesce(public.posso_no_setor(espaco_id, null, 'gerir_clientes'), false))
  with check (espaco_id in (select public.espacos_meus_como_dono())
              or coalesce(public.posso_no_setor(espaco_id, null, 'gerir_clientes'), false));

--  🔴 E AS DUAS DE `cliente_documentos` (0055:892-902) -- E ELAS SAO O QUE
-- DESTRAVA O FATURAMENTO. Sem estas duas, o operador com `gerir_clientes`
-- edita o cadastro do cliente e AINDA ASSIM nao consegue gravar o CNPJ, que e
-- o campo que a emissao exige. O verbo entregaria menos do que o rotulo dele
-- promete e menos do que a mensagem de erro ensina.
drop policy if exists cliente_documentos_insert on public.cliente_documentos;
create policy cliente_documentos_insert on public.cliente_documentos
  for insert to authenticated
  with check (espaco_id in (select public.espacos_meus_como_dono())
              or coalesce(public.posso_no_setor(espaco_id, null, 'gerir_clientes'), false));

drop policy if exists cliente_documentos_update on public.cliente_documentos;
create policy cliente_documentos_update on public.cliente_documentos
  for update to authenticated
  using      (espaco_id in (select public.espacos_meus_como_dono())
              or coalesce(public.posso_no_setor(espaco_id, null, 'gerir_clientes'), false))
  with check (espaco_id in (select public.espacos_meus_como_dono())
              or coalesce(public.posso_no_setor(espaco_id, null, 'gerir_clientes'), false));

--  🔴 `clientes_delete` e `cliente_documentos_delete` NAO SAO REPUBLICADAS.
-- Ficam como a 0052 e a 0055 as escreveram: so o dono do espaco apaga. Ver o
-- bloco logo abaixo.
--  🔴 `cliente_documentos_select` TAMBEM NAO E TOCADA: ler o documento continua
-- exigindo escopo `tudo`. E o ponto inteiro da decisao desta fase.
```

🔴 **ESCREVER SEM PODER LER — e isso é deliberado, não descuido.** Um operador
com `gerir_clientes` e escopo `setor` passa a **gravar** o documento e continua
**sem lê-lo**: `cliente_documentos_select` exige escopo `tudo`, e nada nesta fase
a afrouxa. **É exatamente a assimetria que o negócio pede** — quem cadastra o
tomador tem o CNPJ na mão, na nota que o cliente mandou; quem não cadastra não
precisa dele para nada. A base para a tela conviver com isso já existe:
`clientes.tem_documento` (`0055:735`, `after insert or delete` em
`cliente_documentos`) diz **se** existe documento sem dizer **qual**, **é lida
por todo membro do espaço** (ela está na string `COLUNAS` de
`services/clientes.ts`) e **não é escrevível pelo app**; e `estadoDoDocumento`
(`lib/vendas.ts:235-240`) já distingue *"sem documento cadastrado"* de *"sem
acesso a este dado"*.

#### 🔴 ESCRITA CEGA — a decisão de 08/09, e sem ela o verbo é inalcançável

⚠️ **Um rascunho desta seção dizia *"nenhuma linha nova de UI é necessária para o
documento"*. Era falso, e o defeito era o `editar_alheio` pela quarta vez nesta
campanha:** em `AddClienteDialog.tsx:492-493` o ramo `docEstado === 'sem-acesso'`
**retorna antes dos botões** — quem cai nele não vê campo, não vê *"Salvar
documento"* e não vê nada além da frase *"sem acesso a este dado"*. E quem cai
nele é **exatamente** o operador de escopo `setor` para quem `gerir_clientes`
foi criado. **A `0062` abriria a escrita no banco e a tela continuaria fechada:
alçada que existe e não alcança ninguém.**

🔴 **A decisão: quem tem `gerir_clientes` e NÃO tem escopo `tudo` escreve às
cegas.** O modo vale onde, e só onde, `estadoDoDocumento` devolve
`'sem-acesso'` **e** a pessoa pode editar o cliente. Nele:

| O que ele vê | O que ele NÃO vê |
|---|---|
| o campo de número **vazio e editável**, e o seletor de tipo **sem valor pré-escolhido** | o valor atual, **nunca**, em nenhum momento |
| um **aviso de existência** (§8.7): existe documento cadastrado, ou não existe nenhum | qualquer parte do valor — 🔴 **nada de máscara, nada de "termina em 45", nada de comprimento** |
| um **alerta de substituição** (§8.7), **antes** de salvar | um "confirme o que você acabou de gravar" com o número dentro |
| o botão **"Salvar documento"** | o botão **"Remover documento"** — `delete` continua do dono (bloco acima), e isso já está resolvido |

🔴 **"Definir sem ver" é o padrão de mercado para dado sensível sob separação de
funções** — é o mesmo princípio do campo de senha: quem administra **define** o
valor e **não lê** o valor em vigor. E ele mantém a dívida 78 fechada por
construção: **ler continua exigindo escopo `tudo`; só escrever foi delegado.**
**`cliente_documentos_select` continua intocada, e a asserção 23 é o que impede
alguém de afrouxá-la para "resolver" a cegueira.**

🔴 **O seletor de tipo NÃO nasce em `'cpf'` no modo cego, e a razão é a mesma
regra.** Hoje ele cai em `'cpf'` quando não há linha lida (`:232-233`) — e no
modo cego isso seria a tela **afirmando que o tomador é pessoa física** sobre um
documento que ela não leu. **Meia verdade inventada é vazamento com sinal
trocado:** ela decide a retenção federal (§4.5, topo). No modo cego o seletor
começa **sem escolha** e salvar exige escolher.

#### 🔴 A MEDIÇÃO DE 08/09 QUE MATOU O CAMINHO DIRETO — a escrita cega passa por RPC

⚠️ **Um rascunho desta seção mandava o operador cego gravar direto na tabela, pelo
PostgREST. Foi MEDIDO em PGlite na T3 (caso 36) e não funciona.** As três medidas,
com o mesmo operador (`gerir_clientes`, sem escopo `tudo`):

| O comando | O que acontece |
|---|---|
| `insert` simples, cliente **sem** documento | ✅ **grava**, 1 linha, e o dono relê normalizado |
| `update ... where cliente_id = $1` | 🔴 **ZERO linhas — mesmo COM o verbo** |
| `insert ... on conflict do update` (o `upsert` do PostgREST) | 🔴 **recusado**, com ou sem `returning` |

🔴 **A causa é do Postgres, não do desenho:** comando que **lê** uma coluna — o
`where`, o `returning`, o `on conflict` — exige direito de `select`, e o Postgres
aplica as **policies de `select`** na escolha das linhas. `cliente_documentos_select`
exige escopo `tudo`, que esse operador não tem: **a linha que existe fica invisível
para o comando**, e um `update` que não vê linha nenhuma afeta zero.

🔴 **E a consequência que condena o desenho direto:** para quem não lê,
`lerDocumento` sempre devolve `null`, então `estadoDoDocumento` só devolve
`'sem-acesso'` quando `tem_documento` é **verdadeiro** — isto é, **o modo `cega`
cobre exatamente e apenas o caso em que já EXISTE documento**, que é exatamente o
caso que o caminho direto não consegue gravar. **Cliente sem documento cai em
`'sem-cadastro'`, modo `edicao`, e ali o `insert` simples funciona.** ⚠️ **Pelo
caminho direto, o modo `cega` seria um botão que só pode falhar.**

🔴 **A DECISÃO (08/09): a escrita do documento passa a ser uma RPC
`security definer`, e ela é o único caminho de gravação — para todo mundo, não só
para o operador cego.** É o conserto que as dívidas 229 e 230 já nomeavam, trazido
para esta fase em vez de adiado.

**O contrato da função, e cada linha dele existe por um motivo:**

| O que | Por quê |
|---|---|
| `returns void` | 🔴 **o valor NUNCA volta a quem chamou.** É o que mantém a assimetria escrever-sem-ler sem depender de `RETURNING` |
| `security definer` + `set search_path = ''` | ela precisa **enxergar a linha** para substituí-la; é isso que o caminho direto não conseguia |
| 🔴 a alçada conferida **por dentro**, com o **mesmo predicado** das policies `cliente_documentos_insert`/`_update` que esta fase escreve — dono do espaço **ou** o verbo `gerir_clientes` naquele espaço | ⚠️ **`security definer` desliga a RLS: a checagem interna É a fronteira de segurança.** Ela vai `coalesce(..., false)`, fail-closed, pela doutrina do nulo (§4.8) |
| o `espaco_id` **derivado do cliente**, nunca recebido por parâmetro | parâmetro de espaço numa função que ignora RLS é convite a gravar no espaço alheio |
| o gatilho `cliente_documento_valido` da `0055` continua valendo | é ele que normaliza e confere o dígito verificador, e a mensagem dele fala do **número que a pessoa acabou de digitar** |
| `revoke all ... from public, anon, authenticated` **antes** do `grant execute ... to authenticated`, com **assinatura completa** | toda função nasce com `EXECUTE` para `PUBLIC` (Global Constraints) |

🔴 **E é a RPC que decide quem ouve qual mensagem de colisão — não a tela.** Ao
capturar `unique_violation`, ela pergunta se **quem chamou pode ler
`cliente_documentos`** (o mesmo predicado de escopo `tudo` de
`cliente_documentos_select`) e responde:

- **pode ler** → a frase de sempre, *"Já existe um cliente com este documento nesta
  empresa."*, que para ele não revela nada que ele não pudesse ler;
- 🔴 **não pode ler** → a **mesma** recusa genérica de qualquer outro erro. **O
  `23505` cru nunca chega a ele, nem pela rede.**

⚠️ **Isso move o oráculo da tela para o servidor, e é o ponto todo.** A regra 3 da
§8.7 (colapsar erros no modo cego) **continua valendo como segunda rede** — mas ela
deixa de ser a única, e um `if` esquecido no JSX não reabre mais nada.
🔴 **A dívida 229 é FECHADA por esta decisão, e a 230 também** (§12).

⚠️ **O que a RPC NÃO faz, declarado:** ela **não** afrouxa
`cliente_documentos_select` em byte nenhum — ler continua exigindo escopo `tudo`, a
dívida 78 continua fechada, e a asserção 23 continua sendo o que impede alguém de
"resolver" a cegueira pela porta errada. E ela **não** registra autoria: dois
operadores gravando em sequência continuam sendo última-escrita-vence sem trilha —
**dívida 231**, que exige coluna nova numa tabela de fase anterior e não é desta.

⚠️ **E o `RETURNING` é uma armadilha real, não teórica.** `salvarDocumento`
(`services/clientes.ts`) faz `upsert(...).select('documento, tipo').single()` — e
o `RETURNING` de um `insert`/`update` **é submetido às policies de `select`**.
Para quem escreve às cegas isso é, no melhor caso, zero linhas com `PGRST116`
traduzido como falta de permissão; no pior, erro cru. **De um jeito ou de outro,
a escrita cega com `RETURNING` quebra em produção com a migration tendo aplicado
verde.** 🔴 **A decisão: `salvarDocumento` deixa de gravar na tabela e passa a
chamar a RPC da subseção acima — devolvendo `void`, e a tela relê pelo caminho
único que já existe (`lerDocumento`, por invalidação).** ⚠️ **O `RETURNING` some
por consequência, não por conserto:** a RPC já devolve `void`, e é por isso que
a armadilha desta seção deixa de existir em vez de ser contornada. Os dois chamadores já descartam o retorno
(`useComercial.ts:220-226` e o `salvarDocMutation` do diálogo), então **não há
segunda fonte da verdade a criar**: quem pode ler relê o valor **normalizado
pelo gatilho**, e quem não pode continua recebendo `null`. **O comportamento
medido está no caso 36-f (§9.2).**

🔴 **E é assim que o operador cego sabe que gravou, sem ver nada:** o campo
**volta a ficar vazio** depois do sucesso, e o aviso de existência **vira o de
"existe documento cadastrado"** — porque o gatilho da `0055` acendeu
`tem_documento` e a lista de clientes foi invalidada. **O sinal de sucesso é a
mudança do aviso, nunca o eco do número.**

⚠️ **Substituir às cegas APAGA o que estava lá, e a tela diz isso antes** —
texto exato em §8.7. 🔴 **E substituir SÓ funciona pela RPC** (subseção acima): pelo
caminho direto o `update` do operador cego afeta zero linhas, medido no caso 36.
⚠️ **E dois operadores salvando em sequência é
última-escrita-vence sem que nenhum dos dois perceba:** o segundo sobrescreve o
primeiro, `tem_documento` continua `true`, o aviso não muda de texto e não há
trilha de quem gravou o quê. **Isso a RPC desta fase NÃO resolve** — resolver exige
coluna de autoria numa tabela de fase anterior —, e vai declarado como **dívida 231**.

🔴 **E o `23505` deixa de ser um oráculo para quem escreve às cegas.**
`uq_cliente_documento_por_espaco` é único por espaço, então gravar um documento
que já está em outro cliente devolve **`23505`**, e a tela hoje o traduz como
*"Já existe um cliente com este documento nesta empresa."*
(`AddClienteDialog.tsx:133`). **Para quem LÊ, essa frase é útil e não revela
nada que ele não pudesse ler.** 🔴 **Para quem escreve às cegas, ela vira um
oráculo de sondagem:** digitando CPFs, ele descobre **quais pessoas são clientes
daquela empresa** — um fato sobre terceiros que a policy de `select` existe para
esconder, e que **não** é "um número que ele já digitou": o que ele aprende é a
resposta, não a pergunta. **A decisão: no modo cego, TODO erro do servidor que
não seja o `22023` do dígito verificador recebe o MESMO texto** (§8.7), e o
`23505` deixa de ter frase própria — uma colisão fica indistinguível de qualquer
outra recusa. O `22023` continua específico porque ele fala do número que a
pessoa **acabou de digitar**, e não da base.
⚠️ **O que sobra na TELA, declarado:** ele ainda aprende que *aquele valor*
falhou. É um canal mais estreito e sem semântica.
🔴 **E o conserto real está nesta fase, não numa dívida:** a RPC escolhe a
mensagem pelo alcance de leitura de quem chamou (subseção acima), então o
`23505` cru **não chega ao operador cego nem pela aba de rede**. **O colapso na
tela vira segunda rede, não a única** — e é assim que a **dívida 229 fecha**.
🔴 **A régua de quem recebe qual mensagem NÃO é uma checagem de permissão do
lado do app:** é `estadoDoDocumento` = `'sem-acesso'`, que a tela deduz de um
fato que o banco já lhe deu (`tem_documento` verdadeiro **e** linha lida nula).
**Quem lê o documento daquele cliente nunca cai nessa perna**, e o dono continua
com a frase informativa.

🔴 **Os DOIS `delete` NÃO são tocados, e a ausência é decisão de domínio.** O
rótulo do verbo na tela de cargos é **"Cadastrar e editar clientes"** (§8.1), e
ele diz exatamente o que a pessoa pode. Um `delete` escondido atrás desse rótulo
seria o administrador do espaço **concedendo apagar** enquanto lê **cadastrar e
editar** — privilégio que ninguém pediu, na tela que existe para dizer quem pode
o quê. ⚠️ **E em `cliente_documentos` isso vale com força extra:** apagar o
documento **volta a bloquear a emissão** para aquele cliente, sem que quem apagou
consiga sequer ler o que apagou.

⚠️ **E o domínio concorda com o rótulo, não o contrário.** A necessidade que
abriu este bloco (§4.5, acima) é **uma só**: sem documento cadastrado a emissão
recusa, e o faturamento não pode depender de o sócio estar disponível
para digitar um CNPJ. **Nada nela é sobre apagar.** Apagar um cliente remove uma
contraparte do histórico — de faturas, de contratos, do funil —, é ato raro, e o
mercado o trata como ato de administrador (quando não o substitui por
inativação). **Corrigir cadastro é rotina; excluir contraparte não é.**
⚠️ **O preço, declarado:** o operador com o verbo que cadastrar um cliente
duplicado **não consegue apagá-lo** — ele edita, ou chama o dono. §13, item 10.

🔴 **E a consequência de TELA dos dois `delete`, porque a auditoria de 08/09
achou o lugar exato em que ela morde.** No cadastro do cliente
(`AddClienteDialog.tsx`), **"Salvar documento" e "Remover documento" vivem hoje
dentro do MESMO `if` de dono** — e o segundo dispara `delete from
cliente_documentos`. **Abrir o invólucro inteiro ao verbo abriria os dois.**
🔴 **E `delete` sob RLS FILTRA, não levanta:** o não-dono receberia **zero linhas
e sucesso**, a tela diria *"Documento removido"* e limparia o campo — **falsa
sensação de ter apagado um CPF que continua no banco.** Isso é **pior que não
oferecer o botão**: a pessoa deixa de procurar o dono porque acredita que já
resolveu.
**A regra, e ela é de uma linha:** **o gate segue o VERBO SQL do elemento, nunca
o bloco em que ele mora.** Escrita (`insert`/`update`) → o verbo;
**apagar → o dono, sempre.** ⚠️ **O mesmo vale para `onExcluir` do cliente**, e
são esses **dois** os únicos pontos de `delete` das duas telas.

🔴 **`coalesce(..., false)` em todas as pernas**, sem exceção — `posso_no_setor`
pode devolver **NULL**, e NULL numa policy recorta como falso mas numa guarda
`if not` **abre a porta** (§4.8, onde o mecanismo está medido). A asserção
7 vale para o predicado das policies também.
⚠️ **O dono continua passando pela primeira perna**, sempre: verbo nenhum tira
poder de quem já tinha.
⚠️ **`clientes_select` NÃO é tocada** — ler a carteira continua sendo de todo
membro do espaço, como a `0052` decidiu. O que muda é só quem **escreve**.
⚠️ **`oportunidades` NÃO é tocada.** Ela é do funil, não do cadastro do tomador,
e nada nesta fase depende dela. Fica como está — **dívida 224**.

🔴 **E o preço da LEITURA — que esta fase NÃO paga, e essa é a notícia.** A
`0052` deixou o documento fora de `clientes` **de propósito** (`0052:19-23`),
porque sob RLS "lê-todos-do-espaço" o **CPF de um cliente pessoa física ficaria
legível por todo membro** — e RLS é por linha, não por coluna. A `0055` resolveu
isso pondo o documento em **tabela irmã com leitura restrita a escopo `tudo`**, e
escreveu no cabeçalho: *"Divida 78 fechada."* 🔴 **Esta fase LÊ de lá e não copia
nada:** o cálculo é `security definer` e enxerga a linha sem que ninguém na tela
passe a enxergá-la. **O alcance de leitura pela interface não muda em NENHUM
byte** — nem para o dono, nem para o escopo `tudo`, nem para o escopo `setor`.
**A dívida 78 continua fechada, e a dívida 225 não chega a existir** (§12).

### 4.6 Bloco E — `fatura_tributos` (`11.2` + `11.3`)

```sql
create table if not exists public.fatura_tributos (
  id            uuid primary key default gen_random_uuid(),
  espaco_id     uuid not null references public.espacos (id) on delete cascade,
  fatura_id     uuid not null,

  --  A GERACAO. Nasce 1. Cada nota de credito que muda a base cria a geracao
  -- seguinte, e a anterior FICA. O corrente e `max(geracao)` -- DERIVADO, sem
  -- coluna `vigente`: estado derivado sem reconciliador e a armadilha de
  -- metas.status, e a 0060 ja recusou a mesma tentacao em faturas.status.
  geracao       integer not null default 1 check (geracao > 0),

  tributo       public.tributo_fiscal not null,

  --  'incidente' = devido PELA empresa sobre a receita (ISS, PIS, COFINS,
  -- CBS, IBS, DAS).  'retido' = retido PELO cliente e abatido do recebimento
  -- (IRRF, CSRF, ISS retido). AS DUAS NATUREZAS NUNCA SE SOMAM: somar produz
  -- um "total de tributos" que nao existe em lugar nenhum do mundo real.
  natureza      text not null
                  constraint fatura_tributos_natureza_conhecida
                  check (natureza in ('incidente','retido')),

  --  O VENCIMENTO A QUE ESTE TRIBUTO SE REFERE. NULO no incidente (ele e do
  -- DOCUMENTO inteiro); NOT NULL no retido (a retencao e DO PAGAMENTO, e uma
  -- fatura de tres vencimentos sofre tres retencoes -- ou mais, se algum
  -- vencimento tiver dois setores: ver `setor_id` logo abaixo).
  vencimento    date,

  --  🔴 O SETOR DO TITULO A QUE ESTA RETENCAO PERTENCE -- EIXO DO RATEIO, E
  -- NAO DO PISO (7.2). NULO no incidente (o tributo devido e do DOCUMENTO, nao
  -- de um setor) e NULAVEL no retido (o item avulso e o contrato sem setor
  -- nascem sem setor -- 0060:204-209).
  --  ELE EXISTE PORQUE A DESPESA DE RETENCAO TEM DE CAIR NO SETOR CERTO DA
  -- DRE: a 0060 gera UM TITULO POR (vencimento, setor_id) (0060, passo 8), e o
  -- titulo de retencao segue o principal. Sem esta coluna, uma fatura com itens
  -- de dois setores no MESMO vencimento produziria (a) colisao no indice unico
  -- do retido e (b) a despesa de retencao dos dois setores lancada na DRE de UM
  -- so -- distorcendo o resultado dos dois, em silencio.
  --  🔴 E ELE NAO E EIXO DO PISO. Quem decide SE retem e a soma do vencimento
  -- inteiro, de todos os setores -- e o pagamento do tomador (Lei 10.833 arts.
  -- 30 e 31 par. 3). Comparar o piso por setor dispensa duas metades de R$ 150
  -- enquanto o cliente retem sobre os R$ 300, e a conciliacao nao fecha sem
  -- que nada no banco diga por que. Ver 7.2 e o caso de teste 31.
  setor_id      uuid,

  base          numeric(14,2) not null check (base >= 0 and base <> 'NaN'::numeric),
  aliquota      numeric(7,6)  not null check (aliquota >= 0 and aliquota <> 'NaN'::numeric),
  valor         numeric(14,2) not null check (valor >= 0 and valor <> 'NaN'::numeric),

  --  🔴 O QUE SOBROU DE RETENCAO DEPOIS DE UMA NOTA DE CREDITO (4.10.2.1).
  -- Zero em toda linha normal. Diferente de zero SO na geracao N+1 de uma
  -- retencao cujo titulo JA FOI EFETIVADO: ali `valor` continua sendo o que o
  -- cliente RETEVE DE FATO (e o que o DARF pagou), e esta coluna diz quanto
  -- daquilo DEIXOU DE SER DEVIDO com a base reduzida. O devido reapurado e
  -- `valor - retido_a_maior`, e a diferenca e CREDITO TRIBUTARIO do prestador
  -- (Lei 9.430/1996 art. 74; IN RFB 2.055/2021) -- nao e dinheiro a sair nem a
  -- entrar, e por isso NAO GERA LANCAMENTO NENHUM no caixa.
  --  🔴 SEM ELA a diferenca nao existe em lugar nomeavel: ou nasceria um
  -- segundo titulo de retencao (a empresa pagando o imposto duas vezes) ou a
  -- linha N+1 valeria 75 com um titulo de 150 ao lado, escondendo que 150 ja
  -- sairam. Ver o caso de teste 15.
  --  E ELA E O QUE PRESERVA A INVARIANTE: em toda linha `devido` com titulo,
  -- `valor` E O VALOR DO TITULO. Gravar o reapurado em `valor` quebraria isso
  -- em silencio.
  retido_a_maior numeric(14,2) not null default 0,

  --  O QUE ACONTECE COM ESTE NUMERO NO MUNDO. Quatro respostas, e as quatro
  -- sao FATO GRAVADO e nao deducao posterior -- 'dispensado_minimo' e
  -- 'informativo' produzem os dois `valor > 0` que NAO viram dinheiro, e
  -- deduzir isso na leitura confundiria os dois para sempre.
  recolhimento  text not null
                  constraint fatura_tributos_recolhimento_conhecido
                  check (recolhimento in ('devido','dispensado_minimo',
                                          'dispensado_regime','informativo')),

  --  AS DUAS DATAS DA SECAO 3.3.
  fato_gerador       date not null,
  fato_gerador_regra text not null
                  constraint fatura_tributos_regra_conhecida
                  check (fato_gerador_regra in ('emissao','credito_ou_pagamento',
                                                'pagamento')),

  --  A TRILHA (3.4): QUAL linha de parametro produziu este numero, e sob qual
  -- regime. `regime` e SNAPSHOT e nao join: a linha de parametro pode ser de
  -- uma vigencia que ninguem mais consulta, e a pergunta "sob que regime esta
  -- fatura foi apurada?" tem de ser respondida por UMA leitura.
  parametro_id  uuid not null,
  regime        public.regime_tributario not null,

  --  🔴 O RESTO DO SNAPSHOT, E ELE E O QUE MATA O EMBED (8.6). `regime` ja
  -- estava aqui pelo motivo acima; a vigencia e a frase seguem o MESMO motivo,
  -- e sem elas a ficha da fatura precisaria fazer join em parametros_fiscais
  -- -- tabela cuja RLS so libera quem tem `parametrizar_fiscal` (4.11). O
  -- embed voltaria `null` para o operador financeiro, e RLS FILTRA em select:
  -- nao levanta erro, some com o dado. Tela branca ou cabecalho mudo, sem uma
  -- linha de log.
  --  A DATA DE INICIO DA VIGENCIA QUE PRODUZIU ESTE NUMERO. Congelada de
  -- proposito: e fato desta apuracao, nao estado atual do cadastro.
  parametro_vigencia_inicio date not null,
  --  A FRASE QUE A UI MOSTRA AO LADO DA LINHA (4.10.3), montada no servidor e
  -- GRAVADA junto com o numero: "IRRF 1,5% sobre R$ 10.000,00 (RIR/2018 art.
  -- 714) -- retido pelo cliente no pagamento", "ISS 3,00% -- Sao Paulo, item
  -- 1.06". E ela que carrega o municipio e o item da LC 116 sem expor a linha
  -- de parametro inteira.
  --  🔴 GRAVADA, E NAO REMONTADA NA LEITURA. A regra e o texto mudam juntos
  -- (4.10.3); remontar a frase tres anos depois a montaria pela regra de HOJE,
  -- explicando a fatura antiga com uma lei que nao valia quando ela nasceu.
  -- Mesma doutrina de `regime` e de `aliquota`: apuracao e historia gravada.
  explicacao    text not null,

  --  O TITULO DE RETENCAO (3.2). SO existe em `natureza='retido'` E quando o
  -- recolhimento e 'devido' -- retencao dispensada NAO gera lancamento.
  --  FK SIMPLES, `on delete set null`: a composta para transacoes e
  -- IMPOSSIVEL (42830) e criar `unique` novo em `transacoes` esta proibido
  -- desde o aviso 2 da 0054. Molde literal de fatura_itens.transacao_id.
  transacao_id  uuid references public.transacoes (id) on delete set null,

  criado_em     timestamptz not null default now(),

  constraint fatura_tributos_retido_tem_vencimento
    check ( (natureza = 'retido') = (vencimento is not null) ),
  --  🔴 SETOR SO NO RETIDO. O incidente e do documento inteiro; um setor
  -- gravado nele seria lido como rateio que ninguem calculou.
  constraint fatura_tributos_setor_so_no_retido
    check ( setor_id is null or natureza = 'retido' ),
  constraint fatura_tributos_titulo_so_no_retido
    check ( transacao_id is null or natureza = 'retido' ),
  --  🔴 DISPENSA NAO GERA TITULO. Sem este check, um dia alguem grava
  -- 'dispensado_minimo' com transacao e o caixa passa a descontar uma
  -- retencao que a lei dispensou -- e o numero fica plausivel.
  constraint fatura_tributos_dispensa_sem_titulo
    check ( recolhimento = 'devido' or transacao_id is null ),
  --  🔴 O EXCEDENTE NUNCA PASSA DO QUE FOI RETIDO. `retido_a_maior > valor`
  -- seria a empresa "recuperando" mais do que o cliente reteve.
  constraint fatura_tributos_retido_a_maior_faixa
    check ( retido_a_maior >= 0 and retido_a_maior <= valor
            and retido_a_maior <> 'NaN'::numeric ),
  --  E SO EXISTE ONDE HOUVE RETENCAO DE FATO. Incidente nao e retido por
  -- ninguem, e dispensa nao virou DARF -- excedente ali seria numero inventado.
  constraint fatura_tributos_retido_a_maior_so_no_devido
    check ( retido_a_maior = 0
            or (natureza = 'retido' and recolhimento = 'devido') )
);
```

**Os dois índices únicos PARCIAIS** — a chave natural muda de forma com a
natureza, e um único índice com `coalesce` esconderia isso:

```sql
create unique index if not exists uq_fatura_tributos_incidente
  on public.fatura_tributos (espaco_id, fatura_id, geracao, tributo)
  where vencimento is null;
--  🔴 A CHAVE DO RETIDO E (…, vencimento, setor_id) PORQUE A LINHA E POR
-- TITULO: a decisao de reter e por vencimento (7.2), mas o VALOR se distribui
-- pelos setores daquele vencimento e ha uma linha por setor. Sem `setor_id` na
-- chave, a segunda linha de uma fatura multi-setor colide com 23505 e a
-- emissao inteira aborta.
--  `nulls not distinct` E OBRIGATORIO: `setor_id` e nulo em item avulso, e
-- em indice unico comum NULO NUNCA COLIDE -- duas retencoes sem setor do
-- mesmo vencimento passariam as duas, e a fatura nasceria com retencao em
-- dobro sem erro nenhum. Disponivel desde o PG 15; producao e 17.6 e o
-- PGlite e 18.3, logo vale nos dois (caso de teste 26).
create unique index if not exists uq_fatura_tributos_retido
  on public.fatura_tributos (espaco_id, fatura_id, geracao, tributo,
                             vencimento, setor_id)
  nulls not distinct
  where vencimento is not null;
```

### 4.7 Bloco F — FKs e índices, e a ORDEM é parte do desenho

⚠️ **Os índices únicos do Bloco B e do Bloco E vêm ANTES deste bloco.** Toda FK
composta para `(espaco_id, id)` exige o índice único no alvo; invertido, **42830**
derruba a migration inteira. Foi o que a `0060` documenta em `0060:47-50`.

| FK | De → para | `on delete` | Por quê |
|---|---|---|---|
| `fatura_tributos_fatura_fkey` | `(espaco_id, fatura_id)` → `faturas (espaco_id, id)` | `cascade` | apagar a fatura apaga a apuração dela; a apuração sem fatura não é auditoria, é órfã |
| `fatura_tributos_parametro_fkey` | `(espaco_id, parametro_id)` → `parametros_fiscais (espaco_id, id)` | `restrict` | 🔴 **a linha de parâmetro NÃO some enquanto houver fatura apurada por ela.** É o que garante §3.4 |
| `fatura_tributos.transacao_id` | → `transacoes (id)` | `set null` | apagar o lançamento na tela de Lançamentos não apaga a apuração; a ficha passa a dizer **título removido do caixa** |
| `fk_tributo_setor` | `(espaco_id, setor_id)` → `setores (espaco_id, id)` | `set null (setor_id)` | molde literal de `fk_item_setor` (`0060:404-406`): apagar o setor não apaga a apuração, e a retenção passa a ser "sem setor" — que é estado legítimo, o mesmo do item avulso |

🔴 **`restrict` e a armadilha 10:** o PGlite é PG 18.3 e a produção 17.6, e uma
violação de `on delete restrict` levanta **`23001` no PGlite** e **`23503` em
produção**. **O teste aceita os dois códigos**, sem exceção. Está no `CLAUDE.md`
e já mordeu.

Todas as FKs vão dentro de `do $$ begin if not exists (select 1 from
pg_constraint where conname = '...') then alter table ... add constraint ...`
— armadilha 7.

**Índices de consulta:**

```sql
create index if not exists idx_fatura_tributos_fatura
  on public.fatura_tributos (espaco_id, fatura_id, geracao);
create index if not exists idx_fatura_tributos_transacao
  on public.fatura_tributos (transacao_id) where transacao_id is not null;
--  A consulta do 11.5 futuro: "tudo que venceu no mes, por tributo".
create index if not exists idx_fatura_tributos_competencia
  on public.fatura_tributos (espaco_id, fato_gerador, tributo);
```

### 4.8 Bloco G — as auxiliares

#### `parametro_fiscal_vigente(p_espaco uuid, p_data date)`

```sql
create or replace function public.parametro_fiscal_vigente(p_espaco uuid, p_data date)
returns public.parametros_fiscais
language sql
stable
security definer
set search_path = ''
as $$
  select pf.* from public.parametros_fiscais pf
   where pf.espaco_id = p_espaco
     and pf.vigencia_inicio <= p_data
   order by pf.vigencia_inicio desc
   limit 1;
$$;
```

🔴 **`p_data` é obrigatório e não tem default.** Um default `current_date`
convidaria a chamada sem data, e a chamada sem data reescreve a história
(§2.1, decisão 2). **Sem default, a omissão é 42883 na compilação, não um número
errado em produção.**

⚠️ **`security definer`:** a policy de `parametros_fiscais` restringe por escopo
(§4.11), e a função de cálculo precisa do parâmetro **mesmo quando quem fatura
não tem alçada para vê-lo**. Ela devolve a linha inteira, então **não ganha
`execute` para ninguém** (molde de `montar_linhas_de_fatura`, `0060:2117`) e só é
chamada de dentro de outras `security definer`.

#### `aliquota_efetiva_simples(p_anexo text, p_rbt12 numeric, p_data date)`

```sql
create or replace function public.aliquota_efetiva_simples(
  p_anexo text, p_rbt12 numeric, p_data date)
returns numeric
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  c_sem_rbt12 constant text :=
    U&'a receita bruta de 12 meses (RBT12) n\00E3o est\00E1 informada nos par\00E2metros fiscais';
  c_sem_faixa constant text :=
    U&'a receita de 12 meses ultrapassa o teto do Simples Nacional -- confirme o regime com o contador';
  v_f record;
begin
  --  🔴 PERNA `is null` EXPLICITA E PRIMEIRO (doutrina do nulo). Sem ela,
  -- `null <= receita_ate` e NULL, o `select` acha zero linhas, e o `not found`
  -- abaixo culparia o teto do Simples por um campo em branco.
  if p_anexo is null or p_rbt12 is null or p_data is null then
    raise exception '%', c_sem_rbt12 using errcode = '22023';
  end if;
  --  RBT12 ZERO E EMPRESA NOVA, e nao erro: a lei manda usar a receita do
  -- mes proporcionalizada. NAO temos esse dado aqui -> a primeira faixa,
  -- que e o resultado correto para quem esta comecando.
  if p_rbt12 = 0 then
    p_rbt12 := 1;   -- evita a divisao por zero da formula, sem mudar a faixa
  end if;

  select f.aliquota_nominal, f.parcela_deduzir into v_f
    from public.simples_faixas f
   where f.anexo = p_anexo
     and f.vigencia_inicio <= p_data
     and f.receita_ate >= p_rbt12
   order by f.vigencia_inicio desc, f.receita_ate asc
   limit 1;
  if not found then
    raise exception '%', c_sem_faixa using errcode = '22023';
  end if;

  --  A FORMULA DA LC 123 art. 18 par. 1-A, e o arredondamento vem DEPOIS,
  -- na secao 6.1: aqui a aliquota sai com SEIS casas de proposito.
  return round((p_rbt12 * v_f.aliquota_nominal - v_f.parcela_deduzir) / p_rbt12, 6);
end $$;
```

#### `fator_r_simples(p_folha12 numeric, p_rbt12 numeric)` → `numeric`

Devolve `folha12 / rbt12`, com `rbt12 = 0` respondendo `0` (empresa sem receita
não tem Fator R, e **zero cai no Anexo V**, que é o ramo mais caro — fail-closed
também aqui: na dúvida, o ramo que **não** subestima o tributo).

#### `posso_no_setor(...)` — **não é recriada**

A auxiliar da `0060:594` já é genérica por verbo. Esta fase **a usa** com
`'parametrizar_fiscal'` e não a toca. ⚠️ 🔴 **E a usa com `coalesce`:**

```sql
if not coalesce(public.posso_no_setor(v_espaco, null, 'parametrizar_fiscal'), false) then
  raise exception '%', c_sem_alcada using errcode = '42501';
end if;
```

**Sem o `coalesce` a guarda não roda** — e o mecanismo foi **MEDIDO em 09/09**,
porque a versão anterior desta spec (e o `CLAUDE.md`) descreviam o errado.

🔴 **`x in (subselect VAZIO)` é `false`, não NULL.** O NULL de `posso_no_setor`
(`0060:594-612`, um `select` de expressão única, **sem `from`**) tem hoje **uma
fonte só: argumento nulo** — e só com o subselect **não** vazio, porque
`null in (vazio)` também é `false`. A outra fonte teórica, uma **linha NULL**
dentro do subselect, **não é alcançável** aqui: `meus_setores()` filtra
`setor_id is not null` (`0032:150`) e `espaco_membros.espaco_id` é `not null`.

⚠️ **O que NÃO muda:** quando o NULL acontece, `if not NULL then raise` **não
entra no ramo**, a guarda de alçada some e qualquer um passa. É o FAIL-OPEN
registrado no `CLAUDE.md` em 07/09. 🔴 **Toda chamada desta fase leva `coalesce`,
sem exceção** — ele é barato e correto em qualquer dos cenários —, e a
**asserção 7** (§9.1) lê o corpo das funções e aborta a migration se achar uma
sem. ⚠️ **A asserção é a rede real desse risco, não o caso 20:** a guarda 1 de
`definir_parametros_fiscais` rejeita `p_espaco is null` **antes** de a guarda 3
rodar, então o NULL não é alcançável por aquela porta.

### 4.9 Bloco H — `definir_parametros_fiscais` (`11.1`)

```sql
create or replace function public.definir_parametros_fiscais(
  p_espaco uuid, p_vigencia date, p_regime text, p_valores jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
```

**As guardas, na ordem exata** — e a ordem é o desenho: nulo primeiro, alçada
depois, domínio por último.

| # | Guarda | Código | Mensagem exata (UI) |
|---|---|---|---|
| 1 | `p_espaco is null or p_vigencia is null or p_regime is null` | `22023` | `os parâmetros fiscais precisam da empresa, da data de início da vigência e do regime tributário` |
| 2 | espaço não existe / não é meu | `P0002` | `empresa não encontrada` |
| 3 | 🔴 `not coalesce(posso_no_setor(p_espaco, null, 'parametrizar_fiscal'), false)` | `42501` | `só quem tem a permissão de parametrização fiscal pode mudar o regime tributário da empresa` |
| 4 | `p_regime` fora do enum | `22023` | `regime tributário desconhecido: informe Simples Nacional, Lucro Presumido ou Lucro Real` |
| 5 | 🔴 `p_vigencia > current_date + interval '1 year'` | `22023` | `a vigência não pode começar a mais de um ano no futuro` |
| 6 | 🔴 já existe linha com **essa mesma** `vigencia_inicio` | `23505` (deixa subir) | a UI traduz: `já existe uma vigência começando em <data>. Vigência não se edita — escolha outra data de início, e a linha nova passa a valer dali em diante` |
| 7 | 🔴 **Existe fatura viva e já apurada cuja DATA DE EMISSÃO é `>= p_vigencia`** — a condição exata está abaixo | `22023` | `há faturas já apuradas a partir de <v_primeira>: uma vigência retroativa mudaria o imposto de faturas emitidas. Crie a vigência a partir de <v_ultima + 1 dia> ou cancele as faturas` |
| 8 | regime = Simples e falta `rbt12`/`folha12` | `22023` | `o Simples Nacional precisa da receita bruta dos últimos 12 meses e da folha dos últimos 12 meses para calcular a alíquota efetiva` |
| 9 | regime ≠ Simples e falta `pis_aliquota`/`cofins_aliquota` | `22023` | `informe as alíquotas de PIS e COFINS do regime escolhido` |
| 10 | `iss_aliquota` presente e fora de `[0, 0.05]` | `22023` | `a alíquota de ISS fica entre 0% e 5% (LC 116/2003), e vai em FRAÇÃO: informe 0,03 para 3% — o número 3 seria 300%` |
| 11 | `cbs_ibs_efeito='informativo'` e `p_vigencia >= '2027-01-01'` | `22023` | `a partir de 2027 a CBS e o IBS deixam de ser informativos — confirme o efeito com o contador` |
| 12 | 🔴 `p_valores->>'regime'` presente e **diferente** de `p_regime` | `22023` | `o regime tributário chegou duas vezes e com valores diferentes: <p_regime> e <p_valores.regime>` |

🔴 **A guarda 7 é a que protege §3.4** e é a mais fácil de esquecer. Sem ela um
contador "corrige" a alíquota criando vigência retroativa e **toda fatura já
apurada passa a divergir do que o cliente reteve**, sem erro nenhum.

🔴 **E ela NÃO se escreve como "a vigência da última fatura emitida": FATURA NÃO
TEM VIGÊNCIA.** A frase é ambígua e as duas leituras que ela permite estão as
duas erradas — uma trava o mês corrente na primeira fatura emitida, a outra
deixa passar a retroativa intermediária (vigência em 05/09 com faturas de 10/09
apuradas pela linha de 01/09). **A condição é sobre a DATA DE EMISSÃO**, que é a
mesma data com que a apuração leu o parâmetro (`p_data_emissao =
faturas.emitida_em::date`, §4.10.3) — logo é exatamente ela que uma vigência
nova reescreveria:

```sql
--  GUARDA 7 -- VIGENCIA RETROATIVA SOBRE FATURA JA APURADA.
-- `>= p_vigencia`, e nao `>`: uma vigencia que COMECA no dia da emissao ja
-- passa a valer para aquela fatura (parametro_fiscal_vigente usa
-- `vigencia_inicio <= p_data`).
select min(f.emitida_em::date), max(f.emitida_em::date)
  into v_primeira, v_ultima
  from public.faturas f
 where f.espaco_id = p_espaco
   and f.status <> 'cancelada'
   and f.emitida_em::date >= p_vigencia
   and exists (select 1 from public.fatura_tributos ft
                where ft.espaco_id = p_espaco and ft.fatura_id = f.id);

if v_primeira is not null then
  raise exception '%', format(c_vigencia_retroativa,
                              to_char(v_primeira, 'DD/MM/YYYY'),
                              to_char(v_ultima + 1, 'DD/MM/YYYY'))
    using errcode = '22023';
end if;
```

**As três pernas, e cada uma responde a uma leitura errada:**

| Perna | Por que ela está aí |
|---|---|
| `f.emitida_em::date >= p_vigencia` | 🔴 É o teste inteiro. **Não** compara com a *última* fatura, e sim com **cada uma**: a vigência de 05/09 é recusada pela fatura de 10/09, que é o caso que a redação antiga deixava passar |
| `exists (… fatura_tributos …)` | Fatura **anterior a esta fase** não tem apuração e não é reescrita por vigência nenhuma — travar por causa dela seria bloquear sem dano |
| `f.status <> 'cancelada'` | A mensagem oferece *"ou cancele as faturas"*, e ela tem de ser verdade. ⚠️ A apuração da cancelada **fica** no banco (§4.10.2) — se o `exists` fosse o único filtro, cancelar não destravaria nada e a mensagem estaria mentindo |

⚠️ **O que ela NÃO bloqueia, e isso também é o desenho:** com faturas emitidas em
10/09, criar a vigência de **11/09** passa. Nada foi apurado a partir dali, e o
mês corrente **não** fica travado pela primeira fatura do mês — que era a outra
leitura errada. **A âncora positiva disso é metade do caso de teste 11.**

⚠️ **`v_primeira`/`v_ultima` num único `select … into`**, e não dois: duas
consultas sobre a mesma condição podem discordar se alguém emitir entre elas, e
a mensagem citaria uma data que a guarda não usou.

⚠️ **`p_valores` é `jsonb` e não 15 parâmetros.** Não é economia: **os campos
variam com o regime** e uma assinatura fixa obrigaria o cliente a mandar `null`
em oito posições, cuja **ordem** ninguém confere. Com `jsonb` a chave está
escrita. **E a extração é explícita, chave a chave, com `->>` e cast** — nada de
`jsonb_populate_record`, que aceitaria chave desconhecida em silêncio (um
`pis_aliquotaa` digitado errado viraria `null` sem reclamar). 🔴 A função
**recusa chave desconhecida** com `22023` e a mensagem
`o campo "<chave>" não existe nos parâmetros fiscais`.

🔴 **E "conhecida" é uma lista TAXATIVA, escrita aqui, com DEZENOVE chaves** —
sem ela cada implementador inventa a sua e a tela quebra na chave que ele não
lembrou:

```
regime,
iss_municipio_ibge, iss_municipio_nome, iss_item_lc116, iss_aliquota,
iss_regra_retencao,
pis_aliquota, cofins_aliquota,
cbs_aliquota, ibs_aliquota, cbs_ibs_efeito,
irrf_aliquota, csrf_aliquota, retencao_valor_minimo, irrf_regra_minimo,
simples_anexo, simples_rbt12, simples_folha12,
observacao
```

São **as colunas do Bloco B que o contador preenche**, e nada mais: `id`,
`espaco_id`, `vigencia_inicio`, `criado_em` e `criado_por` **não** estão na lista
— quem os mandasse estaria tentando escolher a chave primária ou o autor da
linha, e a recusa é a resposta certa.

🔴 **`regime` ESTÁ na lista, e é a única chave que aparece duas vezes na
chamada.** Ela existe em `p_valores` porque o **mesmo objeto JSON** do formulário
alimenta a `previa_fiscal` (§4.9.1), onde `p_parametros` **precisa** dela — não
há `p_regime` lá. Recusá-la aqui faria a tela ter de **desmontar o objeto antes
de gravar**, e o dia em que alguém esquecesse disso a gravação morreria com
`o campo "regime" não existe nos parâmetros fiscais` — bloqueando a fase inteira
por uma chave que a própria spec exige do outro lado. ⚠️ **Quem manda é
`p_regime`** (é ele que a guarda 4 valida e que grava a coluna); `p_valores.regime`
é conferido e descartado, e **divergir entre os dois é a guarda 12** — aceitar em
silêncio deixaria a tela gravar um regime e simular outro.

**Retorno:** o `id` da linha criada.

### 4.9.1 🔴 Bloco H2 — `previa_fiscal`, e por que ela existe

**A pergunta que a fase anterior respondeu, feita de novo aqui:** a Faturamento
criou `previa_de_fatura` porque **a emissão é irreversível** — o documento nasce
numerado e desfazê-lo é um void, não um `undo`. **Vale o mesmo em `11.1`, e a
resposta está escrita na §3.4:** `parametros_fiscais` é ***append-only*, selada
contra `update` e `delete`**; a guarda 7 recusa vigência retroativa assim que
existir fatura apurada; e a FK `restrict` do Bloco F impede até apagar a linha
depois. **Uma vigência gravada errada não se corrige — só se sucede.** Definir
parâmetro fiscal é, portanto, tão irreversível quanto emitir, e pelo mesmo
motivo merece a mesma prévia.

⚠️ **E o dano de errar é maior aqui do que numa fatura.** A fatura errada é uma;
a linha de parâmetro errada calcula **todas** as faturas da vigência, em
silêncio — é o risco R3, e o `check` de faixa só pega o absurdo (`3` no lugar de
`0.03`), nunca o plausível (3% onde o município cobra 5%). **A prévia é o único
lugar em que o contador vê o número em reais antes de a linha existir.**

```sql
create or replace function public.previa_fiscal(
  p_espaco uuid, p_parametros jsonb, p_base_por_titulo jsonb,
  p_total numeric, p_cliente uuid, p_data date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
```

**`stable` e não `volatile`, e a declaração é a promessa:** esta RPC **não
escreve em lugar nenhum** — nem em `parametros_fiscais`, nem em
`fatura_tributos`, nem em `transacoes`.

**As guardas, na ordem de sempre — nulo, alçada, domínio:**

| # | Guarda | Código | Mensagem exata (UI) |
|---|---|---|---|
| 1 | `p_espaco is null or p_data is null or p_total is null` | `22023` | `a simulação precisa da empresa, da data e do valor a simular` |
| 2 | espaço não existe / não é meu | `P0002` | `empresa não encontrada` |
| 3 | 🔴 `not coalesce(posso_no_setor(p_espaco, null, 'parametrizar_fiscal'), false)` | `42501` | `só quem tem a permissão de parametrização fiscal pode simular tributos` |
| 4 | 🔴 `p_total <= 0` ou `p_total` é `NaN` | `22023` | `o valor a simular precisa ser positivo` |
| 5 | 🔴 `p_parametros` é nulo **e** não há linha em vigor em `p_data` — 🔴 **HERDADA: é a guarda 13, e ela NÃO é reescrita aqui** (§4.10.3) | `22023` | a **mesma** mensagem da §5.2: `esta empresa ainda não tem parâmetros fiscais para <dd/mm/aaaa> …` |
| 6 | 🔴 chave desconhecida em `p_parametros` (a lista taxativa da §4.9) — **ou** `p_parametros` não-nulo **sem** a chave `regime` | `22023` | `o campo "<chave>" não existe nos parâmetros fiscais` · sem `regime`: `a simulação precisa do regime tributário` |
| 7 | 🔴 regime ≠ Simples, `p_cliente` informado, **sem linha em `cliente_documentos`** **e** `retencao_federal = 'automatico'` — 🔴 **HERDADA: é a guarda 14, e ela NÃO é reescrita aqui** (§4.10.3) | `22023` | a **mesma** mensagem da guarda 14 de `emitir_fatura` |

🔴 **As guardas 5 e 7 continuam numeradas e continuam sendo SETE recusas — mas
`previa_fiscal` só ESCREVE cinco.** As duas bloqueantes moram em
`calcular_tributos_da_fatura` (§4.10.3) e chegam aqui por herança, pelo mesmo ato
de chamar a conta. ⚠️ **Reescrevê-las neste corpo é o defeito**, não o zelo: duas
redações da mesma regra divergem no primeiro ajuste, e a asserção 25 reprova a
migration se elas aparecerem aqui. **As cinco próprias (1, 2, 3, 4 e 6) rodam
ANTES da chamada**, porque nenhuma delas é sobre a conta: são sobre a pergunta.

🔴 **A guarda 3 usa o MESMO verbo da escrita, e isso é decisão.** Simular é ler
a alíquota, a RBT12 e a folha em forma de resultado; quem não pode ver a linha
de parâmetro (§4.11) não pode vê-la por dentro de uma simulação. **Um verbo de
leitura mais frouxo aqui seria o buraco que a policy da §4.11 fecha.**

🔴 **A guarda 7 é o que impede a prévia de mentir.** Uma prévia que respondesse
uma pergunta que a emissão **recusaria** (§5.2, cliente sem documento) faria
o contador parametrizar contra um número que nunca vai acontecer. É a mesma
doutrina de N6 da `0060`, do lado de cá: **a prévia e a emissão respondem a
mesma conta ou não há prévia.** Por isso as duas chamam
`calcular_tributos_da_fatura` — a única implementação existente.
🔴 **E é por isso que ela carrega a quarta perna, `retencao_federal =
'automatico'`: a condição é LITERALMENTE a da §5.2 e a da última linha da §7.1**,
sem uma vírgula a mais. Uma guarda mais **larga** aqui quebraria a paridade pelo
outro lado — com `'nunca'` ou `'sempre'` no cadastro, **o documento não decide
nada** (a política do cliente já decidiu), a emissão passa e grava
`'dispensado_regime'` ou retém, e uma prévia que recusasse esse mesmo documento
faria o contador acreditar que a fatura não sai. **Paridade é nos DOIS sentidos:
a prévia não pode responder o que a emissão recusa, nem recusar o que a emissão
responde.** A âncora é o caso de teste 7.
🔴 **E é por isso que a redação da guarda saiu daqui:** enquanto ela era um texto
nesta seção e outro em `emitir_fatura`, "nem mais larga, nem mais estreita" era
uma promessa que só a leitura humana cobrava — e **`previa_de_fatura`, a terceira
porta, não tinha nem a promessa**. Com a guarda em `calcular_tributos_da_fatura`
(§4.10.3), *mais larga* e *mais estreita* deixam de ser possíveis: **é a mesma
linha de código nas três.**

**Os parâmetros, e o que cada um resolve:**

| Parâmetro | O que é | Por quê |
|---|---|---|
| `p_parametros` | os valores da vigência **a simular**: **a MESMA lista taxativa de dezenove chaves da §4.9**, e aqui `regime` é **obrigatória** — não há `p_regime` nesta assinatura. **Nulo = usar a linha em vigor em `p_data`** | É o ponto inteiro: ver o número **antes** de gravar uma linha que não se apaga. Nulo serve ao outro uso — "quanto sai de imposto hoje, com o que já está cadastrado?" |
| `p_base_por_titulo` | o documento hipotético, por `(vencimento, setor_id)`, no formato do §4.10.3. **Nulo = um único título, `vencimento = p_data`, `base = p_total`** | O piso dos R$ 10,00 é **por pagamento — isto é, por `vencimento`** (§7.2): simular 1× e 12× dá respostas diferentes, e é essa a diferença que o contador precisa ver. ⚠️ **Simular 1× em dois setores dá a MESMA resposta que 1× em um só**, porque o setor não é eixo do piso — e é bom que o contador veja isso também |
| `p_cliente` | o tomador a simular. **Nulo = simula só os tributos INCIDENTES**, e o retorno traz `tomador_ausente: true` | Quem sofre retenção é decidido pelo tomador (§7.1). Sem cliente, inventar um tomador PJ genérico seria a prévia respondendo por um cliente que não existe |
| `p_data` | a data do fato gerador simulada | §2.1, decisão 2: nunca `now()` |

**Retorno — `jsonb`, com sete chaves:**

```
{ regime, parametro_id, simulado, tomador_ausente,
  tributos: [ … as 14 colunas de calcular_tributos_da_fatura … ],
  bruto, liquido_previsto }
```

- **`simulado`** é `true` quando `p_parametros` veio preenchido, e a tela
  carimba **"simulação — nenhuma vigência foi criada"** ao lado do número.
  Sem esse carimbo, um contador que fechasse a tela acreditaria ter gravado.
- **`parametro_id`** é o `id` da linha usada, ou **`null`** quando `simulado`.
- **`liquido_previsto`** = `bruto − Σ retidos com recolhimento 'devido'` — a
  **mesma** conta da pura `liquidoPrevisto` (§8.5) e da `previa_de_fatura`.

**Onde ela é chamada:** só em `/empresa/perfil/fiscal` (§8.1), no bloco
"Simular" do formulário de vigência. **A ficha da fatura e o diálogo de emissão
NÃO a chamam** — lá quem responde é `previa_de_fatura`, que já tem a fatura
real em mãos. São duas superfícies e a dívida 221 registra o preço.

### 4.10 🔴 Bloco I — as QUATRO RPCs da `0060`, republicadas

**Esta é a subseção mais perigosa da spec.** As quatro funções estarão **vivas
em produção** quando a `0062` rodar.

#### 4.10.1 A regra exata do `create or replace` × `drop` + `create`

| Situação | O que acontece com o `EXECUTE` | O que fazer |
|---|---|---|
| `create or replace function` com a **assinatura IDÊNTICA** | **Os grants são PRESERVADOS.** O objeto é o mesmo `oid`. | Republicar e **conferir** o grant na auto-verificação mesmo assim |
| Qualquer mudança na **lista de parâmetros** (tipo, quantidade, ordem) | 🔴 **Cria uma FUNÇÃO NOVA.** A antiga **continua existindo e chamável**, com a regra antiga e o grant antigo | `drop function public.<nome>(<tipos exatos>)` **+** `create` **+** `revoke all ... from public, anon, authenticated` **+** `grant execute ... to authenticated` |
| `create or replace` mudando o **tipo de retorno** | **Erro 42P13.** Não replaces; exige `drop` | idem acima |

🔴 **DECISÃO DE DESENHO: nenhuma das quatro muda de assinatura.** E isso **não é
para evitar o `drop`** — é porque **o dado que a retenção precisa não pertence à
chamada**:

- **quem** sofre retenção é decidido pelo **tomador** → mora em
  `cliente_documentos` (`tipo`: PF × PJ) e em `clientes` (`retencao_federal`),
  preenchidos no cadastro;
- **quanto** é decidido pelo **prestador** → mora em `parametros_fiscais`;
- **quando** é decidido pela **data do fato gerador** → sai de `faturas` e de
  `fatura_itens`.

Passar qualquer um deles como parâmetro da RPC seria deixar a **tela** escolher a
alíquota, e uma tela desatualizada calcularia com a alíquota do ano passado.
**A conta é do servidor, inteira.**

⚠️ **O tipo de retorno também não muda** — as quatro continuam devolvendo o mesmo
tipo. `emitir_fatura` continua `jsonb`; ela ganha **duas chaves novas**
(`retencoes` e `titulos_de_retencao`), e chave nova em `jsonb` não é mudança de
assinatura.

🔴 **Mas os QUATRO `comment on function` da `0060` passam a mentir, e os quatro
são reescritos na `0062`.** Comentário que mente é pior que comentário ausente —
ele é lido como contrato:

| Função | O que o comentário da `0060` diz | O que a `0062` escreve |
|---|---|---|
| `emitir_fatura` | *"Devolve jsonb de CINCO chaves… DOZE guardas, DEZOITO mensagens de 22023"* (`0060:1364`) | **SETE** chaves (`retencoes`, `titulos_de_retencao`), **CATORZE** guardas (as 13 e 14 do §4.10.2) e **VINTE** mensagens de `22023` — uma por guarda nova |
| `cancelar_fatura` | *"NOVE guardas"* (`0060:1531`) | **DEZ** guardas (§4.10.2.1) |
| `emitir_credito_de_fatura` | *"Devolve {numero, efeito, saldo_do_titulo, saldo_da_fatura}"* (`0060:1863`) | a mesma frase **mais `retencoes_mantidas`** |
| `previa_de_fatura` | *"Devolve total + itens…, titulos e parcelas"* (`0060:2000`) | a mesma frase **mais `tributos` e `liquido_previsto`** |

**A asserção 14 (§9.1) lê os quatro e aborta se qualquer número velho
sobreviver.** ⚠️ **`comment on` NÃO acompanha `create or replace`:** quem não
reescrever o comentário fica com a função nova e o contrato antigo, e a
migration aplica verde.

🔴 **Mas a `0062` faz o `revoke`/`grant` explícito das quatro assim mesmo**, no
Bloco K, **cada linha com a assinatura completa DAQUELA função**. Motivo: se alguém *tiver*
mudado a assinatura entre a escrita desta spec e a implementação, o
`create or replace` vira **`create` de sobrecarga silenciosa** e a função antiga
fica **aberta ao `PUBLIC`** — foi o defeito que derrubou a `0055` em 04/09. O
pré-voo (§4.1, item 2) recusa antes; o `revoke` explícito é o cinto.

🔴 **E as QUATRO assinaturas são DIFERENTES — só `emitir_fatura` tem sete tipos.**
Escrever a lista de sete nas outras três não é zelo, é `42883`
(*function does not exist*) no meio da migration, ou — pior, se alguém "consertar"
tirando o `if exists` — um `grant` para uma assinatura que ninguém chama, deixando
a função real **sem** o revoke defensivo que este bloco existe para dar. **As
quatro, literais da `0060`, e cada linha de `revoke`/`grant` copia a sua:**

| Função | Assinatura, como vai no `revoke`/`grant` |
|---|---|
| `emitir_fatura` | `(uuid, uuid, uuid[], jsonb, date, text, uuid)` — **sete** (`0060:1052`) |
| `cancelar_fatura` | `(uuid, text)` — **dois** (`0060:1368`) |
| `emitir_credito_de_fatura` | `(uuid, uuid, numeric, text)` — **quatro** (`0060:1534`) |
| `previa_de_fatura` | `(uuid, uuid[], jsonb, date)` — **quatro** (`0060:1875`) |

⚠️ **A asserção 10 é quem prova que o par `revoke`/`grant` acertou o alvo:** ela lê
o catálogo por `oid`, não por texto, então uma linha que errou a assinatura
aparece lá como *"a função perdeu o execute"* — e é assim que se distingue erro de
assinatura de erro de grant.

#### 4.10.2 O que muda em cada uma

| RPC | Mudança | 🔴 O que quebra se for esquecida |
|---|---|---|
| `emitir_fatura` | Passo 6.5 novo, **entre o passo 8 (títulos) e o passo 9 (D3)**: apura tributos, grava `fatura_tributos` geração 1 e cria os títulos de retenção. Guarda 13 (parâmetro em vigor) e guarda 14 (tomador indefinido) passam a existir — 🔴 **mas nenhuma das duas é ESCRITA aqui: as duas são HERDADAS de `calcular_tributos_da_fatura` (§4.10.3), que o passo 6.5 chama** | sem ela a fase não existe |
| `previa_de_fatura` | Devolve **duas chaves novas** — `tributos` (a lista) e `liquido_previsto` — pela **mesma** função de cálculo, chamada com **`p_data_emissao := current_date`** (ver abaixo). 🔴 **E herda as guardas 13 e 14 pelo mesmo ato de chamá-la** | 🔴 **a prévia divergiria da emissão**, que é o defeito estrutural que N6 da `0060` existe para não cometer. **A conta mora numa função só, e as duas a chamam** |
| `cancelar_fatura` | **Guarda 10 nova** (nenhuma retenção já efetivada) e, passada ela, apaga os **títulos de retenção** da fatura junto com os títulos principais. As linhas de `fatura_tributos` **NÃO são apagadas** — ver abaixo | 🔴 **fatura anulada deixaria despesas de retenção fantasmas no caixa, para sempre**, e o dono veria imposto a pagar de uma fatura que não existe |
| `emitir_credito_de_fatura` | **Reapura** sobre a base reduzida, grava **geração N+1** e ajusta os títulos de retenção — **inclusive o que fazer quando um deles já foi recolhido, §4.10.2.2** | a nota de crédito reduz o bruto e deixa a retenção do bruto inteiro: o líquido fica **menor que o correto** e o cliente reclama do valor que não bate |

🔴 **`previa_de_fatura` não recebe data de emissão — e a que ela passa é
`current_date`, escrita assim, sem alternativa.** A assinatura das quatro não
muda (F6, §4.10.1), então a prévia **não pode** ganhar um parâmetro de data; e
`calcular_tributos_da_fatura` exige `p_data_emissao`, porque é ele que escolhe a
linha de vigência (§4.10.3). O valor tem de sair de algum lugar, e a spec o
nomeia para que ninguém improvise:

| Candidato | O que aconteceria |
|---|---|
| 🔴 **`current_date`** — **a escolha** | É **a mesma data que a emissão usaria**: `faturas.emitida_em` nasce `now()`, e `emitir_fatura` passa `v_fatura.emitida_em::date`. Prévia e emissão no mesmo dia leem a **mesma** vigência, que é o que N6 exige |
| ❌ `p_vencimento` | **Quebra N6 em silêncio.** Documento simulado em 30/12/2026 com vencimento em 10/01/2027 buscaria a vigência de 2027 (onde CBS e IBS deixam de ser informativos e PIS/COFINS estão extintos), enquanto a emissão no mesmo dia usaria a de 2026. **A tela prometeria um líquido que a emissão não entrega** — exatamente o defeito que o caso de teste 16 existe para pegar |
| ❌ `null` | A função cairia em "não há parâmetro em vigor" e a prévia recusaria documento algum |

⚠️ **`current_date` não contradiz "nunca `now()`" (§2.1, decisão 2).** Aquela
regra é sobre **a data do fato gerador de uma fatura**, que sai de `faturas`, e
sobre a `previa_fiscal` (§4.9.1), em que o contador **escolhe** `p_data`. Aqui a
pergunta é literalmente *"quanto sai se eu emitir agora"*, e a resposta de
"agora" é o relógio.
⚠️ **O resíduo, declarado:** prévia aberta em 31/12 às 23h59 e emitida em 01/01
às 00h01 leria vigências diferentes. Só morde na virada de vigência, e a
emissão — que é quem grava — está sempre certa. **Dívida 226.**

**Sobre o cancelamento, sem a alternativa que a tabela abria:** os títulos de
retenção são **apagados** (como a `0060` já faz com os principais), e as linhas
de `fatura_tributos` **ficam, inalteradas e sem marca de cancelamento**, com a
fatura em `status='cancelada'`. **A apuração de uma fatura anulada é história
fiscal**, e o `11.5` vai precisar dela para explicar por que um valor destacado
não virou DARF. Só o **lançamento no caixa** some. 🔴 **Não há "geração
cancelada":** uma coluna de estado em `fatura_tributos` seria estado derivado
sem reconciliador — `faturas.status` **já** responde se a fatura vive, e é ele
que a leitura consulta. É o mesmo motivo que recusou a coluna `vigente` (§4.6).
O caso de teste 13 é a âncora disso.

🔴 **E o `delete` é ESTE, escrito para não haver arbítrio** — os títulos de
retenção **não estão em `fatura_itens`**, que é de onde a `0060` tira os ids das
transações a apagar, então quem os aponta é `fatura_tributos.transacao_id`:

```sql
--  Os titulos de retencao de TODAS as geracoes desta fatura. A guarda 10 ja
-- garantiu que nenhum deles esta efetivado.
delete from public.transacoes t
 where t.id in (select ft.transacao_id
                  from public.fatura_tributos ft
                 where ft.fatura_id = p_fatura
                   and ft.transacao_id is not null);
```

| A decisão | Por quê |
|---|---|
| 🔴 **O critério é `fatura_tributos.transacao_id`, e não `origem_metadata`** | é a **FK**, não um texto: um `jsonb` com o `fatura_id` dentro depende de a emissão ter escrito a chave certa, e um `@>` que erre a forma apaga **zero linhas em silêncio**, deixando a despesa fantasma que esta regra existe para evitar. ⚠️ **`origem_metadata.fonte` continua sendo a marca de LEITURA** — é por ela que o `11.5` acha o que compensar, que o caso 13 confere e que o `0062_down` limpa órfão sem fatura; **achar não é apagar** |
| 🔴 **TODAS as gerações, não só a vigente** | uma fatura que já sofreu nota de crédito tem gerações 1..N, e **só a última tem título vivo** — mas a `0060` não promete isso, e um recorte por `max(geracao)` deixaria órfão qualquer título que uma reapuração futura esquecesse de recriar. **`where fatura_id = p_fatura` é o recorte inteiro, e é o que a guarda 10 já varre** |
| 🔴 **As linhas de `fatura_tributos` NÃO são apagadas, e a FK faz o resto** | `transacao_id` é `on delete set null` (§4.7): apagada a transação, a linha da apuração **fica, com `transacao_id` nulo**. É exatamente o estado que a história fiscal precisa — o valor destacado continua explicável, e o `11.5` sabe que ele não virou DARF porque **não há título**. ⚠️ **`titulo_so_no_retido` e as outras constraints do §4.6 aceitam o nulo**; nenhuma delas exige título |

⚠️ **A âncora disso é o caso 13**, que confere quatro coisas: **antes** do void as
linhas retidas têm `transacao_id` **não nulo** (senão o caso prova o void de uma
fatura que nunca teve título, e passa por vacuidade); **depois**, zero transações
de `fonte='retencao_fatura'`, o `count(*)` de `fatura_tributos` **idêntico** e
🔴 **`transacao_id is null` em todas as linhas retidas** — que é a prova de que o
`delete` alcançou **estes** títulos, e não de que ele não tinha o que alcançar.

#### 4.10.2.1 🔴 A guarda 10 de `cancelar_fatura` — retenção efetivada

A `0060` tem **nove** guardas, e a **6** é *"nenhum título recebido"*. Ela
consulta **só** `fatura_itens` (`0060:1290-1299`) — e **os títulos de retenção
não estão em `fatura_itens`**, nem podem estar: eles não são itens do
documento. Sem uma guarda própria, a fatura cujo **título de retenção já foi
baixado** é anulada e o lançamento conciliado é **deletado do caixa**, sem
bloqueio nenhum.

🔴 **E apagar uma retenção efetivada é apagar um FATO.** O dinheiro foi retido
pelo cliente e recolhido em DARF pelo tomador; o comprovante existe e o
contador vai compensá-lo. É a doutrina que a fase anterior já fixou —
*"dinheiro que entrou não se desfaz"* — **do lado do que saiu**, e é a mesma que
a §4.10.2 aplica à nota de crédito (`retencoes_mantidas`). ⚠️ A baixa do título
de retenção é **independente** da do principal (dívida 218), então o caso não é
teórico: a Guarda 6 pode passar (principal pendente) e a retenção estar paga.

**A guarda, na ordem: depois da 6 e antes da 7** — é da mesma família e o
usuário deve ver as duas objeções na mesma ordem em que o dinheiro acontece:

```sql
--  GUARDA 10 -- NENHUMA RETENCAO JA EFETIVADA. Espelho da guarda 6 para os
-- titulos que NAO estao em fatura_itens.
if exists (
  select 1 from public.fatura_tributos ft
    join public.transacoes t on t.id = ft.transacao_id
   where ft.fatura_id = p_fatura and t.efetivada) then
  raise exception '%', c_retencao_paga using errcode = '55000';
end if;
```

**A mensagem, exata:**
> `esta fatura tem retenção já paga no caixa: anular apagaria um tributo que foi
> efetivamente recolhido. Estorne a baixa da retenção em Lançamentos e tente de
> novo — ou emita uma nota de crédito, que preserva o que já aconteceu.`

⚠️ **Ela é `55000` e não `42501`**, como a guarda 6: não é falta de alçada, é um
fato do mundo que o void não alcança.

⚠️ **`cancelar_fatura` passa a ter DEZ guardas, e o `comment on function` dela
diz "NOVE guardas"** (`0060:1531`). O comentário é **reescrito para DEZ** na
`0062` — comentário que mente é pior que comentário ausente, e a **asserção 14**
(§9.1) passa a ler os dois comentários. **A prova é o caso de teste 25.**

**Sobre a nota de crédito:** a nova geração recalcula **tudo**, não só a
diferença. `geracao = (select coalesce(max(geracao),0)+1 ...)`. Os títulos de
retenção da geração anterior são **apagados e recriados** com o valor novo — e
não editados: editar um lançamento que o operador pode já ter conciliado é pior
que substituí-lo, porque a edição não deixa rastro e o `delete`+`insert` deixa.
⚠️ **Exceção:** título de retenção cuja transação já esteja `efetivada = true`
**não é tocado** — dinheiro que já saiu não se desfaz. Ele é **contado e
devolvido** na chave `retencoes_mantidas`, molde literal do
`parcelas_mantidas` da D3 (`0060`, passo 9).
🔴 **E "não é tocado" NÃO é o fim da regra — a §4.10.2.2 diz o que acontece com a
DIFERENÇA**, que é onde o dinheiro se perde ou se conta duas vezes.

#### 4.10.2.2 🔴 A nota de crédito contra retenção JÁ RECOLHIDA — onde a diferença fica

**O caso, com números:** fatura de R$ 10.000, IRRF de R$ 150 retido, título de
retenção **baixado** (`efetivada = true`) e o DARF pago. Uma nota de crédito de
50% reduz a base para R$ 5.000, e a reapuração dá IRRF de **R$ 75**. A regra do
parágrafo acima diz que o título de R$ 150 **não é tocado** — e **parava aí**.
Os dois caminhos que a omissão abria são os dois danos que esta subseção fecha:

| O que a omissão permitia | O dano |
|---|---|
| Nascer um **segundo** título de R$ 75 na geração N+1 | R$ 225 saindo do caixa por um imposto de R$ 150. **A empresa paga duas vezes** |
| A geração N+1 gravar R$ 75 e nenhum título | O `liquidoPrevisto` (§8.5) deduz R$ 75 e **esconde que R$ 150 já saíram** — a tela promete R$ 75 a mais do que vai entrar |

🔴 **O que o mercado faz, e é ele quem decide:** retenção **recolhida a maior**
não se desfaz e não se paga de novo. O valor retido é **antecipação de tributo
próprio do prestador** e continua **integralmente** compensável na apuração do
IRPJ/CSLL (Lei 9.430/1996, art. 2º, §4º); o excedente vira **crédito**, usado
na compensação declarada (Lei 9.430/1996, art. 74) ou pedido em restituição
por [PER/DCOMP](https://www.gov.br/receitafederal/pt-br/assuntos/orientacao-tributaria/restituicao-ressarcimento-reembolso-e-compensacao/per_dcomp-web_-saldo-negativo-de-irpj-ou-csll.pdf)
([IN RFB 2.055/2021](https://www.normaslegais.com.br/legislacao/instrucao-normativa-rfb-2055-2021.htm),
que revogou a IN 1.717/2017). **Não há estorno pela fatura, não há DARF novo e
não há devolução do cliente.**

**A regra, então — e ela é do laço de retenção da geração N+1:**

| # | Regra |
|---|---|
| 1 | 🔴 **O título efetivado NÃO é tocado:** nem `delete`, nem `update`, nem título novo ao lado. Ele continua com **R$ 150** e `efetivada = true`. **Nenhum lançamento nasce por causa da diferença** — ela não é dinheiro a sair nem a entrar |
| 2 | 🔴 A linha da geração N+1 daquele `(tributo, vencimento, setor_id)` nasce com `valor` = **o que foi retido de fato** (R$ 150), `recolhimento='devido'` e `transacao_id` = **o id da MESMA transação efetivada**, reaproveitado. É o único ponto do laço em que o `insert` da §7.4 **não roda** |
| 3 | 🔴 `retido_a_maior` = `valor_retido − valor_reapurado` = **R$ 75,00** (§4.6). **É aqui que a diferença existe, nomeada e consultável** |
| 4 | O **devido reapurado** é **derivado**: `valor − retido_a_maior`. Não ganha coluna própria — dois números para uma subtração divergem no primeiro ajuste. ⚠️ **E é ele que fecha com `round(base × aliquota, 2)`**, não o `valor`: `base` e `aliquota` da linha continuam sendo os da **reapuração** (R$ 5.000 × 1,5% = R$ 75). **A invariante da linha, então, é `valor − retido_a_maior = round(base × aliquota, 2)`**, e ela só não é `check` porque o arredondamento do rateio multi-setor (§6.1) desloca um centavo entre setores do mesmo vencimento |
| 5 | As demais retenções — as de título **não** efetivado — seguem a regra do fim da §4.10.2.1: `delete` + `insert` com o valor novo e `retido_a_maior = 0` |

🔴 **E a `explicacao` daquela linha é OUTRA, porque a frase padrão mentiria.**
`base` e `aliquota` continuam sendo os da reapuração (base R$ 5.000), e uma
frase *"IRRF 1,5% sobre R$ 5.000,00"* ao lado de um `valor` de R$ 150,00 faria a
ficha parecer errada. A frase gravada é:

> `IRRF 1,50% sobre R$ 5.000,00 (RIR/2018 art. 714) — R$ 150,00 já retidos e
> recolhidos sobre a base anterior; R$ 75,00 recolhidos a maior após a nota de
> crédito, crédito a compensar na apuração`

⚠️ **`greatest(retido − reapurado, 0)`, e o zero é guarda de verdade.** A nota de
crédito só **reduz** a base, então o reapurado nunca passa o retido; se um
caminho futuro invertesse isso, a diferença seria retenção **a menor**, que exige
título complementar — e esta fase **não o gera**. **Dívida 228.**
⚠️ **A reapuração pode cair abaixo do piso dos R$ 10,00** (§7.2): aí o devido é
zero, `retido_a_maior = valor` inteiro e `recolhimento` **continua `'devido'`** —
o dinheiro saiu, e um `'dispensado_minimo'` com título ao lado violaria o
`check fatura_tributos_dispensa_sem_titulo` além de mentir.

🔴 **O `liquidoPrevisto` continua deduzindo `valor`, e é isso que o torna
verdadeiro:** o cliente reteve R$ 150, e são R$ 150 que não entram nesta fatura.
Deduzir o reapurado faria a tela prometer um líquido maior do que o que chega.
**O crédito dos R$ 75 é da apuração do prestador, não do recebível desta fatura**
— compensá-lo é `11.5`, **dívida 219**, que já estava registrada e agora tem de
onde ler o número.

**A prova são as DUAS metades, no caso de teste 15 (§9.2):** o título efetivado
continua no banco, intacto, **com R$ 150,00**; e a linha da geração 2 tem
`retido_a_maior = 75.00`. Sem a primeira, um `delete` que passasse despercebido
ficaria verde; sem a segunda, a diferença sumiria sem ninguém notar.

#### 4.10.3 `calcular_tributos_da_fatura` — a função que as quatro chamam

```sql
create or replace function public.calcular_tributos_da_fatura(
  p_fatura uuid, p_base_por_titulo jsonb, p_total numeric,
  p_cliente uuid, p_espaco uuid, p_data_emissao date,
  p_parametro_simulado public.parametros_fiscais default null)
returns table (
  tributo       public.tributo_fiscal,
  natureza      text,
  vencimento    date,
  setor_id      uuid,
  base          numeric(14,2),
  aliquota      numeric(7,6),
  valor         numeric(14,2),
  recolhimento  text,
  fato_gerador  date,
  fato_gerador_regra text,
  parametro_id  uuid,
  regime        public.regime_tributario,
  parametro_vigencia_inicio date,
  explicacao    text
) ...
```

🔴 **Ela NÃO devolve `retido_a_maior`, e continuam sendo CATORZE colunas.** O
excedente da §4.10.2.2 não é resultado de cálculo: ele sai da comparação entre o
que esta função apurou e o que **um título já efetivado** registra — fato que
só `emitir_credito_de_fatura` enxerga, no momento de gravar a geração N+1. Uma
décima quinta coluna aqui obrigaria a prévia e a emissão a devolver zero sempre,
e alguém acabaria lendo esse zero como "nada foi recolhido a maior" numa fatura
em que foi.

🔴 **`returns table(...)` com as CATORZE colunas nomeadas, e não `setof record`.**
Molde literal do raciocínio de `montar_linhas_de_fatura` (`0060`): `setof record`
obriga cada chamador a repetir a lista no `from f(...) as t(...)`, e duas listas
que divergirem produzem **colunas trocadas de posição** — alíquota no campo de
valor, sem erro nenhum.

🔴 **`p_base_por_titulo` é por `(vencimento, setor_id)`, não por vencimento.**
É a mesma régua do passo 8 da `0060`: o **título** nasce por
`(vencimento, setor_id)`, e é ele que decide **em qual setor** a despesa de
retenção cai. O formato é um array de objetos
`[{"vencimento":"2026-10-10","setor_id":null,"base":5000.00}, …]`, montado pela
emissão a partir do mesmo `group by fi.vencimento, fi.setor_id` que cria os
títulos, e pela prévia a partir de `montar_linhas_de_fatura`.

🔴 **Mas a função agrupa esse array por `vencimento` ANTES de testar o piso, e os
dois eixos não se misturam** (§7.2):

| | Régua | Para quê |
|---|---|---|
| **Teste do piso** | `group by vencimento` — soma **todos** os setores | é o **pagamento do tomador**, e a Lei 10.833 arts. 30 e 31 §3º fala dele. Uma comparação por vencimento, e o resultado vale para todas as linhas daquele vencimento |
| **Rateio e títulos** | `(vencimento, setor_id)`, como veio no array | é o **rateio gerencial** do prestador: uma linha de `fatura_tributos` e um título de retenção por setor, cada um no seu |

⚠️ **A ordem importa e é essa:** primeiro decide-se **se retém** (por vencimento),
só depois se distribui **quanto cai em cada setor** (rateio do valor já
arredondado, com o centavo do resto no setor de maior base — §7.2, passo 4).
Invertida, uma fatura de dois setores de R$ 150 no mesmo vencimento dispensaria
as duas metades enquanto o cliente retém sobre os R$ 300. **É o caso de teste
31.**

🔴 **Ela recebe a base já montada e NÃO lê `fatura_itens`.** A prévia chama antes
de existir fatura; a emissão chama depois. Uma função que lesse a tabela **não
serviria à prévia**, e duas funções divergiriam no primeiro ajuste. `p_fatura`
entra **só para a mensagem de erro** e aceita `null` na prévia.

🔴 **`p_parametro_simulado` é a linha de parâmetro que ainda NÃO existe** — e é
o que torna a `previa_fiscal` (§4.9.1) possível. Nulo (o caso da emissão e da
prévia de fatura), a função lê `parametro_fiscal_vigente(p_espaco,
p_data_emissao)` como sempre. Não-nulo, ela usa a linha recebida **sem tocar a
tabela** e devolve `parametro_id = null` em todas as linhas — porque não há
linha gravada a que apontar, e inventar um `id` seria trilha falsa. **Ela nunca
escreve nada em nenhum dos dois casos**: quem grava é `emitir_fatura`.
⚠️ **É um parâmetro de TIPO COMPOSTO (`public.parametros_fiscais`), não `jsonb`.**
Quem monta a linha candidata é a `previa_fiscal`, chave a chave, com a mesma
extração explícita da §4.9 — `jsonb_populate_record` aceitaria `pis_aliquotaa`
digitado errado em silêncio, e a prévia simularia uma alíquota nula sem avisar.

**`explicacao`** é a frase que a UI mostra ao lado de cada linha, montada no
servidor: `IRRF 1,5% sobre R$ 10.000,00 (RIR/2018 art. 714) — retido pelo cliente
no pagamento`. Ela nasce no servidor de propósito: a regra e o texto que a
explica **mudam juntos**, e separá-los garante que um dia a tela explique uma
regra que não roda mais.
🔴 **E a emissão a GRAVA, na coluna `explicacao` de `fatura_tributos` (§4.6)** —
ela não é só retorno. Gravada, ela congela com o número (mesma doutrina de
`regime`) **e carrega o município e o item da LC 116 até a ficha da fatura sem
que a tela precise ler `parametros_fiscais`**, que é tabela que o operador
financeiro não alcança (§8.6). ⚠️ **A linha do ISS diz o município e o item**:
`ISS 3,00% sobre R$ 10.000,00 — São Paulo, item 1.06 da LC 116`.

**`parametro_vigencia_inicio`** acompanha `regime` pela mesma razão e vai para a
mesma coluna homônima: é o `vigencia_inicio` da linha usada, e é o que o
cabeçalho da §8.2 mostra. Com `p_parametro_simulado` não-nulo (a prévia da
§4.9.1), ele é o `vigencia_inicio` **da linha candidata**, ainda que ela não
exista no banco — é dado que o contador digitou, não trilha.

**`EXECUTE` para ninguém** (Bloco K) — ela é `security definer`, lê parâmetro
fiscal de qualquer espaço e é chamada só de dentro das RPCs.

##### 🔴 As DUAS guardas bloqueantes moram AQUI, e é isso que faz a paridade ser estrutural

**São TRÊS as portas que chamam esta função** — `emitir_fatura`,
`previa_de_fatura` e `previa_fiscal` —, e as duas recusas bloqueantes da fase
(**parâmetro ausente** e **tomador indefinido**) valem para as três. Escritas
**dentro de cada porta**, elas seriam três cópias, e a paridade viraria
disciplina: bastava uma porta nova — ou um ajuste em duas das três — para a
prévia prometer o que a emissão recusa. 🔴 **Escritas AQUI, elas são uma só, e a
porta que esquecesse de herdá-las é a que não chamaria a função de cálculo —
isto é, a que não calcularia nada.**

⚠️ **É o mesmo raciocínio que pôs a conta numa função só, aplicado às recusas:**
uma conta compartilhada com guardas privadas não é uma conta compartilhada.

**As duas, na ordem, no topo da função — antes de qualquer cálculo:**

| # | Guarda | Condição, literal | Código | Mensagem |
|---|---|---|---|---|
| **13** | **parâmetro ausente** | `p_parametro_simulado is null` **e** `parametro_fiscal_vigente(p_espaco, p_data_emissao)` não achou linha | `22023` | a da §5.2, primeira linha, com `p_data_emissao` formatada em `DD/MM/YYYY` |
| **14** | **tomador indefinido** | `p_cliente is not null` **e** regime ≠ Simples **e** **não existe** linha em `cliente_documentos` para `p_cliente` **e** `coalesce(clientes.retencao_federal,'automatico') = 'automatico'` | `22023` | a da §5.2, quarta linha, nomeando o cliente |

🔴 **A ORDEM é 13 e depois 14, e ela é obrigatória por dependência, não por
gosto:** a 14 pergunta *"o regime é Simples?"*, e **quem responde isso é a linha
de parâmetro** — a simulada ou a vigente. **A 13 é quem resolve essa linha.**
Invertida, a 14 leria um regime nulo, `regime <> 'simples'` seria **NULL**, o
`if` trataria como falso e **a guarda não rodaria**: tomador desconhecido
passaria, sem retenção, prometendo o bruto inteiro. **É a doutrina do nulo
(§5.2) na ordem das guardas.**

🔴 **A guarda 14 tem `p_cliente is not null` como PRIMEIRA perna, e ela não é
zelo:** a `previa_fiscal` aceita simular **sem tomador** (`p_cliente` nulo →
`tomador_ausente: true`, §4.9.1). Sem essa perna, simular os tributos incidentes
de uma empresa passaria a exigir um cliente que a pergunta não tem — a prévia
ficaria **mais rígida** que a emissão, que é o outro lado do mesmo defeito.
🔴 **E a perna `is null` do `p_parametro_simulado` vem antes da consulta**, nunca
depois: a §4.9.1 simula **com nenhuma vigência no banco** (caso 28), e uma guarda
13 que consultasse primeiro recusaria exatamente o uso que a prévia existe para
servir.

⚠️ **Onde o `22023` cai, porta por porta:** em `emitir_fatura`, dentro do passo
6.5 — e como a função é **uma transação**, o `raise` desfaz a numeração, os
títulos e tudo o que os passos anteriores gravaram; o operador vê a recusa e
**nenhuma fatura nasce**. Em `previa_de_fatura` e `previa_fiscal`, que nada
gravam, ele sobe direto.

🔴 **As duas continuam se chamando "guarda 13" e "guarda 14" de `emitir_fatura`,
e os números não mudam:** a emissão passa a ter **CATORZE** recusas — **doze
próprias e as duas herdadas** — e **VINTE** mensagens de `22023`, que é o que os
`comment on function` da §4.10.1 dizem e o que a asserção 14 lê. **Herdada é onde
está escrita, não de quem é.**

🔴 **E a asserção 25 (§9.1) é a que prova a herança nos DOIS sentidos**, porque
prosa não segura isso: as duas mensagens existem **no corpo de
`calcular_tributos_da_fatura` e em mais nenhum** das três portas (ninguém pode ser
mais rígido), **e** as três portas nomeiam `calcular_tributos_da_fatura` (ninguém
pode ser mais frouxo deixando de chamá-la). **A âncora de dado é o caso 7, que
faz as três portas responderem à mesma pergunta.**

### 4.11 Bloco J — RLS

```sql
alter table public.parametros_fiscais enable row level security;
alter table public.fatura_tributos    enable row level security;
alter table public.simples_faixas     enable row level security;
```

| Tabela | Policy | Predicado |
|---|---|---|
| `parametros_fiscais` | `parametros_fiscais_select` | `espaco_id in (select public.espacos_meus())` **e** ( `espaco_id in (select public.espacos_escopo_tudo())` **ou** `coalesce(public.posso_no_setor(espaco_id, null, 'parametrizar_fiscal'), false)` ) |
| `fatura_tributos` | `fatura_tributos_select` | o **predicado inteiro está escrito abaixo** — quatro pernas, delegando pela fatura **através de `fatura_itens`** |
| `simples_faixas` | `simples_faixas_select` | `true` para `authenticated` — é texto de lei |

🔴 **`fatura_tributos_select` NÃO pode nomear `public.faturas` num `exists`.**
`faturas_select` já consulta `fatura_itens`; um `exists` em `faturas` aqui fecha
o ciclo e **toda leitura morre com 42P17 em runtime**, com a migration aplicando
verde. A `0060` criou `fatura_emitida_por_mim` (`security definer`) exatamente
para quebrar essa recursão, e esta fase **reusa aquela função**, não escreve um
`exists`. **Asserção 13 (§9.1) lê o predicado e aborta se `faturas` aparecer.**

#### 🔴 O predicado de `fatura_tributos_select`, inteiro

```sql
--  O RECORTE E PELA FATURA, NAO PELA LINHA. `fatura_tributos.setor_id` e
-- NULO em todo tributo INCIDENTE por constraint (4.6,
-- fatura_tributos_setor_so_no_retido): ISS, PIS, COFINS, CBS, IBS e DAS nao
-- tem setor e nunca vao ter. Um `setor_id in (select meus_setores())` aqui
-- esconderia os SEIS de todo gestor setorial, que veria a fatura inteira e o
-- quadro fiscal PELA METADE -- e o buraco seria mudo, porque select sob RLS
-- FILTRA e nao levanta.
--  A DOUTRINA E A DE `fatura_creditos_select` (0060) -- a apuracao e um FATO
-- SOBRE A FATURA, e quem enxerga a fatura enxerga a apuracao dela inteira --,
-- MAS O MECANISMO NAO PODE SER O DELA. `fatura_creditos_select` DELEGA com um
-- `exists` em `public.faturas`, e pode: `faturas_select` nao pergunta nada a
-- `fatura_creditos`, entao nao ha ciclo. Aqui NAO pode, e a diferenca nao esta
-- na tabela e sim em QUEM PERGUNTA A QUEM. Copiar aquele `exists` trocando o
-- nome da tabela e o erro que esta secao existe para impedir.
--  Esconder metade de um quadro fiscal e pior que mostra-lo inteiro -- e o
-- mesmo raciocinio que a 0060 escreveu para `faturas_select`, porque o total e
-- a soma de todas as linhas.
--  🔴 MAS ELE NAO PERGUNTA A `faturas`, E SIM A `fatura_itens`. As pernas 3 e
-- 4 sao COPIA LITERAL das pernas 3 e 4 de `faturas_select` (0060:2023-2040),
-- que ja consultam `fatura_itens` e ja rodam em producao. `fatura_itens_select`
-- NAO nomeia `fatura_tributos` nem `faturas` -- ela chama
-- `fatura_emitida_por_mim`, que e `security definer` --, entao a cadeia
-- fatura_tributos -> fatura_itens TERMINA ali e nao ha ciclo. Nomear `faturas`
-- e que fecharia o ciclo, e e o que a assercao 13 aborta.
drop policy if exists fatura_tributos_select on public.fatura_tributos;
create policy fatura_tributos_select on public.fatura_tributos
  for select to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and (
      espaco_id in (select public.espacos_escopo_tudo())
      or public.fatura_emitida_por_mim(fatura_tributos.espaco_id,
                                       fatura_tributos.fatura_id)
      or exists (select 1 from public.fatura_itens i
                  where i.espaco_id = fatura_tributos.espaco_id
                    and i.fatura_id = fatura_tributos.fatura_id
                    and i.setor_id in (select public.meus_setores()))
      or ( espaco_id in (select public.espacos_sem_setor())
           and not exists (select 1 from public.fatura_itens i
                            where i.espaco_id = fatura_tributos.espaco_id
                              and i.fatura_id = fatura_tributos.fatura_id
                              and i.setor_id is not null) )
    )
  );
```

**As quatro pernas, e o que cada uma responde:**

| Perna | Quem ela alcança |
|---|---|
| `espacos_escopo_tudo` | dono e cargo de escopo tudo — vê tudo do espaço |
| `fatura_emitida_por_mim` | 🔴 quem **emitiu** a fatura vê a apuração dela, ainda que os itens sejam de setor que ele não alcança. É a **quarta perna** da `0060`, reusada como função **de propósito** — trocá-la por um `exists` em `faturas` é o `42P17` |
| `exists` em `fatura_itens` com `meus_setores()` | 🔴 **é esta que resolve o achado.** O gestor setorial alcança a linha **porque a FATURA tem item no setor dele**, e não porque a linha de tributo tenha setor — então ele lê **as suas retenções e também os incidentes de `setor_id` nulo** |
| `espacos_sem_setor` + `not exists` de item com setor | espaço que não usa setor nenhum, molde literal da quarta perna de `faturas_select` |

🔴 **E `posso_no_setor` NÃO é chamada aqui — a terceira perna dela seria o
buraco.** `posso_no_setor(espaco, setor, verbo)` responde **verdadeiro** quando
`p_setor` é **nulo** (o nulo dispensa a prova de setor, nunca a de verbo — é o
que o comentário dela na `0060` diz). Como **todo tributo incidente tem
`setor_id` nulo**, `posso_no_setor(espaco_id, setor_id, 'faturar')` responderia
verdadeiro para **qualquer** membro com o verbo, em **qualquer** fatura do
espaço — inclusive nas que ele não pode ver. O que aqui protege é o recorte da
fatura, não o do verbo. **As policies desta família não chamam `posso_no_setor`,
e isso já era a dívida 151 da `0060`.**
⚠️ **E não há `coalesce` neste predicado — e a diferença para a linha de
`parametros_fiscais_select` acima é real, não descuido.** O `coalesce(..., false)`
foi escrito para o `if not <null>` do plpgsql, que é **fail-OPEN** (07/09). Aqui
nenhuma perna pode devolver `NULL` que importe: `fatura_emitida_por_mim` é um
`exists` (booleano sempre), e `x in (select …)` num `USING` que devolvesse `NULL`
seria tratado como **falso** — o Postgres **não libera** a linha. **Predicado de
policy é fail-closed por construção; corpo de função não é.** O `coalesce` da
`parametros_fiscais_select` fica lá porque a doutrina desta fase é envolver
**toda** chamada a `posso_no_setor`, sem exceção e sem quem julgue caso a caso —
e essa policy chama; esta não chama.
🔴 **A asserção 13 prova a metade negativa** (`faturas` não aparece) e a
**asserção 20 prova a positiva** (`fatura_itens` **e** `fatura_emitida_por_mim`
aparecem) — sem a segunda, apagar as pernas 2, 3 e 4 inteiras deixaria a 13
verde. **O caso de teste 34 é a prova em dado.**

⚠️ **`parametros_fiscais` é lida por quem tem o verbo, e não por todo mundo do
espaço.** RBT12 e folha de 12 meses são o faturamento e a folha da empresa
inteira — o vendedor não precisa deles para vender. E **RLS é por linha, não por
coluna**: liberar a linha para todos exporia os dois números juntos.

🔴 **E esta restrição NÃO se afrouxa para servir à ficha da fatura.** O operador
financeiro que tem `faturar` e não tem `parametrizar_fiscal` **não lê esta
tabela**, ponto — e por isso a consulta de `fatura_tributos` **não faz embed
nela** (§8.6): o regime, a vigência e o município chegam por **snapshot na
própria `fatura_tributos`** (§4.6). ⚠️ **O motivo de o desenho ter de resolver
isso do outro lado é que o defeito seria MUDO:** `select` sob RLS **filtra**, não
levanta — o embed viria `null`, a tela quebraria em `TypeError` ou omitiria o
regime em silêncio, e a **asserção 21** (§9.1) e o **caso 17** (§9.2), que provam
a policy fechada, **continuariam verdes**. Quem prova o outro lado é o **caso de
teste 32**.
⚠️ **A asserção 21 nasce nesta rodada porque não havia nenhuma:** o caso 17 prova
o fechamento **em dado**, no PGlite, e **nenhuma asserção de catálogo olhava o
predicado** — uma `parametros_fiscais_select` criada aberta, ou sem nomear o
verbo, aplicaria **verde** na `0062` e só um teste de integração pegaria. RBT12 e
folha de 12 meses não podem depender só disso.

⚠️ **Nenhuma policy de escrita nas três.** As três são **seladas**: quem escreve
é RPC `security definer` e migration.

🔴 **E QUATRO policies de escrita são republicadas** (§4.5) — `clientes_insert` e
`clientes_update` (da `0052`), `cliente_documentos_insert` e
`cliente_documentos_update` (da `0055`) —, todas com `gerir_clientes` ao lado do
dono. São as **duas** tabelas de fase anterior cuja RLS esta migration toca, e o
motivo é de negócio: a fase torna o cadastro do tomador **pré-requisito de
faturar**. 🔴 **`cliente_documentos_select` NÃO é tocada — ler o documento
continua exigindo escopo `tudo`**, e é isso que mantém a dívida 78 fechada.
**Os dois `delete` (só o dono apaga — §4.5), `clientes_select`, `oportunidades`
e tudo o mais da `0052` e da `0055` ficam intocados** — as asserções 19 e 23
são a âncora disso.

### 4.12 Bloco K — grants

```sql
grant select on public.parametros_fiscais to authenticated;
grant select on public.fatura_tributos    to authenticated;
grant select on public.simples_faixas     to authenticated;

revoke insert, update, delete on public.parametros_fiscais from authenticated;
revoke insert, update, delete on public.fatura_tributos    from authenticated;
revoke insert, update, delete on public.simples_faixas     from authenticated;
revoke all on public.parametros_fiscais from anon;
revoke all on public.fatura_tributos    from anon;
revoke all on public.simples_faixas     from anon;

--  🔴 AS TRES COLUNAS NOVAS DE `clientes` PRECISAM DE GRANT DE COLUNA, E NAS
-- DUAS LISTAS. A 0055:789-800 derrubou o grant de TABELA CHEIA em `clientes` e
-- reconcedeu POR LISTA: ONZE colunas no `update` e DOZE no `insert`. Como e
-- `revoke` + `grant` (e nao grant incremental), AS LISTAS SAO REESCRITAS
-- INTEIRAS -- omitir uma coluna antiga APAGA aquele campo do cadastro, com
-- 42501 que so aparece quando alguem tenta editar.
--  ⚠️ E FALTAR NO `insert` E O ERRO SILENCIOSO: criar um cliente ja com os
-- dados fiscais levaria 42501 enquanto o `update` depois funcionaria -- o
-- defeito pareceria intermitente. A propria 0055 avisa que este e o bloco mais
-- facil de errar dela. Conferido na ASSERCAO 11 (9.1), nas DUAS listas.
--  🔴 `tem_documento` FICA FORA DAS DUAS, como a 0055 a deixou: incluí-la faria
-- a marca virar escrivivel e a distincao entre "sem acesso a este dado" e "sem
-- documento cadastrado" passaria a poder MENTIR.
revoke update on table public.clientes from authenticated;
revoke update on table public.clientes from anon;
grant update (nome, email, telefone, observacoes,
              logradouro, numero, complemento, bairro, municipio, uf, cep,
              municipio_ibge, retencao_federal, iss_retido)
  on table public.clientes to authenticated;   -- QUATORZE colunas (11 + 3)

revoke insert on table public.clientes from authenticated;
revoke insert on table public.clientes from anon;
grant insert (espaco_id, nome, email, telefone, observacoes,
              logradouro, numero, complemento, bairro, municipio, uf, cep,
              municipio_ibge, retencao_federal, iss_retido)
  on table public.clientes to authenticated;   -- QUINZE colunas (12 + 3)
```

🔴 **`cliente_documentos` NÃO ganha grant nenhum nesta fase, e a ausência é
medida.** A `0055:915` já concedeu `select, insert, update, delete` de **tabela
cheia** a `authenticated`; quem recorta ali é **a policy**, não o grant. **A
consequência para o teste é direta:** o operador **sem** `gerir_clientes` que
tentar `update` num documento recebe **zero linhas afetadas e SUCESSO** — RLS
**filtra** —, **nunca `42501`**. É o par oposto das três tabelas seladas desta
fase, e a diferença é exatamente o grant (§9.2, casos 17, 18 e 30b).

🔴 **`grant select` explícito nas três tabelas novas é DECLARAÇÃO, não
redundância.** O regime desde a `0055` é que tabela nova nasce só com `select`, e
sem estas linhas a tela leva **42501 em tempo de execução** com a migration
aplicando sem erro nenhum (dívida 130 da fase anterior).

🔴 **`alter default privileges`, se for tocado, vai com o filtro
`defaclrole = 'postgres'::regrole`.** A produção tem **DUAS** ACLs padrão e o
PGlite tem **uma**; sem o filtro, o `do $$` que confere a ACL acha duas linhas no
alvo e uma no teste, e a migration passa verde local e aborta em produção.
**Esta fase NÃO mexe em `alter default privileges`** — ela obedece o regime da
`0055` e declara os grants um a um. A ausência está escrita para que ninguém
"complete" o bloco depois.

**As funções — `revoke` ANTES do `grant`, assinatura completa em cada linha:**

```sql
revoke all on function public.parametro_fiscal_vigente(uuid, date)                    from public, anon, authenticated;
revoke all on function public.aliquota_efetiva_simples(text, numeric, date)           from public, anon, authenticated;
revoke all on function public.fator_r_simples(numeric, numeric)                       from public, anon, authenticated;
revoke all on function public.calcular_tributos_da_fatura(uuid, jsonb, numeric, uuid, uuid, date, public.parametros_fiscais) from public, anon, authenticated;
revoke all on function public.definir_parametros_fiscais(uuid, date, text, jsonb)     from public, anon, authenticated;
revoke all on function public.previa_fiscal(uuid, jsonb, jsonb, numeric, uuid, date)  from public, anon, authenticated;

grant execute on function public.definir_parametros_fiscais(uuid, date, text, jsonb)  to authenticated;
grant execute on function public.previa_fiscal(uuid, jsonb, jsonb, numeric, uuid, date) to authenticated;

--  AS QUATRO DA 0060, REPUBLICADAS -- cinto (4.10.1).
--  AS QUATRO ASSINATURAS SAO DIFERENTES: so emitir_fatura tem SETE tipos.
-- Repetir a lista de sete nas outras tres da 42883 no meio da migration.
revoke all on function public.emitir_fatura(uuid, uuid, uuid[], jsonb, date, text, uuid) from public, anon, authenticated;
grant execute on function public.emitir_fatura(uuid, uuid, uuid[], jsonb, date, text, uuid) to authenticated;

revoke all on function public.cancelar_fatura(uuid, text)                             from public, anon, authenticated;
grant execute on function public.cancelar_fatura(uuid, text)                          to authenticated;

revoke all on function public.emitir_credito_de_fatura(uuid, uuid, numeric, text)     from public, anon, authenticated;
grant execute on function public.emitir_credito_de_fatura(uuid, uuid, numeric, text)  to authenticated;

revoke all on function public.previa_de_fatura(uuid, uuid[], jsonb, date)             from public, anon, authenticated;
grant execute on function public.previa_de_fatura(uuid, uuid[], jsonb, date)          to authenticated;
```

🔴 **Toda função nasce com `EXECUTE` para `PUBLIC`** e não há `alter default
privileges` neste repo que desligue isso — foi o que derrubou a `0055` em 04/09.
**As QUATRO auxiliares desta fase não ganham `grant` nenhum**, e a ausência é a
decisão: `parametro_fiscal_vigente` devolve a linha inteira de parâmetro,
`calcular_tributos_da_fatura` calcula sobre qualquer espaço. Molde de
`contrato_congelado` (`0057:1343`) e de `montar_linhas_de_fatura`
(`0060:2117`).

### 4.13 Bloco L — o verbo, e a concessão retroativa

**A `0061`, inteira — duas linhas, e nada mais:**

```sql
alter type public.permissao_cargo add value if not exists 'parametrizar_fiscal';
alter type public.permissao_cargo add value if not exists 'gerir_clientes';
```

⚠️ **Duas linhas na `0061` não afrouxam nada.** A instrução de `0059:9-11` é que
a migration do enum **não ganhe mais nada além de `alter type`** — nem um
`comment on`. A própria `0059` acrescentou **dois** valores (`faturar` e
`creditar_fatura`) no mesmo arquivo. **O que o 55P04 proíbe é usar o valor na
mesma transação em que ele nasce, não criar dois.**

**UM verbo FISCAL, e não dois.** A fase anterior criou dois no seu domínio
(`faturar` e `creditar_fatura`) porque **o mercado separa quem cobra de quem
abate** — segregação de funções do ciclo de receita. **No fiscal não há dois
atos a segregar**: o cálculo não é ato humano nenhum (ele acontece dentro da
emissão, sob o verbo `faturar` que já existe), e a parametrização é **um** ato,
do contador. Um segundo verbo fiscal separaria "ver o parâmetro" de "mudá-lo" —
e ver a alíquota de ISS da própria empresa não é privilégio; **o que é sensível
são RBT12 e folha**, e esses estão protegidos pela policy de leitura (§4.11),
que usa o mesmo verbo.

🔴 **`gerir_clientes` é de OUTRO eixo, e por isso não contradiz o parágrafo
acima.** Ele não reparte a parametrização fiscal: ele governa o **cadastro do
tomador**, que é ato do comercial e do financeiro, todo dia, e que esta fase
transformou em **pré-requisito de faturar** (§4.5). O rótulo dele na tela de
cargos é **"Cadastrar e editar clientes"** — o que a pessoa PODE, nunca o nome
técnico.

🔴 **A concessão retroativa (Bloco L2 da `0062`), e ela é obrigatória:**

```sql
update public.cargos
   set permissoes = permissoes
                 || array['parametrizar_fiscal']::public.permissao_cargo[]
 where nivel = 1
   and protegido
   and not (permissoes @> array['parametrizar_fiscal']::public.permissao_cargo[]);

update public.cargos
   set permissoes = permissoes
                 || array['gerir_clientes']::public.permissao_cargo[]
 where nivel = 1
   and protegido
   and not (permissoes @> array['gerir_clientes']::public.permissao_cargo[]);
```

⚠️ **Dois `update` e não um `||` com os dois valores:** o `not (@>)` de cada um
é o que torna a reaplicação idempotente **por verbo**; com os dois num array só,
um banco que já tivesse recebido apenas um deles receberia o outro duplicado no
array. Caso de teste 24.

**Sem estes dois blocos o verbo é inalcançável e a fase inteira é inútil** —
foi exatamente o que aconteceu com `editar_alheio`, que ficou inalcançável por
**omissão** e o defeito virou lei. Espaço **novo** já nasce coberto
(`criar_espaco_empresa` usa `enum_range`); quem não recebe nada sozinho são os
cargos nível 1 que **já existem em produção**.

⚠️ **`nivel = 1 and protegido` é o recorte, e não `nivel = 1`**: é o cargo Admin
que a `0050` criou e marcou. Conceder verbo que muda a conta de imposto a um
cargo que o cliente montou é escalar privilégio em silêncio.

⚠️ **Cargos nível 2 em diante (o gerente, o financeiro, o vendedor) NÃO recebem
nenhum dos dois.** O dono marca os checkboxes na tela de cargos. **Dívida 213**,
e ela tem consequência imediata e **dupla**: **o financeiro não parametriza** e
**o vendedor não cadastra cliente** até o dono marcar — e sem o cadastro do
cliente ninguém fatura (§3.5 + §5.2). O roteiro manual (§15) tem um passo só
para isso.

**O custo dos verbos, declarado:** uma migration a mais no par (a `0061`), duas
concessões retroativas, **dois** checkboxes novos na tela de cargos, os dois
nomes em `PERMISSOES`/`ROTULO_PERMISSAO` (§8.1) e a asserção de contagem
do enum — que passa de **13 para 15 valores**, e **isso quebra a asserção 5 da
`0060` se alguém reaplicar a `0060` isolada** num banco que já tenha a `0061`.
Não é defeito: é o preço de uma asserção de contagem exata, o mesmo que a `0056`
e a `0059` documentam. **Não "conserte" o número na `0060`.**

### 4.14 Bloco M — auto-verificação

🔴 **A migration é UMA transação, e o bloco de auto-verificação nasce PARCIAL na
passada vermelha.** Escreva-o do menos para o mais caro e com a mensagem dizendo
**o número achado**, nunca só "falhou" — na passada em que ele aborta, o que
sobra é a mensagem. As asserções estão em §9.1.

### 4.15 O rollback — `0062_down.sql`, e o `0061_down.sql` que não desfaz nada

**`0061_down.sql` não existe.** `alter type ... drop value` **não existe no
PostgreSQL**. Precedente literal de `0059_down`.

**`0062_down.sql`:**

1. republica as quatro RPCs **com o corpo da `0060`** (copiado, não referenciado
   — um `down` que dependa de outro arquivo não roda quando mais precisa);
2. `drop table public.fatura_tributos` (cascade nas FKs dela);
3. 🔴 **apaga os títulos de retenção órfãos** —
   `delete from public.transacoes where origem_metadata @> '{"fonte":"retencao_fatura"}'::jsonb and not efetivada`.
   ⚠️ **As efetivadas ficam**: dinheiro que já saiu não se desfaz nem no
   rollback, e apagá-las descasaria a conciliação bancária;
4. `drop table public.parametros_fiscais`, `drop table public.simples_faixas`;
5. `drop type public.regime_tributario`, `drop type public.tributo_fiscal`;
6. **NÃO** remove as três colunas de `clientes` — `municipio_ibge`,
   `retencao_federal` e `iss_retido` são cadastro que alguém digitou, e um `down`
   que apaga trabalho humano é pior que a coluna sobrando. ⚠️ **E o `down`
   também não devolve as listas de `grant` de coluna às onze/doze da `0055`**:
   revogar o `update` de três colunas que continuam existindo só faria o cadastro
   parar de salvar campo que a tela ainda mostra;
7. **NÃO** tira `parametrizar_fiscal` nem `gerir_clientes` dos cargos: verbo
   inerte não faz mal;
8. 🔴 **NÃO** toca a tabela `cliente_documentos` — nem o gatilho, nem a marca
   `tem_documento`. **Ela é da `0055` e esta fase só a LÊ**;
9. 🔴 **DEVOLVE as QUATRO policies de escrita ao texto original** — as duas de
   `clientes` ao da `0052` e as duas de `cliente_documentos` ao da `0055`,
   copiadas, com `espacos_meus_como_dono()` sozinho. ⚠️ **É o único item deste
   `down` que fecha uma porta em vez de abrir**, e é o que importa: um verbo
   inerte não faz mal, mas **escrita aberta por um verbo que a fase revertida
   criou** faz.

---

## 5. `11.1` Parametrização fiscal — as regras

### 5.1 O que é parâmetro, o que é cadastro e o que é lei

| Dado | Onde mora | Quem escreve | Versionado? |
|---|---|---|---|
| Regime, alíquotas, RBT12, folha, ISS | `parametros_fiscais` | RPC, com o verbo | **Sim, por vigência** |
| Tabela dos anexos do Simples | `simples_faixas` | migration | **Sim, por vigência** (é lei) |
| 🔴 **CNPJ/CPF do cliente — e com ele PF × PJ** | **`cliente_documentos`** (`documento` + `tipo`), da `0055` — **nunca `clientes`** | a tela **que já existe** (`salvarDocumento`), com o verbo **`gerir_clientes`**, que **nasce nesta fase** (§4.5) | Não — é cadastro |
| Município (IBGE) do cliente | `clientes.municipio_ibge` | a tela, mesmo verbo | Não |
| Política de retenção **daquele** cliente | `clientes.retencao_federal`, `clientes.iss_retido` | a tela, mesmo verbo | Não |
| Item da LC 116 do serviço | `parametros_fiscais.iss_item_lc116` | RPC | Sim |

### 5.2 🔴 A doutrina do nulo, campo a campo

| Campo nulo | O que acontece | Mensagem |
|---|---|---|
| **linha de parâmetro inteira** | 🔴 **RECUSA** (`22023`) — 🔴 **nas TRÊS portas: `emitir_fatura`, `previa_de_fatura` e `previa_fiscal`**, porque a guarda mora em `calcular_tributos_da_fatura` (§4.10.3) | `esta empresa ainda não tem parâmetros fiscais para <dd/mm/aaaa> — abra Perfil da empresa › Fiscal e informe o regime tributário antes de faturar` |
| `iss_aliquota` | ISS **não é calculado**; nenhuma linha de ISS aparece | banner na ficha: `ISS não parametrizado — nenhum ISS foi calculado nesta fatura` |
| `irrf_aliquota` (fora do Simples) | IRRF **não é retido** | `IRRF não parametrizado — informe a alíquota (1,5% profissional ou 1% para limpeza, conservação, segurança, vigilância e locação de mão de obra)` |
| 🔴 **cliente SEM linha em `cliente_documentos`** **e** regime ≠ Simples **e** `retencao_federal='automatico'` | 🔴 **RECUSA** (`22023`) — 🔴 **nas TRÊS portas**, pelo mesmo motivo | `não dá para saber se <nome do cliente> é pessoa física ou jurídica, e é isso que decide a retenção na fonte. Abra o cadastro do cliente e informe o CNPJ ou o CPF` |
| **cliente sem documento** **e** regime = Simples | **passa** — Simples não sofre retenção federal, o tomador não importa | — |
| `simples_rbt12` | 🔴 impossível: `check` da tabela impede a linha existir | — |

🔴 **A linha ausente de `cliente_documentos` é NULO, e o nulo é fail-closed —
nunca "não retém".** A retenção federal só existe PJ→PJ (Lei 10.833/2003,
art. 30). **Não saber se o tomador é PJ NÃO é o mesmo que saber que ele não é** —
e tratar as duas como iguais faria a fatura nascer **sem** IRRF e **sem** CSRF,
com o título principal prometendo o bruto inteiro, que é **exatamente a mentira
que F4 existe para acabar**. O erro seria silencioso dos dois lados: o Volt não
avisa, e o cliente retém assim mesmo na hora de pagar. **Por isso a emissão
recusa, e a mensagem ensina o caminho exato** — que agora **termina numa tela que
o operador pode salvar** (§4.5, `gerir_clientes` nas policies de
`cliente_documentos`).
🔴 **E a recusa é a MESMA nas três portas, com a mesma mensagem, porque é a mesma
linha de código** (§4.10.3): a prévia do diálogo de emissão
(`previa_de_fatura`) **não** pode dizer um líquido para um documento que a
emissão vai recusar dois cliques depois. **Uma prévia que promete o que a emissão
nega é pior que prévia nenhuma** — ela transforma a recusa em surpresa, no único
lugar em que o operador ainda podia desistir.
⚠️ **A guarda tem TRÊS pernas, e a terceira é a saída de emergência:** com
`retencao_federal` em `'nunca'` ou `'sempre'`, o cadastro **já decidiu** e o
documento não é consultado — a emissão passa. É como um condomínio ou um órgão
sem CNPJ no cadastro continua faturável. **Asserção: caso 7 de §9.2** — e ele
prova a recusa **e** a passagem, na mesma prova.

🔴 **A perna `is null` vem EXPLÍCITA E PRIMEIRO em toda guarda**, com `22023`.
Comparação não barra NULL: `null <= x` é NULL, e o `if` trata NULL como falso —
a guarda escrita como comparação **deixa passar** exatamente o caso que ela
existe para barrar.

### 5.3 A vigência, na prática

- Contador entra em **01/09** e cria a vigência **`2026-09-01`**: Lucro
  Presumido, ISS 3% em São Paulo (IBGE `3550308`), item `1.06`, PIS 0,65%,
  COFINS 3%, CBS 0,9% informativa, IBS 0,1% informativa, IRRF 1,5%, CSRF 4,65%.
- Em **01/01/2027** ele cria a vigência **`2027-01-01`**: PIS e COFINS
  **zerados** (extintos), CBS com a alíquota do ano e `cbs_ibs_efeito='devido'`.
- Uma fatura emitida em **28/12/2026** e creditada em **10/02/2027** apura, na
  geração 2, **pela linha de 2026** — porque a leitura é pela **data do fato
  gerador da fatura**, não por `now()`.

**Empresa do Simples cria vigência nova a cada competência** (RBT12 e folha
mudam todo mês). A tela facilita com o botão **"Duplicar para a competência
seguinte"**, que abre o formulário preenchido com os valores da vigência atual e
a data no primeiro dia do mês seguinte. ⚠️ Ela **não** faz isso sozinha: um
parâmetro que se auto-renova com número velho é pior que um que falta, porque não
avisa.

---

## 6. `11.2` Cálculo de tributos — a conta, ramo a ramo

### 6.1 🔴 Precisão e arredondamento — e tributo NÃO é dinheiro

| Grandeza | Tipo | Por quê |
|---|---|---|
| **Base de cálculo** | `numeric(14,2)` | É dinheiro. Todo dinheiro deste repo é `numeric(14,2)`, e as somas em JS vão em **centavos inteiros** (`Math.round(v*100)`) para bater com o `numeric` exato |
| **Alíquota** | `numeric(7,6)` | **Não é dinheiro.** `0.050000` = 5%. Seis casas porque a alíquota efetiva do Simples é uma **divisão** e não fecha em duas |
| **Valor do tributo** | `numeric(14,2)` | É dinheiro — mas o **arredondamento tem regra própria** (abaixo) |

🔴 **A regra de arredondamento do tributo:** `round(base * aliquota, 2)`, **meia
unidade para cima** — que é o comportamento de `round()` em `numeric` no
PostgreSQL (*half up*), e é o que a legislação tributária brasileira usa para
DARF e guias. ⚠️ **Não é o `round()` do JavaScript nem o `numeric` do
`float8`**: `round(2.5)` em `float8` no Postgres é *banker's rounding* e devolve
**2**. **Todo cálculo de tributo acontece em `numeric`, nunca em `double
precision`**, e o teste 9 (§9.2) prova com `0,005` de base.

⚠️ **No tributo RETIDO o arredondamento é POR TRIBUTO E POR VENCIMENTO — o
pagamento —, nunca sobre o total do documento e nunca por setor.** Uma fatura de
3 vencimentos com IRRF gera **três** arredondamentos independentes, e a soma
deles pode diferir em centavos do IRRF sobre o total. **Isso é o certo:** cada
pagamento gera sua própria retenção, sua própria guia e seu próprio comprovante.
🔴 **E o setor NÃO acrescenta um quarto arredondamento.** Dois setores no mesmo
vencimento são **um** pagamento: o valor é arredondado **uma vez**, sobre a soma,
e depois **rateado** entre os setores, com o centavo do resto no setor de maior
base (§7.2, passo 4). **A soma das linhas de um vencimento fecha, ao centavo, com
o valor daquele pagamento** — se ela pudesse divergir, o rateio teria virado um
segundo cálculo, e é exatamente esse segundo cálculo que fazia o piso disparar
errado.
⚠️ **No tributo INCIDENTE nada disso se aplica:** ele é do documento inteiro
(`vencimento` nulo, `setor_id` nulo), com **um** arredondamento sobre o total.

### 6.2 Ramo Simples Nacional

```
anexo   := coalesce(pf.simples_anexo,
                    case when fator_r >= 0.28 then 'III' else 'V' end)
aliq    := aliquota_efetiva_simples(anexo, pf.simples_rbt12, data_emissao)
DAS     := round(total_da_fatura * aliq, 2)
```

Grava **uma** linha: `tributo='das'`, `natureza='incidente'`, `vencimento=null`,
`recolhimento='devido'`, `fato_gerador = emitida_em::date`, regra `'emissao'`.

**`simples_anexo` preenchido é OVERRIDE do Fator R**, e é assim de propósito: a
lei permite ao contador a apuração por atividade, e há empresas com atividade
que é Anexo III independentemente do Fator R. **O `coalesce` diz quem manda:
primeiro o contador, depois a conta.** A `explicacao` diz qual dos dois valeu:
`Anexo V por Fator R de 21,4% (folha/receita 12 meses)` ou `Anexo III definido
nos parâmetros`.

🔴 **Nenhuma linha de PIS, COFINS, CSLL ou ISS separada.** Estão dentro do DAS.
Emitir uma linha de ISS de Simples com valor cheio faria o dono somar ISS + DAS e
achar que paga duas vezes.

🔴 **E nenhuma linha de CBS ou de IBS — nem informativa.** O art. 348 da
LC 214/2025 **exclui o optante do Simples Nacional do ano-teste de 2026**, e o
destaque de IBS e CBS no documento só passa a ser exigido do Simples e do MEI em
**04/01/2027** (cronograma da **NT 2025.002** da NF-e). Em 2026 os dois seguem
**dentro do DAS**. **O ramo do Simples ignora `cbs_aliquota` e `ibs_aliquota`
ainda que estejam preenchidas no parâmetro** — e ignora de propósito: a linha de
parâmetro pode ter sido criada para uma vigência de 2027, ou copiada pelo botão
"duplicar", e uma alíquota preenchida **não** é uma obrigação criada. **Uma
linha `cbs` de Simples em 2026 seria uma obrigação inventada**, e o dono a leria
como valor a destacar numa nota em que ele não cabe. É o caso de teste 27.
⚠️ **A janela de 30/09/2026** (§14, item 2) é a exceção que vem depois: a
empresa do Simples que optar pelo **regime regular** de IBS/CBS passa a apurar
os dois por fora do DAS no 1º semestre de 2027. **Esta fase não atende esse
caso** — dívida 223.
⚠️ **Exceção:** ISS **retido** pelo tomador existe no Simples (§2.3) e aparece
como `tributo='iss'`, `natureza='retido'` — porque ele é **abatido do DAS**, e
não somado a ele. A `explicacao` diz: `ISS retido pelo tomador — abata no PGDAS
da competência`.

### 6.3 Ramo Lucro Presumido e Lucro Real

Sobre a **base do documento** (o total da fatura):

| Tributo | Presumido | Real | Natureza |
|---|---|---|---|
| `pis` | 0,65% (cumulativo) | 1,65% (não cumulativo) | incidente |
| `cofins` | 3% (cumulativo) | 7,6% (não cumulativo) | incidente |
| `iss` | alíquota do parâmetro | idem | incidente **ou** retido (§6.4) |
| `cbs` | alíquota do parâmetro | idem | incidente, `recolhimento` do parâmetro |
| `ibs` | idem | idem | idem |
| `irpj`, `csll` | 🔴 **não são produzidos** | idem | apuração **trimestral** por estimativa/balanço — é `11.5` |

🔴 **A ausência de IRPJ e CSLL é a decisão mais fácil de reabrir por engano.** A
tela diz, no rodapé do quadro de tributos:
`IRPJ e CSLL não aparecem aqui: são apurados por período (trimestre), não por
documento. A retenção de 1% de CSLL que o cliente faz está na linha CSRF, acima.`

**As alíquotas do Real e do Presumido saem do PARÂMETRO**, não de um `case when
regime`. O `regime` decide **quais tributos existem**; **quanto** vem sempre da
linha de vigência. Um `case` com `0.0165` embutido nasce errado em 2027.

### 6.4 ISS — incidente ou retido

```
iss_retido := case
  when coalesce(cl.iss_retido, 'automatico') = 'sempre' then true
  when coalesce(cl.iss_retido, 'automatico') = 'nunca'  then false
  else pf.iss_regra_retencao = 'sempre'
end
```

**A hierarquia é: o cliente vence o parâmetro.** O parâmetro é o padrão da
empresa; o cliente é o caso concreto — e é o município **do tomador** que decide
nas 22 exceções do art. 3º da LC 116. `iss_regra_retencao='pelo_cliente'` diz
"não tenho padrão, decida cliente a cliente", e com o cliente em `'automatico'`
o resultado é **não retido**, com a `explicacao` dizendo por quê.

### 6.5 CBS e IBS — 2026

🔴 **Só no Lucro Presumido e no Lucro Real.** No Simples Nacional **não há linha
de CBS nem de IBS em 2026** — §6.2, art. 348 da LC 214/2025 e NT 2025.002.
Nesses dois regimes, calculados **sempre que as alíquotas estão no parâmetro**,
sempre com `recolhimento = pf.cbs_ibs_efeito` ('informativo' em 2026).
`natureza='incidente'`, `vencimento=null`, regra `'emissao'`.

**O texto da UI, exato** (Presumido e Real):
> **CBS 0,9% · IBS 0,1% — destaque informativo.** Em 2026 estes valores não são
> recolhidos (LC 214/2025, art. 348), **desde que a empresa cumpra as obrigações
> acessórias da reforma**. O Volt calcula o valor, mas **não emite documento
> fiscal nem entrega obrigação acessória** — confirme com o seu contador que o
> destaque está na sua NFS-e.

**E o texto do Simples, que é outro:**
> **CBS e IBS não são destacados na sua nota em 2026.** O optante do Simples Nacional está
> **fora** do ano-teste da reforma (LC 214/2025, art. 348) e os dois seguem
> **dentro do DAS**. O destaque na nota passa a ser exigido do Simples em
> **04/01/2027** (NT 2025.002). ⚠️ Se a empresa optar pelo **regime regular** de
> IBS/CBS — a janela fecha em **30/09/2026** —, fale com o contador: o Volt
> ainda não atende esse caso.

⚠️ **A primeira palavra deste texto mudou em 13/09, e o motivo é de tela.** Ele dizia
*"CBS e IBS **não aparecem aqui**"*, escrito quando a T10 escondia os campos de CBS/IBS no
ramo do Simples. 🔴 **A revisão da T10 mostrou que esconder era defeito** — fechava a
vigência de 2027 (guarda 11) e fazia o "duplicar" perder valores em silêncio —, e os campos
passaram a aparecer **em todo regime**. Com eles na tela, *"não aparecem aqui"* passou a se
ler como *"não estão nesta página"*, que é falso. **O "aqui" sempre foi a NOTA** — todo o
resto do parágrafo fala dela. **A troca desfaz a ambiguidade sem mudar o fato.**

### 6.6 A categoria do título de retenção

*Find-or-create* por espaço, dentro da mesma transação da emissão:

```sql
select c.id into v_cat from public.categorias c
 where c.espaco_id = v_espaco and c.tipo = 'despesa'
   and lower(btrim(c.nome)) = U&'tributos retidos na fonte'
 limit 1;
if v_cat is null then
  insert into public.categorias (espaco_id, nome, icone, cor, tipo)
  values (v_espaco, U&'Tributos retidos na fonte', 'receipt', '#7c3aed', 'despesa')
  returning id into v_cat;
end if;
```

⚠️ **Comparação por `lower(btrim(...))`** — o dono pode ter criado a categoria à
mão com caixa diferente, e criar uma segunda partiria a DRE em duas linhas com o
mesmo nome.
⚠️ **A categoria pode estar `arquivada`.** A busca **ignora** `arquivada` de
propósito: reaproveitar a arquivada mantém o histórico junto; criar uma nova
partiria a série. A UI desarquiva automaticamente ao usar? **Não** — dívida 216.

---

## 7. `11.3` Retenções na fonte

### 7.1 🔴 A tabela de decisão, completa

Prestador = o espaço. Tomador = o cliente da fatura.

**A coluna do tomador é `cliente_documentos.tipo`** — `'cnpj'` = pessoa
jurídica, `'cpf'` = pessoa física, **ausência de linha** = documento não
cadastrado (§4.5). **Nada aqui conta dígito.**

| Regime do prestador | `cliente_documentos.tipo` do tomador | `retencao_federal` do cliente | IRRF | CSRF | ISS retido |
|---|---|---|---|---|---|
| `simples_nacional` | qualquer | qualquer | **não** — IN RFB 765/2007 | **não** — Lei 10.833 art. 32, II | conforme §6.4 |
| `lucro_presumido` / `lucro_real` | `'cnpj'` (PJ) | `automatico` ou `sempre` | **sim**, `irrf_aliquota` | **sim**, `csrf_aliquota` | conforme §6.4 |
| `lucro_presumido` / `lucro_real` | `'cpf'` (PF) | `automatico` | **não** — a lei alcança PJ→PJ | **não** | conforme §6.4 |
| `lucro_presumido` / `lucro_real` | `'cpf'` (PF) | `sempre` | **sim** | **sim** | conforme §6.4 |
| `lucro_presumido` / `lucro_real` | qualquer | `nunca` | **não** | **não** | conforme §6.4 |
| `lucro_presumido` / `lucro_real` | **sem linha** | `automatico` | 🔴 **RECUSA a emissão** (§5.2) | idem | idem |

⚠️ **O CNPJ alfanumérico cai na segunda linha desta tabela sem nenhum tratamento
especial**, porque `tipo` já diz `'cnpj'` — e é essa a razão de a coluna ser a
régua (§4.5). **Caso de teste 35.**

**`retencao_federal='sempre'` com tomador PF existe** porque órgãos públicos,
condomínios e algumas entidades sem CNPJ no cadastro do cliente retêm por norma
própria (IN RFB 1.234/2012 para os órgãos federais, com alíquotas por natureza do
serviço). **A opção não faz o Volt adivinhar; ela deixa o operador dizer.** A
`explicacao` grava: `retenção forçada no cadastro do cliente`.

⚠️ **A IN 1.234/2012 tem tabela própria de alíquotas** (4,80%, 9,45%, etc.
conforme o serviço) e **esta fase não a implementa**: com `'sempre'`, aplicam-se
as alíquotas do parâmetro. §13, item 5.

#### 🔴 O que cada **não** da tabela grava — `'dispensado_regime'` × linha nenhuma

Os **não** da tabela acima não são todos o mesmo não, e a diferença é o que
decide se `fatura_tributos` ganha linha. **A régua é uma frase:**

> 🔴 **A linha existe quando existe NÚMERO. O `recolhimento` diz por que o número
> não virou dinheiro.**

| Situação | Grava linha? | `recolhimento` | Título? |
|---|---|---|---|
| Prestador no **Simples Nacional** | 🔴 **NÃO** — nenhuma linha de `irrf` nem de `csrf` | — | não |
| `irrf_aliquota` (ou `csrf_aliquota`) **nula** no parâmetro, fora do Simples | 🔴 **NÃO** para aquele tributo | — | não |
| Tomador **PF** (`cliente_documentos.tipo='cpf'`) com `retencao_federal='automatico'` | **SIM** | `'dispensado_regime'` | não |
| `retencao_federal='nunca'`, qualquer tomador | **SIM** | `'dispensado_regime'` | não |
| Retém, mas o valor do pagamento ≤ o piso (§7.2) | **SIM** | `'dispensado_minimo'` | não |
| Retém | **SIM** | `'devido'` | **sim** |

**Por que o Simples não grava, e o tomador PF grava** — e é domínio, não gosto:

- 🔴 **No Simples não há número a gravar.** O `check
  parametros_fiscais_retencao_so_fora_do_simples` (§4.3) **proíbe** a linha de
  parâmetro ter `irrf_aliquota` e `csrf_aliquota`; sem alíquota não há base ×
  alíquota, e uma linha com `valor = 0` seria **um zero inventado**, que na ficha
  se lê como "calculamos e deu zero". É o mesmo motivo que recusou linha de CBS
  no Simples (§6.2): **obrigação que não existe não ganha linha.** Caso de
  teste 5.
- 🔴 **E o tomador SEM DOCUMENTO não grava linha nenhuma, porque não chega a
  haver emissão** — a fatura é recusada antes (§5.2). **Não confunda os dois
  nãos:** o PF é *"sabemos que não retém"*; o sem documento é *"não sabemos"*, e
  esse não vira linha, vira `22023`.
- **Com o tomador PF, o número EXISTE.** A alíquota está parametrizada, a base é
  a do pagamento, e o que impediu a retenção foi **um fato do cadastro do
  tomador** — que muda. `'dispensado_regime'` é a resposta gravada à pergunta
  *"por que esta fatura não teve IRRF se a empresa retém?"*, e sem ela a resposta
  seria "não sei": ninguém distingue, na leitura, o cliente PF do parâmetro em
  branco. É **exatamente** o motivo que faz `'dispensado_minimo'` manter a linha
  (§7.2), aplicado ao outro eixo.

⚠️ **`'dispensado_regime'` NUNCA tem `transacao_id`** — o `check
fatura_tributos_dispensa_sem_titulo` (§4.6) já garante, porque ele exige
`recolhimento = 'devido'` para haver título, e não nomeia `'dispensado_minimo'`.
⚠️ **E ele NÃO entra no líquido:** `liquidoPrevisto` soma só `'devido'` (§8.5).
⚠️ **A `explicacao` diz qual dos dois foi**: `sem retenção — o tomador é pessoa
física (a Lei 10.833 art. 30 alcança PJ→PJ)` ou `sem retenção — o cadastro do
cliente diz "nunca reter"`. **O caso de teste 33 é a âncora.**

### 7.2 🔴 A dispensa dos R$ 10,00 — é guarda, e ela é por PAGAMENTO

🔴 **DOIS EIXOS, e confundi-los é erro de LEI, não de estilo.** Esta subseção
existe para mantê-los separados:

| Eixo | Régua | Quem decide | O que ele governa |
|---|---|---|---|
| **Rateio por setor** | `(vencimento, setor_id)` | **o prestador** — é decisão gerencial de quem fica com a despesa na DRE | **quantos** títulos de retenção nascem e **em qual setor** cada um cai (§7.4) |
| **Teste do piso** | 🔴 **`vencimento`, e SÓ ele** — a soma de **todos** os títulos daquele vencimento, de **todos** os setores | **a lei** — Lei 10.833/2003, arts. 30 e 31, §3º: a dispensa é pelo valor **do pagamento efetuado pelo tomador** | **se** há retenção |

**O tomador não conhece o rateio interno do prestador.** Uma fatura com dois
setores no mesmo vencimento é, para o cliente, **um pagamento só** ao mesmo
CNPJ — e ele retém sobre o total. **Setor é organização do prestador; pagamento
é fato do tomador.**

**A ordem exata, por vencimento e por tributo retido:**

```
--  PASSO 1 -- A BASE DO PAGAMENTO. Soma de TODOS os titulos daquele
-- vencimento, de todos os setores. E ela, e nao a base do setor, que a lei
-- alcanca.
base_pgto := sum(base) de p_base_por_titulo com aquele vencimento

--  PASSO 2 -- O VALOR DO PAGAMENTO, e o arredondamento acontece AQUI.
valor_pgto := round(base_pgto * aliquota, 2)

--  PASSO 3 -- A GUARDA. UMA comparacao por vencimento, e o resultado vale
-- para TODAS as linhas daquele vencimento, de todos os setores.
se valor_pgto <= pf.retencao_valor_minimo entao
    CSRF  -> recolhimento := 'dispensado_minimo'   (Lei 10.833 art.31 par.3)
    IRRF  -> conforme pf.irrf_regra_minimo:
               'dispensa' -> 'dispensado_minimo'
               'acumula'  -> 'devido', e a explicacao avisa que o DARF acumula
    ISS   -> 'devido' (o piso federal NAO alcanca tributo municipal)
fim

--  PASSO 4 -- A DISTRIBUICAO PELOS SETORES, e so agora o setor entra.
-- Ela e RATEIO de um valor ja decidido e ja arredondado, nunca um segundo
-- calculo: `valor_pgto` e o total, e a soma das linhas TEM de fechar com ele.
para cada setor daquele vencimento:
    valor_setor := round(base_setor * aliquota, 2)
resto := valor_pgto - sum(valor_setor)
--  🔴 O RESTO PODE SER NEGATIVO, e o `+` cobre os dois casos. Dois setores de
-- R$ 150 a 4,65% dao round(6,975)=6,98 cada = 13,96, contra 13,95 do
-- pagamento: resto = -0,01, e um dos dois cai para 6,97. Escrever isto como
-- "distribui o centavo que sobrou" produziria codigo que so trata o resto
-- positivo e devolve soma maior que o pagamento -- que e uma guia a mais de um
-- centavo, e nenhuma tela mostra a diferenca.
--  O resto vai para o setor de MAIOR base; empate desempata pelo `setor_id` em
-- ordem crescente, com o nulo por ULTIMO -- deterministico, para que duas
-- execucoes da mesma fatura nunca o ponham em setores diferentes.
valor_setor(maior base) := valor_setor(maior base) + resto
--  E A INVARIANTE, que a assercao do caso 31 le: sum(valor_setor) = valor_pgto,
-- SEMPRE, ao centavo.
```

🔴 **O dano concreto de comparar por setor** — é o defeito que esta redação
conserta, e ele é mudo: fatura de R$ 300 em **dois setores de R$ 150 no mesmo
vencimento**. Por setor, a CSRF dá R$ 6,98 em cada, os dois caem abaixo do piso,
nenhum título de retenção nasce. **Mas o cliente retém sobre os R$ 300**:
R$ 13,95, e paga R$ 286,05. O Volt espera R$ 300 e chega R$ 286,05 — **a
conciliação não fecha e ninguém sabe por quê**, porque não há nenhuma linha
dizendo que houve retenção. É o caso de teste 31 (§9.2).

🔴 **`recolhimento='dispensado_minimo'` NÃO gera título de retenção** — o
`check fatura_tributos_dispensa_sem_titulo` garante. A linha **fica** em
`fatura_tributos`, com o valor calculado, para o `11.5` explicar por que não há
guia. ⚠️ **E ela fica UMA POR SETOR**, mesmo dispensada: a chave do índice único
do retido é `(…, vencimento, setor_id)` (§4.6) e a dispensa não muda a forma da
apuração — muda só o que acontece com o número.

⚠️ **O piso é comparado com o valor DO PAGAMENTO, e o pagamento é o
VENCIMENTO** — não o documento e não o título por setor. Uma fatura de R$ 900 em
3 parcelas de R$ 300 gera CSRF de R$ 13,95 por parcela — **acima** do piso. A
mesma fatura em 12 parcelas de R$ 75 gera R$ 3,49 por parcela — **abaixo**, e
nenhuma retenção acontece. **Esse é o comportamento correto e ele é
contraintuitivo**: o teste 6 (§9.2) existe só para travá-lo. **Parcelar muda o
pagamento; ratear por setor não muda.**

⚠️ **A CSRF é comparada como UMA soma de 4,65%, nunca como três de 0,65%, 3% e
1%.** Separada, cada perna cairia abaixo do piso e a dispensa dispararia errado —
é por isso que `'csrf'` é um valor do enum (§4.2). **É a mesma doutrina do
parágrafo acima, no outro eixo:** o piso olha o que o tomador recolhe num DARF
só, e nunca as fatias em que o prestador o decompõe — nem por tributo, nem por
setor.

### 7.3 🔴 O fato gerador, e o que a baixa ainda não faz

| | IRRF | CSRF | ISS retido |
|---|---|---|---|
| `fato_gerador` gravado | `emitida_em::date` | `vencimento` (previsto) | `vencimento` (previsto) |
| `fato_gerador_regra` | `credito_ou_pagamento` | `pagamento` | `pagamento` |
| `transacoes.data` do título | **`vencimento`** | `vencimento` | `vencimento` |

🔴 **O IRRF tem duas datas diferentes de propósito** (§3.3): ele **nasce** na
emissão (o crédito contábil) mas o caixa só sente no pagamento.

⚠️ **A baixa não corrige o `fato_gerador` da CSRF.** Quando o cliente paga em
data diferente do vencimento, o fato gerador real é a data do pagamento, e o
Volt continua com o vencimento previsto. **Corrigir isso é `11.5`** — a apuração
lê a `transacoes.data` efetiva do título. **Dívida 217**, e ela está declarada na
UI: o quadro de tributos mostra `fato gerador previsto` e não `fato gerador`.

⚠️ **Efetivar o título principal NÃO efetiva o título de retenção.** São dois
lançamentos e a baixa é manual (a conciliação do Volt é manual desde sempre,
`12.4` declaradamente reduzida). O roteiro do dono (§15, passo 8) tem uma parada
sobre isso, e é **dívida 218**.

### 7.4 Os títulos de retenção, concretamente

Para cada `(vencimento, setor_id, tributo retido com recolhimento='devido')` —
**a mesma tripla que forma o título principal** (`0060`, passo 8), porque a
despesa de retenção tem de cair na DRE do mesmo setor que ganhou a receita.
⚠️ **Note a assimetria com o §7.2, e ela é o desenho:** *se* há título de
retenção foi decidido **por vencimento** (o pagamento do tomador); *quantos* e
*de quem* é decidido **por `(vencimento, setor_id)`** (o rateio do prestador). O
`recolhimento='devido'` que este laço lê já vem daquela decisão, uniforme para
todos os setores do vencimento:

```sql
insert into public.transacoes
  (espaco_id, conta_id, categoria_id, valor, tipo, descricao, data,
   efetivada, setor_id, criado_por, origem, origem_metadata)
values
  (v_espaco, p_conta, v_cat_retencao, v_valor,
   'saida'::public.tipo_transacao,
   'Retencao ' || v_rotulo || ' - Fatura #' || v_numero
     || coalesce(' - ' || v_cliente, '')
     || ' (venc. ' || pg_catalog.to_char(v_venc, 'DD/MM/YYYY') || ')',
   v_venc, false, v_g.setor, v_uid, 'manual',
   jsonb_build_object('fonte','retencao_fatura',
                      'fatura_id', v_fatura, 'tributo', v_tributo,
                      'darf', v_codigo_darf, 'geracao', v_geracao))
returning id into v_tx_ret;
```

🔴 **`'saida'`, e o cast explícito junto.** `transacoes.tipo` é o enum
`public.tipo_transacao`, que tem **`('entrada', 'saida')`** e mais nada
(`schema.sql:68`). **`'despesa'` é valor de `tipo_categoria`** — o enum da
*categoria*, que aparece três linhas acima neste mesmo bloco (§6.6). Trocar um
pelo outro derruba **toda** emissão com retenção em **`22P02`**, e o arquivo
continua parecendo certo. §3.2.

🔴 **`coalesce(' - ' || v_cliente, '')`, e não a concatenação nua.**
`transacoes.descricao` é `not null`, e `'a' || null` é **`NULL`** em SQL: um
`clientes.nome` que chegue nulo por qualquer inconsistência transformaria a
descrição inteira em nulo e a emissão morreria em **`23502`**. É o molde
literal do título principal (`0060:1231`), e a diferença entre os dois é uma
função `coalesce` que ninguém nota faltando.
⚠️ **O vencimento na descrição** é o mesmo motivo do passo 8 da `0060`: sem ele,
as três retenções de IRRF de uma fatura de três vencimentos ficam **idênticas**
na tela de Lançamentos e alguém apaga duas achando que é duplicata.

🔴 **`setor_id` EXPLÍCITO — e é o setor DO TÍTULO PRINCIPAL DAQUELE GRUPO
(`v_g.setor`), não o da fatura.** Uma fatura com itens de dois setores no mesmo
vencimento tem **dois** títulos principais, logo **dois** títulos de retenção
por tributo, cada um com o seu setor. Lançar os dois no mesmo setor distorceria
a DRE dos dois de uma vez, e o número ficaria plausível.
🔴 **E o `if ... is null then update` logo depois.** Com o setor nulo, o gatilho
`trg_preencher_setor` (`0031:143-146`) **grava o setor de `auth.uid()`** — que
aqui é o **emissor**. Sem o `update` corretivo, toda retenção de item sem setor
cai na DRE do setor pessoal de quem emitiu, **sem exceção e sem aviso**. Molde
literal de `0060`, passo 8, **e ele roda DENTRO do laço**: um `if` único, fora,
olharia um setor só.

**`origem_metadata.fonte = 'retencao_fatura'`** é o que torna o lançamento
reconhecível: é por ele que `cancelar_fatura` acha o que apagar, que o `11.5`
achará o que compensar, e que o `0062_down` limpa.

**`darf`:** `'1708'` para IRRF de serviços profissionais, `'5952'` para CSRF,
`null` para ISS (guia municipal). ⚠️ O código `1708` **não vale** para os serviços
do art. 716 (limpeza etc.), que usam **`1708`** para profissionais e outros
códigos por natureza; com `irrf_aliquota = 0.01` o código vai `null` e a
`explicacao` diz `confirme o código do DARF com o contador`. **Fail-closed
também aqui: código errado num DARF é dinheiro no lugar errado.**

---

## 8. UI

### 8.1 🔴 Nenhuma aba nova — e a razão é de negócio

A `0060` pagou o preço de uma aba nova em Faturamento e o registrou. **Aqui não
há aba**, e não é economia: **parametrização fiscal é ato do contador, não rotina
diária**. Ela não tem lista, não tem filtro por período e ninguém a abre duas
vezes por mês. O lugar dela é **configuração**.

| Onde | O quê |
|---|---|
| **`/empresa/perfil/fiscal`** (rota nova, alcançada por um cartão em `/empresa/perfil`) | `11.1`: a vigência atual, o histórico, o formulário e o bloco **"Simular"**, que chama `previa_fiscal` (§4.9.1) com os valores digitados **antes** de gravar a vigência — e carimba **"simulação — nenhuma vigência foi criada"** no resultado |
| **Tela de cargos** (`/empresa/cargos`) | os **dois checkboxes novos**: `parametrizar_fiscal` → *"Definir os parâmetros fiscais da empresa"*, `gerir_clientes` → *"Cadastrar e editar clientes"*. 🔴 Os dois entram em `PERMISSOES` e em `ROTULO_PERMISSAO` de `app/src/lib/permissoes.ts` — sem isso o `Permissao` do TypeScript não os conhece e o checkbox não existe, com o verbo vivo no banco e invisível na tela |
| **Ficha da fatura**, seção nova "Tributos e retenções" | `11.2` + `11.3`: o quadro completo |
| **Diálogo de emissão** (a prévia da `0060`), bloco novo no rodapé | o bruto → retenções → líquido, **antes** de emitir |
| **Cadastro do cliente**, seção nova "Dados fiscais" | 🔴 **TRÊS campos, e nenhum deles é o documento**: município (código IBGE), política de retenção federal e política de ISS retido. ⚠️ **O CPF/CNPJ NÃO nasce aqui — ele já existe na tela**, gravado por `salvarDocumento` em `cliente_documentos` (`AddClienteDialog.tsx`), com `estadoDoDocumento` distinguindo *"sem documento"* de *"sem acesso a este dado"*. **Nenhum campo de documento novo, nenhum campo de "tipo de pessoa": o `tipo` sai do documento que já se digita** (§4.5). 🔴 **O que muda no campo que já existe é o MODO: quem tem `gerir_clientes` e não tem escopo `tudo` passa a escrever às cegas — §8.7** |
| **Lançamentos** | o título de retenção aparece como despesa pendente, com o nome que o §7.4 dá |

### 8.2 O quadro "Tributos e retenções" — a forma exata

```
TRIBUTOS E RETENÇÕES                          Lucro Presumido · vigência 01/09/2026

  Valor bruto da fatura                                          R$ 10.000,00

  Tributos incidentes (a empresa recolhe)
    ISS 3,00% · São Paulo · item 1.06                                R$ 300,00
    PIS 0,65%                                                         R$ 65,00
    COFINS 3,00%                                                     R$ 300,00
    CBS 0,90%   destaque informativo (não recolhido em 2026)          R$  90,00
    IBS 0,10%   destaque informativo (não recolhido em 2026)          R$  10,00

  Retenções na fonte (o cliente retém)
    IRRF 1,50%  venc. 10/10/2026 · fato gerador: emissão (crédito)    R$ 150,00
    CSRF 4,65%  venc. 10/10/2026 · fato gerador: pagamento            R$ 465,00

  ───────────────────────────────────────────────────────────────────────────
  Bruto                                                          R$ 10.000,00
  (−) Retenções                                                  −  R$ 615,00
  = Líquido previsto a receber                                     R$ 9.385,00
```

⚠️ **Quando a fatura tem itens de mais de um setor, cada linha de retenção ganha
o nome do setor ao lado do vencimento** — `IRRF 1,50% · venc. 10/10/2026 ·
Comercial` —, porque aí há **dois** pagamentos naquele vencimento e **duas**
retenções (§7.4). Com um setor só, a coluna não aparece: ela não informaria
nada e só faria a tela mais larga.

🔴 **O cabeçalho — `Lucro Presumido · vigência 01/09/2026` — sai de `regime` e
`parametro_vigencia_inicio` da própria linha de `fatura_tributos`**, e a linha do
ISS traz `São Paulo · item 1.06` da `explicacao` gravada. **Nada nesta tela lê
`parametros_fiscais`**: o operador financeiro não alcança aquela tabela (§4.11) e
o quadro tem de aparecer inteiro para ele. §8.6.

🔴 **As duas naturezas NUNCA aparecem somadas.** Não existe "total de tributos"
nesta tela: um número que some ISS incidente com IRRF retido não corresponde a
nada — o primeiro a empresa paga, o segundo o cliente já pagou por ela.

**A linha de baixo é a resposta a F4**: o dono vê o líquido, com destaque, **e o
bruto continua na tela, acima dele.**

🔴 **E quando a fatura teve nota de crédito contra retenção já recolhida**
(§4.10.2.2), a linha retida ganha **uma segunda linha abaixo dela**, apagada, com
o valor de `retido_a_maior`:

```
  Retenções na fonte (o cliente retém)
    IRRF 1,50%  venc. 10/10/2026 · fato gerador: emissão (crédito)    R$ 150,00
      dos quais R$ 75,00 foram recolhidos a maior após a nota de
      crédito — crédito do prestador, a compensar na apuração
```

⚠️ **O número que entra na soma continua sendo os R$ 150,00**, e é por isso que
a segunda linha **não tem valor na coluna da direita**: ela explica, não soma.
Pôr os R$ 75 na coluna faria alguém subtraí-los duas vezes — o líquido já deduziu
os R$ 150 que o cliente reteve, e o crédito é da apuração do prestador, não deste
recebível.

### 8.3 Os estados vazios, com o texto exato

| Estado | Texto |
|---|---|
| Sem parâmetros | **Esta empresa ainda não tem parâmetros fiscais.** Sem eles o Volt não calcula tributo nem retenção — e **não emite fatura**. Informe o regime tributário para começar. `[Informar regime tributário]` |
| Parâmetros sem ISS | **ISS não parametrizado.** Nenhum ISS foi calculado nesta fatura. Informe o município, o item da LC 116 e a alíquota nos parâmetros fiscais. |
| Cliente sem documento cadastrado | **Não dá para saber se este cliente é pessoa física ou jurídica**, e é isso que decide a retenção na fonte. `[Abrir cadastro do cliente]` — 🔴 **e a tela sabe disso sem ler o documento:** o gatilho da `0055` mantém `clientes.tem_documento`, que **todo membro do espaço lê**, e diz **se** existe sem dizer **qual**. Ler `cliente_documentos` para montar este estado vazio exigiria escopo `tudo` e faria a tela **omitir o aviso em silêncio** para quem mais precisa dele |
| Fatura do Simples | **Simples Nacional.** Os tributos estão no DAS da competência — o Volt não os separa. Este regime **não sofre** retenção federal (IN RFB 765/2007; Lei 10.833/2003, art. 32) e **fica fora do ano-teste de CBS e IBS em 2026** (LC 214/2025, art. 348): os dois seguem dentro do DAS. |
| Fatura anterior à fase | **Fatura emitida antes da parametrização fiscal.** Não há apuração para ela. |

### 8.4 O aviso da reforma — permanente, no cabeçalho de `/empresa/perfil/fiscal`

> **2026 é o ano-teste da reforma tributária.** CBS e IBS são destacados com
> alíquota-teste (0,9% e 0,1%) e **o recolhimento é dispensado**, desde que a
> empresa cumpra as obrigações acessórias (LC 214/2025, art. 348). **O Volt não
> emite documento fiscal e não entrega obrigação acessória** — quem garante a
> dispensa é você e o seu contador. **A partir de 2027 estes valores passam a ser
> devidos: crie uma vigência nova em 01/01/2027.**

⚠️ **No espaço do Simples Nacional o aviso é OUTRO** — o da §6.5 —, porque o
optante do Simples está **fora** do ano-teste (LC 214/2025, art. 348) e o texto
acima descreveria uma obrigação que ele não tem. **A tela escolhe pelo `regime`
da vigência em vigor**, nunca mostra os dois.

### 8.5 As puras — `app/src/lib/fiscal.ts` (arquivo novo)

🔴 **A conta NÃO é reimplementada em TypeScript.** Uma segunda implementação
divergiria da primeira no primeiro ajuste, e o sintoma seria a tela mostrando um
líquido e o caixa outro. As puras aqui são **apresentação e classificação**:

| Função | O que faz |
|---|---|
| 🔴 `geracaoVigente(linhas)` | `max(geracao)` das linhas recebidas, ou `null` na lista vazia — **o único lugar em que a geração corrente é decidida** |
| 🔴 `linhasDaGeracaoVigente(linhas)` | descarta tudo que não é `geracaoVigente(linhas)` |
| `agruparTributos(linhas)` | **chama `linhasDaGeracaoVigente` primeiro** e só então separa `incidente` de `retido`, **sem somar as duas** |
| `liquidoPrevisto(bruto, retidos)` | `bruto − Σ retidos com recolhimento 'devido'`, **em centavos inteiros**. Recebe **a saída de `agruparTributos`**, nunca as linhas cruas. ⚠️ **Os outros três valores do `check` ficam de fora**, e a lista é fechada: `'dispensado_minimo'`, `'dispensado_regime'` e `'informativo'` têm `valor > 0` e **não viram dinheiro** — somar qualquer um deles diminuiria o líquido de um valor que o cliente vai pagar inteiro. 🔴 **E ela soma `valor`, NUNCA `valor − retido_a_maior`** (§4.10.2.2): o que não entra nesta fatura é o que o cliente reteve, e o excedente é crédito da apuração do prestador — descontá-lo aqui prometeria dinheiro que não vem |
| `rotuloTributo(t)` | `'irrf' → 'IRRF'`, `'csrf' → 'CSRF (PIS/COFINS/CSLL)'`, `'das' → 'DAS — Simples Nacional'` |
| 🔴 `rotuloRecolhimento(r)` | **cobre os QUATRO valores do `check`** (§4.6), e nenhum cai em `undefined`: `'devido' → ''` (a linha normal não ganha rótulo), `'dispensado_minimo' → 'dispensada — abaixo do mínimo legal'`, `'dispensado_regime' → 'sem retenção neste caso'`, `'informativo' → 'destaque informativo (não recolhido em 2026)'` |
| 🔴 `retidoAMaior(linha)` | `Math.round(Number(linha.retido_a_maior) * 100)` — **centavos inteiros**, como todo dinheiro deste repo —, ou `0` quando a coluna vier ausente ou nula. É o que a segunda linha do §8.2 mostra, e **ela só aparece quando o valor é `> 0`** — uma linha "R$ 0,00 recolhidos a maior" em toda fatura normal seria ruído que ninguém lê. ⚠️ **Ela NÃO entra em `liquidoPrevisto`**: o líquido deduz `valor`, que é o que o cliente reteve de fato (§4.10.2.2) |
| `formatarAliquota(a)` | `0.0465 → '4,65%'` — `numeric(7,6)` chega como **string** do PostgREST |
| `vigenciaEmVigor(lista, data)` | a linha de maior `vigencia_inicio <= data`, **sem `new Date(iso)`** |

🔴 **O filtro de geração é OBRIGATÓRIO, e mora DENTRO de `agruparTributos`.**
`fatura_tributos` é *append-only* por geração: a nota de crédito grava a geração
N+1 e **a anterior fica** (§4.6). O corrente é `max(geracao)` — **derivado, sem
coluna `vigente`**, e é justamente por não haver coluna que **nada no PostgREST
recorta isso sozinho**: a consulta do §8.6 devolve **todas** as gerações.
Somando-as, uma fatura creditada mostra IRRF em dobro e um líquido previsto
menor que o correto — número plausível, e ninguém confere.
⚠️ **Por que dentro de `agruparTributos` e não numa etapa que o chamador
lembra:** uma porta única não se esquece. Toda tela que mostrar tributo passa
por ela, e `liquidoPrevisto` só aceita o que saiu dela. **A unit da §9.3 prova
com uma lista que tem geração 1 e 2 misturadas.**

⚠️ **Nunca `new Date(iso)`.** `new Date('2026-09-01')` é meia-noite **UTC** e
vira 31/08 no fuso do Brasil — a vigência do dia 1º passa a valer no dia 2. As
datas vão por `[ano, mes, dia] = iso.split('-').map(Number)` e
`new Date(ano, mes-1, dia)`.

### 8.6 Serviços, hooks e o embed

`app/src/services/fiscal.ts`:

```ts
const COLUNAS_TRIBUTO =
  'id, tributo, natureza, vencimento, setor_id, base, aliquota, valor, ' +
  'recolhimento, retido_a_maior, fato_gerador, fato_gerador_regra, geracao, ' +
  'regime, parametro_vigencia_inicio, explicacao, ' +
  'transacao_id, ' +
  'setor:setores(nome)';
```

🔴 **NÃO HÁ EMBED DE `parametros_fiscais` AQUI, e a ausência é a decisão.** A
policy de `parametros_fiscais` só libera a linha a quem tem `parametrizar_fiscal`
(§4.11), e **essa restrição não se afrouxa**: RBT12 e folha de 12 meses são o
faturamento e a folha da empresa inteira, e **RLS é por linha, não por coluna** —
liberar a linha para mostrar o nome do município exporia os dois números junto.
⚠️ **E o defeito seria MUDO.** `select` sob RLS **filtra**, não levanta: o
operador financeiro com `faturar` e sem `parametrizar_fiscal` receberia
`parametro: null` — tela branca no primeiro `parametro.vigencia_inicio`, ou, pior,
o cabeçalho da fatura **omitindo o regime em silêncio**. Nenhum teste de rede
mockada pega isso, e nenhum log registra.

🔴 **A saída foi pelo outro lado: a fatura não precisa da linha de parâmetro.**
Os três campos que o embed buscava passam a ser **snapshot em
`fatura_tributos`** (§4.6), pela mesma razão que `regime` já era: o cabeçalho da
ficha — *"Lucro Presumido · vigência 01/09/2026"* — é fato **daquela apuração**, e
não estado atual do cadastro. Um join mostraria o município renomeado no ano
passado ao lado de um número calculado antes da renomeação.

| O que a tela mostrava por embed | De onde vem agora |
|---|---|
| `parametro.regime` | `regime` — **já era coluna**, o embed era redundante |
| `parametro.vigencia_inicio` | `parametro_vigencia_inicio` (§4.6) |
| `parametro.iss_municipio_nome` | `explicacao` da linha de ISS (§4.6), que já nomeia o município **e** o item da LC 116 |

⚠️ **`parametro_id` continua na tabela e continua `not null`** — ele é a trilha
de auditoria da §3.4, para quem **tem** o verbo. O que sai é a **leitura por
join**, não o vínculo. E `explicacao`, que era só retorno da função de cálculo
(§4.10.3) e não chegava a lugar nenhum, passa a ser gravada: era o outro furo
que este embed disfarçava.

🔴 **`retido_a_maior` está na lista pelo mesmo motivo que `geracao`: sem ela a
tela não tem como dizer o que aconteceu.** Ela é zero em quase toda linha, e é
justamente por isso que some da lista sem ninguém notar — e aí a ficha de uma
fatura com nota de crédito contra DARF pago mostra R$ 150 de IRRF **sem explicar**
que R$ 75 daquilo virou crédito (§4.10.2.2, §8.2).

🔴 **`geracao` está na lista por obrigação, não por completude.** O serviço
devolve **todas as gerações** — não há coluna `vigente` para o PostgREST
filtrar, e um `order=geracao.desc&limit=1` traria uma linha só, não a geração
inteira. **Quem recorta é `agruparTributos` (§8.5), e a coluna é o que torna
isso possível.** Tirá-la da lista quebra o recorte **em silêncio**: a tela passa
a somar apurações antigas com a vigente.
⚠️ 🔴 **`setor:setores(nome)` é o ÚNICO embed que restou, e ele chega como
OBJETO ou `null`** — nulo quando a retenção é de item sem setor. A tela só mostra
a coluna de setor **quando a fatura tem mais de um** (§8.2). A FK
`fatura_tributos → setores` é **para-um**, e o PostgREST devolve **objeto**. Ler
com `?.[0]` dá `undefined` para sempre e **passa em toda a suíte** — nenhum teste
de rede mockada pega, só olhar a tela. A direção da FK decide, e **chave composta
também volta objeto** quando a direção é para-um.
⚠️ **`setores` não tem o problema de `parametros_fiscais`:** a policy de leitura
de `setores` é a do espaço, não de verbo, e o nome do setor não é dado sensível.

⚠️ 🔴 **Migration ANTES do deploy.** Esta consulta tem **tabela nova e embed
novo**, e `PGRST200` (relação não encontrada no schema cache) **não é tratado**
em lugar nenhum do app: o usuário vê tela branca, não erro. §10.

---

### 🔴 8.7 O campo de documento do cliente — os cinco modos, e a escrita cega

⚠️ **Esta é a única mudança de comportamento de TELA que a fase faz numa tela
de fase anterior.** Ela mora no
`AddClienteDialog.tsx` que já existe, e **não cria campo nenhum** — muda o
**modo** do campo que já está lá (§4.5).

🔴 **E o caminho de gravação, em TODOS os modos, é a RPC `security definer` de
§4.5 — nunca a tabela.** A medição da T3 provou que pelo PostgREST o operador cego
**cria** documento e **não substitui**; a RPC é o que faz o modo `cega` existir de
verdade em vez de ser um botão que só pode falhar. ⚠️ **A tela não sabe disso:**
ela chama `salvarDocumento` como sempre, e quem mudou foi o serviço (§4.5).

🔴 **Quem decide o modo é uma pura, não um `if` no JSX** —
`modoDoCampoDeDocumento(docEstado, podeEditarCliente)` em `lib/vendas.ts`, ao
lado de `estadoDoDocumento`, que é de onde sai a metade dela:

| `docEstado` | pode editar | Modo | O campo | Os botões |
|---|---|---|---|---|
| `null` (cliente ainda não salvo) | — | `sem-registro` | não existe | *"Salve o cliente para cadastrar o documento."* |
| `'visivel'` | **sim** | `edicao` | o valor, editável | Salvar · **Remover só se `ehDono`** |
| `'visivel'` | não | `leitura` | o valor, `readOnly` | nenhum |
| `'sem-cadastro'` | **sim** | `edicao` | vazio, editável, placeholder *"sem documento cadastrado"* | Salvar |
| `'sem-cadastro'` | não | `leitura` | vazio, `readOnly`, mesmo placeholder | nenhum |
| 🔴 `'sem-acesso'` | **sim** | 🔴 **`cega`** | **vazio e editável**, tipo **sem escolha inicial** | **Salvar** — 🔴 **e NUNCA Remover** |
| `'sem-acesso'` | não | `oculto` | não existe | nada, e a frase *"sem acesso a este dado"* — **exatamente como hoje** |

🔴 **Só a linha `cega` é comportamento novo.** As outras seis descrevem o que a
tela já faz, e estão na tabela para que a mudança não as reescreva por acidente.
⚠️ **`oculto` é a perna que preserva a tela de hoje para quem não tem o verbo** —
se ela sumir, o não-editor passa a ver campo que não pode usar.

#### Os textos exatos — copiar literalmente

| Onde | Texto |
|---|---|
| 🔴 **Aviso de existência**, modo `cega` | **Este cliente tem documento cadastrado, e você não tem acesso ao valor. Você pode gravar um documento novo; ver o que está lá, não.** |
| Aviso de existência, modo `edicao` vindo de `'sem-cadastro'` | **Este cliente ainda não tem documento cadastrado.** |
| 🔴 **Alerta de substituição**, modo `cega`, ao lado do botão e **antes** de salvar | **Salvar substitui o documento que já está cadastrado. O valor antigo é apagado, você não vai vê-lo, e não há como desfazer. Confira o número na nota que o cliente enviou antes de salvar.** |
| 🔴 **Erro do servidor**, modo `cega`, para **qualquer** código que não seja `22023` | **Não foi possível salvar este documento. Fale com o dono da empresa.** |
| 🔴 **A colisão de documento**, modo `cega` | ⚠️ **a tela NÃO decide mais este texto** — a RPC (§4.5) já escolheu a frase pelo alcance de leitura de quem chamou, e ela chega como `22023`. **A tela mostra o que veio.** |
| Erro `22023` (dígito verificador), **em todos os modos** | o `MSG_DV_INVALIDO` que já existe — ele fala do número que a pessoa **acabou de digitar**, não da base |
| Erro `23505`, nos modos `edicao` e `leitura` | **Já existe um cliente com este documento nesta empresa.** — **a frase de hoje, intocada** |
| Sucesso, **todos os modos** | o `Documento salvo` que já existe |

🔴 **As três regras que o texto acima obedece, e cada uma tem um jeito de ser
violada por engano:**

1. 🔴 **O aviso não diz NADA sobre o valor.** Nem os últimos dígitos, nem se é
   CPF ou CNPJ, nem o comprimento, nem *"termina em 45"*. **Só a existência** —
   e ela é pública para todo membro do espaço desde a `0055` (`tem_documento`).
   ⚠️ **A tentação é "ajudar" com uma máscara.** Uma máscara é o vazamento que a
   tabela irmã da `0055` existe para impedir.
2. 🔴 **O alerta de substituição fala do dano, não do risco.** *"Apagado"*,
   *"você não vai vê-lo"*, *"não há como desfazer"* — três fatos, na ordem em que
   doem. ⚠️ **Ele aparece só no modo `cega`**: quem vê o valor não precisa ser
   avisado de que vai trocá-lo.
3. 🔴 **No modo `cega` os erros do servidor colapsam num texto só** — e desde a
   decisão da RPC (§4.5) isso é a **segunda rede**, não a única: o servidor já
   escolheu a mensagem pelo alcance de leitura de quem chamou, então o `23505`
   cru não chega à tela. ⚠️ **Ainda assim, um `if (codigo === '23505')` deixado
   antes do colapso é achado de revisão** — a defesa em profundidade só protege
   enquanto as duas camadas existirem.

⚠️ **Depois do sucesso no modo `cega` o campo VOLTA A FICAR VAZIO** e o aviso de
existência passa a ser o da primeira linha da tabela. **Não existe tela de
confirmação com o número dentro**, nem `toast` com o valor: o sinal de que
gravou é o aviso mudar (§4.5). 🔴 **Esse é o ponto em que a spec e o roteiro se
encontram: o passo 8 do §15 é exatamente esta sequência, feita à mão.**

## 9. Verificação

### 9.1 🔴 As asserções de auto-verificação da `0062` (Bloco M)

Ordem: do mais barato ao mais caro. Toda mensagem diz **o número achado**.

| # | Assere | Mensagem em caso de falha |
|---|---|---|
| 1 | As **3 tabelas** da fase existem (`to_regclass` das três, não nulo) | `0062: falta a tabela <nome>` |
| 2 | `regime_tributario` tem **3** valores e `tributo_fiscal` tem **10** | `0062: <enum> tem % valores, esperava %` |
| 3 | `permissao_cargo` tem **15** valores e `parametrizar_fiscal` **e** `gerir_clientes` estão entre eles | `0062: o enum permissao_cargo tem % valores, esperava 15 -- a 0061 rodou?` |
| 4 | `clientes` tem as **3 colunas novas** e as **3 constraints** por nome em `pg_constraint`; 🔴 **e NÃO tem `documento` nem `tipo_pessoa`** — a coluna que esta fase recusou não pode ter voltado por um `alter table` copiado de um rascunho, e a ausência é o que mantém a dívida 78 fechada (§4.5); `fatura_tributos` tem `setor_id` e a constraint `fatura_tributos_setor_so_no_retido`; 🔴 **e tem `parametro_vigencia_inicio` e `explicacao`, as duas `not null`** — são o snapshot que substitui o embed em `parametros_fiscais` (§8.6), e sem elas a ficha da fatura fica muda para quem não tem `parametrizar_fiscal` | `0062: falta a constraint <nome> em <tabela>` / `0062: fatura_tributos sem <coluna> -- a ficha voltaria a depender de embed em parametros_fiscais` |
| 5 | 🔴 **`emitir_fatura` tem EXATAMENTE 1 assinatura** em `pg_proc` (idem as outras três) | `0062: <fn> tem % assinaturas -- sobrecarga silenciosa` |
| 6 | 🔴 **O corpo das quatro republicadas contém o marcador `-- 0062`**: `pg_get_functiondef(oid) like '%-- 0062 %'` | `0062: <fn> nao foi republicada -- a 0060 rodou DEPOIS?` |
| 7 | 🔴 **Nenhuma chamada a `posso_no_setor` sem `coalesce`**: `pg_get_functiondef` das funções da fase não casa `~ 'if not[[:space:]]+public\.posso_no_setor'`, **e o `pg_get_expr` das QUATRO policies republicadas (`clientes_insert`, `clientes_update`, `cliente_documentos_insert`, `cliente_documentos_update`) não casa `~ 'or[[:space:]]+public\.posso_no_setor'`** | `0062: chamada a posso_no_setor sem coalesce -- FAIL-OPEN de permissao` |
| 8 | **As 6 funções** da fase existem (4 auxiliares + 2 RPCs) | `0062: esperava 6 funcoes da fase, achei %` |
| 9 | 🔴 **Privilégios, com os dois grupos opostos** — `definir_parametros_fiscais` e `previa_fiscal` com `execute` para `authenticated` e **zero** linhas para `PUBLIC`/`anon`; as **4 auxiliares** com **zero** para os três | `0062 repetiu o erro da 0046: PUBLIC/anon com EXECUTE (% linhas)` |
| 10 | As **4 RPCs da `0060`** continuam com `execute` para `authenticated` **depois** do replace, e **zero** para `PUBLIC`/`anon` | `0062: <fn> perdeu o execute no replace` |
| 11 | **Tabelas:** `authenticated` tem `select` nas 3 novas e **não tem** `insert/update/delete`; `anon` não tem nada; 🔴 **`authenticated` tem `update` E `insert` nas 3 colunas novas de `clientes`** — as **duas** listas, porque faltar no `insert` só aparece quando alguém cria um cliente já com os dados fiscais (§4.12) — **e `tem_documento` continua FORA das duas** | `0062: <tabela> nao esta selada / divida 130 de novo` / `0062: <coluna> falta no grant de <verbo> de clientes -- 42501 no cadastro` / `0062: tem_documento entrou no grant -- a marca virou escrivivel` |
| 12 | **`faturas` continua com exatamente 1 policy** e `fatura_itens` com 1 — âncora de que a `0060` **não foi tocada** | `0062: esperava 1 policy em faturas, achei % -- a 0060 foi editada` |
| 13 | 🔴 **`fatura_tributos_select` NÃO nomeia `public.faturas`**: `pg_get_expr` da policy não casa `~ '\mfaturas\M'`. ⚠️ **Palavra inteira, molde da asserção 16 da `0060`** — o predicado nomeia `fatura_itens`, `fatura_tributos` e `fatura_emitida_por_mim`, e nenhum dos três contém a palavra `faturas`; é justamente por isso que a régua consegue ser binária | `0062: a policy de fatura_tributos referencia faturas -- 42P17 em runtime` |
| 14 | 🔴 **Os QUATRO comentários reescritos batem com o que as funções fazem** (§4.10.1): `emitir_fatura` diz **SETE** chaves e **CATORZE** guardas (não cinco e doze); `cancelar_fatura` diz **DEZ** guardas (não nove — §4.10.2.1); `emitir_credito_de_fatura` nomeia `retencoes_mantidas` no retorno; `previa_de_fatura` nomeia `tributos` e `liquido_previsto`. **Nenhum deles pode conter o número velho** | `0062: o comentario de <fn> ainda diz <numero velho>` |
| 15 | **`simples_faixas` tem ≥ 6 faixas para III e ≥ 6 para V** na vigência semeada | `0062: o seed do anexo % tem % faixas` |
| 16 | 🔴 **Nenhuma alíquota literal escapou**: `pg_get_functiondef` de `calcular_tributos_da_fatura` **não** contém `'0.0465'`, `'0.015'`, `'0.009'` nem `'0.001'` | `0062: aliquota literal no corpo da funcao -- ela tem de sair do parametro` |
| 17 | **A concessão retroativa alcançou alguém**: `count(*) > 0` de cargos `nivel=1 and protegido` com **cada um dos dois verbos** — **ou zero cargos protegidos no banco** (banco novo). ⚠️ **E nenhum array tem verbo repetido** | `0062: ha % cargos Admin e % receberam <verbo>` |
| 18 | 🔴 **Os índices únicos parciais de `fatura_tributos` existem e são DOIS**, e o do retido tem **seis** colunas e `indnullsnotdistinct` verdadeiro | `0062: esperava 2 indices unicos parciais em fatura_tributos, achei %` / `0062: uq_fatura_tributos_retido sem nulls not distinct -- retencao em dobro passa` |
| 19 | 🔴 **A `0052` só foi tocada onde esta fase declarou:** `clientes` continua com **4** policies; **`clientes_insert` e `clientes_update` nomeiam `gerir_clientes`**; 🔴 **`clientes_delete` e `clientes_select` NÃO o nomeiam** (§4.5 — apagar cliente continua ato do dono, e o rótulo do verbo diz "cadastrar e editar"); e `oportunidades` continua com **4** policies intocadas | `0062: esperava 4 policies em clientes, achei % -- a 0052 foi editada alem do declarado` / `0062: clientes_delete nomeia gerir_clientes -- o rotulo do verbo promete menos do que ele da` |
| 20 | 🔴 **A metade POSITIVA do predicado de `fatura_tributos_select`** (§4.11): `pg_get_expr` da policy casa `\mfatura_itens\M` **e** `\mfatura_emitida_por_mim\M` **e** `\mmeus_setores\M`. ⚠️ **Sem ela a asserção 13 fica verde com o recorte apagado**: uma policy de uma perna só (`espacos_meus`) não nomeia `faturas`, passa na 13 e **abre o quadro fiscal de toda fatura do espaço a todo mundo**. As duas são as duas metades da mesma regra | `0062: fatura_tributos_select perdeu o recorte pela fatura (nao nomeia %) -- quem nao ve a fatura passa a ver a apuracao` |
| 21 | 🔴 **`parametros_fiscais_select` existe, é a ÚNICA policy da tabela e nomeia o verbo:** `pg_get_expr` casa `\mparametrizar_fiscal\M` **e** `\mespacos_meus\M` **e** `\mespacos_escopo_tudo\M`. ⚠️ **É de CATÁLOGO por necessidade:** policy criada aberta (`using (true)`) ou sem o verbo aplica **verde**, e `select` sob RLS **filtra sem levantar** — RBT12 e folha da empresa inteira vazariam **em silêncio**, e até esta rodada o caso 17 (§9.2) era o único a pegar | `0062: parametros_fiscais tem % policies / o predicado nao nomeia parametrizar_fiscal -- RBT12 e folha abertas` |
| 22 | 🔴 **A diferença da retenção recolhida a maior tem onde ficar** (§4.10.2.2): `fatura_tributos` tem a coluna `retido_a_maior` `not null` e as constraints `fatura_tributos_retido_a_maior_faixa` e `fatura_tributos_retido_a_maior_so_no_devido` em `pg_constraint`. **Sem a coluna, a nota de crédito contra DARF pago volta a não ter resposta** | `0062: fatura_tributos sem retido_a_maior -- a nota de credito contra retencao ja paga perde a diferenca` |
| **23** | 🔴 **A `0055` só foi tocada onde esta fase declarou, e o LADO DA LEITURA não foi:** `cliente_documentos` continua com **4** policies; **`cliente_documentos_insert` e `cliente_documentos_update` nomeiam `gerir_clientes`**; 🔴 **`cliente_documentos_select` e `cliente_documentos_delete` NÃO o nomeiam**, e o `pg_get_expr` do `select` continua casando `\mespacos_escopo_tudo\M`. ⚠️ **É a asserção que guarda a dívida 78**, e ela é de catálogo por necessidade: afrouxar aquele `select` aplica **verde** e vaza CPF **em silêncio**, do jeito exato que a condição de parada do roteiro de Vendas descreve | `0062: esperava 4 policies em cliente_documentos, achei % -- a 0055 foi editada alem do declarado` / `0062: cliente_documentos_select perdeu espacos_escopo_tudo -- o CPF do cliente vazou para todo membro do espaco` |
| **24** | 🔴 **A régua de PF × PJ é `cliente_documentos.tipo`, e nada conta dígito:** `pg_get_functiondef(calcular_tributos_da_fatura)` casa `\mcliente_documentos\M` **e NÃO** casa `'length('` junto de `documento`, nem `regexp_replace`, nem os literais `'11'`/`'14'` de comprimento. ⚠️ **Sem ela, um CNPJ alfanumérico vira "pessoa física" e a retenção some sem erro nenhum** (§4.5) | `0062: calcular_tributos_da_fatura nao le cliente_documentos -- de onde sai PF x PJ?` / `0062: a funcao conta digito do documento -- CNPJ alfanumerico seria lido como CPF` |

| **25** | 🔴 **As duas guardas bloqueantes têm UMA casa só, e as três portas chamam a conta** (§4.10.3) — **a asserção da paridade, e ela tem as duas metades**: (a) 🔴 **metade negativa** — `pg_get_functiondef` de **`emitir_fatura`, `previa_de_fatura` e `previa_fiscal`** **não** contém nenhuma das duas mensagens de `22023` (`esta empresa ainda n` e `o dá para saber se`), enquanto o de `calcular_tributos_da_fatura` contém **as duas**: ninguém pode ser mais **rígido** que os outros; (b) 🔴 **metade positiva** — o `pg_get_functiondef` das **três** portas casa `\mcalcular_tributos_da_fatura\M`: ninguém pode ser mais **frouxo** deixando de chamá-la. ⚠️ **Sem (b), uma porta que parasse de calcular passaria na metade (a) exatamente por não ter mais nada escrito** — é o molde das asserções 13 e 20 | `0062: <fn> reescreveu a guarda <13\|14> -- a previa e a emissao podem divergir` / `0062: <fn> nao chama calcular_tributos_da_fatura -- de onde sai a conta?` |

⚠️ **São VINTE E CINCO asserções.** A **23** e a **24** nasceram com a decisão de
usar `cliente_documentos` (§4.5): a **23** guarda o lado que **não** pode mudar
(a leitura), a **24** guarda o lado que mudou (a régua). 🔴 **A 25 nasceu na
auditoria de 08/09**, com o achado de que `previa_de_fatura` — a porta do diálogo
de emissão — **não tinha guarda nenhuma**: a prévia respondia com sucesso e sem
retenções o documento que a emissão recusaria com `22023` dois cliques depois.
**Ela é de catálogo por necessidade:** três cópias da mesma guarda aplicam
**verde**, e a divergência só aparece no dia em que alguém edita uma das três.

🔴 **A asserção 6 é a mais importante da lista** e não tem equivalente na fase
anterior. Ela pega o cenário que mais assusta: **alguém reaplica a `0060`
depois da `0062`**, o `create or replace` volta as quatro funções para a versão
sem tributo, **a migration aplica verde** e o Volt volta a prometer o bruto sem
avisar ninguém. O marcador `-- 0062` no corpo é o que torna isso detectável.

### 9.2 Casos de teste em PGlite — `app/tests/migration-0062.spec.ts`

O arquivo aplica as migrations **em ordem** (`0060` → `0061` → `0062`) e o
`migration-0060.spec.ts` **continua existindo e passando intocado**.

| # | Caso | Assere |
|---|---|---|
| 1 | 🔴 **Os dois enums novos criados e USADOS na mesma transação** | a `0062` aplica sem `55P04`. **Se falhar, os enums descem para a `0061`** (§4.0) |
| 2 | **Espaço sem parâmetro** — 🔴 **nas TRÊS portas** (§4.10.3) | `22023` com a mensagem contendo `parâmetros fiscais` **e** a data formatada, em `emitir_fatura`, em `previa_de_fatura` **e** em `previa_fiscal` (esta com `p_parametros` nulo) — **as três, com a mensagem idêntica**. 🔴 **Âncora positiva obrigatória:** gravada a vigência, **as três** respondem, e o `liquido_previsto` das duas prévias é o mesmo — senão o caso prova só que tudo está quebrado |
| 3 | **Parâmetro de vigência FUTURA** (01/10) e emissão em 07/09 | `22023` — a vigência de 01/09 é que vale; com só a de 01/10 no banco, **não há linha em vigor** |
| 4 | **Lucro Presumido, tomador PJ, R$ 10.000** | 5 incidentes + 2 retidos; `irrf.valor = 150.00`; `csrf.valor = 465.00`; título principal `valor = 10000.00`; **2 títulos de retenção** com 🔴 **`tipo = 'saida'`** (o enum `tipo_transacao` **não tem** `'despesa'`), `efetivada=false`, `data = vencimento`, `categoria.tipo = 'despesa'` e `descricao` contendo o número da fatura, o nome do cliente e o vencimento |
| 5 | **Simples Nacional, mesmo cenário** | **1** linha (`das`), **zero** retidos, **zero** títulos de retenção, 🔴 **zero linhas de `cbs` e de `ibs`**; o título principal continua `10000.00` |
| 6 | 🔴 **A dispensa dos R$ 10,00, pelo PAGAMENTO** | fatura de R$ 900 em 12 vencimentos de R$ 75 → CSRF de R$ 3,49 por vencimento → **12 linhas** com `recolhimento='dispensado_minimo'` e **zero** títulos de retenção. A mesma fatura em 3× R$ 300 → **3 títulos**, de R$ 13,95 cada (âncora positiva no valor) |
| 7 | 🔴 **Cliente SEM linha em `cliente_documentos`, fora do Simples — o fail-closed do nulo, e a PARIDADE DAS TRÊS PORTAS** (§5.2, §4.10.3) | 🔴 **O caso é uma MATRIZ de três cenários × três portas — `emitir_fatura`, `previa_de_fatura` e `previa_fiscal` —, e a asserção é que as três CONCORDAM em cada cenário.** **(a) sem documento, `retencao_federal='automatico'`:** as **três** levantam `22023`, com a **mesma** mensagem, contendo o **nome do cliente**. **(b) sem documento, `retencao_federal='nunca'`:** as **três respondem**, e a lista de tributos é a mesma — `irrf`/`csrf` com `recolhimento='dispensado_regime'`. **(c) COM documento `'cnpj'`:** as **três respondem**, com `irrf.valor = 150.00` e `csrf.valor = 465.00`, e o `liquido_previsto` das duas prévias é **igual** ao bruto menos as retenções da emissão. 🔴 **É o que prova a paridade nos DOIS sentidos:** (a) mostra que **nenhuma** prévia responde o que a emissão recusa; (b) e (c) mostram que **nenhuma** prévia recusa o que a emissão responde. ⚠️ **Escreva a matriz como um laço sobre as três portas, não como três `expect` copiados** — três blocos copiados é como a terceira porta ficou de fora até 08/09. 🔴 **E (c) é a âncora positiva sem a qual (a) é verde falso**: sem ela, um `22023` vindo de qualquer outra guarda passaria por prova do documento ausente |
| 8 | **Cliente sem documento, no Simples** | emite normalmente — a ramificação de F2 reduz o bloqueio sozinha; âncora positiva: **1** linha `das`, `valor > 0` |
| 9 | 🔴 **Arredondamento *half up* em `numeric`** | base tal que o tributo dê `X,XX5` → arredonda **para cima**; e o valor gravado tem **exatamente 2 casas** |
| 10 | 🔴 **Alíquota versionada** | duas vigências (2026 com COFINS 3%, 2027 com COFINS 0%); fatura emitida em 28/12/2026 → **3%**; fatura de 02/01/2027 → **0%**; e depois **reler a primeira** continua 3% |
| 11 | 🔴 **Vigência retroativa recusada, e a NÃO-retroativa aceita** (guarda 7, §4.9) | com fatura **apurada e viva** emitida em 10/09: vigência `2026-09-01` → `22023`, e a mensagem contém `10/09/2026` **e** `11/09/2026`; vigência `2026-09-10` (o próprio dia da emissão) → **`22023` também** (a vigência do dia já valeria para ela). 🔴 **Âncoras positivas, e sem elas o caso não prova nada:** (a) vigência `2026-09-11` → **aceita**, e a releitura acha **2** linhas em `parametros_fiscais`; (b) num espaço com fatura emitida em 10/09 **sem** `fatura_tributos` (fatura anterior à fase), vigência `2026-09-01` → **aceita**; (c) com a fatura de 10/09 **cancelada**, vigência `2026-09-01` → **aceita** — é o que a mensagem promete ao dizer *"ou cancele as faturas"* |
| 12 | **CBS/IBS informativos** | `recolhimento='informativo'`, `valor > 0`, **`transacao_id is null`** |
| 13 | 🔴 **`cancelar_fatura` apaga os títulos de retenção e PRESERVA a apuração** | 🔴 **ANTES do void, a âncora positiva:** as linhas retidas da fatura têm `transacao_id` **não nulo** e existem **2** transações de `fonte='retencao_fatura'` — sem isso o caso anula uma fatura que nunca teve título e passa por vacuidade. **Depois:** `count(*) from transacoes where origem_metadata->>'fonte' = 'retencao_fatura'` = **0**; `count(*) from fatura_tributos where fatura_id = …` **idêntico ao de antes**, com `max(geracao)` também idêntico — a história fica, sem marca de cancelamento (§4.10.2); 🔴 **`transacao_id is null` em TODAS as linhas retidas da fatura** (o `on delete set null` do §4.7, e a prova de que o `delete` alcançou **estes** títulos); e `faturas.status = 'cancelada'` |
| 14 | 🔴 **Nota de crédito de 50% reapura** — com os títulos **pendentes** | nasce `geracao=2`; `max(geracao)` tem IRRF de R$ 75,00; os títulos de retenção antigos sumiram e há **2 novos**; a `geracao=1` **continua no banco**. ⚠️ **E `retido_a_maior = 0` em todas as linhas da geração 2** — é a metade que separa este caso do 15: nada foi recolhido, logo nada foi recolhido a maior |
| 15 | 🔴 **Nota de crédito com retenção já efetivada** (§4.10.2.2) — o caso que a auditoria de 08/09 achou | IRRF de **R$ 150,00** com o título `efetivada = true`; nota de crédito de **50%**, cujo reapurado é **R$ 75,00**. `retencoes_mantidas = 1` no retorno. 🔴 **E as DUAS metades, e nenhuma delas sozinha prova nada.** **(a) O título continua intacto:** existe **1** transação de `origem_metadata->>'fonte' = 'retencao_fatura'` para aquele `(tributo, vencimento, setor)`, com `valor = 150.00`, `efetivada = true` e **o mesmo `id` de antes** — âncora positiva no valor e no id, nunca só "não sumiu". **(b) A diferença existe e é nomeável:** a linha de `irrf` de `geracao = 2` tem `valor = 150.00`, `recolhimento = 'devido'`, **`retido_a_maior = 75.00`** e `transacao_id` **igual ao id daquele mesmo título** — nem nulo, nem de transação nova. 🔴 **E a âncora do dano:** `count(*)` de transações com `fonte='retencao_fatura'` na fatura é **1**, e não 2 — **nenhum segundo título de R$ 75 nasceu**; a soma das saídas de retenção da fatura é **exatamente R$ 150,00**. ⚠️ E a soma dos retidos `'devido'` da geração 2 é **150,00** — que é o que `liquidoPrevisto` (§8.5) deduz —, não 75,00 |
| 16 | 🔴 **A prévia e a emissão dão o MESMO líquido** | `previa_de_fatura(...).liquido_previsto` == bruto − retenções da emissão. **É o teste estrutural de N6.** 🔴 **E a segunda metade, que trava o `p_data_emissao` da prévia (§4.10.2):** duas vigências no banco (2026 com COFINS 3%, 2027 com COFINS 0%), **`current_date` dentro de 2026** e um documento cujo **vencimento cai em 2027** → a prévia devolve COFINS **3%** (âncora positiva no valor da alíquota, não só "igual"), e a emissão do mesmo documento no mesmo dia devolve **3%** também. ⚠️ Se a prévia tivesse usado `p_vencimento`, ela diria **0%** e este `expect` seria vermelho |
| 17 | 🔴 **RLS: quem não tem o verbo não lê `parametros_fiscais`** | usuário sem `parametrizar_fiscal` e sem escopo tudo → **zero linhas** (é `select`: **filtra**, não levanta) |
| 18 | 🔴 **Tabela selada: `insert` direto em `parametros_fiscais` levanta `42501`** | o **grant** é que decide: `insert/update/delete` foram **revogados**, então aqui é `42501` e **não** zero linhas. ⚠️ O caso 17 é o oposto e os dois convivem — a diferença é o grant |
| 19 | 🔴 **`on delete restrict` do parâmetro** | apagar `parametros_fiscais` com fatura apurada → aceita **`23503` OU `23001`** (produção 17.6 × PGlite 18.3) |
| 20 | 🔴 **`posso_no_setor` devolvendo NULL não abre a porta** | montar o caso em que o subselect é vazio; `definir_parametros_fiscais` tem de levantar **`42501`**, não passar. **É o teste do FAIL-OPEN de 07/09** |
| 21 | **Setor do título de retenção** | com item sem setor, o título de retenção tem `setor_id is null` — **não** o setor pessoal do emissor |
| 22 | **A categoria é reaproveitada** | duas emissões → **uma** categoria "Tributos retidos na fonte" no espaço |
| 23 | **Fator R** | folha 30% da receita → **Anexo III**; folha 20% → **Anexo V**; `simples_anexo='III'` preenchido **vence** o Fator R de 20% |
| 24 | **Idempotência** | aplicar a `0062` **duas vezes** seguidas: sem `42710`, sem faixa duplicada em `simples_faixas`, e **nenhum dos dois verbos** duplicado no array de `cargos` (`array_length` do array de cada Admin igual nas duas passadas) |
| 25 | 🔴 **Cancelar fatura com RETENÇÃO JÁ EFETIVADA é recusado** (guarda 10, §4.10.2.1) | com o título principal **pendente** e um título de retenção `efetivada = true`: `cancelar_fatura` levanta **`55000`** e a mensagem contém `retenção já paga`. **Âncoras positivas obrigatórias, depois da tentativa:** a fatura continua `status='emitida'`, os **2** títulos de retenção continuam no banco (um efetivado, um não), o título principal continua com `valor = 10000.00` e as linhas de `fatura_tributos` continuam **N**. ⚠️ Sem a releitura, um `cancelar_fatura` que falhasse por outro motivo passaria igual |
| 26 | 🔴 **Fatura MULTI-SETOR: a retenção segue o título, não o vencimento** | fatura com itens do setor A e do setor B **no mesmo vencimento**, Lucro Presumido, tomador PJ → **2** títulos principais; **2** linhas de `fatura_tributos` de `irrf` com o mesmo `vencimento` e `setor_id` diferentes (o `nulls not distinct` do índice **não** as recusa porque os setores são distintos); **2** títulos de retenção de IRRF, cada um com o `setor_id` do seu principal. 🔴 **Âncora positiva, e ela é EXATA e não "± um centavo":** a soma dos dois retidos é **igual**, ao centavo, ao IRRF sobre o total daquele vencimento — porque o arredondamento acontece **uma vez, sobre o pagamento**, e os setores recebem um rateio (§6.1 e §7.2, passo 4). ⚠️ **O caso do resto não se monta aqui** — com IRRF de 1,5% sobre bases redondas ele dá zero e o teste passaria sem exercitar o rateio. **Quem exercita o resto é o caso 31**, com CSRF de 4,65% sobre dois setores de R$ 150 (13,96 rateado contra 13,95 do pagamento). ⚠️ **E a terceira parte do caso, por `insert` direto na migration de teste:** duas linhas retidas de mesmo `(fatura, geracao, tributo, vencimento)` com `setor_id` **nulo nos dois** têm de colidir em **`23505`** — é o que o `nulls not distinct` compra, e sem ele a retenção do item avulso passaria em dobro |
| 27 | 🔴 **Simples com `cbs_aliquota`/`ibs_aliquota` preenchidas no parâmetro** | a emissão continua gravando **1** linha (`das`) e **zero** de `cbs`/`ibs` — o ramo do Simples **ignora** as duas colunas em 2026 (§6.2, LC 214/2025 art. 348). **Âncora positiva:** a linha `das` existe, com `recolhimento='devido'` e `valor > 0` |
| 28 | 🔴 **`previa_fiscal` simula sem gravar nada** (§4.9.1) | com `p_parametros` preenchido e **nenhuma vigência no banco**: devolve `simulado = true`, `parametro_id is null`, a lista de tributos e o `liquido_previsto`. **Âncoras:** `count(*) from parametros_fiscais` = **0** depois da chamada, `count(*) from fatura_tributos` = **0**, `count(*) from transacoes` inalterado. E sem alçada (`parametrizar_fiscal` ausente) → **`42501`** — é `execute` de função, então **levanta**, não filtra. 🔴 **E a guarda 4, nas duas bordas:** `p_total = 0` → **`22023`** com a mensagem `o valor a simular precisa ser positivo` (a guarda é `<= 0`, e a mensagem promete "positivo"), e `p_total = 0.01` → **responde**, com a lista de tributos — âncora positiva, sem a qual a guarda podia estar recusando tudo |
| 29 | 🔴 **`previa_fiscal` e `emitir_fatura` dão o MESMO número** | com `p_parametros` **nulo** e a vigência gravada, a lista de tributos da prévia é igual, linha a linha, à gravada pela emissão do mesmo documento. **É o teste estrutural de N6 do lado de `11.1`** |
| 30 | 🔴 **`gerir_clientes` abre a escrita de `clientes`** (§4.5) | operador **não-dono** COM o verbo faz `update` no `retencao_federal` (de nulo para `'nunca'`) → **1 linha afetada** e a **releitura prova que o valor mudou**. O mesmo operador **SEM** o verbo → **zero linhas afetadas e SUCESSO** (RLS **filtra** no `update`, não levanta `42501`) e a releitura prova que **nada mudou**. ⚠️ E ele **continua lendo** a carteira nos dois casos — `clientes_select` não foi tocada. 🔴 **E a terceira perna, do §4.5:** o **mesmo operador COM o verbo** tenta `delete` no cliente → **zero linhas afetadas e SUCESSO** (RLS filtra), e a releitura prova que **o cliente continua lá** — `clientes_delete` não foi republicada e apagar continua sendo do dono. ⚠️ Fecha com a âncora oposta: o **dono** apaga o mesmo cliente e aí sim são **1** linha afetada e zero na releitura |
| 31 | 🔴 **O PISO É DO PAGAMENTO, NÃO DO SETOR** (§7.2) — o caso que a auditoria de 08/09 achou | fatura de **R$ 300 em DOIS setores de R$ 150 no MESMO vencimento**, Lucro Presumido, tomador PJ, `retencao_valor_minimo = 10.00`. **A soma passa do piso (R$ 13,95) e nenhuma das metades passa (R$ 6,98).** Assere: as **2** linhas de `csrf` têm `recolhimento='devido'` — **as duas**, e não uma —; a soma dos `valor` delas é **exatamente R$ 13,95**; existem **2** títulos de retenção de CSRF, um por setor, com `setor_id` do respectivo principal; e os valores são **R$ 6,98 e R$ 6,97** (o centavo do resto no setor de maior base — desempate por `setor_id` crescente quando as bases empatam, §7.2 passo 4). 🔴 **A âncora do outro lado, no mesmo teste:** os mesmos R$ 300 em **DOIS VENCIMENTOS** de R$ 150 → CSRF de R$ 6,98 em cada, `recolhimento='dispensado_minimo'` nas duas linhas e **zero** títulos de retenção. ⚠️ **Sem as duas metades no mesmo `it`, o teste não prova a separação dos eixos** — prova só um dos dois comportamentos, e é a diferença entre eles que é a regra |
| 32 | 🔴 **A ficha da fatura aparece INTEIRA para quem tem `faturar` e não tem `parametrizar_fiscal`** (§8.6) | operador não-dono, com `faturar`, **sem** `parametrizar_fiscal`, sobre uma fatura que ele emitiu: `select` em `fatura_tributos` devolve as **N** linhas da apuração, e **`regime`, `parametro_vigencia_inicio` e `explicacao` vêm preenchidos em todas** — âncora positiva no conteúdo (`regime='lucro_presumido'`, `parametro_vigencia_inicio='2026-09-01'`, `explicacao` contendo `São Paulo` na linha de ISS), nunca só "não é nulo". 🔴 **E a âncora oposta, obrigatória:** o **mesmo** usuário lendo `parametros_fiscais` recebe **zero linhas** — a policy do §4.11 **continua fechada** e este caso não a afrouxou. ⚠️ **É o caso que o 17 não pega:** o 17 prova que a tabela está fechada; este prova que a tela **não precisa** dela |
| 33 | 🔴 **`dispensado_regime` × linha nenhuma** (§7.1) | Lucro Presumido, `irrf_aliquota` e `csrf_aliquota` preenchidas, e **três clientes**: (a) tomador com documento **`tipo='cpf'`** (PF) e `retencao_federal='automatico'` → linhas de `irrf` e `csrf` **existem**, com `recolhimento='dispensado_regime'`, `valor > 0`, `transacao_id is null`, e **zero** títulos de retenção; (b) tomador com documento **`tipo='cnpj'`** (PJ) e `retencao_federal='nunca'` → idem; (c) o mesmo espaço **no Simples** → **zero** linhas de `irrf` e de `csrf`, e não `'dispensado_regime'` (caso 5). **Âncoras positivas nos três:** o título principal continua com `valor = 10000.00`, o `liquido_previsto` da emissão é **igual ao bruto** em (a) e (b) — nada foi descontado —, e a `explicacao` de (a) nomeia `pessoa física` e a de (b) nomeia o cadastro do cliente |
| 34 | 🔴 **O gestor setorial lê o quadro fiscal INTEIRO da fatura do setor dele** (§4.11) — o caso que a auditoria de 08/09 achou | operador **não-dono**, **sem** escopo tudo, alcance **só do setor A**, e uma fatura **emitida por outra pessoa** com item do setor A, Lucro Presumido, tomador PJ. **As duas metades, e nenhuma sozinha prova a regra:** (a) ele lê a linha **retida** de `irrf` com `setor_id` = **A** — âncora positiva no `valor`; (b) 🔴 ele lê **também** as linhas **incidentes** de `setor_id` **nulo** — `iss`, `pis`, `cofins`, `cbs` e `ibs`, as **cinco** —, com `regime` e `explicacao` preenchidos. ⚠️ **É a metade (b) que um `setor_id in (select meus_setores())` mataria**, e ela some **em silêncio**: `select` sob RLS filtra, e a tela mostraria um quadro fiscal pela metade sem uma linha de log. 🔴 **E a âncora oposta, obrigatória:** uma **segunda** fatura, do setor **B** e emitida por terceiro, devolve **zero linhas** para o mesmo usuário — o recorte continua existindo, e não virou `using (true)` |
| **35** | 🔴 **CNPJ ALFANUMÉRICO é pessoa jurídica e sofre retenção** (§4.5) — o caso que nasceu com a decisão de usar `cliente_documentos` | cliente com documento **alfanumérico** válido (`^[0-9A-Z]{12}[0-9]{2}$`, DV conferido pelo gatilho da `0055`) e `tipo='cnpj'`, Lucro Presumido, R$ 10.000: a emissão grava `irrf` e `csrf` com `recolhimento='devido'`, `irrf.valor = 150.00`, `csrf.valor = 465.00`, e **2** títulos de retenção. 🔴 **A âncora que dá sentido ao caso:** o **mesmo** cenário com um CNPJ **só de dígitos** dá **exatamente os mesmos valores** — o documento não muda a conta, o `tipo` é que decide. ⚠️ **Este é o teste que uma régua de "contar dígitos" reprovaria**, e é por isso que ele existe: sem ele, `length(regexp_replace(documento,'[^0-9]','','g'))` passaria em toda a suíte e deixaria de reter em produção, em silêncio |
| **36** | 🔴 **`gerir_clientes` abre a escrita de `cliente_documentos` e NÃO abre a leitura** (§4.5) | operador **não-dono**, **sem** escopo `tudo`, **com** `gerir_clientes`: (a) `insert` em `cliente_documentos` para um cliente do espaço → **sucesso**, e a releitura **pelo dono** prova que o documento está lá, normalizado; (b) 🔴 o **mesmo** operador faz `select` naquela linha → **zero linhas** — `cliente_documentos_select` não foi tocada e continua exigindo escopo `tudo`; (c) o mesmo operador lê `clientes.tem_documento` daquele cliente → **`true`**, que é como a tela sabe sem ver o documento; (d) o mesmo operador **SEM** o verbo tenta `update` no documento → **zero linhas afetadas e SUCESSO** (RLS **filtra**; o grant de tabela cheia da `0055:915` existe, logo **não** é `42501`) e a releitura pelo dono prova que **nada mudou**; (e) o operador **COM** o verbo tenta `delete` → **zero linhas afetadas e SUCESSO**, e a linha continua lá — `cliente_documentos_delete` não foi republicada; 🔴 **(f) o `RETURNING` da escrita cega, que é o que decide a forma de `salvarDocumento`** (§4.5): o mesmo operador faz o `upsert` **com** `returning documento, tipo` → 🔴 **o valor NÃO chega a ele** — o `RETURNING` é submetido às policies de `select`, e a asserção é essa, aceitando as **duas** formas de a policy recortar (erro levantado **ou** zero linhas), porque a forma pode divergir entre PGlite 18.3 e produção 17.6. **Âncora positiva no mesmo `it`:** o **mesmo** `upsert` **sem** `returning` **grava**, e a releitura **pelo dono** devolve o valor novo, normalizado. ⚠️ **Sem esta perna, a escrita cega quebraria em produção com a migration tendo aplicado verde** — e o sintoma seria *"salvei e deu erro de permissão"* num operador que tem o verbo. ⚠️ **A perna (b) é a que guarda a dívida 78**, e sem ela as outras cinco passariam num mundo em que o CPF vazou |
| **37** | 🔴 **PF × PJ decidido por `cliente_documentos.tipo`, provado NA TAREFA QUE ESCREVE A REGRA** (§4.10.3) — pela `previa_fiscal`, que é a única superfície de cálculo que existe antes das RPCs serem republicadas | Lucro Presumido, R$ 10.000, três clientes do mesmo espaço: (a) documento `tipo='cnpj'` → `irrf` e `csrf` com `recolhimento='devido'`, `irrf.valor = 150.00` e `csrf.valor = 465.00`; (b) documento `tipo='cpf'` → as **mesmas duas linhas existem**, com `recolhimento='dispensado_regime'` e `valor > 0`, e o `liquido_previsto` **igual ao bruto**; (c) **sem** linha em `cliente_documentos` e `retencao_federal='automatico'` → **`22023`**, mensagem com o nome do cliente. ⚠️ **É a guarda 14 vista da porta que nasce primeiro**, e o caso 7 depois a vê das três. 🔴 **Sem ele, a T4 entrega a régua de PF × PJ com commit verde sem que ninguém tenha consultado `cliente_documentos` uma vez** — a asserção 24 prova que o texto está lá, não que ele lê a linha certa |
| **38** | 🔴 **As bordas de `aliquota_efetiva_simples`** (§4.8) | `p_rbt12 is null` → **`22023`** com a mensagem da receita bruta; `p_rbt12 < 0` → **`22023`**, a mesma; 🔴 **`p_rbt12 = 0` → RESPONDE**, com alíquota > 0 e sem `22012` (divisão por zero) — é empresa nova, e o `if p_rbt12 = 0 then p_rbt12 := 1` é o que a protege. ⚠️ **A âncora positiva que dá sentido às três:** o mesmo anexo com `p_rbt12` de R$ 500.000 devolve a alíquota da faixa correspondente, e ela é **diferente** da de RBT12 zero — senão a função podia estar devolvendo constante. 🔴 **A perna `is null` PRIMEIRO é a doutrina do nulo**, e sem este caso ela é só prosa: `null <= receita_ate` é NULL, o `select` acha zero linhas e o `not found` culparia o teto do Simples por um campo em branco. ⚠️ **A chamada é DIRETA, pelo papel privilegiado do PGlite** — a auxiliar não tem `execute` para `authenticated` (asserção 9) e chamá-la `comoUsuario` daria `42501`, que é o comportamento certo e não o que este caso mede |
| 🔴 **39** | 🔴 **A RPC de gravação do documento — a decisão de 08/09** (§4.5), e é ela que faz o modo `cega` existir | operador **não-dono**, **sem** escopo `tudo`, **com** `gerir_clientes`, chamando **sempre pela RPC**: (a) cliente **sem** documento → **grava**, e a releitura **pelo dono** devolve o valor **normalizado pelo gatilho**; (b) 🔴 **o mesmo operador, cliente COM documento → SUBSTITUI**, e o dono relê o valor **novo** — ⚠️ **é a perna que o caminho direto não conseguia, e sem ela a decisão desta fase não está provada**; (c) o mesmo operador faz `select` na tabela → **zero linhas**, antes e depois — a assimetria não se moveu; (d) operador **SEM** o verbo chama a RPC → **`22023`** com a mensagem de alçada, e a releitura pelo dono prova que **nada mudou** (⚠️ **não é `42501`**: a alçada é conferida **por dentro**, porque `security definer` desliga a RLS); (e) 🔴 **a colisão escolhe a mensagem pelo LEITOR**: o operador cego que gravar um documento já usado por outro cliente do espaço recebe a **recusa genérica**, e o **dono**, no mesmo cenário, recebe a frase específica *"Já existe um cliente com este documento nesta empresa."* — ⚠️ **as duas metades no mesmo `it`, senão nenhuma prova a régua**; (f) documento com **dígito verificador inválido** → **`22023`** do gatilho da `0055`, com a mensagem do número digitado, **em todos os papéis**. 🔴 **Âncora positiva que atravessa o caso:** em (a) e (b) o `clientes.tem_documento` daquele cliente é **`true`** lido **pelo operador cego**, que é como a tela sabe sem ver |

### 9.3 Unit das puras — `app/tests/fiscal.spec.ts`, 🔴 **e a NONA em `app/tests/vendas-fase2.spec.ts`**

🔴 **`modoDoCampoDeDocumento` (§8.7) é testada ao lado de `estadoDoDocumento`, no arquivo que já testa as puras de `lib/vendas.ts`** — as **sete** linhas da tabela afirmadas uma a uma, **nenhuma devolvendo `undefined`**; 🔴 **as duas de `'sem-acesso'` no MESMO `it`**, porque é o par que dá sentido às duas (`cega` para quem tem o verbo, `oculto` para quem não tem); `null` devolve `sem-registro` **nos dois** valores de `podeEditarCliente`. ⚠️ **A âncora positiva, contra um `return 'oculto'` constante:** `'visivel'` + pode editar devolve `edicao`.


`agruparTributos` nunca soma as naturezas · 🔴 **`agruparTributos` descarta as
gerações antigas**: lista com `geracao=1` (IRRF 150,00) **e** `geracao=2` (IRRF
75,00) devolve **uma** linha de IRRF e ela vale **75,00** — âncora positiva no
valor, nunca só "não tem duas" · 🔴 `geracaoVigente([])` devolve `null` e
`agruparTributos([])` devolve os dois grupos **vazios**, sem estourar ·
`liquidoPrevisto` em centavos inteiros com 3 retenções · 🔴 `liquidoPrevisto`
**ignora os TRÊS que não são `'devido'`** — `dispensado_minimo`,
`dispensado_regime` e `informativo` —, com âncora positiva: uma lista em que só
`'devido'` soma R$ 615,00 e os outros três somam R$ 900,00 devolve
`10.000,00 − 615,00` · 🔴 **`liquidoPrevisto` NÃO desconta `retido_a_maior`**:
uma linha de IRRF com `valor = 150,00` e `retido_a_maior = 75,00` tira
**150,00** do bruto — âncora positiva no líquido, e a metade oposta no mesmo
`it`: `retidoAMaior` daquela linha devolve **7500** (centavos), para provar que o
número existe e só não entra na conta · 🔴 `rotuloRecolhimento` **cobre os quatro valores do
`check`** (§8.5), afirmando o rótulo de cada um — nenhum `undefined`, e
`'dispensado_regime'` **não** cai no rótulo de `'dispensado_minimo'` ·
`formatarAliquota` com a
**string** que o PostgREST manda
(`'0.046500'`) · `vigenciaEmVigor` com data de virada de mês **sem** `new
Date(iso)` · `rotuloTributo` cobre os 10 valores do enum (⚠️ **com âncora
positiva**: o teste afirma o rótulo de cada um, não só que nenhum é `undefined`).

🔴 **Todo `expect` negativo desta suíte tem âncora positiva ao lado.** "Não há
título de retenção" vem sempre acompanhado de "e há **N** títulos principais, com
os valores X e Y" — cinco verdes falsos numa noite ensinaram isso.

### 9.4 UM smoke de browser — `app/tests/visual-empresa/fiscal.spec.ts`

Rede mockada, um teste só: a ficha de uma fatura mostra **o bruto, as duas
seções separadas e o líquido**, e o rodapé do quadro traz o texto de IRPJ/CSLL.
Âncora positiva em todas as asserções. **Sem simular ponteiro** — o fino o dono
valida à mão pelo roteiro (§15).

### 9.5 O que **não** ganha teste, e por quê

- **A tabela dos anexos do Simples.** É dado semeado; testá-la é testar o
  `insert`. O que ganha teste é a **fórmula** (caso 23) e a **existência** do seed
  (asserção 15).
- **Cada alíquota da tabela de decisão §7.1.** Os casos 4, 5, 7, 8 e 35 cobrem as
  combinações que mudam de ramo; as demais linhas são a mesma perna com
  outro número.
- **A UI da parametrização.** É formulário; o portão dela é o `tsc -b`, o
  `jsx-a11y` e o roteiro do dono.
- 🔴 **O documento do cliente VISÍVEL OU NÃO na tela**, para quem tem
  `gerir_clientes` e **não** tem escopo `tudo`. O caso 36-b prova que a **policy**
  filtra; ele **não** prova que nenhum caminho da interface exibe o valor — um
  `select` embutido numa lista, uma "confirmação do que foi salvo". ⚠️ **É lacuna
  DECLARADA, não esquecimento**, e quem a cobre é o **passo 8 do roteiro (§15)**,
  que é **condição de parada da fase**.

### 9.6 Portão de fecho — não se corta

Rodando de dentro de `app/`, **projeto por projeto**, nunca `npm test` inteiro
(contenção pelo mesmo dev server dá falso positivo):

1. `npm run lint` — zero avisos `jsx-a11y`;
2. `npm run build` — `check:csp && tsc -b && vite build`;
3. `npx playwright test --project=unit`;
4. `npx playwright test --project=visual-empresa`.

⚠️ **`| tail` mascara o exit code.** Leia a linha `N failed`; não confie no
status. ⚠️ **Dezenas de falhas de uma vez, ou uma falha que dependa de tempo
fixo: re-rode isolada antes de investigar.**

---

## 10. Aplicação em produção — a janela, e a foto de antes e depois

### 10.1 🔴 A ordem, e ela não tem atalho

```
 1. a 0059 e a 0060 JA aplicadas e verificadas   (noite de 07/09, fase anterior)
 2. PRE-VOO de leitura  (10.2)                   -- so SELECT, em horario comercial
 3. o dono resolve os bloqueios do pre-voo       -- pode levar dias
 4. JANELA, fora do expediente:
    4a. foto de ANTES   (10.3)
    4b. 0061, transacao propria
    4c. 0062, transacao propria
    4d. foto de DEPOIS  (10.3), comparada linha a linha
 5. DEPLOY do front                              -- so DEPOIS de 4 terminar
```

🔴 **Migration primeiro, deploy depois** — §8.6: a consulta de tributos tem embed
novo, e `PGRST200` não é tratado.
🔴 **Mas o inverso também morde**, e é novo nesta fase: entre 4c e 5 o front
antigo continua chamando `emitir_fatura`, que **já cria títulos de retenção**. O
front antigo **não os mostra** — o operador vê a fatura de sempre e uma despesa
pendente que ele não pediu. **A janela entre 4c e 5 tem de ser minutos, não
horas**, e o roteiro do dono avisa que ninguém deve faturar nela.

⚠️ **Aplicar pelo pooler: NUNCA o arquivo inteiro numa query só.** Instrução por
instrução, conferindo o `rowCount` de cada uma, **e listando as instruções antes
(ensaio a seco)** — o separador já descartou em silêncio todo comando precedido
de comentário (14 reportadas, 24 reais). **Esta migration é quase toda
comentada.**
⚠️ **Acentos vão por escape Unicode** (`U&'\00E7'`), nunca o caractere.
⚠️ **Pooler `aws-1-sa-east-1.pooler.supabase.com:5432`**, usuário
`postgres.<ref>`; o `db.<ref>` não resolve mais. Token: `tail -1` do arquivo de
credenciais.

### 10.2 🔴 O pré-voo — só leitura, e ele roda ANTES da janela

```sql
-- Quem vai ficar impedido de faturar no minuto seguinte a aplicacao.
select e.id, e.nome, e.cnpj,
       count(distinct c.id)  as contratos_vivos,
       -- 🔴 A MARCA, e nao o documento: `tem_documento` e mantida pelo gatilho
       -- da 0055 e diz SE existe sem dizer QUAL. O pre-voo roda no papel
       -- privilegiado e poderia ler `cliente_documentos`, mas nao ha motivo
       -- para trazer CPF de ninguem a um relatorio de janela de aplicacao.
       count(distinct cl.id) filter (where not cl.tem_documento) as clientes_sem_documento
  from public.espacos e
  left join public.contratos c  on c.espaco_id = e.id and c.status = 'vigente'
  left join public.clientes  cl on cl.espaco_id = e.id
 where not e.pessoal
 group by e.id, e.nome, e.cnpj
 order by contratos_vivos desc;
```

**Condição de parada:** se a lista tiver **qualquer** espaço com contrato vivo, o
dono precisa ter os parâmetros fiscais **em mãos** (regime, alíquota de ISS,
município, item da LC 116, e para o Simples a RBT12 e a folha) **antes** de
abrir a janela. **Sem isso, aplicar a `0062` derruba o faturamento até que um
contador responda.** §3.5.

### 10.3 A foto de ANTES e de DEPOIS

| Consulta | Antes | Depois |
|---|---|---|
| `select count(*) from unnest(enum_range(null::public.permissao_cargo))` | **13** | **15** |
| `select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='emitir_fatura'` | **1** | **1** — 🔴 se virar 2, **pare**: sobrecarga silenciosa |
| `select pg_get_functiondef(...) like '%-- 0062 %'` para as 4 RPCs | **false** | **true** nas quatro |
| `select count(*) from information_schema.routine_privileges where routine_name='emitir_fatura' and grantee='authenticated'` | **1** | **1** — 🔴 se virar 0, o replace perdeu o grant |
| idem com `grantee in ('PUBLIC','anon')` | **0** | **0** |
| `select count(*) from pg_policies where tablename='faturas'` | **1** | **1** |
| `select count(*) from public.cargos where nivel=1 and protegido and permissoes @> array['parametrizar_fiscal']::public.permissao_cargo[]` | **0** | = ao total de Admins |
| idem com `array['gerir_clientes']` | **0** | = ao total de Admins |
| `select count(*) from pg_policies where tablename='clientes'` | **4** | **4** — 🔴 se mudar, a `0052` foi tocada além do declarado |
| `select count(*) from public.transacoes where origem_metadata->>'fonte'='retencao_fatura'` | **0** | **0** (nenhuma fatura foi emitida na janela) |

🔴 **Commit bem-sucedido não prova que algo mudou.** A foto de depois é
obrigatória, e **comparada linha a linha** com a de antes.

---

## 11. Riscos, em ordem de dano

**R1 — 🔴 Alguém reaplica a `0060` depois da `0062`.** As quatro RPCs voltam para
a versão sem tributo, **a migration aplica verde**, e o Volt volta a criar
títulos pelo bruto sem retenção nenhuma. As faturas emitidas nesse intervalo
prometem dinheiro que não entra, e ninguém percebe até o cliente pagar menos.
**Mitigação:** o marcador `-- 0062` no corpo e a **asserção 6**; a foto de depois
(§10.3) confere; e o `README` das migrations ganha a nota "a `0060` não pode ser
reaplicada isolada depois da `0062`".

**R2 — 🔴 O bloqueio de emissão pega o dono no pior dia.** §3.5 é deliberado, mas
o dano é real: empresa sem parâmetro **não fatura**. **Mitigação:** o pré-voo
nominal (§10.2), a mensagem que ensina o caminho, e a condição de parada do §15
que só libera a janela com os parâmetros em mãos.

**R3 — 🔴 A alíquota errada calcula em silêncio.** Um `3` digitado onde se
esperava `0.03` cobra 300%. **Mitigação:** o `check` de faixa em **todas** as
alíquotas (`iss <= 0.05`, `pis <= 0.10`, …), a mensagem da guarda 10 que diz
`informe 0,03 para 3% — o número 3 seria 300%`, e as **duas** prévias que
mostram o número **antes**: a `previa_fiscal` (§4.9.1), antes de a vigência
existir, e a `previa_de_fatura`, antes de emitir.
⚠️ **O `check` só pega o absurdo, nunca o plausível:** 3% num município que
cobra 5% passa por todas as faixas. Quem pega isso é o passo 9 do roteiro (§15)
— a pergunta ao contador —, e nada além dele.

**R4 — ⚠️ Dupla contagem do tributo na DRE.** O título de retenção é despesa; se
o dono também lançar o DAS/DARF cheio, o mesmo tributo aparece duas vezes.
**Mitigação:** `origem_metadata.fonte='retencao_fatura'` marca a linha, o `11.5`
vai compensá-la, e a UI da DRE ganha a nota. **Enquanto o `11.5` não existir,
isso é real** — está na dívida 219 e no roteiro (§15, passo 9).

**R5 — ⚠️ A dispensa da CBS/IBS de 2026 é condicionada, e o Volt não cumpre a
condição.** Quem confiar no destaque do Volt como prova de conformidade está
errado. **Mitigação:** o aviso permanente (§8.4), e `11.6` está declarado FORA.

**R6 — ⚠️ A janela entre a migration e o deploy.** §10.1.

**R7 — ⚠️ Divergência PGlite 18.3 × produção 17.6.** `restrict` levanta `23001`
lá e `23503` cá; o teste 19 aceita os dois. **O risco é o próximo código de erro
que ninguém previu** — a regra vale para toda asserção de código de erro desta
suíte.

**R8 — ⚠️ O `check` de coerência por regime recusa uma linha legítima.** Uma
empresa de Lucro Presumido **sem** PIS/COFINS (imune, isenta) não consegue
parametrizar. **Isso é fail-closed deliberado**: informe `0` explicitamente, e a
`explicacao` grava `alíquota zero informada nos parâmetros`. A tela oferece o
zero como opção visível, não como campo em branco.

---

## 12. Dívidas que esta fase registra — **210 a 230** (a **225 não existe**)

🔴 **E uma dívida que esta fase NÃO abre, e vale dizer o nome dela: a 78.** Um
rascunho anterior desta spec punha `documento` e `tipo_pessoa` em `clientes` e
registrava a **dívida 225** — que era, palavra por palavra, **a reabertura da 78,
fechada pela `0055`**. A decisão de ler `cliente_documentos` (§4.5) **apagou a
225 antes de ela existir**: nenhum dado pessoal muda de tabela, a leitura pela
tela continua exatamente onde estava, e a 78 **continua fechada**. **A asserção
23 (§9.1) e a perna (b) do caso 36 (§9.2) são o que impede alguém de reabri-la
sem perceber.**

| # | Dívida |
|---|---|
| **210** | `fatura_tributos` sem `atualizado_em` — o gatilho `set_atualizado_em` é por lista fixa (`schema.sql:449`) e não inclui tabela nova. Coluna sem gatilho é coluna que mente. Mesma escolha da `0051` à `0060` |
| **211** | O item da LC 116 é texto livre com `check` de formato; não há validação contra a lista real |
| **212** | O município é código IBGE digitado; não há tabela de municípios nem validação |
| **213** | 🔴 Cargos de nível 2+ **não** recebem `parametrizar_fiscal` **nem `gerir_clientes`** — o dono marca os dois checkboxes. Mesma família da dívida 208, e agora **bloqueante**: sem `gerir_clientes` o operador não preenche o CNPJ do tomador, e sem o CNPJ ninguém fatura |
| **214** | 🔴 O **registro da NFS-e emitida por fora** (número, data, link) não existe — `11.4`, §1.2. **Primeira candidata da próxima fase Fiscal** |
| **215** | O Anexo IV é semeado mas nenhum ramo o consome |
| **216** | Categoria "Tributos retidos na fonte" arquivada é reaproveitada mas **não** desarquivada |
| **217** | 🔴 O `fato_gerador` da CSRF é o **vencimento previsto**, não a data efetiva da baixa — corrigir é `11.5` |
| **218** | 🔴 Efetivar o título principal **não** efetiva o de retenção; são duas baixas manuais |
| **219** | 🔴 Não há compensação do tributo retido contra o tributo devido — é apuração (`11.5`) |
| **220** | O Volt trata só o lado **prestador**. A empresa que **toma** serviço e precisa **reter** não é atendida (`15.6` + `11.3` pelo outro lado) |
| **221** | `previa_fiscal` (§4.9.1) é RPC separada de `previa_de_fatura` para a tela de parâmetros simular **sem fatura e sem vigência gravada**; as duas chamam a mesma função de cálculo, mas são duas superfícies a manter |
| **222** | Não há **relatório** de retenções do período (o que o `11.6` usaria para a EFD-Reinf) |
| **223** | 🔴 A empresa do Simples que optar pelo **regime regular** de IBS/CBS (janela até 30/09/2026, Resolução CGSN 186/2026) apura os dois **por fora do DAS** a partir do 1º semestre de 2027 — e o ramo do Simples desta fase **não produz** linha de CBS nem de IBS (§6.2). Quando o dono decidir a opção (§14, item 2), isto vira fase |
| **224** | As policies de escrita de `oportunidades` continuam **só para o dono** (`0052`), enquanto o `insert` e o `update` de `clientes` passaram a aceitar `gerir_clientes` (§4.5). O funil ficou mais fechado que o cadastro, e não há motivo de domínio para isso — só não é problema **desta** fase. ⚠️ **O `delete` de `clientes` NÃO entra nesta dívida**: ele continua do dono **por decisão** (§13, item 10), não por omissão |
| **225** | 🔴 **NÃO EXISTE — e o número fica reservado de propósito.** Ela era *"`clientes.documento` entra sem mascaramento e o CPF fica legível por todo membro do espaço"*, e caiu quando a fase passou a ler `cliente_documentos` em vez de copiar o documento (§4.5). **O número não é reaproveitado**: uma dívida 225 nova, com outro assunto, faria qualquer leitura futura desta spec acreditar que o vazamento foi aceito |
| **226** | ⚠️ **`previa_de_fatura` usa `current_date` como data de emissão** (§4.10.2), porque a assinatura não pode mudar (F6). Uma prévia aberta antes da meia-noite e emitida depois leria vigências diferentes — só morde na **virada de vigência**, e quem grava (a emissão) está sempre certo. Conserto real é a prévia devolver a data que usou e a tela recusar emitir se o dia virou |
| **227** | ⚠️ **Operador com `gerir_clientes` não APAGA cliente nem documento** — `clientes_delete` e `cliente_documentos_delete` continuam só do dono (§4.5), porque o rótulo do verbo é *"Cadastrar e editar clientes"*. Cliente duplicado por engano se edita ou espera o dono; documento digitado errado se **corrige por `update`**, que o verbo abre. Conserto de mercado é **inativar** em vez de apagar, e isso é do cadastro definitivo (`5.5`) |
| **228** | 🔴 **A retenção recolhida a maior é REGISTRADA, não compensada nem restituída.** `fatura_tributos.retido_a_maior` (§4.10.2.2) diz **quanto** sobrou de crédito em cada apuração, e o Volt para aí: não abate o excedente do tributo devido (isso é `11.5`, **dívida 219**) e não emite PER/DCOMP — quem faz isso é o contador, por fora. ⚠️ **E o caminho inverso não existe:** se um dia a reapuração ficasse **maior** que o retido, seria retenção **a menor** e exigiria título complementar; esta fase usa `greatest(retido − reapurado, 0)` e **não gera** esse título, porque a nota de crédito só reduz a base |
| **229** | ✅ **FECHADA em 08/09, e não por mitigação: pela RPC.** `gerir_clientes` ESCREVE em `cliente_documentos` sem LER (§4.5), e o índice único por espaço é um oráculo estreito: um `insert` que colida devolve **`23505`**, revelando que *algum* cliente daquela empresa já tem aquele documento — sem revelar qual, e sobre um número que quem escreve acabou de digitar. 🔴 **A T3 mediu que o caminho direto nem funcionava para substituir, e a decisão foi trazer a RPC `security definer` de gravação para ESTA fase** (§4.5): ela escolhe a mensagem de colisão pelo alcance de leitura de quem chamou, então o `23505` cru **não chega ao operador cego nem pela aba de rede**. O colapso de §8.7 fica como segunda rede. **Nada sobra para o `5.5`** |
| **230** | ✅ **FECHADA em 08/09 no que era resolvível, e o resto virou a 231.** Corrigir o documento de um cliente é escrita CEGA para quem tem `gerir_clientes` e não tem escopo `tudo`: ele não vê o valor atual antes de sobrescrever. 🔴 **§8.7 deu o alerta de substituição** (*"o valor antigo é apagado, você não vai vê-lo, e não há como desfazer"*), o gatilho de DV recusa lixo, e o campo vazio deixa claro que ele não está editando nada. **O que continua faltando é a confirmação *"você está trocando X por Y"** — e X é exatamente o que essa pessoa não pode ver, então **nenhuma tela e nenhuma RPC resolvem isto sem furar a assimetria**. 🔴 **Fica declarado como limite do desenho, não como pendência:** quem não pode ler o valor não pode conferi-lo antes de trocar, e é por isso que o alerta de substituição fala do **dano** e não do valor. **O que sobra de acionável é a autoria — dívida 231** |
| 🔴 **231** | ⚠️ **NOVA, e nasce da decisão da RPC.** Dois operadores gravando o documento do mesmo cliente em sequência é **última-escrita-vence sem trilha**: o segundo sobrescreve o primeiro, `tem_documento` continua `true`, o aviso de existência não muda de texto, e **não há registro de quem gravou o quê**. A RPC desta fase tinha onde escrever isso, mas registrar autoria exige **coluna nova em `cliente_documentos`**, que é tabela da `0055` e de fase anterior — **fora do escopo desta**. É do cadastro definitivo (`5.5`) |

---

## 13. Assumido, revisar

🔴 **Releia cada justificativa antes de fechar:** em Faturamento, **seis das dez**
citavam custo de construir, e as seis mudaram. **Nenhuma das ONZE abaixo fala de
esforço, migration ou linha de código.**

| # | Assumido | A base de mercado |
|---|---|---|
| **1** | 🔴 **O título nasce BRUTO, com um título de retenção separado ao lado** — contra o pedido literal do dono | Os ERPs mantêm o valor bruto do título e geram o **título de retenção separadamente** ([Maxiprod](https://maxiprod.com.br/ajuda/financeiro/retencoes-a-receber-e-a-pagar/), [Senior](https://documentacao.senior.com.br/seniorxplatform/manual-do-usuario/erp/financas/contas-receber/contas-receber.htm)). A nota fiscal é do bruto e é ela que reconcilia; e a retenção é **antecipação de tributo próprio**, crédito compensável — nascendo líquido, ele some do registro e a empresa paga duas vezes. **O efeito que o dono quer (o Painel não promete o que não entra) é entregue pela soma das duas linhas.** ⚠️ **O custo:** o fluxo de caixa passa a ter **duas linhas por retenção por vencimento**, e a baixa vira dois atos (dívida 218) |
| **2** | 🔴 **Fail-closed BLOQUEANTE** sem parâmetro fiscal: não emite | Emitir sem apurar cria um recebível que promete dinheiro que não vai entrar — é o defeito que F4 existe para acabar. Nenhum ERP emite documento de cobrança sem perfil tributário. ⚠️ **O custo:** todo espaço com contrato vivo fica travado até um formulário ser preenchido |
| **3** | **IRRF nasce na emissão, CSRF só no pagamento** | Fatos geradores diferentes: IRRF é *pagamento ou crédito, o que ocorrer primeiro* (RIR/2018; [Jettax](https://www.jettax.com.br/blog/fato-gerador-das-retencoes-federais/)); CSRF é o pagamento (Lei 10.833/2003, art. 30) |
| **4** | ⚠️ **A dispensa dos R$ 10,00 no IRRF é `'acumula'` por padrão, não `'dispensa'`** | Lei 10.833/2003, art. 31, §3º é **explícita** para as contribuições; para o IRRF, a Lei 9.430/1996, art. 68, §1º **veda DARF abaixo de R$ 10,00**, o que produz acumulação e não dispensa. **As duas leituras convivem no mercado** ([CRC-PI](https://crcpi.org.br/wp-content/uploads/2023/08/APURACAO-DE-IMPOSTOS-RETIDOS-NA-FONTE.pdf), [Contábil Carlos](https://www.contabilcarlos.com.br/boletim/retencao-465-csslpiscofins-e-finsocial-e-retencao-15-irf-sobre-servicos-62)). **Vira parâmetro, e o contador do dono decide** |
| **5** | ⚠️ **`retencao_federal='sempre'` aplica as alíquotas do parâmetro, não a tabela da IN RFB 1.234/2012** | Pagamentos de **órgãos públicos federais** têm tabela própria (4,80%, 9,45%, …) por natureza de serviço. Enquanto o Volt não a implementar, quem presta para órgão público precisa conferir a retenção à mão |
| **6** | **MEI não é um regime atendido** | O MEI recolhe DAS de valor fixo, sem alíquota sobre receita, e não sofre estas retenções. Um quarto valor de enum que devolvesse zero em tudo seria lido como "sem tributo", que é resposta perigosa |
| **7** | **Anexo IV semeado e não consumido** | O Anexo IV (construção civil, vigilância, limpeza) **não inclui a CPP** na alíquota, e a empresa recolhe INSS patronal à parte — a conta de encargo é outra e depende de `14.3` (custo-hora e encargos), que não existe |
| **8** | **CBS e IBS gravados com `recolhimento='informativo'` em 2026 — e SÓ fora do Simples** | LC 214/2025, art. 348: dispensa condicionada ao cumprimento das obrigações acessórias ([Planning](https://planning.com.br/dispensa-recolhimento-ibs-cbs-2026/), [EY](https://www.ey.com/pt_br/insights/tax/ibs-e-cbs-a-importancia-do-compliance)). Somá-los ao devido inventaria dívida; omiti-los esconderia o que vira dinheiro em 2027. 🔴 **O mesmo art. 348 EXCLUI o optante do Simples do ano-teste**, e o destaque na nota só é exigido dele em 04/01/2027 (NT 2025.002) — por isso o ramo do Simples não produz nenhuma das duas linhas ([e-Auditoria](https://www.e-auditoria.com.br/blog/das-no-simples-nacional-2026-o-que-muda-com-ibs-e-cbs/), [Contmatic](https://simplifique.contmatic.com.br/blogs/ibs-cbs-nfe-campos-obrigatorios-agosto-2026)) |
| **9** | **Um verbo só (`parametrizar_fiscal`), e não dois** | Não há dois atos humanos a segregar: o cálculo não é ato, é consequência da emissão (que já tem `faturar`). O sensível na leitura — RBT12 e folha — é protegido pela policy, que usa o mesmo verbo |
| **10** | 🔴 **`gerir_clientes` abre `insert` e `update` de `clientes` E de `cliente_documentos`, e NÃO abre `delete` em nenhuma das duas** — apagar continua ato do dono (§4.5) | O rótulo do verbo na tela de cargos é *"Cadastrar e editar clientes"*, e o que o administrador do espaço concede tem de ser o que ele lê. A necessidade que criou o verbo é **uma**: o CNPJ do tomador é pré-requisito de faturar e não pode depender do sócio — nada nela é sobre apagar. Excluir uma contraparte remove histórico de faturas, contratos e funil; o mercado trata isso como ato de administrador, quando não o substitui por **inativação**. ⚠️ **O custo:** cliente duplicado por engano se edita, ou espera o dono — dívida 227 |
| **11** | 🔴 **O verbo alcança a ESCRITA de `cliente_documentos` e NÃO a leitura** (§4.5) | Quem cadastra o tomador **tem o CNPJ na mão** — está na nota que o cliente mandou. Quem não cadastra não precisa dele para nada, e o `select` restrito a escopo `tudo` é o que mantém a dívida 78 fechada. **A alternativa seria abrir a leitura junto**, e ela expõe o CPF de todo cliente PF a quem só precisava digitar um CNPJ. ⚠️ **O custo:** escrita cega e um `23505` que funciona como oráculo estreito — dívidas 229 e 230 |

---

## 14. O que o dono **não** decidiu

1. 🔴 **O regime tributário da própria empresa dele**, e a alíquota de ISS do
   município. **Sem isso a fase não pode ser demonstrada** — o primeiro passo do
   roteiro (§15) é esse.
2. 🔴 **A janela de opção do Simples pelo regime regular de IBS/CBS fecha em
   30/09/2026** (Resolução CGSN 186/2026, para o 1º semestre de 2027). **Se a
   empresa for do Simples, isso é uma decisão com prazo de 23 dias** e não é do
   Volt — é do contador dele. Registrada aqui porque a pesquisa desta fase a
   encontrou.
3. **`irrf_regra_minimo`: `'dispensa'` ou `'acumula'`?** §13, item 4 — pergunta
   para o contador.
4. **A alíquota de IRRF do serviço que a empresa presta:** 1,5% (profissional,
   RIR/2018 art. 714) ou 1% (limpeza, conservação, segurança, vigilância, locação
   de mão de obra, art. 716)?
5. **Quais cargos além do Admin recebem `parametrizar_fiscal` e
   `gerir_clientes`** (dívida 213). 🔴 **O segundo é urgente:** sem ele o
   operador não preenche o CNPJ do tomador, e sem o CNPJ a emissão recusa.
6. **Se a próxima fase Fiscal é o registro da NFS-e (`11.4`, dívida 214) ou a
   apuração (`11.5`)** — ou se a fila volta para Suporte, como o roadmap prevê.
7. **Se a retenção deve aparecer na DRE gerencial como despesa** (é o que este
   desenho faz, §3.2) **ou como redução de receita.** A escolha muda o número da
   receita bruta do mês na tela dele.

---

## 15. Roteiro manual do dono — 10 passos, com condições de parada

> Cada passo tem uma **condição de parada**. Ela não é sugestão: se ela ocorrer,
> **pare, não continue para o passo seguinte, e registre o que viu.**

**Passo 1 — antes da janela: os parâmetros em mãos.**
Tenha por escrito: regime tributário, alíquota de ISS do município, código IBGE
do município, item da LC 116 do serviço, alíquotas de PIS e COFINS (ou, no
Simples, RBT12 e folha dos últimos 12 meses).
🔴 **PARE se faltar qualquer um.** Aplicar a `0062` sem eles trava o faturamento
até que o contador responda (§3.5).

**Passo 2 — o pré-voo.** Rode a consulta do §10.2 em horário comercial.
🔴 **PARE se aparecer espaço com contrato vivo cujos parâmetros você não tem.**

**Passo 3 — a foto de antes.** Rode as dez consultas do §10.3 e **guarde a
saída**.
🔴 **PARE se `emitir_fatura` já tiver 2 assinaturas** — há sobrecarga viva e a
`0062` republicaria só uma.

**Passo 4 — aplicar, fora do expediente.** `0061` numa transação, `0062` noutra,
**instrução por instrução**, conferindo `rowCount`, com o ensaio a seco antes.
🔴 **PARE se o ensaio a seco listar menos instruções que o arquivo tem.** O
separador engole comando precedido de comentário, e esta migration é quase toda
comentada.

**Passo 5 — a foto de depois, comparada.** As mesmas dez consultas.
🔴 **PARE se o `execute` de qualquer uma das quatro RPCs para `authenticated`
tiver virado 0**, ou se `PUBLIC`/`anon` aparecer com `execute`. Rode
`grant`/`revoke` corretivo antes de qualquer outra coisa.

**Passo 6 — deploy do front, imediatamente depois.**
🔴 **PARE de faturar entre o passo 4 e este.** Nessa janela a fatura já nasce com
retenção e a tela antiga não a mostra.

**Passo 7 — os checkboxes dos dois verbos novos** (dívida 213).
Abra `/empresa/cargos` e decida, cargo a cargo, quem recebe **"Definir os
parâmetros fiscais da empresa"** (`parametrizar_fiscal`) e **"Cadastrar e editar
clientes"** (`gerir_clientes`). O Admin já recebeu os dois pela migration; do
nível 2 para baixo, ninguém recebeu nada.
🔴 **PARE e volte a este passo se alguém disser que "salvou o CNPJ do cliente e
não mudou nada".** É o sintoma exato de RLS filtrando um `update` sem verbo:
**zero linhas afetadas e sucesso**, sem erro na tela.

🔴 **E a segunda pergunta deste passo, que é sobre APAGAR e não sobre salvar.**
Com um usuário **não-dono que recebeu `gerir_clientes`**, abra o cadastro de um
cliente que **tenha** documento e olhe os botões:
1. **"Salvar documento" DEVE aparecer** — é o que o verbo veio dar.
2. 🔴 **"Remover documento" NÃO PODE aparecer.** `cliente_documentos_delete`
   continua sendo do dono (§4.5), e `delete` sob RLS **filtra em silêncio**: o
   botão devolveria **zero linhas e sucesso**, a tela diria *"Documento removido"*
   e o CPF continuaria no banco.
3. O mesmo vale para **excluir o cliente**: o botão é do dono.
🔴 **PARE e volte ao código se "Remover documento" aparecer para esse usuário** —
é um botão que **finge apagar dado pessoal**, e o dano não é a permissão: é a
pessoa acreditar que apagou. ⚠️ **A âncora positiva: com o DONO, os dois botões
aparecem e o Remover apaga de verdade** (recarregue e confirme).

**🔴 Passo 8 — a prova de que o documento NÃO vazou.** É o passo que guarda a
dívida 78, e ele é do lado da leitura, não da escrita.
Entre com um usuário de **escopo `setor`** que tenha recebido **`gerir_clientes`**
no passo anterior. Abra a carteira de clientes e um cliente **pessoa física**.
1. Ele **deve** conseguir digitar e salvar o CPF/CNPJ do cliente.
2. Ele **deve** ver a marca de que existe documento, e a tela **deve** dizer que
   ele não tem acesso ao valor.
3. 🔴 **Ele NÃO PODE ver o CPF em lugar nenhum** — nem na ficha, nem na lista,
   nem depois de salvar, nem numa "confirmação" do que acabou de gravar.
🔴 **PARE A FASE se o CPF aparecer para esse usuário.** É a mesma condição de
parada do roteiro manual de Vendas, e ela significa a mesma coisa: **vazamento de
dado pessoal entre pessoas da mesma empresa**. Não é ajuste de tela — é a dívida
78 reaberta, e a fase volta ao desenho (§4.5).
⚠️ **A âncora positiva do passo:** entre com o **dono** e confirme que **ele** vê
o CPF. Sem essa metade, uma tela quebrada que não mostra nada a ninguém passaria
por segura.

**Passo 9 — o primeiro faturamento de verdade, com o cliente certo.**
Abra `/empresa/perfil › Fiscal`. **Antes de criar a vigência, use o bloco
"Simular"** com um valor redondo e confira se o ISS e as retenções batem com o
que o contador disse — a vigência **não se edita depois** (§3.4). Só então
crie-a. Abra uma fatura pela prévia e **confira o quadro do §8.2 ANTES de
emitir**. Emita. Vá a **Lançamentos** e confirme: **um** título de receita com o
**valor bruto**, e **um** título de despesa por retenção, pendente, na mesma
data.
🔴 **PARE se o título de receita tiver nascido com o líquido.** É o defeito que a
fase inteira existe para não cometer.
⚠️ **Confira também que a despesa de retenção NÃO caiu no seu setor pessoal.**
⚠️ **Se a fatura tiver itens de dois setores no mesmo vencimento**, confira que
há **um** título de retenção por tributo **por setor**, cada um no setor certo
(§7.4), **e que a soma dos dois bate com a retenção sobre o valor cheio daquele
vencimento** — não com a retenção de cada metade (§7.2). 🔴 **PARE se cada setor
tiver sido testado sozinho contra os R$ 10,00 e a fatura tiver saído sem
retenção nenhuma:** é o defeito que o caso de teste 31 existe para pegar, e no
mundo ele aparece só quando o cliente paga a menos.

**Passo 10 — o mês seguinte, e a pergunta do contador.** Leve ao contador a lista
de retenções da competência e pergunte: *"o que o Volt calculou bate com o que os
clientes retiveram, e com o que você compensou?"*
🔴 **PARE e registre se a resposta for "não".** É a única prova real de que a
conta desta fase está certa — nenhum teste de PGlite substitui essa pergunta.
⚠️ Pergunte também se ele lançou o DAS/DARF cheio: se sim, o tributo está
contado duas vezes na DRE (risco R4, dívida 219).

---

## 16. Fecho

**O que esta fase entrega:** uma empresa parametrizada por vigência, um cálculo
de tributos que se ramifica pelo regime, retenções calculadas com o fato gerador
de cada uma, e um recebível que **continua sendo do valor da nota fiscal** com o
líquido aparecendo pela soma — nunca pela substituição.

**O que ela não entrega, e está escrito:** NFS-e (`11.4`), apuração de período
(`11.5`) e obrigações acessórias (`11.6`).

🔴 **O maior risco não é técnico.** É o dia em que a `0060` for reaplicada por
engano e as quatro RPCs voltarem em silêncio para a versão sem tributo. A
asserção 6 e o marcador `-- 0062` existem só para isso.

⚠️ **E a data de validade é curta.** Este desenho está certo para setembro de
2026. Em 01/01/2027 PIS e COFINS são extintos, a CBS deixa de ser informativa e
a alíquota muda — **e nada disso exige código novo, porque tudo é vigência.** Era
esse o ponto.
