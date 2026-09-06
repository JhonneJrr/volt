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

---

## Configuração que só o dono faz

### 4. Dar `editar_alheio` a um cargo

**Por que só você:** é decisão de política da empresa, não de código. O verbo
existe desde a fase de Hierarquia e **nenhum cargo o tem** — então a
funcionalidade está no ar e inalcançável.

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

⚠️ **A número 8 é a que mais alcança o futuro:** um `where status = 'vigente'`
cru numa fase futura fatura contrato que ainda não começou.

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

🔴 **Faturamento (setor 10) lê as cobranças que a fase 2 de Contratos cria.**
Fazer Faturamento antes deixaria ele sem fonte de dado — a tabela
`contrato_cobrancas` nasce na fase 2 de Contratos, não nele.

**Ordem que respeita a dependência:** Contratos fase 2 → Faturamento → Fiscal →
Suporte → Renovação e CS.

⚠️ **E a primeira pergunta da fase 2 de Contratos já está escrita**, esperando
resposta: um contrato cancelado **antes de vigorar** mantém cobranças vencidas
ativas? As três saídas possíveis estão na spec da fase 2; nenhuma foi decidida.
