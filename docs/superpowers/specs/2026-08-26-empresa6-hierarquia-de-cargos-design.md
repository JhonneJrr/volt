# Fase Empresa 6 — Hierarquia de cargos por nível

**Data:** 2026-08-26
**Estado:** desenho aprovado em brainstorming; aguarda revisão do dono antes do plano.
**Origem:** achado I3 da revisão final da Fase Empresa 5 + pedido do dono de
"deixar bem mais customizável, porque em uma empresa existe diversos tipos de
funções".

---

## 1. O problema, nas duas metades

### 1.1 O furo (I3) — escopo virou selo de chefia

A migration `0040_recorte_por_setor.sql` (já em produção) governa a escrita de
`categorias` por escopo e **só** por escopo (`:253-303`, repetido em
insert/update/delete):

```sql
or ( setor_id is not null
     and ( espaco_id in (select public.espacos_escopo_tudo())
           or setor_id in (select public.meus_setores()) ) )
```

Não há perna de verbo. Qualquer membro ativo cujo cargo tenha `escopo` `setor`
ou `tudo` cria e apaga categoria daquele setor, mesmo sem nenhum verbo
administrativo. O spec da Fase 5 (`2026-08-25-empresa5-completude-e-recorte-design.md`
§7 decisão f) previa restrição a "gerente"; a policy não a implementou. O
próprio arquivo registra a pergunta em aberto em `0040:191-208`.

Isso contraria o eixo que o código já declara em `app/src/lib/permissoes.ts:43-47`:
escopo é **visibilidade** de `transacoes`, não autoridade. "Vê" e "pode" são
coisas diferentes.

### 1.2 A tensão maior — não existe hierarquia entre cargos

Hoje a única ordenação entre cargos é **derivada do conteúdo**, em
`pode_outorgar_cargo` (`0039_autoridade_de_pessoas.sql:104-159`):
verbos do alvo ⊆ verbos do chamador **e** `rank_escopo(alvo) <= rank_escopo(meu)`.

Três consequências:

1. É uma ordem **parcial**, não uma escada. Dois cargos podem ser
   incomparáveis, e dois cargos idênticos empatam — e empate **passa** no teste
   ("não é maior"). O dono quer "diretor não apaga outro diretor", que exige
   dominância **estrita**.
2. Nenhum lugar do repo amarra um **nome** de cargo a uma posição. "Diretor" é
   texto na coluna `nome`. A única restrição associada ao nome é
   `uq_cargos_nome_por_espaco` (`0030:101`).
3. Usar `rank_escopo` como escada seria **repetir o erro do I3** em escala
   maior: um cargo "Auditor" com `escopo = tudo` e zero verbos ficaria, pelo
   eixo de visibilidade, acima de um gerente. Hoje o que impede o estrago é a
   segunda perna (subconjunto de verbos) — a régua só funciona com os dois
   eixos juntos, e quebra para quem olhar só o escopo.

O nível numérico explícito é a correção conceitual: um eixo **próprio** de
autoridade, que não pega emprestado nenhum outro.

### 1.3 O que não existe hoje

Verificado no código, e isto define o tamanho do trabalho:

| Ação sobre `cargos` | Hoje |
|---|---|
| Criar | Escrita **direta** na tabela (`app/src/lib/services/hierarquia.ts:85-103`), policy `cargos_insert` = `espacos_meus_como_dono()` puro (`0030:118-124`). Sem RPC. |
| Editar | Escrita direta (`hierarquia.ts:134-147`), policy `cargos_update` = dono puro. Sem RPC. |
| Apagar | **Não existe nada.** A policy `cargos_delete` (`0030:153-156`) existe, mas não há serviço, hook, botão nem confirmação em `app/src`. |

Consequência de desenho importante: como criar/editar são escritas de tabela
(não RPC), a guarda de nível pode viver **inteiramente nas policies RLS**. Não
é preciso `security definer` como em 0039/0041 — aquelas precisavam porque
mexem na linha de **outro membro**, atravessando o RLS. Aqui a linha alvo é a
própria linha escrita.

---

## 2. Escopo desta fase

### Dentro

1. Fix do I3: verbo `gerir_categorias`, exigido **junto** com o escopo.
2. Coluna `cargos.nivel`, inteiro, número menor = mais forte, empates
   permitidos.
3. Guarda de nível em criar / editar / apagar cargo, no servidor.
4. Fluxo de apagar cargo (não existe hoje): serviço, hook, confirmação.
5. Campo de nível na tela de criar/editar cargo, com espelho da guarda na UI.

### Fora (dívidas, sem prazo — vão para `docs/ROADMAP-EMPRESA.md`)

- **Arrastar para reordenar** cargos com renumeração automática em cascata
  (Discord de verdade). Digitar o número resolve o essencial por muito menos.
- **Abrir outras ações hoje só-dono ao cargo** — criar setor, convidar pessoas
  (a "Opção B" da conversa).
- **Matriz recurso × ação** (categorias, contas, metas, orçamentos, pessoas,
  lançamentos × ver/criar/editar/apagar) substituindo a lista de verbos — a
  "Opção C". Fase própria, sem prazo.
- **Os dois verbos decorativos** continuam decorativos nesta fase:
  `anexar_nota` (exceção permanente, documentada em `permissoes.ts:24-29`) e
  `usar_consultor` (exceção temporária registrada em
  `app/tests/permissoes.spec.ts:187`). Esta fase não os conserta nem os piora.

---

## 3. Decisões

Cada decisão traz o porquê, porque em controle de acesso o porquê é o que
impede a próxima pessoa de desfazer a regra sem perceber.

### a) Dois eixos, sempre — nunca um só

Toda ação sobre a tabela `cargos` exige **verbo E nível**:

- verbo `gerir_cargos` (novo), ou ser dono;
- nível do cargo alvo **estritamente mais fraco** (número maior) que o meu.

Esse é o padrão que 0039/0041 já estabeleceram para pessoas (`gerir_pessoas` +
`pode_outorgar_cargo`) e que o I3 violou. Nível sozinho não basta: sem verbo,
qualquer pessoa com cargo de nível 7 poderia criar cargos de nível 8 — o mesmo
tipo de furo, com outro eixo emprestado.

> **Suposição S1 (confirmar na leitura):** o dono descreveu a guarda só em
> termos de nível. Estou acrescentando o verbo `gerir_cargos` por consistência
> com o padrão do projeto. Se ele preferir que qualquer cargo com nível possa
> gerir cargos abaixo, é remover a perna do verbo — mas eu recomendo manter.

### b) Estritamente mais fraco, nas três ações

Criar, editar e apagar seguem **a mesma regra**: alvo com `nivel` numericamente
maior que o meu. Não há regra por ação. Confirmado pelo dono.

Dois efeitos que caem de graça e valem registrar:

- **Ninguém edita o próprio cargo.** Meu cargo tem meu nível, e meu nível não é
  maior que ele mesmo. A regra de dominância estrita já exclui a auto-promoção
  — não é preciso um teste separado de "é o meu cargo?". (Um teste explícito
  desse caso entra assim mesmo, como prova de que a propriedade vale.)
- **Cargos empatados não se tocam.** "Diretor Financeiro" e "Diretor de RH" no
  mesmo nível não podem editar nem apagar um ao outro.

### c) O nível também limita o valor que se pode escrever

Não basta checar o nível **atual** do cargo alvo: o valor **novo** de `nivel`
também tem de ser estritamente mais fraco que o meu. Sem isso, um diretor edita
um cargo abaixo dele e o promove a nível igual ou mais forte que o próprio —
escalada de privilégio em um passo. Na prática o `USING` e o `WITH CHECK` da
policy de UPDATE precisam **ambos** da guarda, aplicada respectivamente à linha
velha e à nova.

Vale a nota de `CLAUDE.md`: policy de UPDATE sem `WITH CHECK` herda o `USING`,
então tecnicamente isso já valeria — escrever os dois explicitamente é
blindagem para quando um deles mudar, não conserto.

### d) Empates são permitidos; não há teto de níveis

`nivel` é `integer`, `check (nivel >= 1)`, sem valor máximo e **sem índice
único**. O dono ilustrou com N1..N7, mas isso era ilustração. Vários cargos
podem dividir o mesmo degrau — confirmado.

### e) O dono continua fora do sistema de cargo

`papel = 'dono'` curto-circuita para **permitido** em qualquer ação sobre
cargos, e nenhum cargo pode ser considerado "acima" dele. Mesmo raciocínio da
blindagem que a 0041 acabou de acrescentar a `definir_cargo_do_membro`. O dono
não tem nível: ele está acima de todos por papel, não por número.

### f) Cargo apagado deixa membros órfãos — mantido como está

`espaco_membros` tem FK composta com `on delete set null (cargo_id)`
(`0031:73-79`). Apagar um cargo **não** apaga ninguém: os membros ficam com
`cargo_id = null`, o que os leva ao piso do motor de permissão (0032) — sem
verbo nenhum. Confirmado pelo dono: nada realoca automaticamente.

> **Ponto de atenção que a implementação precisa cobrir:** um membro órfão
> (`cargo_id is null`) é alvo trivialmente outorgável em `pode_outorgar_cargo`
> — a perna `if p_cargo is null then return true` (`0039:141`) dispara. Ou
> seja, depois que um cargo é apagado, os órfãos ficam mais fáceis de capturar
> do que estavam antes. Isso já é verdade hoje; a fase apenas cria a primeira
> UI que produz órfãos em quantidade. A tela de confirmação de exclusão deve
> **dizer quantas pessoas ficarão sem cargo**, nominalmente se forem poucas.

### g) A régua de nível NÃO substitui `pode_outorgar_cargo`

São dois trabalhos diferentes, e ficam separados de propósito:

| Régua | Governa | Onde |
|---|---|---|
| `nivel` (nova) | O **catálogo**: criar, editar, apagar linhas de `cargos` | policies de `cargos` |
| `pode_outorgar_cargo` (0039/0041) | **Atribuir** um cargo a uma pessoa | RPCs `definir_cargo_do_membro` e irmãs |

Esta fase **não altera** `pode_outorgar_cargo` nem `cargoNaoMaiorQue`.

Mas há uma costura entre as duas que precisa existir: ao **criar ou editar** um
cargo, os `permissoes` do cargo também devem ser subconjunto das minhas. Sem
isso, um gerente cria um cargo de nível fraco carregando `gerir_pessoas`, e
embora ele mesmo não consiga atribuí-lo (a 0039 barra), o cargo fica no
catálogo como uma armadilha para o dono atribuir sem perceber. É a mesma perna
de contenção de array que a 0039 já usa (`v_perms_alvo <@ v_minhas_perms`).

> **Suposição S2 (confirmar na leitura):** essa perna de subconjunto de verbos
> na criação/edição de cargo não foi discutida com o dono. Recomendo incluí-la.

---

## 4. Modelo de dados

```sql
alter table public.cargos
  add column if not exists nivel integer not null default 5
    check (nivel >= 1);

comment on column public.cargos.nivel is
  'Grau de autoridade do cargo: MENOR = MAIS FORTE (1 e o mais forte). '
  'Empates sao permitidos. Nao ha teto. E o UNICO eixo de hierarquia entre '
  'cargos -- escopo e visibilidade de transacoes, nunca chefia (ver I3).';
```

**Backfill dos cargos que já existem em produção:** todos recebem o mesmo
`default 5`. Deliberadamente conservador — nenhum cargo existente ganha
autoridade sobre outro por efeito colateral de migration, porque com todos
empatados a regra estrita nega tudo. O dono ajusta os níveis uma vez, na tela.
O trabalho segue funcionando no dia seguinte à migration exatamente como
funcionava na véspera: o dono continua fazendo tudo.

> **Suposição S3 (confirmar na leitura):** a alternativa seria semear o nível a
> partir do escopo (`tudo`→2, `setor`→3, `proprios`→4), o que já deixaria a
> delegação funcionando sem trabalho manual. Rejeitei porque conceder
> autoridade por inferência é exatamente o que produziu o I3, e porque um
> backfill errado é silencioso. Se o dono preferir a conveniência, é uma linha
> de `update`.

Predicado auxiliar, seguindo o padrão de `espacos_onde_posso` (`0032:95-110`):

```sql
create or replace function public.meu_nivel_de_cargo(p_espaco uuid)
returns integer
language sql stable security definer set search_path = '' as $$
  select c.nivel
    from public.espaco_membros m
    join public.cargos c on c.espaco_id = m.espaco_id and c.id = m.cargo_id
   where m.espaco_id = p_espaco and m.usuario_id = auth.uid() and m.ativo
$$;
```

Devolve `null` para quem não tem cargo — e `null` em qualquer comparação
numérica é falso, então membro sem cargo não gere cargo nenhum. Isso é o
comportamento certo por acidente feliz do SQL, mas **precisa de teste explícito**,
porque "funciona porque `null` propaga" é o tipo de propriedade que alguém
quebra ao trocar a comparação por um `coalesce`.

---

## 5. Superfície SQL

### Duas migrations, obrigatoriamente

O Postgres **não permite usar um valor de enum recém-acrescentado na mesma
transação** que o acrescentou. Como o enum `permissao_cargo` (`0030:45-51`)
nunca foi alterado neste repo, não há precedente a copiar — este spec fixa o
padrão:

- **`0042_verbos_de_gestao.sql`** — só `alter type public.permissao_cargo add
  value if not exists 'gerir_categorias'` e `... 'gerir_cargos'`. Nada mais.
  Não pode conter policy, função ou `update` que mencione os valores novos.
- **`0043_hierarquia_de_cargos.sql`** — tudo o mais: coluna `nivel`, o
  predicado `meu_nivel_de_cargo`, as policies de `cargos`, e a substituição das
  policies de `categorias`.

Referência de tamanho, medida neste repo: 0041 = 175 linhas (rollback 88), 0039
= 477 (rollback 168), 0040 = 345 (rollback 81). A 0043 deve cair na faixa de
200-280 linhas, dado o hábito do projeto de comentar densamente o porquê.

### 0043 — policies de `cargos`

Substituem `cargos_insert` / `cargos_update` / `cargos_delete` da 0030
(`:118-156`), que hoje são `espacos_meus_como_dono()` puro.

Forma comum a todas, com o dono curto-circuitando:

```
espaco_id in (select public.espacos_meus_como_dono())
or (
  espaco_id in (select public.espacos_onde_posso('gerir_cargos'))
  and <linha alvo>.nivel > public.meu_nivel_de_cargo(espaco_id)
  and <linha alvo>.permissoes <@ (verbos do meu cargo)
)
```

- `insert` — `with check` sobre a linha nova.
- `update` — `using` sobre a linha velha **e** `with check` sobre a nova
  (decisão c).
- `delete` — `using` sobre a linha alvo.

⚠️ Aviso herdado da 0040 (`:249-252`), que se aplica igual aqui: **não
simplificar para um `or` plano**. A perna do dono e a perna do cargo têm
condições diferentes, e achatá-las já produziu buraco uma vez neste arquivo.

### 0043 — policies de `categorias` (o fix do I3)

Mesmas três policies da 0040 (`:253-303`), com a perna de escopo ganhando um
`and` de verbo:

```
or ( setor_id is not null
     and espaco_id in (select public.espacos_onde_posso('gerir_categorias'))
     and ( espaco_id in (select public.espacos_escopo_tudo())
           or setor_id in (select public.meus_setores()) ) )
```

A perna do `setor_id is null` (categoria básica da empresa, dono-only) fica
**intocada**.

A 0040 está em produção e **não se edita** — a 0043 republica as policies, no
padrão que a 0041 usou para `definir_cargo_do_membro`.

### Rollbacks

`rollback/0042_down.sql` e `rollback/0043_down.sql`, no padrão do repo. Nota
honesta que precisa estar escrita no arquivo: **`alter type ... drop value` não
existe no Postgres.** O rollback da 0042 não consegue remover os verbos; ele
documenta isso e se limita ao que dá para desfazer. O rollback da 0043 devolve
as policies da 0030/0040 e derruba a coluna e o predicado.

---

## 6. Superfície TypeScript

| Arquivo | Mudança |
|---|---|
| `app/src/lib/permissoes.ts:31-39` | `PERMISSOES` ganha `'gerir_categorias'` e `'gerir_cargos'`, **na mesma ordem do enum** — `app/tests/permissoes.spec.ts` falha se divergir. Mais dois rótulos em `ROTULO_PERMISSAO`. |
| `app/src/lib/services/hierarquia.ts:26-31` | `Cargo` ganha `nivel: number`; os três `.select(...)` passam a pedir a coluna. |
| `hierarquia.ts:49-53` | `EntradaDeCargo` ganha `nivel?: number`, com a mesma semântica condicional já documentada ali (omitir = default do banco na criação, = não mexe na edição). |
| `hierarquia.ts` | **`apagarCargo(cargoId)` novo** — não existe hoje. Atenção: `DELETE` bloqueado por RLS **não dá erro**, retorna zero linhas em silêncio. Diferente de `atualizarCargo`, que usa `.single()` e ganha um `PGRST116` de graça (ver o docblock em `:113-121`). O delete precisa conferir a contagem e traduzir "zero linhas" em erro para a tela. |
| `app/src/lib/hooks/useHierarquia.ts` | Hook `useApagarCargo`, invalidando o mesmo cache de `useCriarCargo` (`:57-60`). |
| `permissoes.ts` | Nenhuma mudança em `cargoNaoMaiorQue` / `podeOutorgar` (decisão g). Vale acrescentar ao docblock que existe agora um **segundo** eixo de hierarquia, com trabalho diferente, para quem ler não confundir os dois. |

Não há mudança em `supabase/functions/criar-funcionario/autorizacao.ts`: ele
espelha `pode_outorgar_cargo`, que esta fase não altera.

---

## 7. UI

Tudo em `app/src/features/empresa/`.

- **`components/EditorDeCargo.tsx` (260 linhas)** — ganha um campo numérico de
  nível, ao lado dos radios de escopo (`:213-223`) e dos checkboxes de verbos
  (`:232-239`). Um `<input type="number">` com rótulo que explica a convenção em
  português, não em jargão: algo como "Grau de autoridade — 1 é o mais forte.
  Um cargo só pode mexer em cargos de grau maior que o dele." `min` = meu nível
  + 1 para quem não é dono, `min` = 1 para o dono.
- **`pages/HierarquiaPage.tsx` (597 linhas)** — o gate `{souDono && ...}` do
  botão "Novo cargo" (`:456-471`) e o `{souDono ? <EditorDeCargo/> : <DetalheCargoSomenteLeitura/>}`
  (`:394-404`) passam a considerar também "tenho `gerir_cargos` e este cargo é
  mais fraco que o meu". O filtro de leitura em `:350` já usa
  `cargoNaoMaiorQue` e continua como está.
- **Botão de apagar + diálogo de confirmação** — novos. A confirmação diz
  quantas pessoas ficarão sem cargo (decisão f).

A UI é **ergonomia, nunca defesa** — o mesmo princípio de toda a Fase 5, escrito
em `permissoes.ts:107-118`. Quem decide é o RLS. Um campo de nível que a tela
não oferece mas o servidor aceitaria seria um bug de tela; um que a tela oferece
e o servidor aceita indevidamente seria um buraco.

Como isto mexe em UI existente, a implementação deve invocar a skill
`frontend-design` antes de desenhar o campo, conforme `CLAUDE.md`.

---

## 8. Testes

Padrão do repo: PGlite via `app/tests/helpers/pglite-rls`
(`bancoComMigrationsReais(N)`, `comoUsuario`, `criarUsuario`, `erroDe`), com a
fixture `empresaComGerente` já pronta em `migration-0041.spec.ts:44-62`.

**`app/tests/migration-0043.spec.ts`** (novo), simétrico — cada regra provada
nos dois sentidos:

- Hierarquia de cargos: nível 3 cria nível 4 (ok); nível 3 **não** cria nível 3;
  nível 3 **não** cria nível 2; nível 3 **não** apaga nível 3; nível 3 apaga
  nível 4 (ok); nível 3 **não** edita o próprio cargo (decisão b); nível 3 **não**
  promove um nível 4 para nível 3 (decisão c); membro sem cargo não faz nada;
  quem tem nível mas **não** tem `gerir_cargos` não faz nada (decisão a).
- Dono: continua fazendo tudo, inclusive criar nível 1 (não-regressão).
- I3: membro com escopo `setor` e **sem** `gerir_categorias` **não** escreve
  categoria do setor (é o teste que hoje falharia); com o verbo, escreve;
  categoria básica (`setor_id is null`) continua dono-only.
- Rollback: `arquivoRollback('0043_down.sql')`, como todo spec de migration.

⚠️ **Prova negativa de DELETE e de UPDATE tem de ser por contagem, não por
`erroDe`.** Violação de `with check` dá `42501`, mas `DELETE`/`UPDATE` fora do
alcance do `using` retornam **zero linhas sem erro nenhum**. Um teste que só
espera exceção passa verde contra um buraco aberto.

**`app/tests/permissoes.spec.ts`** — os dois verbos novos entram na lista; o
teste que exige **ponto de aplicação para todo verbo** passa a cobri-los
naturalmente (ambos são consultados em policy), sem precisar de declaração de
exceção.

Estimativa: ~14-18 testes novos, ~200-260 linhas.

---

## 9. Esforço

Comparação honesta com trabalho que o dono já viu: **bem menor que a Fase 5**
(17 tarefas), bem maior que um fix pontual. Ordem de 8 a 10 tarefas.

O grosso não é o nível — é que **apagar cargo não existe em lugar nenhum** e
precisa ser construído inteiro (serviço, hook, confirmação, tratamento do
silêncio do RLS, mensagem sobre os órfãos).

O item que era o mais caro **deixou de existir por causa da escolha do dono**:
para gatear `cargos_insert` com a régua antiga, a policy precisaria consultar um
cargo que ainda não existe (`pode_outorgar_cargo` recebe `cargo_id`, e num
`with check` de INSERT a linha ainda não está lá), obrigando a criar uma variante
da função ou duplicar a régua contra a regra de fonte única do repo. Com uma
coluna de nível, a policy compara a linha nova direto.

---

## 10. Armadilhas conhecidas que esta fase precisa respeitar

Todas já custaram caro neste projeto e estão em `CLAUDE.md`:

1. **Enum novo não se usa na mesma transação** — daí as duas migrations (§5).
2. **`alter type ... drop value` não existe** — o rollback da 0042 é incompleto
   por natureza e deve dizer isso.
3. **Aplicar migration pelo pooler: instrução por instrução, com ensaio a seco.**
   A 0018 respondeu COMMIT e não mudou nada; a 0019 teve 10 instruções engolidas
   em silêncio pelo separador. Liste as instruções e confira contra o arquivo
   **antes** de aplicar.
4. **Acentos em migration vão como escape Unicode** (`U&'...'`), nunca o
   caractere — os comentários e rótulos desta fase têm acento.
5. **`revoke`/grant fino sempre depois do grant em massa da 0016.**
6. **`cn()` não usa tailwind-merge** — classe da base do componente vence a
   passada, ao mexer no `EditorDeCargo`.
7. **Nenhum teste cria usuário real** no Supabase de produção.

---

## 11. Suposições registradas (o dono confirma ao ler, sem responder perguntas)

| # | Suposição | Se ele discordar |
|---|---|---|
| S1 | Além do nível, exigir o verbo `gerir_cargos` para mexer em cargo. | Remover a perna do verbo das três policies. Uma linha cada. |
| S2 | Ao criar/editar cargo, os verbos do cargo devem ser subconjunto dos meus. | Remover a perna `<@`. Uma linha cada. |
| S3 | Backfill põe **todos** os cargos existentes em nível 5 (ninguém ganha autoridade por migration); o dono ajusta na tela. | Trocar por semeadura a partir do escopo — um `update` com `case`. |
| S4 | Sem teto de níveis; `check (nivel >= 1)` e nada mais. Ele ilustrou com N1..N7. | Acrescentar `check (nivel <= 7)`. |
| S5 | Membro sem cargo (`cargo_id is null`) não gere cargo nenhum — cai do `null` do predicado. | Nenhuma alternativa razoável; é a leitura conservadora. |

---

## 12. Próximo passo

Revisão do spec pelo dono. Aprovado, o passo seguinte é a skill
`superpowers:writing-plans` — plano em `docs/superpowers/plans/`, tarefa a
tarefa, com a 0042 e a 0043 como tarefas separadas por causa da restrição de
transação do enum.
