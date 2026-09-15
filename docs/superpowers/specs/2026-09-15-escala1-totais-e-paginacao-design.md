# Escala 1 — o número vem do banco, a lista vem paginada

> **Não é setor do `docs/MAPA-DE-PROCESSOS.md`.** É uma fase de **segurança do que
> já está no ar**, decidida pelo dono na reunião de 15/09/2026, junto do plano Pro
> do Supabase (que é ato dele) e da publicação do Suporte (feita no mesmo dia).
>
> **O defeito que ela conserta:** o PostgREST corta a resposta em **1.000 linhas
> sem erro nenhum**, e **nenhuma** das 34 leituras de lista do repositório usa
> `.range()`. Pior: **nenhuma tela de dinheiro agrega no banco** — Painel, DRE,
> Pendências, Carteira e Pedidos somam a lista crua no navegador. Passando de
> 1.000 linhas, **o número na tela fica errado, calado**.
>
> **Base:** worktree `escala`, branch `worktree-escala`, nascida de
> `origin/master` @ `35bbef4` (Fiscal e Suporte já em produção).
> **Migrations desta fase: `0065` em diante** (a `0064` é do Suporte; dívida 242).
> **Data:** 15/09/2026. **Levantamento que a originou:**
> `scratchpad/risco-truncamento.md`, medido no HEAD `35bbef4`.

---

## Sumário

| § | Assunto |
|---|---|
| 1 | Escopo — a decisão do dono e o tamanho declarado |
| 2 | 🔴 A pesquisa de mercado, com fonte |
| 3 | Arquitetura — as três perguntas |
| 4 | Os números que vêm do banco (`0065`) |
| 5 | A paginação das listas |
| 6 | Contrato de front: services, hooks e telas |
| 7 | Permissão, RLS e desempenho |
| 8 | Verificação |
| 9 | Aplicação em produção |
| 10 | Riscos |
| 11 | Dívidas que a fase abre |
| 12 | Assumido, revisar |
| 13 | O que o dono não decidiu |
| 14 | Roteiro manual do dono |

---

## 1. Escopo

### 1.0 A decisão

Na reunião de 15/09 o dono escolheu, entre três opções, a **completa**:
**agregação no banco para as telas de dinheiro + paginação com contagem nas 19
leituras de risco alto e médio.** As alternativas menores ("só os números" e "só
as 10 piores") foram recusadas por ele.

### 1.1 O que a fase cobre

1. **Todo total de tela passa a ser calculado no Postgres.** Painel (Volt
   Empresa), DRE, Pendências, Carteira e Pedidos. O navegador **exibe**, não soma.
2. **Toda lista que cresce com o uso passa a ser paginada**, com ordenação
   estável, contagem vinda do banco e um jeito claro de pedir a próxima página.
3. **Nenhum número de tela pode depender de uma lista que o PostgREST possa
   cortar.** Esta é a regra que a fase instala, e ela vale para toda fase futura.

### 1.2 O que fica FORA, com motivo

| Fora | Motivo |
|---|---|
| As **15 leituras de risco baixo** (setores, cargos, categorias, itens de uma fatura, aditivos de um contrato…) | Teto natural de dezenas de linhas. Ganham só o `.limit()` de rede (§5.4), não paginação de tela |
| **Materialized view / data warehouse** | O mercado usa quando o volume justifica; aqui o volume ainda é pequeno e a `security definer` com `espaco_id` resolve. Fica registrado em §11 como o caminho se o tempo de resposta passar do teto de §7.3 |
| **Plano Pro do Supabase** | Ato do dono (backup e fim da pausa). Não é código |
| **Infinite scroll** nas telas | A fase entrega "carregar mais" e "página N"; rolagem infinita é decisão de UI que o dono pode pedir depois |

### 1.3 O tamanho, declarado

- **Uma migration, `0065`**, com **7 a 9 funções de agregação** `security
  definer`, todas com `espaco_id` obrigatório.
- **19 funções de service** mudam de assinatura (paginação).
- **~10 telas** passam a ler o total da RPC em vez de somar.
- **Nenhuma tabela nova.** Nenhuma coluna nova, salvo índice.
- É uma fase **comparável à Fiscal em SQL** e **menor em telas**.

---

## 2. 🔴 A pesquisa de mercado

### 2.1 Paginação

- **Offset × keyset:** `OFFSET/LIMIT` degrada para O(n) na profundidade e pode
  **pular ou repetir linha** quando o dado muda entre páginas; keyset (cursor)
  mantém custo constante e é imune a isso, exigindo índice na ordenação.
  [Stacksync — keyset vs offset vs cursor](https://www.stacksync.com/blog/keyset-cursors-postgres-pagination-fast-accurate-scalable) ·
  [SupaExplorer — use cursor-based](https://supaexplorer.com/best-practices/supabase-postgres/data-pagination/)
- **A régua prática:** começar por offset com `count: 'estimated'` e migrar para
  cursor quando houver profundidade ou rolagem infinita.
  [Makerkit — pagination no Supabase](https://makerkit.dev/blog/tutorials/pagination-supabase-react)
- **Contagem:** `exact` quando a precisão importa, `estimated` em tabela grande.

### 2.2 Totais

- **Agregar no banco, não no cliente**, é a prática dos ERPs: uma única versão da
  verdade, em vez de cada tela somar seu recorte.
  [CBIZ — dashboards e KPIs no ERP](https://www.cbiz.com/insights/article/dashboards-and-kpis-unlocking-the-power-of-your-erp-system)
- **Dashboard operacional** pede dado ao vivo; **executivo** aceita agregado
  periódico. O Painel do Volt é operacional: vai ao vivo, sem cache de dia.
  [Bizowie — ERP reporting](https://bizowie.com/erp-reporting-tools-explained-from-dashboards-to-predictive-insights)

### 2.3 O que isso decide aqui

- **Totais:** RPC de agregação, sempre. Sem exceção nas telas de dinheiro.
- **Listas:** **offset com contagem exata** nesta fase (o volume atual é pequeno e
  a tela precisa de "página 3 de 12"), com **ordenação estável obrigatória** e o
  caminho para keyset registrado como dívida. Exceção: a **fila do Suporte** e o
  **extrato de lançamentos** nascem com **keyset**, porque são as duas listas em
  que o mercado usa "carregar mais" e em que a inserção concorrente é frequente.

---

## 3. Arquitetura

**P1 — De onde vem um número?** Da RPC. Uma função por família de número, com
`espaco_id` obrigatório e o mesmo filtro que a lista da tela usa. A tela nunca
soma coluna de lista.

**P2 — Como a tela pede uma lista?** `listarX(filtro, pagina)`. `pagina` é
`{ tamanho, offset }` ou `{ tamanho, depois }` (keyset). A resposta é sempre
`{ linhas, total, temMais }` — nunca um array pelado, porque array pelado é
exatamente o que esconde o corte.

**P3 — Como impedir a volta do defeito?** Três redes:
1. Toda função de lista **declara** `.limit()` ou `.range()`; um teste unitário
   varre `services/` e falha se algum `.select()` de lista não tiver.
2. Toda tela de dinheiro lê `total` da RPC; um teste varre as telas listadas em
   §4 e falha se voltar a aparecer `reduce` sobre lista de transação.
3. A regra entra no `CLAUDE.md` do projeto, em uma linha.

```
tela ── total ──> RPC de agregação (0065)      ← o número
   └── linhas ──> service paginado (.range)    ← a lista
                       └── count exato/estimado
```

---

## 4. Os números que vêm do banco (`0065`)

Todas `security definer`, `set search_path = ''`, `espaco_id` **obrigatório e
validado** contra o vínculo de quem chama (`coalesce(...)` na doutrina do nulo),
retorno `jsonb`, e **sem** `SETOF` de linha crua.

| Função | Atende | Argumentos | Devolve |
|---|---|---|---|
| `totais_do_painel` | Painel do Empresa | espaço, competência | entradas, saídas, resultado, acumulado do ano, a pagar, a receber, nível do reservatório |
| `totais_de_pendencias` | Pendências | espaço, tipo, referência | total por tipo e **por faixa de vencimento** (vencido, 7, 15, 30, depois) |
| `dre_do_periodo` | DRE | espaço, início, fim | a cascata inteira por grupo e categoria |
| `gasto_por_setor` | Painel/Empresa | espaço, período | valor por setor, já com o total |
| `orcado_versus_realizado` | Orçamento | espaço, competência | orçado, realizado e saldo por centro |
| `saldo_da_carteira` | Carteira (pessoal) | espaço | saldo por tipo de ativo e o geral |
| `totais_de_pedidos` | Comercial | espaço, filtro | total aprovado, em aberto e a contagem |
| `total_guardado_em_metas` | Análises (pessoal) | espaço, meta opcional | guardado, meta e o quanto falta |

**Regras que valem para as oito:**
- **Dinheiro em centavos inteiros** no retorno (`bigint`), como o resto do repo.
- **Mesma definição de "efetivada", "vencido" e "competência"** que a tela usa
  hoje: a fase **não muda regra de negócio**, só muda onde a conta roda. 🔴 Cada
  função nasce com um caso que compara o resultado dela com a soma equivalente
  feita no teste, sobre o mesmo dado — é assim que se prova que o número **não
  mudou**.
- **`stable`**, nunca `volatile`, para o Postgres poder reusar o plano.

---

## 5. A paginação das listas

### 5.1 O contrato

```ts
type Pagina = { tamanho: number; offset?: number; depois?: string | null };
type Lista<T> = { linhas: T[]; total: number; temMais: boolean };
```

- `tamanho` **obrigatório**, com teto de 200 e padrão de 50.
- `offset` para as listas de tabela com "página N".
- `depois` (keyset) para a **fila do Suporte** e o **extrato de lançamentos**: é o
  valor da chave de ordenação da última linha vista.
- `total` vem do `count` do PostgREST: **exato** nas listas de risco médio,
  **estimado** nas de risco alto quando o `count` exato passar do teto de §7.3.
- `temMais` sai do `Content-Range`, não de "veio menos que o tamanho".

### 5.2 Ordenação estável, obrigatória

Toda lista paginada ordena por **coluna com empate desfeito pelo `id`**
(`order('criado_em', desc).order('id', desc)`). Sem isso, offset repete e pula
linha, que é o defeito que a paginação deveria consertar.

### 5.3 As 19 que mudam

**Alto (10):** `listarTransacoes`, `listarFaturasDoCliente`,
`listarFaturasDoPeriodo`, `listarCobrancasFaturaveis`, `listarFila` (keyset),
`listarPedidos`, `listarAportes`, `listarMensagens`, `listarInteracoes`,
`listarApontamentos`.

**Médio (9):** `listarClientes`, `listarContratos`, `listarProjetos`,
`listarOportunidades`, membros do espaço, `listarMetas`, `listarOrcamentos`,
`listarAtivos`, `listarFechamentos`.

### 5.4 As 15 de risco baixo

Não ganham UI de paginação, mas ganham **`.limit(200)` explícito** e um comentário
de uma linha dizendo por que 200 basta. Assim o corte, se um dia acontecer, é
**nosso e declarado**, não do PostgREST e silencioso.

---

## 6. Contrato de front

- **Service:** devolve `Lista<T>`; nunca `T[]`.
- **Hook:** `useInfiniteQuery` do TanStack nas duas listas keyset; nas demais,
  `useQuery` com a página no `queryKey`, mais `placeholderData` para a página não
  piscar.
- **Tela:** rodapé padrão com "**N de M**", "Anterior/Próxima" ou "Carregar mais",
  e **o total sempre vindo da RPC**, nunca da soma das linhas carregadas.
- **Estado vazio e estado de fim de lista** com texto próprio ("Fim da lista" ≠
  "Nada encontrado").
- **A regra de ouro, escrita no `CLAUDE.md`:** *nenhum total de tela sai de
  `reduce` sobre lista vinda do PostgREST.*

---

## 7. Permissão, RLS e desempenho

### 7.1 Permissão

As funções de agregação são `security definer`: elas **precisam** repetir a
alçada que a RLS faria por linha. Cada uma valida o vínculo com o espaço e aplica
o **escopo do cargo** (`tudo` / `setor` / `proprios`) com a mesma função que as
fases anteriores usam, dentro de `coalesce(..., false)`. 🔴 **Um caso por função
prova que o número de um usuário de escopo `setor` é MENOR que o do dono** — se
for igual, a agregação está vazando dado de outro setor.

### 7.2 Índices

Cada ordenação estável nova precisa do índice correspondente
(`(espaco_id, criado_em desc, id desc)` e similares). A migration cria os que
faltarem; o plano mede antes com `explain` e registra o que achou.

### 7.3 Teto de resposta

Nenhuma RPC de agregação pode passar de **300 ms** no volume de teste (§8.3).
Passando, a fase registra a dívida de materialized view em vez de improvisar.

---

## 8. Verificação

### 8.1 Asserções da migration

RLS e grants das funções novas; `search_path = ''` em todas; nenhuma função de
agregação sem `espaco_id` no argumento; `execute` só para `authenticated`.

### 8.2 PGlite

Para cada função: o número bate com a soma feita no teste sobre o mesmo dado
(**âncora positiva**); o escopo `setor` devolve menos que o `tudo` (**negativa
com âncora**); espaço alheio devolve zero, nunca erro vazado; período sem
movimento devolve zero e não nulo.

### 8.3 Volume — a prova que a fase existe para dar

Um seed de **5.000 transações** num espaço de teste, e então:
- a lista volta **exatamente** o tamanho pedido, e a soma das páginas cobre o
  total sem repetir nem pular linha (percorre todas as páginas e compara o
  conjunto de ids com o `count`);
- o total da RPC **bate com a soma das 5.000**, e é o mesmo número que a tela
  mostra;
- 🔴 **o caso que falha hoje:** sem a fase, o mesmo seed faz o total da tela
  divergir da soma real — o teste registra os dois números.

### 8.4 Unit e fumaça

Unit nas puras de paginação (cálculo de páginas, "tem mais", rótulo "N de M").
**Um** smoke de browser: lista com duas páginas, o rodapé mostrando o total da
RPC e o "carregar mais" trazendo a segunda página.

---

## 9. Aplicação em produção

`0065` sozinha, instrução por instrução, com foto de antes e depois (funções,
grants, índices). **Migration primeiro, deploy depois**, com a janela curta: no
intervalo, a tela antiga continua somando no cliente — o que já é o
comportamento de hoje, então a janela não piora nada.

---

## 10. Riscos, em ordem de dano

| # | Risco | Rede |
|---|---|---|
| R1 | 🔴 A agregação `security definer` **vazar dado de outro setor ou de outro espaço** — é o risco de segurança da fase | caso por função com escopo `setor` e espaço alheio |
| R2 | 🔴 O número **mudar** ao migrar para o banco (regra de "efetivada"/"vencido" reinterpretada) e ninguém notar | caso que compara RPC × soma do teste sobre o mesmo dado |
| R3 | Offset repetindo ou pulando linha sem ordenação estável | ordenação com desempate por `id` + caso de travessia completa |
| R4 | Tela nova voltar a somar no cliente | teste que varre as telas e falha |
| R5 | `count: 'exact'` ficar lento em tabela grande | teto de §7.3 e a troca para `estimated` declarada |
| R6 | Keyset com filtro que muda no meio da rolagem | o cursor carrega o filtro; mudou o filtro, a lista reinicia |

---

## 11. Dívidas que a fase abre

| # | Dívida |
|---|---|
| 245 | Keyset nas demais listas de risco alto (a fase entrega só nas duas) |
| 246 | Materialized view para o Painel, se o teto de 300 ms cair |
| 247 | `count: 'estimated'` precisa de `ANALYZE` em dia; sem autovacuum ajustado, o "N de M" erra para mais |
| 248 | Rolagem infinita, se o dono quiser trocar o "carregar mais" |
| 249 | As 15 leituras de risco baixo seguem sem UI de paginação |

---

## 12. Assumido, revisar

1. **Página de 50, teto de 200.** É o padrão de mercado para tabela densa; não é
   pedido do dono.
2. **Offset como regra e keyset nas duas listas citadas.** A alternativa seria
   keyset em tudo, ao custo de perder o "página N de M".
3. **Contagem exata como padrão**, com `estimated` só ao estourar o teto.
4. **O Painel continua ao vivo**, sem cache. Um dashboard executivo aceitaria
   agregado de hora em hora; o do Volt é operacional.
5. **As oito funções de §4** são o recorte que cobre as telas de dinheiro de hoje;
   se aparecer uma nona tela somando no cliente, ela entra na fase.

## 13. O que o dono não decidiu

1. **Tamanho de página** que ele prefere ver (50 é a minha escolha).
2. Se quer **"carregar mais"** ou **rolagem infinita** na fila do Suporte.
3. Se aceita **contagem estimada** quando a exata ficar lenta — o "N de M" passa a
   ser aproximado em tabela muito grande.

## 14. Roteiro manual do dono

1. Abrir o Painel e conferir que os números **não mudaram** em relação ao dia
   anterior. 🔴 **PARE se qualquer total mudar** — a fase não podia mudar número.
2. Abrir Pendências e conferir "A pagar"/"A receber" contra o extrato.
3. Numa lista grande, ir até a última página e voltar: nenhuma linha repetida,
   nenhuma faltando.
4. Com um usuário de escopo `setor`: **PARE A FASE se o total do Painel dele for
   igual ao do dono** — é vazamento entre setores.
5. Na fila do Suporte, carregar mais duas vezes e conferir que não repete chamado.
