# Fase Empresa 5 — Completude e recorte · Spec de design

**Estado:** aprovado pelo dono em 25/08/2026, por entrevista conduzida em
Opus e repassada por relay. Produzido por `superpowers:brainstorming`
(caminho arquitetural) com leitura direta do código — as correções da §2
foram medidas, não presumidas. **Em conflito com qualquer plano, este spec
vence.**

---

## §1 · Contexto — a fase que a Fase 4 deixou pronta para acontecer

A Fase 4 ("de demo a produto") fechou e foi mesclada em `master` em 25/08.
Não sobrou task de código dela. O que sobrou foi uma **fila de dívidas**
(`docs/ROADMAP-EMPRESA.md` PARTE 6, fila na PARTE 3 item 4) que uma sessão
anterior rankeou por criticidade e custo.

O dono foi consultado sobre o tamanho da fase e respondeu, textual:
*"completo mesmo, mas em ordem que já estabelecemos"*. Não é a fatia mínima:
é o lote inteiro, na ordem de custo-benefício que o ranking já apontou.

Duas restrições reais pautam o desenho:

1. **Orçamento de token apertado.** Só este brainstorm rodou em Opus. **Toda
   a implementação da Fase 5 roda em Sonnet**, por decisão explícita dele.
   Isso não reduziu o escopo — mas empurrou o trabalho de risco (migration +
   RLS) para depois de três ondas de baixo risco, e exige plano fechado.
2. **`master` é auto-deploy pela Vercel.** Toda a fase vive em worktree
   próprio; push e merge são ordem do dono, nunca iniciativa da fase.

---

## §2 · O que foi MEDIDO antes de desenhar — quatro correções ao ranking

O ranking de entrada trazia estimativas e premissas de documento. Ler o
código mudou quatro delas, e o total da fase caiu de ~20h-30h para ~16h-21h.

**M1 · O item nº 1 do ranking já existia pela metade, e é o mesmo trabalho
que o nº 2.** A migration `0036_desligar_membro.sql`
(`definir_ativo_do_membro`) **está aplicada em produção** — o ROADMAP mede
`0001 → 0038` aplicadas. E o botão Desligar/Religar **já está na
Hierarquia**: `PessoasPage.tsx` *é* a sub-aba "Pessoas" de `HierarquiaPage`,
e cada linha já o tem. O que sobrou da dívida 15 é (a) o **Remover** (DELETE
definitivo) ainda morando em `features/espacos/components/SecaoMembros.tsx`,
montado no `EspacosCard` da Ajustes do app **Pessoal**, e (b) o fato de
desligar/religar ser **dono-only** (`podeEditar = souDono && ...`) — a mesma
assimetria da dívida 14. As duas dívidas fundem numa migration só.

**M2 · A regra de autoridade da dívida 14 não precisa ser inventada — ela
existe e já foi ratificada.** `podeOutorgarCargoOuSetor`
(`supabase/functions/criar-funcionario/autorizacao.ts`) é a regra aprovada
pelo dono em 22/08: o não-dono outorga, **mas só dentro do que ele já tem** —
setor igual ao do próprio vínculo, `permissoes` do cargo dado ⊆ as dele, e
`escopo` ≤ o dele na ordem `proprios < setor < tudo`. A dívida 14 existe
porque essa regra vive **só na Edge Function**; as RPCs de banco ficaram com
a guarda antiga. O trabalho é **portar**, não decidir.

**M3 · A Onda 2 é puramente visual.** Eu havia alertado que faltava produtor
de pendência. Errado para o lado empresa: a Fase 4 entregou **dois** caminhos
que gravam `efetivada: false` — o campo `pendente` da linha rápida e o toggle
de pendência da edição inline. Os três caminhos que ainda fixam `true`
(`CompartilharPage.tsx:178`, `useCarteiraData.ts:91`, `useConsultor.ts:295`)
são todos do lado **Pessoal**, e ficam fora desta fase.

**M4 · A Onda 3 não precisa de banco, e não dá para levantar a tela do
Pessoal.** `contas` **já é uma tabela por espaço**, com RLS desde a 0024 e
`contas_delete` recortado ao dono na 0032. A conta "Caixa" não é fixa no
código: é uma linha semeada por `criar_espaco_empresa` (0033). Não falta
banco, falta tela. Mas a `CarteiraPage` do Pessoal (423 linhas) está colada
na identidade dela — `CardInvestimentos`, `EvolucaoPatrimonio`, e a camada de
animação `Reservatorio`/`GotaCriacao`/`LequeMagnetico`. O que se reaproveita é
menor: `CartaoConta`, `AddContaDialog` e os hooks de conta já existentes.

---

## §3 · Decisões do dono (25/08, por entrevista) — o mapa completo

| # | Decisão | Escolha dele |
|---|---|---|
| a | Tamanho da fase | **Completo** — o lote inteiro, na ordem de custo-benefício já rankeada; recusou a fatia mínima |
| b | Formato | **Um spec, um plano, 5 ondas com portão entre elas** — não sub-fases |
| c | Modelo de recorte (dívidas 17/18/22) | **Pacote 2**: aporte herda o recorte da meta · categoria presa ao setor · `setor_id` nulo continua restrito a dono/escopo `tudo` · só o **texto** do cabeçalho da 0038 muda |
| d | Remover membro | **Vai para a Hierarquia, dono OU `gerir_pessoas`**, no mesmo limite de outorga |
| e | Onde mora a tela de contas | **Oitava aba própria, "Contas"** |
| f | Quem escreve categoria | **Dono OU gerente no próprio setor**, com a mesma guarda de outorga |
| g | Carona da dívida 26 (clipe de NF) | **Entra**, na abertura da Onda 1 |

**Procedência, sem maquiagem.** As decisões **d** e **f** foram tomadas
**contra a recomendação explícita deste spec** — em **d** eu recomendei
manter o irreversível na mão do dono; em **f** recomendei escrita dono-only,
que é a leitura literal da frase dele de 24/08 (*"admin master cria/edita/
remove"*). Ele foi avisado das duas vezes, inclusive de que **f** muda a
migration 0040, e decidiu assim mesmo. A decisão de 25/08 **refina** a de
24/08; não há engano a corrigir depois. Todo o desenho técnico das §4-§8 é
proposta deste spec, aprovada por ele em bloco.

---

## §4 · Onda 1 · A Hierarquia é a casa das pessoas (dívidas 14, 15, 26)

**Abre com a carona da dívida 26** — o menor item da fase. O bucket `notas` e
as três policies de `storage.objects` estão em produção desde 25/08; o código
é que continua mentindo. Trocar os dois blocos "em breve" de
`ListaDeLancamentos.tsx` (clipe **sempre** `disabled`, não atrás de flag) e
`DrawerDetalhes.tsx` (nunca chama `aoAnexar`/`aoRemoverAnexo`) pelo
`<input type="file">` real, usando `lib/services/anexos.ts`, já pronto.

**Migration 0039 — uma só, três RPCs com a MESMA guarda.**

- **Autoriza** dono **ou** membro ativo com o verbo `gerir_pessoas`, via
  `espacos_onde_posso('gerir_pessoas')` (a função `stable` da 0032) — nunca
  uma reimplementação do motor. `42501` para o resto.
- **Limita a outorga**, portando `podeOutorgarCargoOuSetor` (M2) para
  plpgsql: alvo no **mesmo setor** do vínculo do chamador; cargo novo com
  `permissoes` ⊆ as dele e `escopo` ≤ o dele. Sem isso o Crítico que a Task 5
  da 2B fechou volta inteiro: um gerente troca o próprio cargo — ou o de uma
  conta que ele mesmo criou — para escopo `tudo` e leva a empresa.
- **`definir_cargo_do_membro`** (0035) e **`definir_ativo_do_membro`** (0036)
  perdem a guarda dono-only e ganham a nova. Desligar alguém é ato de
  autoridade igual a trocar o cargo dele.
- **`remover_membro_do_espaco` é RPC nova** (decisão **d**). Hoje o Remover é
  um `DELETE` direto do cliente cuja autorização inteira mora na policy
  `espaco_membros_delete` — e uma policy **não consegue** expressar "dentro
  do limite de outorga", porque isso exige comparar o cargo do chamador com o
  do alvo. A policy de DELETE fica dono-only como último anteparo; o caminho
  do produto passa pela RPC. Mesmo padrão da 0035/0036.
- **Duas guardas novas que a decisão d torna obrigatórias:** ninguém
  **remove** nem **desliga a si mesmo**. O dono era protegido por ser dono; um
  gerente não seria, e um gerente que se desliga não consegue se religar.
- As RPCs preservam as guardas que já têm: nunca tocam a linha do **dono**
  (`22023`), `P0002` para alvo que não é membro do espaço, `28000` para sessão
  ausente, `security definer` + `set search_path = ''` + as três instruções de
  privilégio na mesma transação (a 0016 desfaz grant fino com martelo).

**O que o Remover faz de verdade, e vai escrito na confirmação da tela:** é um
`DELETE` em `espaco_membros`, **não** na conta. A pessoa perde o vínculo
(cargo e setor junto); **os lançamentos ficam** — a linha financeira é do
espaço, e `transacoes` é `SET NULL`, não cascade. A conta dela continua
existindo.

**Na UI:** `PessoasPage.tsx` troca `podeEditar = souDono && ...` por um
cálculo que aceita `gerir_pessoas` e aplica o mesmo limite — os `<select>` de
cargo listam **só** os cargos que o chamador pode outorgar, em vez de listar
tudo e levar `42501` no envio (a dívida da §8 da Task 7: "+ Novo oferecido a
quem o RLS recusa"). O Remover sai do `SecaoMembros.tsx` do app Pessoal.

**Duplicação assumida.** A regra de outorga passa a existir em plpgsql **e**
em TypeScript. A alternativa — a Edge Function chamar a RPC — mexe no caminho
de criação de conta, que está estável em produção. A amarra é o teste: a
suíte prova os dois lados contra os **mesmos** casos, e cada arquivo aponta
para o outro em comentário.

---

## §5 · Onda 2 · Aging em Pendências (`12.2` régua de cobrança, `12.6` tratativa de inadimplência)

Sem migration, sem coluna nova, sem contraparte/devedor. A **régua de
cobrança completa** (devedor + histórico de tratativa + disparo automático)
fica fora — ver §9.

`AgendaVencimentos.tsx` já calcula tudo: `dias`, `atrasado = dias < 0`,
`urgente = !atrasado && dias <= 5`. A onda extrai isso num utilitário puro e o
aplica nas três sub-abas de Pendências, com **faixas** no lugar do binário
atual: `A vencer` · `Vence em ≤5 dias` · `Vencido 1-30` · `Vencido 31-60` ·
`Vencido 60+`. Cabeçalho de faixa com contagem e soma (centavos inteiros,
`Math.round(v*100)`), e o selo por linha que a agenda já sabe escrever
("venceu há 12d").

Pendências continua **ignorando o mês ativo**, de propósito — uma conta
vencida em julho é pendência em agosto. O comentário já está no arquivo e a
onda não o contradiz.

Uma correção entra junto: **a prop `edicaoInline` em Pendências** (dívida
24). `ListaDeLancamentos` é o mesmo componente de Lançamentos; sem ela, você
vê que está vencido e tem de ir a outra aba para dar baixa.

⚠️ **Correção de fato, medida ao escrever o plano (25/08).** A versão
aprovada deste spec listava também "corrigir a ordenação de Pendências", com
base no achado da auditoria de 24/08. **Isso já foi consertado pela Fase 4**:
`PendenciasPage.tsx:93-94` e `:146-170` passam `ordem: 'asc'`, e
`services/transacoes.ts:21` traduz para `.order('data', { ascending: true })`
— o vencimento mais próximo no topo, como o texto da tela promete. O spec
visual `visual-empresa/pendencias.spec.ts` já prende esse comportamento. Não
há o que corrigir; o item saiu do escopo da Onda 2. Registrado aqui, e não
apagado em silêncio, pela regra "remedir antes de agir".

---

## §6 · Onda 3 · Contas da empresa (`12.4` conciliação bancária, `12.5` fluxo de caixa)

**Sem migration** (M4). **Oitava aba própria, "Contas"** (decisão **e**), com
papel único declarado no `Eyebrow`, no padrão da Fase 3: *"onde o dinheiro
está"*. Composição nova sobre peças prontas: `CartaoConta`, `AddContaDialog`,
`useContas`/`useRemoverConta`.

Lista de contas com saldo, criar, editar e remover — o DELETE já é dono-only
pela `contas_delete` da 0032, e a tela respeita isso (não oferece a quem o
banco recusa).

**A conta bancária NÃO entra no recorte por setor**, e isso é deliberado: no
mapa, conta pertence ao setor 12 (Financeiro) inteiro, não a um centro de
custo. Quem recorta é a transação, que já tem `setor_id`. Uma conta com dono
setorial criaria a pergunta insolúvel de "para qual setor vai o saldo".

---

## §7 · Onda 4 · O recorte por setor — pacote 2 (dívidas 17, 18, 22)

A onda mais cara e a única com risco de banco. **Migration 0040**, três
blocos.

**Bloco A — `aportes` herda o recorte da meta, literalmente.** As policies de
`aportes` estão na forma de 2024 (`espaco_id in (select espacos_meus())`):
um funcionário de escopo `proprios` não vê a meta do Comercial mas lê,
insere, edita e **apaga** qualquer aporte dela. A tentação é espelhar as
policies da 0038 dentro de `aportes` — duas cópias da mesma regra de escopo,
envelhecendo em ritmos diferentes. Em vez disso, a policy pergunta pela
**meta**:

```sql
using (exists (select 1 from public.metas m where m.id = aportes.meta_id))
```

O `select` interno passa pela RLS de `metas`, que a 0038 já recortou. Se você
não enxerga a meta, o `exists` é falso e o aporte não existe para você — nas
quatro operações. **"Herda o recorte da meta" deixa de ser cópia da regra e
vira a regra**: mudança futura na visibilidade de metas propaga sozinha.

**Bloco B — o comentário da 0038 para de mentir.** Duas metades, porque uma
só não resolve: o arquivo `0038` no repo tem o cabeçalho corrigido (`setor_id`
nulo = **meta da diretoria**, não "da empresa inteira"), e a 0040 emite um
`comment on column public.metas.setor_id` novo — senão o catálogo do banco em
produção segue com o texto antigo, e é ele que a próxima pessoa lê. **Zero
mudança de comportamento**, como a decisão **c** determina.

**Bloco C — `categorias` ganha setor.** `setor_id uuid` nulo, com **FK
composta** `(espaco_id, setor_id) → setores(espaco_id, id)` e `on delete set
null` **na forma de lista de colunas** (PG15+) — o padrão exato da 0037/0038,
que existe porque uma FK simples deixaria uma categoria da Acme apontar para
um setor da concorrente, e porque a forma sem lista anularia **todas** as
colunas da FK ao apagar um setor. Apagar um setor devolve as categorias dele
para "básicas".

As policies:

- **Leitura:** `setor_id is null` (as básicas, todo mundo) **ou** o setor está
  no recorte de quem olha (`meus_setores()`) **ou** escopo `tudo`
  (`espacos_escopo_tudo()`).
- **Escrita (insert/update/delete):** dono **ou** gerente **no próprio setor**
  (decisão **f**) — a mesma guarda de outorga da Onda 1, dobrada aqui: o
  `setor_id` da categoria tem de estar em `meus_setores()`. Categoria
  **básica** (`setor_id is null`) continua sendo escrita **só pelo dono**:
  ela é vocabulário de toda a empresa, e um gerente de um setor não deve
  reescrever o vocabulário dos outros dezesseis.

**A exceção da leitura ampla no nulo não é furo no pacote 2.** Em
`metas`/`orcamentos`/`aportes`, `setor_id` nulo é restrito a dono/escopo
`tudo`. Em `categorias` não pode ser: as 7 categorias do seed de PJ têm setor
nulo, e aplicar a regra as tornaria invisíveis a qualquer analista, quebrando
o app inteiro para funcionário. Categoria é vocabulário compartilhado, não
valor recortado — leitura ampla, escrita restrita.

**Nenhum backfill.** As 7 do seed ficam com `setor_id` nulo, visíveis a
todos; nenhum lançamento existente muda de comportamento. O dono distribui
por setor quando quiser, pela tela.

**Onde se gerencia:** **dentro da sub-aba Setores da Hierarquia**. Cada setor
abre e mostra as categorias dele; um grupo fixo no topo, **"Básicas da
empresa"**, guarda as de `setor_id` nulo. Sem tela nova, sem item de
navegação novo, e o vínculo categoria↔setor fica óbvio pela disposição. A
alternativa seria um painel de Ajustes da empresa, que não existe e cujo
custo é a fase inteira de novo.

---

## §8 · Onda 5 · Análises no modo empresa (`2.5`, `2.6`, `2.4` como proxy)

O valor não é "trazer a tela do Pessoal de volta" — é fechar o buraco que a
auditoria de 24/08 nomeou: *"sem gráfico de tendência histórica em nenhuma
tela de empresa; toda tela é fotografia de 1 mês"*.

**Tela nova de empresa, reusando `components/charts` — não a `AnalisesPage`
do Pessoal adaptada.** Aquela tela tem 408 linhas cujos indicadores são de
pessoa física (taxa de poupança, evolução de patrimônio, investimentos);
empurrar `if (modo === 'empresa')` para dentro dela faria um arquivo de ~600
linhas que serve mal aos dois. O que se reusa é neutro e já compartilhado:
`FluxoMensal`, `ComparativoCategorias`, `DonutGastosPorCategoria`,
`StatTile`.

O conteúdo, no vocabulário do mapa e sem inventar dado:

- **Janela de 3/6/12 meses** — o seletor que o Pessoal já tem; a única tela
  de empresa que não é do mês ativo.
- **Receita × despesa × resultado por mês** na janela (`FluxoMensal`) — `2.5`
  forecast e previsibilidade.
- **Orçado × realizado ao longo da janela** — `2.6`. Hoje `OrcadoXRealizado`
  só existe para o mês; aqui vira série. Não duplica a aba Orçamento: lá é o
  mês, aqui é a tendência.
- **Gasto por setor e por categoria na janela** — `2.4` como **proxy
  declarado**: este app não modela "contrato" como entidade, e o docblock da
  tela diz isso, como o do Pessoal já diz.
- **Nenhum indicador de pessoa física.** Sem taxa de poupança, sem
  patrimônio, sem investimentos.

Herda o recorte sem código de permissão — as queries passam pela mesma RLS,
e a tela não sabe o que é escopo. Para um analista, mostra a tendência **do
setor dele**, o que torna `EstadoVazioRecorte` (já existente desde a Fase 4)
**obrigatório**: sem ele o achado A2 volta — recorte que funciona e parece
bug.

---

## §9 · Fora de escopo (não fazer sem palavra nova do dono)

Régua de cobrança completa: contraparte/devedor, histórico de tratativa e
disparo automático (greenfield — não há infra de e-mail/notificação) ·
os três caminhos de criação do lado Pessoal que ainda fixam `efetivada: true`
(`CompartilharPage`, `useCarteiraData`, `useConsultor`) · diretor de vários
setores (dívida 12, adiada com razão de negócio) · 2FA (recusa explícita do
dono, 24/08) · painel de Ajustes da empresa · regerar senha provisória
(dívida 3) · bottom nav mobile glass · busca server-side e export CSV ·
`<Mare/>` na casca de empresa · setores 4-9 do mapa · integração com CRM/ERP
(dívida 21) · conversa de posicionamento (dívida 20) · rotacionar PAT e senha
do Postgres e atualizar `supabase/schema.sql` (PARTE 7, pendências do dono,
não desta fase).

---

## §10 · Constraints técnicas

**Modelo.** Toda a implementação em **Sonnet** — decisão explícita do dono
por orçamento. Só este spec rodou em Opus. Consequência de desenho: o plano
tem de ser fechado o bastante para não exigir julgamento novo em execução, e
o trabalho de risco (0039, 0040) vem depois de três ondas de baixo risco.

**Branch.** Worktree próprio. **Proibido push ou merge em `master` sem ordem
do dono** — `master` é auto-deploy pela Vercel.

**Ordem das ondas é ordem de portão.** 1 → 2 → 3 → 4 → 5, com portão completo
entre elas. Parar depois de qualquer onda deixa o app inteiro e verde.

**Baselines a não regredir** (medidas em 25/08, HEAD `e56d7af`, reconferidas
na árvore mesclada): `lint` 0 erro e nenhum `jsx-a11y` · `build` limpo ·
`unit` **601 passed** · `visual-empresa` **128 passed** · `visual` **210
passed / 2 skipped / 0 failed** (`--workers=1`, isolado).

**Migrations.** 0039 e 0040, nesta ordem. **Ensaio a seco obrigatório**
(listar as instruções e conferir contra o arquivo — caso 0019), aplicação
**instrução por instrução pelo pooler** conferindo `rowCount` (caso 0018),
bloco de auto-verificação ao final e `notify pgrst, 'reload schema'`. Acentos
por escape Unicode (`U&'...'`), `comment on` em ASCII puro. Grant fino
**sempre depois** de qualquer martelo em massa, no mesmo bloco (0016).
Aplicar é **gate do dono** — autorização genérica de ausência não cobre
migration.

**Ordem de deploy:** frontend primeiro, migration depois (5.2).

**Testes.** Prova por **mutação** para as duas migrations: quebrar a policy
tem de deixar o teste vermelho **pela razão certa**. Atenção à 5.5 —
`update`/`delete` cegos não passam pela policy de SELECT, e a policy de
SELECT também se aplica quando um UPDATE/DELETE lê a linha pelo `WHERE`, o
que **falsifica** prova por mutação. Asserção fora de `comoUsuario` roda como
superusuário e bypassa RLS (5.4). Nenhum teste cria usuário real (5.8):
`page.route` + `route.fulfill`, nunca `route.continue()`. Portas 5183/5184
(5.7). Migration provada em **PGlite** antes de qualquer aplicação.

**Regra 1 da Fase 3:** task que altera uma TELA roda **todo** spec que
renderiza aquela tela, não só os que ela escreveu. Contagem de teste igual
não é ausência de regressão.

**Rastreabilidade.** Toda tela e todo teste novo cita a numeração do
microprocesso no docblock e no nome (`12.2`, `12.4`, `2.6`…), conforme
`docs/MAPA-DE-PROCESSOS.md`.

**Varredura de permissão.** `app/tests/permissoes.spec.ts` tem asserção
invertida: quando um verbo de `MOTOR_PENDENTE` ganha mecanismo, o teste fica
**VERMELHO** até a entrada sair da lista. Isso é o mecanismo funcionando — o
conserto é tirar da lista, **nunca** afrouxar o teste. A Onda 1 muda o ponto
de aplicação de `gerir_pessoas`; conferir a lista.

**`frontend-design` é obrigatória** para as telas novas (aba Contas, Análises
de empresa, gestão de categorias). O `gate-frontend-design.sh` tem matcher só
`Write` e é cego para UI nova em arquivo existente — escrever a skill no
brief, não confiar no hook.

**Armadilhas de front que afetam o plano:** `cn()` não usa tailwind-merge (a
classe da base vence; para provar estilo, medir `getComputedStyle`) · quem
rola é a `window` · dinheiro em centavos inteiros · `metas.status` vem de
gatilho do banco · `lib/` é a única porta ao backend.

---

## §11 · Riscos nomeados

1. **A policy de `aportes` por `exists` em `metas` depende de a RLS de
   `metas` valer dentro da subquery da policy.** É o alicerce do Bloco A da
   0040 e **não pode ser presumido**: tem de ser provado em PGlite, com os
   três escopos, antes de qualquer outra coisa da Onda 4. Se PGlite divergir
   do PG de produção nisso, o Bloco A cai e o plano B é espelhar as policies
   da 0038 dentro de `aportes` — mais caro e com a duplicação que o desenho
   tentou evitar. **Provar primeiro, construir depois.**
2. **A regra de outorga passa a existir em dois lugares** (plpgsql na 0039,
   TypeScript em `autorizacao.ts`). Divergência futura é buraco de
   autoridade, não bug cosmético. Mitigação: suíte única de casos rodando
   contra os dois lados, e comentário cruzado em cada arquivo.
3. **A decisão d amplia quem executa um ato irreversível.** Um gerente com
   `gerir_pessoas` passa a apagar vínculos — dentro do limite de outorga, mas
   sem volta. Mitigação: confirmação que diz por extenso o que se perde
   (cargo e setor) e o que fica (os lançamentos), e a guarda de não-remover-a-
   si-mesmo. Registrado como decisão consciente do dono, não como descuido.
4. **A decisão f amplia quem escreve vocabulário.** Gerente cria e apaga
   categoria do próprio setor. Apagar categoria em uso mexe em lançamentos
   existentes — a FK e o comportamento de apagar categoria com transação
   ligada têm de ser medidos **antes** de expor o botão, não depois.
5. **A oitava aba contraria a pressão anti-redundância da Fase 4** (a
   auditoria de 24/08 queria menos itens de navegação, não mais). Mitigação:
   papel único e curto no `Eyebrow`, e nenhuma sobreposição com Pendências.
6. **Análises pode parecer vazia para o analista** — é literalmente o achado
   A2 da Fase 4 em tela nova. `EstadoVazioRecorte` não é opcional aqui.
7. **A fase é grande** (~16h-21h, 5 ondas, ~15-18 tasks) e roda em Sonnet.
   Mitigação: portão completo entre ondas; o app fica inteiro e verde ao fim
   de cada uma, então parar é sempre uma opção sem dívida nova.
