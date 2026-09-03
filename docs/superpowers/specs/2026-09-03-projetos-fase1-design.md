# Projeto — ficha de investimento × retorno (fase 1: simular)

**Data:** 2026-09-03 · **Microprocessos:** `1.6` decisão de investimento
(`docs/MAPA-DE-PROCESSOS.md:49`) e `7.7` encerramento e margem
(`docs/MAPA-DE-PROCESSOS.md:64`) · **Caminho:** arquitetural (tabela e
migration novas + restruturação de uma aba), exploração de schema em 03/09,
decisões do dono via AskUserQuestion em 03/09.

## 1. Por que

Na apresentação de 02/09 o cliente pediu, com estas palavras: *"queria poder
colocar o valor investido em um projeto e ver quanto dá pra lucrar com ele"*.

O setor **7 — Operações (projetos e OS)** do mapa não tem **nenhuma** cobertura
hoje. O que mais chega perto é o `2.4` "rentabilidade por contrato", e o próprio
mapa o marca como **proxy declarado** (`docs/MAPA-DE-PROCESSOS.md:33`): o que
existe é resultado por **setor** (`PainelDeFatos.tsx:104-153`,
`GastoPorSetor.tsx:145`), não por projeto. Esta fase abre o setor 7 pela porta
mais barata que responde ao pedido — uma ficha que **simula**.

## 2. Decisões (03/09, AskUserQuestion — não re-litigar)

| Pergunta | Decisão |
|---|---|
| Escopo desta fase | **Simular**: os dois números são DIGITADOS. `transacoes` não é tocada. "Medir" (carimbar `transacoes.projeto_id`) é fase 2 — §9 |
| Onde Projeto se encaixa no cadastro | **Transversal**: sem `setor_id`, sem RLS de escopo por setor |
| Nome da entidade e rótulo na UI | **"Projeto"** |
| Como o lucro aparece | **R$ e % juntos**: saldo previsto = receita prevista − investido; margem = saldo ÷ receita prevista (só quando receita > 0) |
| Onde mora | Dentro da aba **Orçamento**, que passa de dois cartões empilhados para **três sub-abas** (Gasto \| Receita \| Projetos), com transição |

### 2.1 Decisões tomadas nesta spec (com o porquê)

| Pergunta | Decisão | Por quê |
|---|---|---|
| Quem escreve um projeto | **Só o dono** cria/edita/apaga. **Qualquer membro do espaço lê.** Sem verbo de cargo novo | §4 |
| Datas e estado | `data_inicio` e `data_fim` opcionais; **sem enum de status**. A UI deriva "encerrado" de `data_fim is not null and data_fim <= hoje` | Estado derivado nunca diverge do dado. Um enum exigiria gatilho de reconciliação, como `metas.status` já exigiu (0017) — custo desproporcional |
| Encerrado some da lista? | **Não.** Continua na lista, na mesma ordem, com um selo visual | Ele é justamente o histórico que responde "esse projeto deu lucro?" |
| Volume / busca / paginação | **Lista simples**, sem busca nem paginação | Empresa pequena: uma a duas dezenas de projetos. Fica um comentário no componente dizendo que isso cresce |
| Nome único por espaço? | **Não** (diverge de `setores`, que tem `uq_setores_nome_por_espaco`, 0030:67-68) | Setor é eixo de cadastro; projeto é evento no tempo. "Obra Cliente X" pode existir duas vezes em anos diferentes, e barrar isso seria erro sem conserto pelo produto |

## 3. Schema — migration `0051_projetos.sql`

A mais alta hoje é `supabase/migrations/0050_cargo_admin_protegido.sql`, então a
nova é a **0051**, com rollback em `supabase/migrations/rollback/0051_down.sql`
(convenção do diretório).

Molde: `0030_setores_e_cargos.sql`, bloco a bloco. **Arquivo em ASCII puro** —
sem acento nos comentários nem nos `comment on` (é o que a 0030 faz, e é a
defesa contra a armadilha da 0018: acento em migration vai como escape Unicode
ou não vai).

### 3.1 Bloco A — a tabela

```sql
create table if not exists public.projetos (
  id               uuid          primary key default gen_random_uuid(),
  espaco_id        uuid          not null references public.espacos (id) on delete cascade,
  nome             text          not null,
  valor_investido  numeric(14,2) not null default 0 check (valor_investido >= 0),
  receita_prevista numeric(14,2) not null default 0 check (receita_prevista >= 0),
  data_inicio      date,
  data_fim         date,
  criado_em        timestamptz   not null default now(),
  constraint projetos_nome_nao_vazio check (length(btrim(nome)) > 0),
  constraint projetos_valores_nao_nan check (valor_investido <> 'NaN'::numeric
                                         and receita_prevista <> 'NaN'::numeric),
  constraint projetos_periodo_coerente check (data_fim is null or data_inicio is null
                                              or data_fim >= data_inicio)
);
```

Cada escolha:

- **`numeric(14,2)`**, o mesmo tipo de `orcamentos.limite` e `metas.valor_alvo`
  (`supabase/schema.sql:242,257`). Dinheiro nunca em float.
- **`projetos_valores_nao_nan`**: em `numeric`, `NaN >= 0` é **verdadeiro** — o
  `check (>= 0)` sozinho não barra NaN. É exatamente a rede que a 0017 teve de
  pôr em `metas` (`schema.sql:270`, `NOT VALID` lá porque veio sobre dado
  legado), e aqui ela nasce validada.
- **`default 0`**: dá para cadastrar o projeto antes de saber os dois números.
  A ficha mostra "R$ 0,00" honestamente, não um campo obrigatório artificial.
- **Sem `atualizado_em`**: `setores`/`cargos` (0030) também não têm. O gatilho
  `set_atualizado_em` é aplicado por uma lista fixa de tabelas
  (`schema.sql:449`) que não inclui as tabelas novas — uma coluna
  `atualizado_em` sem gatilho seria uma coluna que **mente**.
- **`on delete cascade` no `espaco_id`**: apagar a empresa leva os projetos,
  como em `setores` (0030:57).

### 3.2 Bloco B — índices

```sql
-- Alvo da FK COMPOSTA da fase 2 (`transacoes.projeto_id`). Mesmo papel do
-- uq_setores_espaco_id da 0030:70-72: sem ele, a FK de uma coluna so deixaria
-- um lancamento apontar para projeto de OUTRO espaco.
create unique index if not exists uq_projetos_espaco_id
  on public.projetos (espaco_id, id);

-- Ordem da lista: mais recente primeiro.
create index if not exists idx_projetos_espaco_criado
  on public.projetos (espaco_id, criado_em desc);
```

O `uq_projetos_espaco_id` **não serve a nada nesta fase** — entra agora porque
custa uma linha, não muda comportamento nenhum, e evita que a fase 2 precise de
uma migration só para criá-lo. É o precedente literal da 0030:70-72, que criou
o índice de `setores` para ser alvo da 0031.

### 3.3 Bloco C — RLS, e Bloco D — grants

Cópia estrutural da 0030:115-168, trocando o nome da tabela:

```sql
alter table public.projetos enable row level security;

drop policy if exists projetos_select on public.projetos;
create policy projetos_select on public.projetos
  for select to authenticated using (espaco_id in (select public.espacos_meus()));

drop policy if exists projetos_insert on public.projetos;
create policy projetos_insert on public.projetos
  for insert to authenticated
  with check (espaco_id in (select public.espacos_meus_como_dono()));

-- update e delete: mesmo predicado do insert, com USING e WITH CHECK explicitos
-- (blindagem, nao conserto -- ver o CLAUDE.md sobre WITH CHECK omitido).

grant select, insert, update, delete on public.projetos to authenticated;
revoke all on public.projetos from anon;
```

Os grants vão **depois** de qualquer martelo, no mesmo bloco (regra do
`CLAUDE.md`, comentada na 0030:159-164). Aqui não há revoke de coluna: quem
recorta é a RLS.

## 4. RLS — o raciocínio, e por que não há verbo novo

**Ler: qualquer membro do espaço. Escrever: só o dono.** É literalmente o que a
0030:108-114 decidiu para `setores`/`cargos`, e pelo mesmo motivo prático: a
tela precisa listar para todo mundo, mas o cadastro é do dono.

Por que **não** um verbo `gerir_projetos`:

1. Custa **duas migrations**. `alter type ... add value` não pode ser usado na
   mesma transação em que o valor foi criado (55P04) — está escrito no
   cabeçalho da `0042_verbos_de_gestao.sql:4-10`.
2. `permissoes.spec.ts` reprova verbo sem mecanismo real (a doutrina está na
   0030:11-16: *"checkbox que não governa nada é promessa falsa"*). O mecanismo
   aqui é uma tela de cadastro que o dono usa uma vez por projeto.
3. **É reversível barato**: abrir a escrita depois é UMA migration que reescreve
   três policies. Nenhum dado migra, nenhuma coluna nasce. O caro seria o
   contrário — nascer com verbo e ter de removê-lo do enum.

Por que a **leitura é ampla**, e o que isso significa:

- Projeto não tem dado pessoal. A regra dura do `CLAUDE.md` ("RLS é por LINHA,
  não por coluna", que obrigou a RPC `membros_do_espaco` para não vazar CPF
  junto com o nome) **não se aplica**: aqui a linha inteira pode ser lida.
- **Consequência a assumir por escrito:** como Projeto é transversal (decisão
  2), um funcionário com cargo de escopo `setor` — que só enxerga os
  *lançamentos* do setor dele — **vê todos os projetos da empresa**. Isso é
  desenho, não vazamento: informação estratégica agregada, sem nome de pessoa e
  sem lançamento individual. Se um dia virar problema, o conserto é o mesmo de
  sempre (uma coluna de escopo + policy), não uma reforma.
- `metas.responsavel_id` (0038:129-141, decisão explícita em 0038:61-69) é o
  precedente mais próximo do que se recusa aqui: metadado de exibição que **não
  entra em policy nenhuma**. Nesta fase, projeto inteiro é desse tipo.

`transacoes` não é tocada, então nenhum recorte de visibilidade existente muda.

## 5. UI

### 5.1 `OrcamentoPage.tsx` passa a ter três sub-abas

Hoje ela empilha dois `OrcadoXRealizado` (`OrcamentoPage.tsx:44-51`, commit
local `3cd99f1`). Passa a ter uma barra de sub-abas **Gasto \| Receita \|
Projetos**, com um painel montado por vez.

O mecanismo é o que `PendenciasPage.tsx` já usa — **copiado, não inventado**:

- `BarraDeSubAbas` local (molde de `PendenciasPage.tsx:427-453`): `role="tablist"`,
  `aria-label="Orçamento"`, sublinhado `border-accent-strong` na ativa, par
  `aria-selected`/`aria-controls`, `min-h-11`, `focus-visible:outline-2`.
- Estado na URL via `?aba=` (`useSearchParams`, `PendenciasPage.tsx:103-116`),
  com `replace: true` e o mesmo guardião de tipo `ehAbaId`.
- **Default `'gasto'`**: sem `?aba=`, a tela é exatamente a de hoje — quem tem
  a aba nos favoritos não perde o teto de gasto.
- Painéis `id="painel-gasto|painel-receita|painel-projetos"`,
  `role="tabpanel"`, `aria-labelledby="aba-…"`.
- **Só o painel ativo é montado**, como em `PendenciasPage.tsx:228,244,260`.
  Aqui isso não economiza rede (as duas queries de Gasto/Receita já são da
  página, `OrcamentoPage.tsx:29-30`, e o cache do React Query é o mesmo), mas
  economiza DOM e mantém um padrão só na base.

**A transição** pedida pelo dono: o sublinhado da aba já anima por
`duration-[var(--duration-fast)] ease-glass`; o painel ganha um fade/subida
curto (`transition-opacity`/`translate-y-1` na montagem) **com
`motion-reduce:transition-none`**, que é o idioma do repositório
(`Eclusa.tsx:96`, `LequeMagnetico.tsx:188`, `Mar.tsx:136`). Nada de biblioteca
de animação nova.

### 5.2 O painel Projetos — `ProjetosDoEspaco.tsx`

Componente novo em `app/src/features/empresa/components/`, no vocabulário
terminal-financeiro das outras abas: `GlassCard padding="none"`
`data-testid="projetos"`, cabeçalho com o título "Projetos", o
`RotuloDeMicroprocesso codigo="1.6 · 7.7" texto="investimento × retorno"` (mesmo
componente que `PendenciasPage.tsx:198` usa com faixa de códigos) e, **só para o
dono**, o botão "Novo projeto".

Uma linha (a *ficha*) por projeto, números em `font-dado`/`num`:

| Coluna | Conteúdo |
|---|---|
| Nome | + selo "encerrado" quando aplicável |
| Investido | `formatBRL(valor_investido)` |
| Receita prevista | `formatBRL(receita_prevista)` |
| Saldo previsto | `formatBRL(saldo)`, `text-positive` quando ≥ 0, `text-negative` quando < 0 |
| Margem | `formatPercent` (`format.ts:54`), ou **"—"** quando não há receita prevista |
| Período | `data_inicio`–`data_fim` com `formatData` (`format.ts:279`); sem datas, a coluna fica vazia |

- **Subtítulo honesto, fixo, abaixo do título:** *"simulação — números
  digitados, não apurados"*. Sem essa linha, "lucro" nesta tela seria lido como
  lucro apurado, que é justamente o que a fase 2 vai fazer e esta não faz.
- **Selo "encerrado"**: derivado de `data_fim !== null && data_fim <= hojeBrasilISO()`
  (`format.ts:181`). Pílula discreta (`bg-surface`, `text-text-muted`) — a linha
  **não** muda de ordem nem esmaece.
- **Rodapé consolidado**: total investido, total previsto, saldo e margem da
  carteira inteira, da mesma função pura (§6). É a resposta de uma linha ao
  "quanto dá pra lucrar".
- **Estados**: `isPending` → skeleton `animate-pulse role="status"`; `isError` →
  `role="alert"` "Não consegui carregar os projetos agora." — mesma disciplina de
  `PendenciasPage.tsx:287-315`/`EstadosDaTela.tsx`. Nunca uma tabela pela metade
  com "—" que se lê como fato.
- **Vazio**: "Nenhum projeto cadastrado ainda." + (para o dono) uma frase que
  explica o que a ficha faz.
- **Comentário no código**, exigido: a lista é simples de propósito (uma a duas
  dezenas); quando passar disso, entram busca por nome e paginação — não antes.

### 5.3 O formulário — `AddProjetoDialog.tsx` (novo)

**Decisão: arquivo novo em `features/empresa/components/`, não reuso de
`AddOrcamentoDialog`.** O porquê:

- `AddOrcamentoDialog` é **compartilhado com o app pessoal** — o próprio arquivo
  avisa (`AddOrcamentoDialog.tsx:44-56`), e a spec de Metas de receita repetiu
  o aviso. Mexer nele arrisca o Volt pessoal por nada.
- A forma dele é *categoria + mês + um valor* (`AddOrcamentoDialog.tsx:174-253`).
  Projeto **não tem nenhum dos três** e tem dois campos de data. Reusar exigiria
  tornar categoria e mês opcionais e empilhar uma terceira camada de `rotulos` —
  mais parametrização do que código economizado.

O que **é** reusado (as peças, não o molde inteiro): `Dialog`, `Button`,
`InputMoeda` + `parseValorBRL`/`numeroParaMascara` (`format.ts:82,159`),
`BotaoDestrutivo` de `ConfirmDialog` para "Excluir projeto", o `useId` do form,
o `useEffect` que sincroniza campos ao abrir (`AddOrcamentoDialog.tsx:106-119`) e
o mesmo objeto `Erros` de validação inline.

Campos: **Nome** (obrigatório, `trim` não vazio), **Valor investido** e
**Receita prevista** (`InputMoeda`, ≥ 0), **Início** e **Fim** (`<input
type="date">`, opcionais; Fim ≥ Início, validado antes da rede — o banco também
barra, mas erro de formulário não deve chegar como 23514).

**O elemento memorável da fase:** dentro do diálogo, abaixo dos dois campos de
dinheiro, uma linha viva de resultado — *"saldo previsto R$ 150,00 · margem
60%"* — que recalcula a cada tecla. Custa nada (a função de §6 é pura e
síncrona) e é literalmente o pedido do cliente acontecendo enquanto ele digita.
Sem receita prevista, ela diz "sem receita prevista — margem indefinida".

Modo edição pré-preenchido, com "Excluir projeto" confirmado. Sucesso avisa por
toast (`avisar.sucesso`, regra da fase Avisos); erro fica inline.

### 5.4 Dados — service e hook

- **`app/src/lib/services/projetos.ts`**: `Projeto`, `EntradaDeProjeto`,
  `listarProjetos(espacoId)` (com `.order('criado_em', { ascending: false })`),
  `criarProjeto`, `atualizarProjeto` (UPDATE parcial: campo omitido não mexe na
  coluna) e `apagarProjeto`. **Nenhuma checagem de permissão do lado do app** —
  mesmo princípio escrito em `hierarquia.ts:9-15`: quem decide é o banco; um
  `if` daqui só duplicaria a regra num lugar que o atacante controla.
- **`app/src/lib/hooks/useProjetos.ts`**: `useProjetos(espacoId)` +
  `useCriarProjeto`/`useAtualizarProjeto`/`useApagarProjeto`, cada mutação
  invalidando `[...CHAVE_PROJETOS, espacoId]` e avisando por toast
  ("Projeto criado" / "Projeto salvo" / "Projeto apagado"), no molde de
  `useHierarquia.ts:53-99`.
- **A chave fica local ao hook**, como `CHAVE_SETORES`, e **não** entra em
  `query-keys.ts`: aquele arquivo é a fábrica das seis entidades financeiras
  re-chaveadas pela 0024 (ver o docblock dele). Setores/cargos já vivem fora
  dele; projetos é irmão deles em forma.
- O botão "Novo projeto" e as ações de linha só aparecem para o dono
  (`useMeuVinculo`, `papel === 'dono'` — `useMeuVinculo.ts:87`). Enquanto o
  vínculo não resolveu, **ninguém** recebe a ação: nunca oferecer o que a policy
  pode recusar (mesma disciplina de `PendenciasPage.tsx:126-127`).

## 6. O cálculo — função pura em `app/src/lib/projetos.ts`

```ts
export type ResultadoDoProjeto = {
  investidoCent: number;
  previstoCent: number;
  saldoCent: number;        // previsto - investido
  margem: number | null;    // saldoCent / previstoCent; null quando previsto === 0
};
export function resultadoDoProjeto(valorInvestido: number, receitaPrevista: number): ResultadoDoProjeto;
export function resultadoDaCarteira(projetos: { valor_investido: number; receita_prevista: number }[]): ResultadoDoProjeto;
```

- Soma e subtração **em centavos inteiros** (`Math.round(v * 100)`), regra dura
  do `CLAUDE.md`, mesmo padrão de `lib/agregacao.ts:17-19` e de
  `PendenciasPage.tsx:98-100`.
- **`margem: null` quando não há receita prevista** — e a UI escreve "—", nunca
  "0%". Margem zero e margem indefinida são fatos diferentes; escrever 0% seria
  afirmar algo falso (é a mesma disciplina do "nunca um cartão pela metade lido
  como fato").
- Nada de React, nada de Supabase aqui — é o que torna o teste barato.

## 7. Testes (política vigente: unit nas puras + UM smoke)

**Unit — `app/tests/projetos.spec.ts`** (`resultadoDoProjeto` /
`resultadoDaCarteira`): lucro (investido 100, previsto 250 → saldo 150, margem
0,6); prejuízo (saldo negativo, margem negativa); previsto 0 → `margem === null`
**e** `saldoCent === -investidoCent` (âncora positiva junto do negativo, regra
de `feedback-teste-verde-falso`); valores com centavos que quebram em float; e a
carteira somando três projetos. Segundos de execução, pega erro de conta.

**Unit — `app/tests/migration-0051.spec.ts`**, no molde **enxuto** da
`migration-0049.spec.ts` (256 linhas, não as 725 da 0050), com
`bancoComMigrationsReais`/`criarUsuario`/`comoUsuario`/`erroDe` de
`tests/helpers/pglite-rls.ts`. Cinco provas, todas de **comportamento** sob o
papel `authenticated` — porque a policy é o único lugar desta fase onde um erro
não aparece na tela:

1. dono insere e lê o próprio projeto;
2. membro comum do mesmo espaço **lê** o projeto do dono (âncora positiva);
3. membro comum tentando `insert` → **42501**;
4. usuário de outro espaço → **zero linhas** (não é erro, é ausência — a
   distinção que `rls-invariante.spec.ts` documenta no cabeçalho);
5. `delete from espacos` leva o projeto junto (cascade).

**Browser — UM smoke, `app/tests/visual-empresa/projetos.spec.ts`**: rede
mockada no molde de `metas-de-receita.spec.ts:61-75` (mais
`**/rest/v1/projetos*` com dois registros — um aberto, um com `data_fim`
passada), `goto('/__preview/empresa-orcamento')`, **um clique** na sub-aba
"Projetos", e três asserções: o nome do projeto aberto aparece, o saldo/margem
dele aparece, e o selo "encerrado" está no segundo **e não** no primeiro. Sem
formulário, sem arrasto, sem Painel.

**Ajuste obrigatório num teste existente:** `metas-de-receita.spec.ts:80-84`
afirma hoje que os cartões `orcado-realizado` **e** `metas-receita` estão
visíveis ao mesmo tempo — o que deixa de ser verdade com sub-abas. Ele passa a
checar o cartão de gasto na carga e, após **um** clique em "Receita", o "meta
batida". Continua dentro do orçamento de um smoke. Sem esse ajuste a fase entrega
a suíte vermelha.

**Portão de fecho, que não se corta:** `npm run lint`, `npm run build` e as três
suítes **em série** (nunca concorrentes — armadilha medida em 27–28/08), lendo a
linha `N failed` e nunca o exit code de um `| tail`. No relatório final, um
roteiro manual de 4-5 passos para o dono: criar um projeto pela tela, ver a
linha viva de saldo/margem enquanto digita, conferir o rodapé consolidado, pôr
uma `data_fim` no passado e ver o selo, e trocar de sub-aba com a URL mudando.

## 8. Migration em produção — nada é assumido

Aplicar a 0051 em produção **exige autorização explícita do dono na hora**,
naquela conversa. Não é parte automática desta fase; commit e push não implicam
aplicação. Quando ele autorizar:

1. **Ensaio a seco primeiro**: imprimir a lista de instruções que o aplicador
   separou e **conferir uma a uma contra o arquivo**. Foi assim que se pegou a
   0019 descartando em silêncio todo comando precedido de comentário (14
   reportadas, 24 reais) — teria criado a tabela sem RLS, com o log dizendo
   "sucesso".
2. **Instrução por instrução**, conferindo `rowCount` de cada uma, dentro de
   `BEGIN/COMMIT` (o pooler 5432 é session mode). Nunca o arquivo inteiro numa
   query só — a 0018 respondeu COMMIT ok sem mudar nada.
3. **Prova por comportamento depois**, não por log: reler o banco (a tabela
   existe, `relrowsecurity` ligado, as quatro policies em `pg_policy`) e, pelo
   PostgREST, um `select` que devolve lista e um `insert` como não-dono que
   devolve 42501.
4. Arquivo em **ASCII puro** (§3), pooler `aws-1-sa-east-1`, credenciais pelo
   `tail -1` do arquivo de credenciais.

**Ordem de publicação:** enquanto a tabela não existir em produção, o `select`
da aba Projetos volta erro do PostgREST (a família do `PGRST204`/`PGRST205` que
já mordeu o `setor_id` antes da 0037 — `AddOrcamentoDialog.tsx:16-24`). O painel
degrada para o cartão de erro descrito em §5.2 — feio, mas honesto e sem tela
branca. Ainda assim, front e migration devem andar juntos; e ambos estão sob a
ordem ativa do dono de **não publicar nada agora**.

## 9. Fase 2 — "medir" (nota, não desenho)

Fica registrada, **não desenhada aqui**: carimbar `transacoes.projeto_id`
(abordagem (a) da exploração). O formato dela é uma coluna nova em `transacoes`
com **FK composta** `(espaco_id, projeto_id) → projetos (espaco_id, id)` e
`on delete set null (projeto_id)` na forma de lista de colunas (molde exato em
`0031:97-103`; o porquê da forma de lista, em `0031:67-72`) — o índice
`uq_projetos_espaco_id` criado agora já é o alvo —,
mais um seletor de projeto no lançamento, um `resultadoPorProjeto` em
`lib/agregacao.ts` no molde de `resultadoPorSetor` (`agregacao.ts:313-327`), e a
ficha passando a mostrar **previsto × realizado**. Nasce de brainstorm próprio,
quando o dono escolher a fase.

## 10. Riscos

- **`metas-de-receita.spec.ts` quebra** se o ajuste de §7 não for feito na mesma
  fase. É o risco mais provável e o mais barato de evitar.
- **Tabela ausente em produção** até a migration ser aplicada (§8).
- **Números digitados**: a ficha é simulação e nada nela concilia com a DRE. O
  subtítulo de §5.2 é obrigatório, não decorativo.
- **Projeto transversal fura a expectativa de recorte por setor** (§4): está
  escrito de propósito, para ninguém descobrir isso lendo código.
- **Escrita só do dono** pode incomodar quem já delega cadastro. Reversível em
  uma migration de três policies (§4) — nenhuma decisão desta fase fecha essa
  porta.

## 11. Fecho

Portão verde (§7), `RETOMAR-AQUI.md` e a memória da temporada atualizados. Push
e aplicação em produção **só com o dono mandando** — a ordem vigente é não
publicar.
