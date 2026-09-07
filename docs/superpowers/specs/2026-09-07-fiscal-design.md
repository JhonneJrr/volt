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

**(a) `clientes` não tem documento.** `0052:69-78` — a tabela tem `nome`,
`email`, `telefone`, `observacoes`, e o próprio comentário diz *"Cadastro
PROVISORIO: sem documento, sem endereco"*. 🔴 **A retenção federal só existe
quando o tomador é pessoa jurídica** (Lei 10.833/2003, art. 30: *"pagamentos
efetuados por pessoas jurídicas a outras pessoas jurídicas"*). Sem saber se o
tomador é PJ, o `11.3` não tem como decidir nada. Entram **cinco colunas** em
`clientes` (§4.5). **Tamanho:** um `alter table` de colunas nuláveis sem default
(não reescreve a tabela), cinco campos novos na ficha do cliente e um teste.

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
tabela de referência** (`simples_faixas`), **dois enums**, **cinco colunas** em
`clientes`, **um verbo** novo com concessão retroativa, **quatro auxiliares**,
**duas RPCs novas**, **quatro RPCs republicadas**, **uma página nova** (sem aba
nova — §8.1), e um bloco de retenção que multiplica lançamentos por fatura.
**Isto é maior que Faturamento.** Está declarado.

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
| **2026** | 0,9% **informativa**, recolhimento dispensado (art. 348) | 0,1% **informativa**, idem | **integrais** | **integrais** |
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
3. 🔴 **CBS e IBS de 2026 são gravados com `recolhimento = 'informativo'`**, e a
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
[Tax Group — Alíquota-teste de IBS e CBS: guia completo](https://www.taxgroup.com.br/solutions/aliquota-teste-de-ibs-e-cbs-guia-completo-de-como-vai-funcionar/)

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
                                              └──────────┬──────────────┘
                                                         │
                                            CBS 0,9% + IBS 0,1% em 2026,
                                            SEMPRE com recolhimento
                                            'informativo' (LC 214/2025 art.348)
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
| **`transacoes` do título de RETENÇÃO** | **O RETIDO**, um lançamento `tipo='despesa'`, `efetivada=false`, **na mesma conta e na mesma data** do título principal, **um por tributo retido** | É a linha que faz o **fluxo de caixa somar líquido sozinho**: `+bruto −retido`. **É ela que entrega o efeito que o dono pediu.** |
| **`fatura_tributos`** | **A CONTA INTEIRA**: base, alíquota, valor, natureza, regra do fato gerador, regime, **e qual linha de parâmetro produziu o número** | É o registro fiscal que sobrevive à mudança de alíquota e alimenta o `11.5`. |

🔴 **O líquido não é coluna de lugar nenhum. Ele é a soma.** Guardar `valor_liquido`
materializado seria um terceiro número para discordar dos outros dois — a mesma
armadilha de `metas.status` que o `CLAUDE.md` registra (estado derivado sem
reconciliador). O líquido aparece **na tela**, calculado, com as três linhas
visíveis: `bruto − retenções = líquido previsto`.

**Por que o título de retenção é `despesa` e não um valor negativo:**
`transacoes.valor` tem `check (valor >= 0)` desde o `schema.sql`, e mexer nisso
reescreveria a semântica de dinheiro do produto inteiro. Mas a razão real é de
domínio: **a retenção é despesa tributária da empresa prestadora** — é o tributo
dela, pago por antecipação pelas mãos do cliente. Registrá-la como despesa é o
que a faz aparecer na DRE gerencial (`2.3`) no lugar certo, e não como um "menos
receita" que apagaria o faturamento bruto do período.

**Um título por tributo, e não um agregado.** É o mercado: cada retenção tem
**código de DARF próprio** (IRRF de serviços profissionais: **1708**; CSRF:
**5952**; ISS: guia do município), prazo próprio e comprovante próprio. Um
lançamento agregado seria impossível de conciliar com o comprovante de retenção
que o cliente envia. **Tamanho declarado:** uma fatura com 3 vencimentos que
sofra IRRF + CSRF gera **3 títulos principais + 6 de retenção = 9 lançamentos**,
onde a `0060` gerava 3.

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
*"unsafe use of new value of enum type"*). A `0062` **usa** `'parametrizar_fiscal'`
em `posso_no_setor(...)`, nas guardas e na concessão retroativa aos cargos nível
1. Logo o `alter type` fica sozinho na `0061`.

⚠️ **`0061` não pode ganhar mais nada** — nem um `comment on` que mencione o
verbo novo. Instrução literal de `0059:9-11`, com precedente em `0053`, `0056` e
`0042`.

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

  -- 3. O verbo da 0061 existe. Sem isto todo posso_no_setor(...,
  --    'parametrizar_fiscal') morre em 22P02 e a fase inteira cai.
  if not ('parametrizar_fiscal'::public.permissao_cargo
            = any (enum_range(null::public.permissao_cargo))) then
    raise exception '0062: a 0061 nao rodou -- parametrizar_fiscal nao esta no enum';
  end if;

  -- 4. `clientes` existe e ainda NAO tem as colunas desta fase (ancora de
  --    que a 0052 e a que esperamos).
  if to_regclass('public.clientes') is null then
    raise exception '0062: clientes nao existe -- a 0052 nao esta aplicada';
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

### 4.5 Bloco D — as cinco colunas em `clientes` (§1.3a)

```sql
alter table public.clientes add column if not exists documento     text;
alter table public.clientes add column if not exists tipo_pessoa   text;
alter table public.clientes add column if not exists municipio_ibge text;
alter table public.clientes add column if not exists retencao_federal text;
alter table public.clientes add column if not exists iss_retido       text;
```

E as constraints, **cada uma dentro de `do $$ ... if not exists (select 1 from
pg_constraint ...)`** — armadilha 7, `add constraint` não aceita `if not exists`
no PG 17:

| Constraint | Regra |
|---|---|
| `clientes_tipo_pessoa_conhecido` | `tipo_pessoa is null or tipo_pessoa in ('pf','pj')` |
| `clientes_documento_digitos` | `documento is null or documento ~ '^[0-9]{11}$' or documento ~ '^[0-9]{14}$'` |
| `clientes_documento_coerente` | `documento is null or tipo_pessoa is null or (tipo_pessoa='pf') = (length(documento)=11)` |
| `clientes_retencao_federal_conhecida` | `retencao_federal is null or retencao_federal in ('automatico','nunca','sempre')` |
| `clientes_iss_retido_conhecido` | `iss_retido is null or iss_retido in ('automatico','nunca','sempre')` |
| `clientes_ibge_formato` | `municipio_ibge is null or municipio_ibge ~ '^[0-9]{7}$'` |

⚠️ **Nuláveis e SEM default, os cinco.** `add column` de coluna nulável sem
default **não reescreve a tabela** — `clientes` está viva em produção desde
03/09. E o nulo em `retencao_federal` **é lido como `'automatico'`** pela função
de cálculo, via `coalesce(cl.retencao_federal, 'automatico')`: um default no
schema e um `coalesce` na leitura discordariam no dia em que um deles mudasse.

🔴 **`documento` NÃO ganha índice único.** Precedente literal de `0052:85-89`:
duas "Padaria Central" reais coexistem, e o mesmo CNPJ pode aparecer duas vezes
por erro de cadastro que o produto **avisa** e não bloqueia. Ganha índice
**simples**, porque a busca por CNPJ é o caminho da tela:
`create index if not exists idx_clientes_documento on public.clientes (espaco_id, documento) where documento is not null;`

**`clientes` NÃO é selada** — a tela edita, com a policy que já existe. É cadastro
do tomador, e o erro nele é visível no documento. **`parametros_fiscais` é
selada** — é a identidade fiscal do prestador, e o erro nela corrompe **todo**
cálculo em silêncio. Duas naturezas, dois regimes de escrita.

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
  -- fatura de tres vencimentos sofre tres retencoes).
  vencimento    date,

  base          numeric(14,2) not null check (base >= 0 and base <> 'NaN'::numeric),
  aliquota      numeric(7,6)  not null check (aliquota >= 0 and aliquota <> 'NaN'::numeric),
  valor         numeric(14,2) not null check (valor >= 0 and valor <> 'NaN'::numeric),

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

  --  O TITULO DE RETENCAO (3.2). SO existe em `natureza='retido'` E quando o
  -- recolhimento e 'devido' -- retencao dispensada NAO gera lancamento.
  --  FK SIMPLES, `on delete set null`: a composta para transacoes e
  -- IMPOSSIVEL (42830) e criar `unique` novo em `transacoes` esta proibido
  -- desde o aviso 2 da 0054. Molde literal de fatura_itens.transacao_id.
  transacao_id  uuid references public.transacoes (id) on delete set null,

  criado_em     timestamptz not null default now(),

  constraint fatura_tributos_retido_tem_vencimento
    check ( (natureza = 'retido') = (vencimento is not null) ),
  constraint fatura_tributos_titulo_so_no_retido
    check ( transacao_id is null or natureza = 'retido' ),
  --  🔴 DISPENSA NAO GERA TITULO. Sem este check, um dia alguem grava
  -- 'dispensado_minimo' com transacao e o caixa passa a descontar uma
  -- retencao que a lei dispensou -- e o numero fica plausivel.
  constraint fatura_tributos_dispensa_sem_titulo
    check ( recolhimento = 'devido' or transacao_id is null )
);
```

**Os dois índices únicos PARCIAIS** — a chave natural muda de forma com a
natureza, e um único índice com `coalesce` esconderia isso:

```sql
create unique index if not exists uq_fatura_tributos_incidente
  on public.fatura_tributos (espaco_id, fatura_id, geracao, tributo)
  where vencimento is null;
create unique index if not exists uq_fatura_tributos_retido
  on public.fatura_tributos (espaco_id, fatura_id, geracao, tributo, vencimento)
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

**Sem o `coalesce` a guarda não roda.** `posso_no_setor` é `language sql` e o
corpo é uma cadeia de `x in (select ...)`; com o subselect vazio o resultado é
**NULL**, e `if not NULL then raise` **não entra no ramo** — a guarda de alçada
some e qualquer um passa. É o FAIL-OPEN de permissão registrado no `CLAUDE.md` em
07/09. **Toda chamada desta fase leva `coalesce`, sem exceção**, e a asserção 12
(§9.1) lê o corpo das funções e aborta a migration se achar uma sem.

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
| 6 | 🔴 já existe linha com **essa mesma** `vigencia_inicio` | `23505` (deixa subir) | a UI traduz: `já existe uma vigência começando em <data> — edite aquela ou escolha outra data` |
| 7 | 🔴 `p_vigencia <= (a vigência da última fatura já emitida)` **e** existe fatura apurada por linha anterior | `22023` | `há faturas já apuradas a partir de <data>: uma vigência retroativa mudaria o imposto de faturas emitidas. Crie a vigência a partir de <data seguinte> ou cancele as faturas` |
| 8 | regime = Simples e falta `rbt12`/`folha12` | `22023` | `o Simples Nacional precisa da receita bruta dos últimos 12 meses e da folha dos últimos 12 meses para calcular a alíquota efetiva` |
| 9 | regime ≠ Simples e falta `pis_aliquota`/`cofins_aliquota` | `22023` | `informe as alíquotas de PIS e COFINS do regime escolhido` |
| 10 | `iss_aliquota` presente e fora de `[0, 0.05]` | `22023` | `a alíquota de ISS fica entre 0% e 5% (LC 116/2003) — informe 3 para 3%, não 0,03` |
| 11 | `cbs_ibs_efeito='informativo'` e `p_vigencia >= '2027-01-01'` | `22023` | `a partir de 2027 a CBS e o IBS deixam de ser informativos — confirme o efeito com o contador` |

🔴 **A guarda 7 é a que protege §3.4** e é a mais fácil de esquecer. Sem ela um
contador "corrige" a alíquota criando vigência retroativa e **toda fatura já
apurada passa a divergir do que o cliente reteve**, sem erro nenhum.

⚠️ **`p_valores` é `jsonb` e não 15 parâmetros.** Não é economia: **os campos
variam com o regime** e uma assinatura fixa obrigaria o cliente a mandar `null`
em oito posições, cuja **ordem** ninguém confere. Com `jsonb` a chave está
escrita. **E a extração é explícita, chave a chave, com `->>` e cast** — nada de
`jsonb_populate_record`, que aceitaria chave desconhecida em silêncio (um
`pis_aliquotaa` digitado errado viraria `null` sem reclamar). 🔴 A função
**recusa chave desconhecida** com `22023` e a mensagem
`o campo "<chave>" não existe nos parâmetros fiscais`.

**Retorno:** o `id` da linha criada.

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

- **quem** sofre retenção é decidido pelo **tomador** → mora em `clientes`
  (`tipo_pessoa`, `retencao_federal`), preenchido no cadastro;
- **quanto** é decidido pelo **prestador** → mora em `parametros_fiscais`;
- **quando** é decidido pela **data do fato gerador** → sai de `faturas` e de
  `fatura_itens`.

Passar qualquer um deles como parâmetro da RPC seria deixar a **tela** escolher a
alíquota, e uma tela desatualizada calcularia com a alíquota do ano passado.
**A conta é do servidor, inteira.**

⚠️ **O tipo de retorno também não muda** — as quatro continuam devolvendo o mesmo
tipo. `emitir_fatura` continua `jsonb`; ela ganha **duas chaves novas**
(`retencoes` e `titulos_de_retencao`), e chave nova em `jsonb` não é mudança de
assinatura. O `comment on` da `0060` que diz *"CINCO chaves"* é **reescrito para
SETE** na `0062` — e a asserção 14 (§9.1) lê o comentário e aborta se ele ainda
disser cinco, porque comentário que mente é pior que comentário ausente.

🔴 **Mas a `0062` faz o `revoke`/`grant` explícito das quatro assim mesmo**, no
Bloco K, com **a assinatura completa de sete tipos**. Motivo: se alguém *tiver*
mudado a assinatura entre a escrita desta spec e a implementação, o
`create or replace` vira **`create` de sobrecarga silenciosa** e a função antiga
fica **aberta ao `PUBLIC`** — foi o defeito que derrubou a `0055` em 04/09. O
pré-voo (§4.1, item 2) recusa antes; o `revoke` explícito é o cinto.

#### 4.10.2 O que muda em cada uma

| RPC | Mudança | 🔴 O que quebra se for esquecida |
|---|---|---|
| `emitir_fatura` | Passo 6.5 novo, **entre o passo 8 (títulos) e o passo 9 (D3)**: apura tributos, grava `fatura_tributos` geração 1 e cria os títulos de retenção. Guarda 13 nova (parâmetro em vigor) e guarda 14 nova (tomador indefinido) | sem ela a fase não existe |
| `previa_de_fatura` | Devolve **duas chaves novas** — `tributos` (a lista) e `liquido_previsto` — pela **mesma** função de cálculo | 🔴 **a prévia divergiria da emissão**, que é o defeito estrutural que N6 da `0060` existe para não cometer. **A conta mora numa função só, e as duas a chamam** |
| `cancelar_fatura` | Apaga os **títulos de retenção** da fatura junto com os títulos principais, e apaga as linhas de `fatura_tributos` (ou marca geração cancelada — ver abaixo) | 🔴 **fatura anulada deixaria despesas de retenção fantasmas no caixa, para sempre**, e o dono veria imposto a pagar de uma fatura que não existe |
| `emitir_credito_de_fatura` | **Reapura** sobre a base reduzida, grava **geração N+1** e ajusta os títulos de retenção | a nota de crédito reduz o bruto e deixa a retenção do bruto inteiro: o líquido fica **menor que o correto** e o cliente reclama do valor que não bate |

**Sobre o cancelamento:** os títulos de retenção são **apagados** (como a `0060`
já faz com os principais), e as linhas de `fatura_tributos` **ficam**, com a
fatura em `status='cancelada'`. **A apuração de uma fatura anulada é história
fiscal**, e o `11.5` vai precisar dela para explicar por que um valor destacado
não virou DARF. Só o **lançamento no caixa** some.

**Sobre a nota de crédito:** a nova geração recalcula **tudo**, não só a
diferença. `geracao = (select coalesce(max(geracao),0)+1 ...)`. Os títulos de
retenção da geração anterior são **apagados e recriados** com o valor novo — e
não editados: editar um lançamento que o operador pode já ter conciliado é pior
que substituí-lo, porque a edição não deixa rastro e o `delete`+`insert` deixa.
⚠️ **Exceção:** título de retenção cuja transação já esteja `efetivada = true`
**não é tocado** — dinheiro que já saiu não se desfaz. Ele é **contado e
devolvido** na chave `retencoes_mantidas`, molde literal do
`parcelas_mantidas` da D3 (`0060`, passo 9).

#### 4.10.3 `calcular_tributos_da_fatura` — a função que as quatro chamam

```sql
create or replace function public.calcular_tributos_da_fatura(
  p_fatura uuid, p_base_por_vencimento jsonb, p_total numeric,
  p_cliente uuid, p_espaco uuid, p_data_emissao date)
returns table (
  tributo       public.tributo_fiscal,
  natureza      text,
  vencimento    date,
  base          numeric(14,2),
  aliquota      numeric(7,6),
  valor         numeric(14,2),
  recolhimento  text,
  fato_gerador  date,
  fato_gerador_regra text,
  parametro_id  uuid,
  regime        public.regime_tributario,
  explicacao    text
) ...
```

🔴 **`returns table(...)` com as DOZE colunas nomeadas, e não `setof record`.**
Molde literal do raciocínio de `montar_linhas_de_fatura` (`0060`): `setof record`
obriga cada chamador a repetir a lista no `from f(...) as t(...)`, e duas listas
que divergirem produzem **colunas trocadas de posição** — alíquota no campo de
valor, sem erro nenhum.

🔴 **Ela recebe a base já montada e NÃO lê `fatura_itens`.** A prévia chama antes
de existir fatura; a emissão chama depois. Uma função que lesse a tabela **não
serviria à prévia**, e duas funções divergiriam no primeiro ajuste. `p_fatura`
entra **só para a mensagem de erro** e aceita `null` na prévia.

**`explicacao`** é a frase que a UI mostra ao lado de cada linha, montada no
servidor: `IRRF 1,5% sobre R$ 10.000,00 (RIR/2018 art. 714) — retido pelo cliente
no pagamento`. Ela nasce no servidor de propósito: a regra e o texto que a
explica **mudam juntos**, e separá-los garante que um dia a tela explique uma
regra que não roda mais.

**`EXECUTE` para ninguém** (Bloco K) — ela é `security definer`, lê parâmetro
fiscal de qualquer espaço e é chamada só de dentro das RPCs.

### 4.11 Bloco J — RLS

```sql
alter table public.parametros_fiscais enable row level security;
alter table public.fatura_tributos    enable row level security;
alter table public.simples_faixas     enable row level security;
```

| Tabela | Policy | Predicado |
|---|---|---|
| `parametros_fiscais` | `parametros_fiscais_select` | `espaco_id in (select public.espacos_meus())` **e** ( `espaco_id in (select public.espacos_escopo_tudo())` **ou** `coalesce(public.posso_no_setor(espaco_id, null, 'parametrizar_fiscal'), false)` ) |
| `fatura_tributos` | `fatura_tributos_select` | `espaco_id in (select public.espacos_meus())` **e** `public.fatura_emitida_por_mim(...)` **ou** o mesmo recorte por setor que `faturas_select` usa — **delegando pela fatura** |
| `simples_faixas` | `simples_faixas_select` | `true` para `authenticated` — é texto de lei |

🔴 **`fatura_tributos_select` NÃO pode nomear `public.faturas` num `exists`.**
`faturas_select` já consulta `fatura_itens`; um `exists` em `faturas` aqui fecha
o ciclo e **toda leitura morre com 42P17 em runtime**, com a migration aplicando
verde. A `0060` criou `fatura_emitida_por_mim` (`security definer`) exatamente
para quebrar essa recursão, e esta fase **reusa aquela função**, não escreve um
`exists`. **Asserção 13 (§9.1) lê o predicado e aborta se `faturas` aparecer.**

⚠️ **`parametros_fiscais` é lida por quem tem o verbo, e não por todo mundo do
espaço.** RBT12 e folha de 12 meses são o faturamento e a folha da empresa
inteira — o vendedor não precisa deles para vender. E **RLS é por linha, não por
coluna**: liberar a linha para todos exporia os dois números juntos.

⚠️ **Nenhuma policy de escrita nas três.** As três são **seladas**: quem escreve
é RPC `security definer` e migration.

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

--  AS COLUNAS NOVAS DE `clientes` PRECISAM DE GRANT EXPLICITO se o grant de
-- coluna da fase de Comercial for por lista. Conferido na assercao 10.
grant update (documento, tipo_pessoa, municipio_ibge,
              retencao_federal, iss_retido) on public.clientes to authenticated;
```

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
revoke all on function public.calcular_tributos_da_fatura(uuid, jsonb, numeric, uuid, uuid, date) from public, anon, authenticated;
revoke all on function public.definir_parametros_fiscais(uuid, date, text, jsonb)     from public, anon, authenticated;
revoke all on function public.previa_fiscal(uuid, jsonb, numeric, uuid, uuid, date)   from public, anon, authenticated;

grant execute on function public.definir_parametros_fiscais(uuid, date, text, jsonb)  to authenticated;
grant execute on function public.previa_fiscal(uuid, jsonb, numeric, uuid, uuid, date) to authenticated;

--  AS QUATRO DA 0060, REPUBLICADAS -- cinto (4.10.1).
revoke all on function public.emitir_fatura(uuid, uuid, uuid[], jsonb, date, text, uuid) from public, anon, authenticated;
grant execute on function public.emitir_fatura(uuid, uuid, uuid[], jsonb, date, text, uuid) to authenticated;
-- (idem cancelar_fatura, emitir_credito_de_fatura e previa_de_fatura)
```

🔴 **Toda função nasce com `EXECUTE` para `PUBLIC`** e não há `alter default
privileges` neste repo que desligue isso — foi o que derrubou a `0055` em 04/09.
**As QUATRO auxiliares desta fase não ganham `grant` nenhum**, e a ausência é a
decisão: `parametro_fiscal_vigente` devolve a linha inteira de parâmetro,
`calcular_tributos_da_fatura` calcula sobre qualquer espaço. Molde de
`contrato_congelado` (`0057:1343`) e de `montar_linhas_de_fatura`
(`0060:2117`).

### 4.13 Bloco L — o verbo, e a concessão retroativa

**A `0061`, inteira:**

```sql
alter type public.permissao_cargo add value if not exists 'parametrizar_fiscal';
```

**UM verbo, e não dois.** A fase anterior criou dois (`faturar` e
`creditar_fatura`) porque **o mercado separa quem cobra de quem abate** —
segregação de funções do ciclo de receita. Aqui **não há dois atos a segregar**:
o cálculo não é ato humano nenhum (ele acontece dentro da emissão, sob o verbo
`faturar` que já existe), e a parametrização é **um** ato, do contador. Um
segundo verbo separaria "ver o parâmetro" de "mudá-lo" — e ver a alíquota de ISS
da própria empresa não é privilégio; **o que é sensível são RBT12 e folha**, e
esses estão protegidos pela policy de leitura (§4.11), que usa o mesmo verbo.

🔴 **A concessão retroativa (Bloco L2 da `0062`), e ela é obrigatória:**

```sql
update public.cargos
   set permissoes = permissoes
                 || array['parametrizar_fiscal']::public.permissao_cargo[]
 where nivel = 1
   and protegido
   and not (permissoes @> array['parametrizar_fiscal']::public.permissao_cargo[]);
```

**Sem estas cinco linhas o verbo é inalcançável e a fase inteira é inútil** —
foi exatamente o que aconteceu com `editar_alheio`, que ficou inalcançável por
**omissão** e o defeito virou lei. Espaço **novo** já nasce coberto
(`criar_espaco_empresa` usa `enum_range`); quem não recebe nada sozinho são os
cargos nível 1 que **já existem em produção**.

⚠️ **`nivel = 1 and protegido` é o recorte, e não `nivel = 1`**: é o cargo Admin
que a `0050` criou e marcou. Conceder verbo que muda a conta de imposto a um
cargo que o cliente montou é escalar privilégio em silêncio.

⚠️ **Cargos nível 2 em diante (o gerente, o financeiro) NÃO recebem.** O dono
marca o checkbox na tela de cargos. **Dívida 213**, e ela tem consequência
imediata: **o financeiro não parametriza até o dono marcar**, e o roteiro manual
(§15) tem um passo só para isso.

**O custo do verbo, declarado:** uma migration a mais no par (a `0061`), a
concessão retroativa, um checkbox novo na tela de cargos e a asserção de contagem
do enum — que passa de **13 para 14 valores**, e **isso quebra a asserção 5 da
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
6. **NÃO** remove as colunas de `clientes` — `documento` e `tipo_pessoa` são
   cadastro que alguém digitou, e um `down` que apaga trabalho humano é pior que
   a coluna sobrando;
7. **NÃO** tira `parametrizar_fiscal` dos cargos: verbo inerte não faz mal.

---

## 5. `11.1` Parametrização fiscal — as regras

### 5.1 O que é parâmetro, o que é cadastro e o que é lei

| Dado | Onde mora | Quem escreve | Versionado? |
|---|---|---|---|
| Regime, alíquotas, RBT12, folha, ISS | `parametros_fiscais` | RPC, com o verbo | **Sim, por vigência** |
| Tabela dos anexos do Simples | `simples_faixas` | migration | **Sim, por vigência** (é lei) |
| CNPJ/CPF, tipo de pessoa, município do cliente | `clientes` | a tela, com o verbo de Comercial | Não — é cadastro |
| Política de retenção **daquele** cliente | `clientes.retencao_federal` | a tela | Não |
| Item da LC 116 do serviço | `parametros_fiscais.iss_item_lc116` | RPC | Sim |

### 5.2 🔴 A doutrina do nulo, campo a campo

| Campo nulo | O que acontece | Mensagem |
|---|---|---|
| **linha de parâmetro inteira** | 🔴 `emitir_fatura` **RECUSA** (`22023`) | `esta empresa ainda não tem parâmetros fiscais para <dd/mm/aaaa> — abra Perfil da empresa › Fiscal e informe o regime tributário antes de faturar` |
| `iss_aliquota` | ISS **não é calculado**; nenhuma linha de ISS aparece | banner na ficha: `ISS não parametrizado — nenhum ISS foi calculado nesta fatura` |
| `irrf_aliquota` (fora do Simples) | IRRF **não é retido** | `IRRF não parametrizado — informe a alíquota (1,5% profissional ou 1% para limpeza, conservação, segurança, vigilância e locação de mão de obra)` |
| `clientes.tipo_pessoa` **e** regime ≠ Simples **e** `retencao_federal='automatico'` | 🔴 `emitir_fatura` **RECUSA** (`22023`) | `não dá para saber se <nome do cliente> é pessoa física ou jurídica, e é isso que decide a retenção na fonte. Abra o cadastro do cliente e informe o CNPJ ou o CPF` |
| `clientes.tipo_pessoa` **e** regime = Simples | **passa** — Simples não sofre retenção federal, o tomador não importa | — |
| `simples_rbt12` | 🔴 impossível: `check` da tabela impede a linha existir | — |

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

⚠️ **O arredondamento é POR TRIBUTO E POR VENCIMENTO, nunca sobre o total.**
Arredondar o total e ratear devolveria um centavo que não corresponde a nenhuma
guia. Uma fatura de 3 vencimentos com IRRF gera **três** arredondamentos
independentes — e a soma deles pode diferir em centavos do IRRF sobre o total.
**Isso é o certo:** cada pagamento gera sua própria retenção e sua própria guia.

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

Sempre calculados quando as alíquotas estão no parâmetro, sempre com
`recolhimento = pf.cbs_ibs_efeito` ('informativo' em 2026).
`natureza='incidente'`, `vencimento=null`, regra `'emissao'`.

**O texto da UI, exato:**
> **CBS 0,9% · IBS 0,1% — destaque informativo.** Em 2026 estes valores não são
> recolhidos (LC 214/2025, art. 348), **desde que a empresa cumpra as obrigações
> acessórias da reforma**. O Volt calcula o valor, mas **não emite documento
> fiscal nem entrega obrigação acessória** — confirme com o seu contador que o
> destaque está na sua NFS-e.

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

| Regime do prestador | `tipo_pessoa` do tomador | `retencao_federal` do cliente | IRRF | CSRF | ISS retido |
|---|---|---|---|---|---|
| `simples_nacional` | qualquer | qualquer | **não** — IN RFB 765/2007 | **não** — Lei 10.833 art. 32, II | conforme §6.4 |
| `lucro_presumido` / `lucro_real` | `pj` | `automatico` ou `sempre` | **sim**, `irrf_aliquota` | **sim**, `csrf_aliquota` | conforme §6.4 |
| `lucro_presumido` / `lucro_real` | `pf` | `automatico` | **não** — a lei alcança PJ→PJ | **não** | conforme §6.4 |
| `lucro_presumido` / `lucro_real` | `pf` | `sempre` | **sim** | **sim** | conforme §6.4 |
| `lucro_presumido` / `lucro_real` | qualquer | `nunca` | **não** | **não** | conforme §6.4 |
| `lucro_presumido` / `lucro_real` | **null** | `automatico` | 🔴 **RECUSA a emissão** (§5.2) | idem | idem |

**`retencao_federal='sempre'` com tomador PF existe** porque órgãos públicos,
condomínios e algumas entidades sem CNPJ no cadastro do cliente retêm por norma
própria (IN RFB 1.234/2012 para os órgãos federais, com alíquotas por natureza do
serviço). **A opção não faz o Volt adivinhar; ela deixa o operador dizer.** A
`explicacao` grava: `retenção forçada no cadastro do cliente`.

⚠️ **A IN 1.234/2012 tem tabela própria de alíquotas** (4,80%, 9,45%, etc.
conforme o serviço) e **esta fase não a implementa**: com `'sempre'`, aplicam-se
as alíquotas do parâmetro. §13, item 5.

### 7.2 🔴 A dispensa dos R$ 10,00 — é guarda

Depois de calcular `valor`, **por vencimento e por tributo retido**:

```
se valor <= pf.retencao_valor_minimo entao
    CSRF  -> recolhimento := 'dispensado_minimo'   (Lei 10.833 art.31 par.3)
    IRRF  -> conforme pf.irrf_regra_minimo:
               'dispensa' -> 'dispensado_minimo'
               'acumula'  -> 'devido', e a explicacao avisa que o DARF acumula
    ISS   -> 'devido' (o piso federal NAO alcanca tributo municipal)
fim
```

🔴 **`recolhimento='dispensado_minimo'` NÃO gera título de retenção** — o
`check fatura_tributos_dispensa_sem_titulo` garante. A linha **fica** em
`fatura_tributos`, com o valor calculado, para o `11.5` explicar por que não há
guia.

⚠️ **O piso é comparado com o valor DO PAGAMENTO, não do documento.** Uma fatura
de R$ 900 em 3 parcelas de R$ 300 gera CSRF de R$ 13,95 por parcela — **acima**
do piso. A mesma fatura em 12 parcelas de R$ 75 gera R$ 3,49 por parcela —
**abaixo**, e nenhuma retenção acontece. **Esse é o comportamento correto e ele é
contraintuitivo**: o teste 6 (§9.2) existe só para travá-lo.

⚠️ **A CSRF é comparada como UMA soma de 4,65%, nunca como três de 0,65%, 3% e
1%.** Separada, cada perna cairia abaixo do piso e a dispensa dispararia errado —
é por isso que `'csrf'` é um valor do enum (§4.2).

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
`12.4` declaradamente reduzida). O roteiro do dono (§15, passo 7) tem uma parada
sobre isso, e é **dívida 218**.

### 7.4 Os títulos de retenção, concretamente

Para cada `(vencimento, tributo retido com recolhimento='devido')`:

```sql
insert into public.transacoes
  (espaco_id, conta_id, categoria_id, valor, tipo, descricao, data,
   efetivada, setor_id, criado_por, origem, origem_metadata)
values
  (v_espaco, p_conta, v_cat_retencao, v_valor, 'despesa',
   'Retencao ' || v_rotulo || ' - Fatura #' || v_numero || ' - ' || v_cliente,
   v_venc, false, v_setor_do_titulo_principal, v_uid, 'manual',
   jsonb_build_object('fonte','retencao_fatura',
                      'fatura_id', v_fatura, 'tributo', v_tributo,
                      'darf', v_codigo_darf, 'geracao', v_geracao))
returning id into v_tx_ret;
```

🔴 **`setor_id` EXPLÍCITO, e o `if ... is null then update` logo depois.** Com o
setor nulo, o gatilho `trg_preencher_setor` (`0031:143-146`) **grava o setor de
`auth.uid()`** — que aqui é o **emissor**. Sem o `update` corretivo, toda
retenção de item sem setor cai na DRE do setor pessoal de quem emitiu, **sem
exceção e sem aviso**. Molde literal de `0060`, passo 8.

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
| **`/empresa/perfil/fiscal`** (rota nova, alcançada por um cartão em `/empresa/perfil`) | `11.1`: a vigência atual, o histórico e o formulário |
| **Ficha da fatura**, seção nova "Tributos e retenções" | `11.2` + `11.3`: o quadro completo |
| **Diálogo de emissão** (a prévia da `0060`), bloco novo no rodapé | o bruto → retenções → líquido, **antes** de emitir |
| **Cadastro do cliente**, seção nova "Dados fiscais" | CNPJ/CPF, tipo de pessoa, município, política de retenção |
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

🔴 **As duas naturezas NUNCA aparecem somadas.** Não existe "total de tributos"
nesta tela: um número que some ISS incidente com IRRF retido não corresponde a
nada — o primeiro a empresa paga, o segundo o cliente já pagou por ela.

**A linha de baixo é a resposta a F4**: o dono vê o líquido, com destaque, **e o
bruto continua na tela, acima dele.**

### 8.3 Os estados vazios, com o texto exato

| Estado | Texto |
|---|---|
| Sem parâmetros | **Esta empresa ainda não tem parâmetros fiscais.** Sem eles o Volt não calcula tributo nem retenção — e **não emite fatura**. Informe o regime tributário para começar. `[Informar regime tributário]` |
| Parâmetros sem ISS | **ISS não parametrizado.** Nenhum ISS foi calculado nesta fatura. Informe o município, o item da LC 116 e a alíquota nos parâmetros fiscais. |
| Cliente sem tipo de pessoa | **Não dá para saber se este cliente é pessoa física ou jurídica**, e é isso que decide a retenção na fonte. `[Abrir cadastro do cliente]` |
| Fatura do Simples | **Simples Nacional.** Os tributos estão no DAS da competência — o Volt não os separa. Este regime **não sofre** retenção federal (IN RFB 765/2007; Lei 10.833/2003, art. 32). |
| Fatura anterior à fase | **Fatura emitida antes da parametrização fiscal.** Não há apuração para ela. |

### 8.4 O aviso da reforma — permanente, no cabeçalho de `/empresa/perfil/fiscal`

> **2026 é o ano-teste da reforma tributária.** CBS e IBS são destacados com
> alíquota-teste (0,9% e 0,1%) e **o recolhimento é dispensado**, desde que a
> empresa cumpra as obrigações acessórias (LC 214/2025, art. 348). **O Volt não
> emite documento fiscal e não entrega obrigação acessória** — quem garante a
> dispensa é você e o seu contador. **A partir de 2027 estes valores passam a ser
> devidos: crie uma vigência nova em 01/01/2027.**

### 8.5 As puras — `app/src/lib/fiscal.ts` (arquivo novo)

🔴 **A conta NÃO é reimplementada em TypeScript.** Uma segunda implementação
divergiria da primeira no primeiro ajuste, e o sintoma seria a tela mostrando um
líquido e o caixa outro. As puras aqui são **apresentação e classificação**:

| Função | O que faz |
|---|---|
| `agruparTributos(linhas)` | separa `incidente` de `retido`, **sem somar as duas** |
| `liquidoPrevisto(bruto, retidos)` | `bruto − Σ retidos com recolhimento 'devido'`, **em centavos inteiros** |
| `rotuloTributo(t)` | `'irrf' → 'IRRF'`, `'csrf' → 'CSRF (PIS/COFINS/CSLL)'`, `'das' → 'DAS — Simples Nacional'` |
| `rotuloRecolhimento(r)` | `'informativo' → 'destaque informativo (não recolhido em 2026)'` |
| `formatarAliquota(a)` | `0.0465 → '4,65%'` — `numeric(7,6)` chega como **string** do PostgREST |
| `vigenciaEmVigor(lista, data)` | a linha de maior `vigencia_inicio <= data`, **sem `new Date(iso)`** |

⚠️ **Nunca `new Date(iso)`.** `new Date('2026-09-01')` é meia-noite **UTC** e
vira 31/08 no fuso do Brasil — a vigência do dia 1º passa a valer no dia 2. As
datas vão por `[ano, mes, dia] = iso.split('-').map(Number)` e
`new Date(ano, mes-1, dia)`.

### 8.6 Serviços, hooks e o embed

`app/src/services/fiscal.ts`:

```ts
const COLUNAS_TRIBUTO =
  'id, tributo, natureza, vencimento, base, aliquota, valor, recolhimento, ' +
  'fato_gerador, fato_gerador_regra, geracao, regime, transacao_id, ' +
  'parametro:parametros_fiscais(vigencia_inicio, regime, iss_municipio_nome)';
```

⚠️ 🔴 **`parametro` chega como OBJETO, não array.** A FK é
`fatura_tributos → parametros_fiscais`: relação **para-um**, e o PostgREST
devolve **objeto**. Ler com `?.[0]` dá `undefined` para sempre e **passa em toda
a suíte** — nenhum teste de rede mockada pega, só olhar a tela. A direção da FK
decide, e **chave composta também volta objeto** quando a direção é para-um.

⚠️ 🔴 **Migration ANTES do deploy.** Esta consulta tem **embed novo**, e
`PGRST200` (relação não encontrada no schema cache) **não é tratado** em lugar
nenhum do app: o usuário vê tela branca, não erro. §10.

---

## 9. Verificação

### 9.1 🔴 As asserções de auto-verificação da `0062` (Bloco M)

Ordem: do mais barato ao mais caro. Toda mensagem diz **o número achado**.

| # | Assere | Mensagem em caso de falha |
|---|---|---|
| 1 | As **3 tabelas** da fase existem (`to_regclass` das três, não nulo) | `0062: falta a tabela <nome>` |
| 2 | `regime_tributario` tem **3** valores e `tributo_fiscal` tem **10** | `0062: <enum> tem % valores, esperava %` |
| 3 | `permissao_cargo` tem **14** valores e `parametrizar_fiscal` está entre eles | `0062: o enum permissao_cargo tem % valores, esperava 14 -- a 0061 rodou?` |
| 4 | `clientes` tem as **5 colunas novas** e as **6 constraints** por nome em `pg_constraint` | `0062: falta a constraint <nome> em clientes` |
| 5 | 🔴 **`emitir_fatura` tem EXATAMENTE 1 assinatura** em `pg_proc` (idem as outras três) | `0062: <fn> tem % assinaturas -- sobrecarga silenciosa` |
| 6 | 🔴 **O corpo das quatro republicadas contém o marcador `-- 0062`**: `pg_get_functiondef(oid) like '%-- 0062 %'` | `0062: <fn> nao foi republicada -- a 0060 rodou DEPOIS?` |
| 7 | 🔴 **Nenhuma chamada a `posso_no_setor` sem `coalesce`**: `pg_get_functiondef` das funções da fase não casa `~ 'if not[[:space:]]+public\.posso_no_setor'` | `0062: chamada a posso_no_setor sem coalesce -- FAIL-OPEN de permissao` |
| 8 | **As 6 funções** da fase existem (4 auxiliares + 2 RPCs) | `0062: esperava 6 funcoes da fase, achei %` |
| 9 | 🔴 **Privilégios, com os dois grupos opostos** — `definir_parametros_fiscais` e `previa_fiscal` com `execute` para `authenticated` e **zero** linhas para `PUBLIC`/`anon`; as **4 auxiliares** com **zero** para os três | `0062 repetiu o erro da 0046: PUBLIC/anon com EXECUTE (% linhas)` |
| 10 | As **4 RPCs da `0060`** continuam com `execute` para `authenticated` **depois** do replace, e **zero** para `PUBLIC`/`anon` | `0062: <fn> perdeu o execute no replace` |
| 11 | **Tabelas:** `authenticated` tem `select` nas 3 novas e **não tem** `insert/update/delete`; `anon` não tem nada; `authenticated` tem `update` nas 5 colunas novas de `clientes` | `0062: <tabela> nao esta selada / divida 130 de novo` |
| 12 | **`faturas` continua com exatamente 1 policy** e `fatura_itens` com 1 — âncora de que a `0060` **não foi tocada** | `0062: esperava 1 policy em faturas, achei % -- a 0060 foi editada` |
| 13 | 🔴 **`fatura_tributos_select` NÃO nomeia `public.faturas`**: `pg_get_expr` da policy não contém `'faturas'` fora da chamada a `fatura_emitida_por_mim` | `0062: a policy de fatura_tributos referencia faturas -- 42P17 em runtime` |
| 14 | 🔴 **O `comment on function emitir_fatura` diz SETE chaves**, não cinco | `0062: o comentario de emitir_fatura ainda diz CINCO chaves` |
| 15 | **`simples_faixas` tem ≥ 6 faixas para III e ≥ 6 para V** na vigência semeada | `0062: o seed do anexo % tem % faixas` |
| 16 | 🔴 **Nenhuma alíquota literal escapou**: `pg_get_functiondef` de `calcular_tributos_da_fatura` **não** contém `'0.0465'`, `'0.015'`, `'0.009'` nem `'0.001'` | `0062: aliquota literal no corpo da funcao -- ela tem de sair do parametro` |
| 17 | **A concessão retroativa alcançou alguém**: `count(*) > 0` de cargos `nivel=1 and protegido` com o verbo — **ou zero cargos protegidos no banco** (banco novo) | `0062: ha % cargos Admin e nenhum recebeu parametrizar_fiscal` |
| 18 | 🔴 **Os índices únicos parciais de `fatura_tributos` existem e são DOIS** | `0062: esperava 2 indices unicos parciais em fatura_tributos, achei %` |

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
| 2 | **Espaço sem parâmetro** tenta `emitir_fatura` | `22023`, e a mensagem contém `parâmetros fiscais` **e** a data formatada |
| 3 | **Parâmetro de vigência FUTURA** (01/10) e emissão em 07/09 | `22023` — a vigência de 01/09 é que vale; com só a de 01/10 no banco, **não há linha em vigor** |
| 4 | **Lucro Presumido, tomador PJ, R$ 10.000** | 5 incidentes + 2 retidos; `irrf.valor = 150.00`; `csrf.valor = 465.00`; título principal `valor = 10000.00`; **2 títulos de retenção** com `tipo='despesa'`, `efetivada=false`, `data = vencimento` |
| 5 | **Simples Nacional, mesmo cenário** | **1** linha (`das`), **zero** retidos, **zero** títulos de retenção; o título principal continua `10000.00` |
| 6 | 🔴 **A dispensa dos R$ 10,00, pelo PAGAMENTO** | fatura de R$ 900 em 12 vencimentos de R$ 75 → CSRF de R$ 3,49 por vencimento → **12 linhas** com `recolhimento='dispensado_minimo'` e **zero** títulos de retenção. A mesma fatura em 3× R$ 300 → **3 títulos** |
| 7 | 🔴 **Cliente sem `tipo_pessoa`, fora do Simples** | `22023`, mensagem contém o **nome do cliente** |
| 8 | **Cliente sem `tipo_pessoa`, no Simples** | emite normalmente — a ramificação de F2 reduz o bloqueio sozinha |
| 9 | 🔴 **Arredondamento *half up* em `numeric`** | base tal que o tributo dê `X,XX5` → arredonda **para cima**; e o valor gravado tem **exatamente 2 casas** |
| 10 | 🔴 **Alíquota versionada** | duas vigências (2026 com COFINS 3%, 2027 com COFINS 0%); fatura emitida em 28/12/2026 → **3%**; fatura de 02/01/2027 → **0%**; e depois **reler a primeira** continua 3% |
| 11 | 🔴 **Vigência retroativa recusada** (guarda 7) | com fatura apurada em 10/09, `definir_parametros_fiscais` com vigência `2026-09-01` → `22023` |
| 12 | **CBS/IBS informativos** | `recolhimento='informativo'`, `valor > 0`, **`transacao_id is null`** |
| 13 | 🔴 **`cancelar_fatura` apaga os títulos de retenção** | depois do void: `count(*) from transacoes where origem_metadata->>'fonte' = 'retencao_fatura'` = **0**; e `count(*) from fatura_tributos` **inalterado** (a história fica) |
| 14 | 🔴 **Nota de crédito de 50% reapura** | nasce `geracao=2`; `max(geracao)` tem IRRF de R$ 75,00; os títulos de retenção antigos sumiram e há **2 novos**; a `geracao=1` **continua no banco** |
| 15 | **Nota de crédito com retenção já efetivada** | o título efetivado **não é tocado** e `retencoes_mantidas = 1` no retorno |
| 16 | 🔴 **A prévia e a emissão dão o MESMO líquido** | `previa_de_fatura(...).liquido_previsto` == bruto − retenções da emissão. **É o teste estrutural de N6** |
| 17 | 🔴 **RLS: quem não tem o verbo não lê `parametros_fiscais`** | usuário sem `parametrizar_fiscal` e sem escopo tudo → **zero linhas** (é `select`: **filtra**, não levanta) |
| 18 | 🔴 **Tabela selada: `insert` direto em `parametros_fiscais` levanta `42501`** | o **grant** é que decide: `insert/update/delete` foram **revogados**, então aqui é `42501` e **não** zero linhas. ⚠️ O caso 17 é o oposto e os dois convivem — a diferença é o grant |
| 19 | 🔴 **`on delete restrict` do parâmetro** | apagar `parametros_fiscais` com fatura apurada → aceita **`23503` OU `23001`** (produção 17.6 × PGlite 18.3) |
| 20 | 🔴 **`posso_no_setor` devolvendo NULL não abre a porta** | montar o caso em que o subselect é vazio; `definir_parametros_fiscais` tem de levantar **`42501`**, não passar. **É o teste do FAIL-OPEN de 07/09** |
| 21 | **Setor do título de retenção** | com item sem setor, o título de retenção tem `setor_id is null` — **não** o setor pessoal do emissor |
| 22 | **A categoria é reaproveitada** | duas emissões → **uma** categoria "Tributos retidos na fonte" no espaço |
| 23 | **Fator R** | folha 30% da receita → **Anexo III**; folha 20% → **Anexo V**; `simples_anexo='III'` preenchido **vence** o Fator R de 20% |
| 24 | **Idempotência** | aplicar a `0062` **duas vezes** seguidas: sem `42710`, sem faixa duplicada em `simples_faixas`, e sem verbo duplicado no array de `cargos` |

### 9.3 Unit das puras — `app/tests/fiscal.spec.ts`

`agruparTributos` nunca soma as naturezas · `liquidoPrevisto` em centavos
inteiros com 3 retenções · `liquidoPrevisto` **ignora** `dispensado_minimo` e
`informativo` · `formatarAliquota` com a **string** que o PostgREST manda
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
- **Cada alíquota da tabela de decisão §7.1.** Os casos 4, 5, 7 e 8 cobrem as
  quatro combinações que mudam de ramo; as demais linhas são a mesma perna com
  outro número.
- **A UI da parametrização.** É formulário; o portão dela é o `tsc -b`, o
  `jsx-a11y` e o roteiro do dono.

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
       count(distinct cl.id) filter (where cl.tipo_pessoa is null) as clientes_sem_tipo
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
| `select count(*) from unnest(enum_range(null::public.permissao_cargo))` | **13** | **14** |
| `select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='emitir_fatura'` | **1** | **1** — 🔴 se virar 2, **pare**: sobrecarga silenciosa |
| `select pg_get_functiondef(...) like '%-- 0062 %'` para as 4 RPCs | **false** | **true** nas quatro |
| `select count(*) from information_schema.routine_privileges where routine_name='emitir_fatura' and grantee='authenticated'` | **1** | **1** — 🔴 se virar 0, o replace perdeu o grant |
| idem com `grantee in ('PUBLIC','anon')` | **0** | **0** |
| `select count(*) from pg_policies where tablename='faturas'` | **1** | **1** |
| `select count(*) from public.cargos where nivel=1 and protegido and permissoes @> array['parametrizar_fiscal']::public.permissao_cargo[]` | **0** | = ao total de Admins |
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
`informe 3 para 3%, não 0,03`, e a prévia que mostra o número **antes** de
emitir.

**R4 — ⚠️ Dupla contagem do tributo na DRE.** O título de retenção é despesa; se
o dono também lançar o DAS/DARF cheio, o mesmo tributo aparece duas vezes.
**Mitigação:** `origem_metadata.fonte='retencao_fatura'` marca a linha, o `11.5`
vai compensá-la, e a UI da DRE ganha a nota. **Enquanto o `11.5` não existir,
isso é real** — está na dívida 219 e no roteiro (§15, passo 8).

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

## 12. Dívidas que esta fase registra — **210 a 222**

| # | Dívida |
|---|---|
| **210** | `fatura_tributos` sem `atualizado_em` — o gatilho `set_atualizado_em` é por lista fixa (`schema.sql:449`) e não inclui tabela nova. Coluna sem gatilho é coluna que mente. Mesma escolha da `0051` à `0060` |
| **211** | O item da LC 116 é texto livre com `check` de formato; não há validação contra a lista real |
| **212** | O município é código IBGE digitado; não há tabela de municípios nem validação |
| **213** | 🔴 Cargos de nível 2+ **não** recebem `parametrizar_fiscal` — o dono marca o checkbox. Mesma família da dívida 208 |
| **214** | 🔴 O **registro da NFS-e emitida por fora** (número, data, link) não existe — `11.4`, §1.2. **Primeira candidata da próxima fase Fiscal** |
| **215** | O Anexo IV é semeado mas nenhum ramo o consome |
| **216** | Categoria "Tributos retidos na fonte" arquivada é reaproveitada mas **não** desarquivada |
| **217** | 🔴 O `fato_gerador` da CSRF é o **vencimento previsto**, não a data efetiva da baixa — corrigir é `11.5` |
| **218** | 🔴 Efetivar o título principal **não** efetiva o de retenção; são duas baixas manuais |
| **219** | 🔴 Não há compensação do tributo retido contra o tributo devido — é apuração (`11.5`) |
| **220** | O Volt trata só o lado **prestador**. A empresa que **toma** serviço e precisa **reter** não é atendida (`15.6` + `11.3` pelo outro lado) |
| **221** | `previa_fiscal` é RPC separada de `previa_de_fatura` para a tela de parâmetros simular sem fatura; as duas chamam a mesma função de cálculo, mas são duas superfícies a manter |
| **222** | Não há **relatório** de retenções do período (o que o `11.6` usaria para a EFD-Reinf) |

---

## 13. Assumido, revisar

🔴 **Releia cada justificativa antes de fechar:** em Faturamento, **seis das dez**
citavam custo de construir, e as seis mudaram. **Nenhuma das nove abaixo fala de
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
| **8** | **CBS e IBS gravados com `recolhimento='informativo'` em 2026** | LC 214/2025, art. 348: dispensa condicionada ao cumprimento das obrigações acessórias ([Planning](https://planning.com.br/dispensa-recolhimento-ibs-cbs-2026/), [EY](https://www.ey.com/pt_br/insights/tax/ibs-e-cbs-a-importancia-do-compliance)). Somá-los ao devido inventaria dívida; omiti-los esconderia o que vira dinheiro em 2027 |
| **9** | **Um verbo só (`parametrizar_fiscal`), e não dois** | Não há dois atos humanos a segregar: o cálculo não é ato, é consequência da emissão (que já tem `faturar`). O sensível na leitura — RBT12 e folha — é protegido pela policy, que usa o mesmo verbo |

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
5. **Quais cargos além do Admin recebem `parametrizar_fiscal`** (dívida 213).
6. **Se a próxima fase Fiscal é o registro da NFS-e (`11.4`, dívida 214) ou a
   apuração (`11.5`)** — ou se a fila volta para Suporte, como o roadmap prevê.
7. **Se a retenção deve aparecer na DRE gerencial como despesa** (é o que este
   desenho faz, §3.2) **ou como redução de receita.** A escolha muda o número da
   receita bruta do mês na tela dele.

---

## 15. Roteiro manual do dono — 8 passos, com condições de parada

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

**Passo 3 — a foto de antes.** Rode as oito consultas do §10.3 e **guarde a
saída**.
🔴 **PARE se `emitir_fatura` já tiver 2 assinaturas** — há sobrecarga viva e a
`0062` republicaria só uma.

**Passo 4 — aplicar, fora do expediente.** `0061` numa transação, `0062` noutra,
**instrução por instrução**, conferindo `rowCount`, com o ensaio a seco antes.
🔴 **PARE se o ensaio a seco listar menos instruções que o arquivo tem.** O
separador engole comando precedido de comentário, e esta migration é quase toda
comentada.

**Passo 5 — a foto de depois, comparada.** As mesmas oito consultas.
🔴 **PARE se o `execute` de qualquer uma das quatro RPCs para `authenticated`
tiver virado 0**, ou se `PUBLIC`/`anon` aparecer com `execute`. Rode
`grant`/`revoke` corretivo antes de qualquer outra coisa.

**Passo 6 — deploy do front, imediatamente depois.**
🔴 **PARE de faturar entre o passo 4 e este.** Nessa janela a fatura já nasce com
retenção e a tela antiga não a mostra.

**Passo 7 — o primeiro faturamento de verdade, com o cliente certo.**
Abra `/empresa/perfil › Fiscal`, crie a vigência, abra uma fatura pela prévia e
**confira o quadro do §8.2 ANTES de emitir**. Emita. Vá a **Lançamentos** e
confirme: **um** título de receita com o **valor bruto**, e **um** título de
despesa por retenção, pendente, na mesma data.
🔴 **PARE se o título de receita tiver nascido com o líquido.** É o defeito que a
fase inteira existe para não cometer.
⚠️ **Confira também que a despesa de retenção NÃO caiu no seu setor pessoal.**

**Passo 8 — o mês seguinte, e a pergunta do contador.** Leve ao contador a lista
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
