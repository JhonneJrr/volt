# Painel — Entrega 1 da Parte B: o hero vira caixa realizado

Fase de dados do Painel, Parte B (caixa × competência), **Entrega 1 de 2**. A Entrega 2 (data de
competência em todo lançamento) tem brainstorm e spec próprios e **não entra aqui**.

Worktree `contas`, base `origin/master 6a4ede6`. Migrations `0072`/`0073` estão em produção e são
imutáveis; esta fase começa na **`0074`**.

## 1. Intenção (o que o dono pediu, nas palavras dele)

- Fase de dados: *"faz em ordem de prioridade"*; Parte B primeiro.
- Alcance: *"dado de verdade no módulo"* — o Painel só mostra, não inventa número.
- Parte B, abordagem 3 *"completa, em 2 entregas"*: Entrega 1 = o hero mostra caixa de verdade;
  Entrega 2 = competência.
- Cartão: a compra **não** mexe no caixa; a saída é o **pagamento da fatura**.
- Número grande do hero: **saldo realizado do mês**.
- Validar o Painel no ar (item 88) fica para depois da fase de dados inteira.

**Sucesso (1 linha):** o hero deixa de afirmar "regime de caixa" sobre uma soma por vencimento; o
saldo realizado que ele mostra é, por construção e por teste, a variação do conjunto de caixa
(contas com `incluir_no_saldo_geral`, não arquivadas, `tipo <> 'cartao'`), pela mesma definição de
`saldo_efetivado_da_conta` e da projeção de 13 semanas. O TOTAL do bloco Caixa pode diferir quando
cartão está marcado no saldo geral (não ocorre em produção na leitura de 02/10); M1 permanece.

## 2. O defeito que esta entrega fecha (medido em 02/10)

- `totais_do_painel` soma `transacoes` por `data` (que é o **vencimento**, `0068:1845`), sem filtrar
  `efetivada`, transferência fora (`0073:243-276`). O hero e o bloco Resultado leem **exatamente a mesma
  soma** (`modelosDosBlocos.ts:152-153` e `:251-252`).
- O subtítulo do hero diz "regime de caixa · efetivado até <dia>"
  (`subtitulosDoPainel.ts:46`) — falso nos dois pontos: não é caixa e não filtra efetivado.
- Filtrar `efetivada` na soma atual **não conserta**: título com baixa parcial continua
  `efetivada=false` (saldo > 0) com dinheiro já movido, e título pago entra pelo valor de face na data
  do vencimento (`0067:248-271`).
- O único caixa de verdade do app é `saldo_efetivado_da_conta` (`0068:179-212`): lançamento efetivado
  **sem baixa** por `data` + baixas de título por `data_baixa` (principal + juros + multa; desconto não
  move dinheiro). É a **única definição** e é a que o extrato (`lib/extrato.ts`), `posicao_de_caixa` e
  `projecao_de_caixa` já usam.

## 3. Decisões

### 3.1 Do dono
| # | Decisão |
|---|---|
| D1 | Compra no cartão não mexe no caixa; o pagamento da fatura é a saída. |
| D2 | Número-líder = saldo **realizado** do mês. |
| D3 | Entrega 1 só caixa; competência é a Entrega 2. |

### 3.2 Minhas (reportadas, reabrir só se o dono discordar)
| # | Decisão | Custo se errada |
|---|---|---|
| M1 | **Conjunto de caixa** = contas do espaço com `incluir_no_saldo_geral`, não arquivadas, `tipo <> 'cartao'` — o mesmo de `projecao_de_caixa` (`0071:1038-1043`). | Trocar o filtro na função; teste de invariante acusa. |
| M2 | **Transferência interna** (as duas pernas em contas do conjunto **e visíveis ao usuário**) fica fora de entradas e saídas; transferência que **cruza a fronteira** do conjunto (pagamento de fatura: caixa → cartão) conta como saída. A outra perna é testada com o MESMO predicado de escopo: se o cargo enxerga só uma perna, `saldo_efetivado_da_conta` a soma e o hero também (senão o invariante da §7 quebra para esse cargo). | Ajuste de um predicado. |
| M3 | **Escopo** = o do bloco Caixa: o predicado de `transacoes_select` (4 pernas) como em `saldo_efetivado_da_conta`. Cargo com escopo de setor vê o caixa **dos lançamentos que enxerga**, não da empresa. (Corrige o que foi dito na conversa: "mostra a empresa toda" estava errado — a régua do Caixa é por escopo.) | Nenhum: é o comportamento do Caixa. |
| M4 | **A permissão não muda** (revisão de 02/10, ao planejar): o bloco `resultado_caixa` segue com `modulo: null` (o hero é o bloco que nunca some, regra D5 do Painel; com `modulo: 'contas'` um cargo sem `ver_contas` ficaria com Painel vazio). A RPC nova copia a gradação de `totais_do_painel`: qualquer vinculado vê `mes` e `comparacao`; `ver_dre_analises` abre `ano` e `serie`; `ver_contas` abre `a_realizar`. Sem o verbo a chave vale `null`, nunca zero. | Mudar uma guarda. |
| M5 | **Mês corrente:** realizado vai de `início` até `hoje` (`hoje_no_espaco`). **Mês passado:** mês inteiro, sem "a realizar". **Mês futuro:** realizado = 0 e o número-líder passa a ser o **previsto** (rótulo "previsto"). | Texto e um ramo no modelo. |
| M6 | **Sem linha nova no layout do B2:** a linha "Projetado p/ fim do mês" vira "Previsto no fim do mês"; "a realizar R$ x a receber · R$ y a pagar" vai na nota dela. Fidelidade ao mockup (HARNESS §14) preservada. `impeccable` **fica de fora** (§15.2: não há decisão de design nova). | — |
| M7 | `totais_do_painel` **não é alterada** (continua servindo Resultado, a contagem da barra e os Últimos lançamentos). Seus campos `serie`, `ano` e `projecao` ficam sem consumidor depois desta entrega → dívida registrada para a Entrega 2, não removida agora. | Peso morto por uma fase. |

## 4. A regra do dinheiro (contrato)

Seja `C` o conjunto de caixa (M1) e `[de, ate]` uma janela de datas. Para uma linha visível ao usuário
(predicado M3), o **movimento de caixa** é a união de duas pernas, a mesma de `saldo_efetivado_da_conta`:

- **Perna A — direto:** `transacoes` com `conta_id ∈ C`, `efetivada`, **sem** baixa, `data ∈ [de, ate]`,
  valor de face; sinal pelo `tipo`.
- **Perna B — baixas:** `titulo_baixas b` ⨝ `transacoes t` com `b.conta_id ∈ C`, `b.data_baixa ∈ [de, ate]`,
  valor `principal + juros + multa`; sinal pelo `tipo` do título.
- **Exclusão (M2):** sai da soma a linha com `transferencia_id` não nulo cuja **outra perna** está em
  conta de `C` **e passa no mesmo predicado de escopo** (a transferência nasce sem baixa,
  `0068:904-915`, então só a perna A a alcança).
- **Entrada / saída** por `tipo`; `saldo = entradas − saídas`.
- O saldo inicial da conta **não** é movimento.

**Pendente (para o "a realizar"):** `transacoes` com `not efetivada`, `transferencia_id is null`,
`conta_id ∈ C`, `saldo_do_titulo(t.id) > 0`, valor = `saldo_do_titulo` (nunca o face: baixa parcial
conta de novo). Mais a perna A com `data` **futura** (efetivada à frente de hoje).

## 5. Banco — migration `0074`

Função nova `public.fluxo_de_caixa_do_painel(p_espaco uuid, p_competencia date) returns jsonb`,
`security definer`, `set search_path = ''`, `stable`. Uma consulta por bloco (regra da spec do Painel).
Guardas **nesta ordem**: espaço nulo (`22023`), competência nula ou fora do dia 1 (`22023`), depois
vínculo (`p_espaco in (select espacos_meus())`, `42501`) — a mesma de `totais_do_painel`
(`0073:219-221`). Dentro: `ano` e `serie` só com `ver_dre_analises`; `a_realizar` só com `ver_contas`;
sem o verbo a chave vale `null` (M4).

Janelas (todas cortadas em `least(fim, hoje)`; janela com `de > hoje` sai vazia):
`mes`, `ano` (jan → mês ativo), `atual` e `anterior` (de `periodo_de_comparacao(p_competencia, hoje)`,
`0073:85-104` — **mesmo período**, regra D20 já aprovada), e a série de 6 meses.

Retorno:

```json
{
  "competencia": "2026-10-01",
  "hoje": "2026-10-02",
  "mes":      { "entradas_cent": 0, "saidas_cent": 0, "saldo_cent": 0 },
  "comparacao": { "de": "...", "ate": "...", "anterior_de": "...", "anterior_ate": "...",
                  "atual":    { "entradas_cent": 0, "saidas_cent": 0, "saldo_cent": 0 },
                  "anterior": { "entradas_cent": 0, "saidas_cent": 0, "saldo_cent": 0 } },
  "ano":      { "entradas_cent": 0, "saidas_cent": 0, "saldo_cent": 0 },
  "serie":    [ { "mes_ref": "2026-05", "entradas_cent": 0, "saidas_cent": 0 } ],
  "a_realizar": { "a_receber_cent": 0, "a_pagar_cent": 0, "previsto_cent": 0 }
}
```

- `comparacao` é `null` em mês futuro (mesma regra de `0073`); `a_realizar` é `null` em mês **passado**.
- `a_realizar`, mês corrente: `a_receber`/`a_pagar` = pendentes com `data <= fim do mês` (inclui
  atrasados) + perna A futura até o fim do mês, por tipo. Mês futuro: só `data ∈ [início, fim]`.
- `previsto_cent = mes.saldo_cent + a_receber_cent − a_pagar_cent`.
- Valores em centavos `bigint` via `em_centavos(...)`. Tipos inteiros no JSON: o PostgREST de produção
  entrega `numeric` como número (medido 27/09); o leitor faz `Number()`.

**Self-check da migration** (padrão do bloco `DO` de `0073`): a função existe, tem `revoke all ... from
public, anon` + `grant execute ... to authenticated`, cobra `ver_contas` em código, copia as quatro
pernas do predicado, e **cada leitura de `transacoes` dentro dela tem as quatro pernas e o vínculo**.
Segmente o corpo por `(from|join) public\.transacoes <alias>` (qualquer alias), descartando comentários:
o trecho de cada leitura, até a próxima ou o fim, deve conter o predicado completo com o mesmo alias.
Duplicar uma perna em outra leitura não compensa uma ausência; testes de mutação provam isso.
Arquivo de volta `rollback/0074_down.sql` (drop da função).

## 6. Front

| Peça | Mudança |
|---|---|
| `lib/services/painel.ts` | `buscarFluxoDeCaixaDoPainel(espacoId, competencia)` → `rpc('fluxo_de_caixa_do_painel')`. |
| `lib/painel/tipos.ts` | tipo `FluxoDeCaixaDoPainel` (o JSON acima). |
| `lib/painel/leitores.ts` | leitor com `Number()` e recusa de forma errada, como os demais. |
| `lib/painel/chaves.ts` + `lib/hooks/usePainel.ts` | `useFluxoDeCaixaDoPainel(competencia)`, chave própria **com** competência. Invalidação junto com o que já invalida o Painel ao gravar lançamento/baixa. |
| `modelosDosBlocos.ts` | `modeloResultadoCaixa` passa a receber `FluxoDeCaixaDoPainel`. Saldo, entradas e saídas = realizado. Variações por `comparacao` (mesmas métricas/polaridade). `projecao` = `a_realizar`/`previsto`. Série: realizado; 7º ponto do rio = último ponto + `a_receber`/`a_pagar`. Mês futuro: número-líder = previsto. `ano` = realizado acumulado. |
| `CorpoResultadoCaixa.tsx` | troca `useTotaisDoPainel` por `useFluxoDeCaixaDoPainel`; `verContas` e `destino` continuam como hoje. |
| `VistaResultadoCaixa.tsx` | só texto e dados: "Previsto no fim do mês" no lugar de "Projeção fim do mês"; guardas `verContas` / `destino !== null` iguais às de hoje. |
| `VistaResultadoCaixa.tsx` | rótulos: "Previsto no fim do mês" + nota "a realizar …" (M6). Sem linha nova. |
| `subtitulosDoPainel.ts` | hero: `regime de caixa · realizado até sex 02/10`, acrescido de `· o 7º ponto do rio é o previsto até 31/10` **somente quando o modelo tem `projecaoDoRio`** (a realizar presente, série com último ponto e a realizar não zerado); passado: `regime de caixa · mês fechado em 30/09`; futuro: `previsto · mês ainda por vir`. **Resultado:** `DRE gerencial · por vencimento` até a Entrega 2 (hoje diz "por competência", também falso). |
| `resumosDoPainel.ts` | resumo recolhido do hero lê o previsto do modelo novo. |
| `lib/fitaCaixa.ts:9` | comentário que chama `data` de "competência" → "vencimento". |
| `PainelPage.tsx`, `CorpoResultado.tsx`, `CorpoUltimosLancamentos.tsx` | **não mudam** (seguem em `totais_do_painel`). |
| `types/database.ts` | assinatura da função nova. |

## 7. Provas

**Invariante central (teste no PGlite, padrão de `migration-0073-contas-comercial-vendas.spec.ts`):**
para o conjunto `C` e o mês `M` já fechado,
`mes.saldo_cent == Σ_{c∈C} saldo_efetivado_da_conta(c, fim(M)) − Σ_{c∈C} saldo_efetivado_da_conta(c, início(M) − 1 dia)` (em centavos).
Roda para o dono (escopo tudo), **cargo de setor e escopo próprios**, no mês corrente e no mês
fechado, com âncora positiva da linha do escopo — as duas funções aplicam o mesmo predicado.

**Casos do banco** (cada um com expectativa de entrada, saída e saldo, e **âncora positiva**: o caso
prova que o número que deveria entrar entrou, não só que o errado ficou de fora — lição dos verdes
falsos):
1. Lançamento pago à mão sem título (perna A).
2. Título com baixa total e com baixa parcial (parcial: só o baixado entra; o resto vai a `a_realizar`).
3. Baixa com juros, multa e desconto (desconto não entra; juros e multa entram).
4. Transferência entre duas contas do conjunto (some) e pagamento de fatura (caixa → cartão: conta
   como saída).
5. Compra no cartão (não entra).
6. Conta arquivada e conta com `incluir_no_saldo_geral = false` (fora).
7. Mês corrente (corte em hoje), passado (sem `a_realizar`), futuro (realizado 0, só previsto). No PGlite,
   fixe temporariamente `public.hoje_no_espaco(uuid)` em dia 1 e último dia do mês, guardando
   `pg_get_functiondef` antes e restaurando em `finally`; asserte realizado, `a_realizar` e `comparacao`.
8. Lançamento efetivado com data futura (entra em `a_realizar`).
9. Sem vínculo → `42501`; espaço/competência nulos → `22023`; competência fora do dia 1.
10. Cargo de setor não enxerga linha de outro setor nem a perna A/B dela. `sem_setor`: com
    `empresaDoPainel(db, nome, { semSetores: true })` vê linha nula de outro autor; com setores, não vê.
    Âncora positiva nos dois. Invariante do mês fechado também para setor e próprios.
11. Gradação do verbo: cargo só com vínculo → `mes` e `comparacao` presentes, `ano`, `serie` e `a_realizar` nulos; com `ver_dre_analises` abre `ano` e `serie`; com `ver_contas` abre `a_realizar`.
12. Cargo que enxerga só UMA perna de transferência interna: a perna entra, e o invariante da §7 fecha para ele.

**Unit (front):** modelo do hero para mês corrente / passado / futuro; leitor recusa forma errada;
subtítulos com e sem a frase do 7º ponto (âncora positiva nos dois); invalidação da chave
`[...CHAVE_PAINEL, espacoId, 'fluxo', competencia, hoje]` pelo mesmo caminho dos totais, com exceção
`META_NAO_INVALIDA_PAINEL` provada; `registroDeBlocos` NÃO muda (`resultado_caixa` segue `modulo: null`).

**Browser (modo token): UMA spec de fumaça** do hero — abre o Painel com `fluxoExemplo()`, confere
número-líder e rótulo "regime de caixa · realizado até". O teste existente do rio em `painel-hub`
usa `fluxoDoB2()` e trava o recorte "1–26/09 vs 1–26/08". Cargo sem `ver_contas` mantém o hero, mas não renderiza a linha de previsto nem
anuncia o 7º ponto; sem série a frase também some. O fino visual o dono valida à mão no roteiro final da fase.

**Specs existentes a migrar** (assertam o que muda): `painel-modelos`,
`painel-resumos`, `painel-vistas-caixa`, `painel-leitores`, fixtures `painelB2.ts` /
`painelRespostas.ts` / `painel-fabricas.ts`. Teste que trava texto de subtítulo ou de módulo `null`
muda com a regra; teste de forma de HTML frágil → propor corte, não gastar rodada.

## 8. Fora do escopo e dívidas a registrar

- **Entrega 2 — competência:** data de competência em `transacoes`, formulário, Faturamento/pedidos,
  DRE, Análises, Orçamento e Resultado por competência. Spec própria.
- `totais_do_painel.serie|ano|projecao` sem consumidor (M7) — remover na Entrega 2.
- Bloco **Caixa**: `resumo_de_contas` soma `efetivado_cent` por `entra_no_total`
  (= `incluir_no_saldo_geral`), que **inclui cartão** se a conta de cartão estiver marcada
  (`0073:520-524`); `projecao_de_caixa` exclui cartão. **Medido em produção (02/10, leitura):** a
  única conta de cartão do banco tem `incluir_no_saldo_geral = false`; não há transferência nem
  baixa de título em nenhuma empresa (478 transações, 0 com `transferencia_id`, `titulo_baixas`
  vazia). Hoje o hero só enxerga a perna A. A divergência potencial do Caixa vira dívida de
  produto, não conserto desta fase.
- Compra no cartão fora do caixa significa que a **categoria** dela só aparece no DRE (Entrega 2 /
  Resultado); o caixa mostra o pagamento da fatura como uma saída só.
- Fita "Últimos lançamentos" continua por `data` (vencimento): é lista de lançamentos, não caixa.

## 9. Riscos

- **R1 — Predicado de escopo** em função `security definer`: foi o furo recorrente das fases
  anteriores. Mitigação: o self-check de §5 por trecho de cada leitura, com mutações de cada perna, compensação e alias; teste 10 de §7.
- **R2 — Pagamento de fatura** (RESOLVIDO na leitura de 02/10): `pagar_fatura_de_cartao` paga como
  transferência de duas pernas, saída na conta de origem e entrada na conta do cartão, nascendo
  efetivadas e sem data futura (`0068:1029-1107`, `0069:510`). A perna do cartão fica fora de `C` e a
  de origem dentro, então M2 conta o pagamento como uma saída só. Teste 4 de §7 prova.
- **R3 — Número muda de repente** para quem já via o hero (passa de "por vencimento" a "realizado"):
  é o ponto da entrega; o roteiro do item 88 precisa de passo novo ("o saldo do hero bate com a
  variação do caixa") — entra no `PENDENTE-DO-DONO.md` ao fechar a fase.
- **R4 — Hero para quem não tem `ver_contas`:** continua aparecendo (M4), com `mes` e `comparacao`.
  O saldo realizado dele é a soma dos lançamentos que enxerga, sem expor conta nenhuma.

## 10. Critério de pronto

Migration `0074` + down escritas, self-check verde, invariante §7 verde para dono, setor e próprios (corrente e fechado), hero lendo a
RPC nova, subtítulos honestos, lint + `tsc` limpos, unit das funções tocadas e a spec de fumaça verdes.
**Aplicar a `0074` em produção e publicar: só com a palavra do dono**, pelo roteiro de toda migration
do projeto (pré-voo, ensaio a seco, pooler em sessão, instrução por instrução, prova por comportamento).
