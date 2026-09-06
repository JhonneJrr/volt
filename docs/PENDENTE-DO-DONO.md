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

### 12. Aplicar a `0058` em produção (Contratos fase 2, T11)

**O que fazer:** aplicar `supabase/migrations/0058_contratos_fase2.sql`
(40 instruções) pelo pooler, instrução por instrução, **fora do expediente** —
ela tem um `drop function` de `encerrar_contrato` seguido de `create` e
**reconcessão** de `EXECUTE`, e a função é chamada pela tela hoje em produção
(fase 1 de Contratos). A janela entre o `drop` e o `grant` é onde uma chamada
concorrente levaria `42883`.

**Por que só você:** aplicação em produção exige sua autorização explícita na
hora — este plano não é autorização (Global Constraints da fase).

**Custo de não fazer:** nenhum — a fase 2 fica só implementada, sem os dois
microprocessos (`6.5`, `6.6`) ativos.

🔴 **A ORDEM É MIGRATION PRIMEIRO, DEPLOY DEPOIS.** Enquanto a `0058` não
estiver aplicada, **não publique o front desta fase** (nenhum `git push` foi
feito): o `count` embutido `cobrancas:contrato_cobrancas(count)` que entrou em
`COLUNAS` (`services/contratos.ts`, T3) faz a consulta da **lista de contratos
inteira** apontar para uma tabela que ainda não existe, e o PostgREST responde
`PGRST200` ("could not find a relationship") — código que **não** está entre
os cinco que `ehTabelaAusente` trata. Não é a seção 5 (plano de cobrança) que
degradaria: **é a lista inteira de contratos que sumiria**.

⚠️ **Se você decidir publicar o front ANTES de aplicar a `0058`**, a única
saída é tirar o embed do `count` de `COLUNAS` e o selo "sem plano" de
`ContratosPage.tsx` antes do push — e eles voltam depois, junto da migration.
**Não** é estender `ehTabelaAusente` com `PGRST200`: isso faria a lista inteira
sumir em silêncio, pior que um selo a menos.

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

⚠️ **A número 8 é a que mais alcança o futuro:** um `where status = 'vigente'`
cru numa fase futura fatura contrato que ainda não começou.

⚠️ **Das novas (13–21), as três que mais mudam o produto, na ordem que a spec
manda revisar primeiro: a 13** (aditivo exige contrato em curso), **a 14** (o
plano não aparece no financeiro) **e a 15** (a lista sem coluna de total). **A
16 é a mais barata de reverter hoje e a mais cara depois** — decida-a antes de
qualquer fase de Faturamento.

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
`contrato_cobrancas` nasceu na fase 2 de Contratos (06/09), **implementada e
não aplicada** (item 12 acima). Faturamento só encontra a régua pronta depois
da `0058` estar em produção.

**Ordem que respeita a dependência:** Contratos fase 2 (aplicar `0058`) →
Faturamento → Fiscal → Suporte → Renovação e CS.

✅ **A pergunta sobre contrato cancelado antes de vigorar foi resolvida em
06/09** (dívida 179 do `ROADMAP-EMPRESA.md`): o alcance do cancelamento
depende de `v_ja_vigorou`. Não é mais pendência.
