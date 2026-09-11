# Fase A — `14.3` custo-hora e encargos

**Campanha Controladoria, fase 1 de 4.** Entrega a **taxa de custo carregada por
pessoa**, que é o insumo que as fases B, C e D consomem. Sem ela, o maior custo de
uma consultoria não tem número.

Base: `origin/master` (o que está no ar). Worktree `controladoria`.

---

## 1. O que o mercado faz, e a fonte

Pesquisa de 11/09/2026. A forma padrão em serviços profissionais:

> **Custo direto de mão de obra = `horas apontadas × taxa de custo carregada`.**
> A taxa carregada (*burdened cost rate*) é **salário + encargos + benefícios**,
> nunca o salário seco. Firmas bem geridas calculam **uma taxa-hora padrão por
> cargo no início do exercício**.

No Brasil, medido na mesma pesquisa:

| Componente | Referência |
|---|---|
| Encargos sobre o salário CLT | **70% a 100%** |
| — dos quais contribuição direta | **37%** (29% INSS patronal + 8% FGTS) |
| — o resto | provisão: 13º, férias + 1/3, rescisão |
| Benefícios | **R$ fixos**, diluídos pela jornada |
| Jornada de referência para diluir | **191,73 h/mês** — ⚠️ **não 220** |

🔴 **Ferramentas do ramo deixam o percentual de encargos CONFIGURÁVEL.** Copiar um
número fixo no código seria escolher o mais fácil, e a regra de 06/09 proíbe.

**Fontes:** NetSuite (*Expense Allocation for Professional Services*), Trusted
Advisor Associates (*Profitability in Professional Services*), Glencoyne (*Project
Margin Analysis*), XOA TAX (*Job Costing in Professional Services Firms*),
Birdview PSA e BigTime (*project profitability em tempo real*); e, para o lado
brasileiro, as calculadoras de custo CLT de 2026 citadas na campanha.

---

## 2. As duas lições que esta fase herda, e nenhuma delas é opinião

### 2.1 🔴 Salário NÃO entra em `espaco_membros`. Tabela irmã, como o CPF.

A regra dura do projeto: **RLS é por LINHA, não por coluna.** `espaco_membros` é
lida por todo membro do espaço — é dela que saem setor, cargo e situação na tela de
Pessoas. **Uma coluna `salario` ali fica legível por todo mundo que lê a lista.**

⚠️ **Isto já aconteceu neste repositório, com o CPF:** a `0052` deixou o documento
fora de `clientes` de propósito, e a `0055` o pôs em **`cliente_documentos`**, tabela
irmã com leitura restrita, e escreveu no cabeçalho *"Divida 78 fechada."*

🔴 **A decisão: `pessoa_custos`, tabela irmã de `espaco_membros`**, chave
`(espaco_id, usuario_id, vigencia_inicio)`, com RLS própria.

### 2.2 🔴 Custo-hora é VERSIONADO POR VIGÊNCIA, não um número que se sobrescreve.

Reajuste acontece. Se o custo-hora for um número só, **mudar o salário de alguém
muda a margem de um projeto fechado no ano passado** — a história é reescrita sem
ninguém pedir.

⚠️ **A fase Fiscal pagou exatamente por essa lição:** `parametros_fiscais` nasceu
versionado por vigência, com a guarda que recusa vigência retroativa sobre
competência já apurada. **A leitura é sempre pela DATA DO FATO**, nunca por `now()`.

🔴 **A decisão: `vigencia_inicio` faz parte da chave**, e quem consome custo-hora
passa a data do fato (o dia da hora apontada, na fase B).

---

## 3. O modelo

### 3.1 A tabela `pessoa_custos`

| Coluna | Tipo | Por quê |
|---|---|---|
| `espaco_id`, `usuario_id` | `uuid` | o par que identifica a pessoa **naquela empresa** — uma pessoa pode estar em vários espaços com custos diferentes |
| `vigencia_inicio` | `date` | 🔴 parte da chave. Sem ela a história se reescreve (§2.2) |
| `regime` | enum `regime_contratacao` | 🔴 **`clt` \| `pj` \| `socio` \| `estagio` \| `autonomo`** — ver §3.2, e o regime **não ramifica o cálculo** |
| `base_mensal` | `numeric(14,2)` | o que a empresa paga por mês **antes** de encargo e benefício. O que isso significa em cada vínculo está na tabela de §3.2 |
| `encargos_percentual` | `numeric(5,4)` | 🔴 **configurável**, como as ferramentas do ramo. Zero é valor legítimo (PJ, sócio, estágio) — **dado, nunca exceção no código** |
| `beneficios_mensais` | `numeric(14,2)` | R$ fixos: VR, VT, plano. Diluídos pela jornada |
| `horas_produtivas_mes` | `numeric(6,2)` | 🔴 default **191.73**, a referência de mercado — e editável, porque nem toda empresa usa a mesma |
| `observacao` | `text` | o porquê do reajuste. Auditoria humana |

🔴 **`custo_hora` NÃO é coluna.** É derivado, e derivado se calcula, não se digita —
um número digitado diverge da fórmula no primeiro reajuste que alguém esquecer.

### 3.2 🔴 O regime é RÓTULO COM DEFAULT, não ramo de código

⚠️ **Perguntado ao dono em 11/09 qual é o regime da equipe, a resposta foi: "não sei,
é bom cobrir todas as opções."** Isso decide o desenho, e para melhor.

🔴 **A fórmula de §3.3 não se importa com o regime.** `(base × (1 + encargos) +
benefícios) ÷ horas` vale para qualquer vínculo — muda só **o valor dos campos**.
Logo o regime **não vira `if` no cálculo**: ele é um rótulo que (a) carrega um
default de encargos ao criar a linha e (b) explica o número para quem lê a tela
depois.

| Regime | Default de encargos | O que a `base_mensal` significa |
|---|---|---|
| `clt` | **0,80** (faixa de mercado 0,70–1,00) | salário base |
| `pj` | **0** | valor da nota mensal |
| `socio` | **0** | pró-labore — ⚠️ encargo de pró-labore, se houver, entra como percentual |
| `estagio` | **0** | bolsa (a lei do estágio não gera encargo patronal cheio) |
| `autonomo` | **0,20** | RPA — ⚠️ há INSS patronal sobre autônomo; o número é **palpite calibrado**, §7 |

🔴 **Todo default é EDITÁVEL.** Se a empresa tiver um caso que nenhum dos cinco
descreve, ela põe o percentual na mão e o cálculo continua certo — **é por isso que
cobrir "todas as opções" saiu barato: o modelo nunca dependeu de enumerar o mundo.**

⚠️ **O que o regime NÃO pode virar:** um `case` que calcula diferente por vínculo.
Isso criaria cinco fórmulas para manter e a primeira mudança de lei divergiria uma
delas em silêncio — a família de defeito que esta casa já viu na duplicação do
título de retenção.

### 3.3 A fórmula, e ela é UMA pura testada

```
custo_hora = (base_mensal × (1 + encargos_percentual) + beneficios_mensais)
             ÷ horas_produtivas_mes
```

⚠️ **Centavos inteiros nas somas intermediárias** (regra do `CLAUDE.md`), e
`numeric` exato no servidor. **Nenhum `::float8`.**

🔴 **`horas_produtivas_mes = 0` é recusa, não divisão por zero** — perna `is null`
e perna `= 0` explícitas e primeiro, com `22023`, pela doutrina do nulo.

---

## 4. Quem vê, e é aqui que a fase se decide

### 4.1 🔴 O verbo novo: `ver_custo_pessoa`

Nenhum dos 13 verbos atuais serve. `gerir_pessoas` governa trocar setor, cargo e
situação — **quem pode mover alguém de setor não deveria, por isso, ver o salário
dele.** São poderes diferentes e o mercado os separa.

| Verbo | O que abre |
|---|---|
| 🔴 `ver_custo_pessoa` (**novo**) | **ler** a linha de custo |
| `gerir_pessoas` (existente) | **escrever** a linha de custo |

⚠️ **A assimetria é deliberada e tem precedente medido nesta casa:** na fase Fiscal,
`gerir_clientes` abriu a **escrita** do documento do cliente sem abrir a **leitura**.
Aqui é o inverso do inverso — quem administra pessoas já digita o salário no
contrato de trabalho; quem só analisa margem precisa **ler** e não deve escrever.

🔴 **E o dono passa pelas duas pernas sempre.** Verbo nenhum tira poder de quem já
tinha.

### 4.2 ⚠️ O que a tela NÃO faz

🔴 **`membros_do_espaco` NÃO ganha coluna de custo.** Ela é a RPC `security definer`
que devolve um subconjunto fixo a todo membro, e o comentário dela diz, com todas as
letras, que *"adicionar coluna aqui é decisão consciente, não efeito colateral de um
`select *`"*. **Custo sai por leitura própria**, de quem tem o verbo.

⚠️ **Sem o verbo, a seção de custo NÃO APARECE** — não aparece cinza, não aparece
vazia. A UI não oferece o que a policy recusaria, e mostrar um campo bloqueado
ensina que o dado existe e onde procurá-lo.

---

## 5. O que esta fase NÃO entrega, declarado

- ⚠️ **Nada de folha de pagamento** (`14.5`). Isto é custo para apurar margem, não
  RH. Não há holerite, não há desconto, não há INSS do empregado.
- ⚠️ **Nada de custo no DRE ainda.** Ligar custo de pessoal a lançamento é a fase C
  (rateio) e a D (margem). Aqui o número nasce e fica disponível.
- ⚠️ **Nada de histórico de horas.** É a fase B.
- ⚠️ **Nenhum cálculo retroativo automático.** Criar vigência nova não recalcula
  margem de período fechado — **e isso é a feature, não a limitação** (§2.2).

---

## 6. Verificação

### 6.1 As puras (unit, projeto `unit`)

- `custoHora(linha)` — a fórmula de §3.2, em centavos. **Âncora positiva:** CLT com
  base 10.000, encargos 0,80, benefícios 1.000 e 191,73h dá um número **diferente**
  do mesmo caso com encargos 0 — senão a função podia estar ignorando o percentual.
- `custoHora` com `horas_produtivas_mes = 0` → **recusa**, não `Infinity`.
- 🔴 `vigenciaVigenteEm(linhas, data)` — a linha em vigor **naquela data**, não a
  última. **Âncora:** com duas vigências, a data anterior devolve a antiga e a
  posterior devolve a nova, **no mesmo `it`**.
- `regime = 'pj'` com `encargos_percentual = 0` dá custo-hora = `(base + benef) / h`.

### 6.2 O teste de migration (PGlite)

- 🔴 **Quem tem `ver_custo_pessoa` LÊ; quem não tem recebe ZERO LINHAS.**
  ⚠️ **Perna obrigatória:** o mesmo usuário sem o verbo lê `espaco_membros` daquela
  pessoa **normalmente** — provando que o recorte é da tabela irmã e não quebrou a
  lista de pessoas.
- 🔴 **Quem tem `gerir_pessoas` ESCREVE e NÃO lê** (se não tiver o outro verbo).
  Mesma forma do caso 36 da fase Fiscal.
- **Vigência duplicada** `(espaco_id, usuario_id, vigencia_inicio)` → `23505`.
- **`horas_produtivas_mes = 0`** → a guarda recusa com `22023`.
- ⚠️ **RLS FILTRA em `update`/`delete`** onde o papel tem o privilégio — zero linhas
  e **sucesso**, nunca `42501`. Em tabela **selada**, `42501` é o certo. **Quem
  decide é o bloco de grants.**

### 6.3 Um smoke de browser, e um só

A seção de custo aparece para quem tem o verbo e **não existe no DOM** para quem não
tem. ⚠️ **Âncora positiva obrigatória:** o mesmo usuário sem o verbo **vê a linha da
pessoa** (nome, setor, cargo) — senão uma tela quebrada que não mostra nada a
ninguém passaria por segura.

---

## 7. Assumido, revisar

1. **O default de encargos.** A pesquisa dá 70%–100%; vou nascer com **0,80** e
   editável. ⚠️ **É palpite calibrado, não fato da empresa** — o dono confirma.
2. **Jornada de 191,73 h/mês.** É a referência de mercado citada; a empresa pode usar
   outra, e por isso é campo.
3. **Regime PJ sem encargo.** Verdadeiro para o contratante; o custo do PJ é a nota.
   Se a empresa paga algo além da nota, vira benefício.
4. 🔴 **Que o dono queira separar ver de escrever.** É a decisão mais forte desta
   spec (§4.1) e a mais fácil de reabrir por engano.
