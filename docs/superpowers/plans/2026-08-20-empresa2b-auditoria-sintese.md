# Correções do plano 2B — síntese

62 achados sobreviventes colapsam em **7 causas raízes** e **26 itens únicos**. As duplicatas estão marcadas em cada item.

---

## RAIZ A — O perímetro de acesso é mais largo do que o texto do plano diz

*(6 achados: contas_delete; `espacos_meus()` sem `ativo`; teste "perde tudo" ×3 ângulos; `apagar_lancamento` sem recorte ×2; `drop function` devolvendo EXECUTE ao PUBLIC)*

O plano recorta **só `transacoes`**, mas o cabeçalho da 0032 e o nome dos testes prometem revogação total. As cinco tabelas financeiras (`contas`, `categorias`, `orcamentos`, `metas`, `aportes`) continuam abertas a SELECT/INSERT/UPDATE/DELETE por `espacos_meus()` (`0022_tenancy.sql:181-191` — filtra só `usuario_id`, não conhece `ativo`, e a coluna nem existe antes da 0031). **Correção estrutural: um ponto único — `and m.ativo` dentro de `espacos_meus()` e `espacos_meus_como_dono()`, mais o DELETE de `contas` restrito ao dono.** Resolve simultaneamente o membro comum que apaga a base inteira por cascade e o desligado que continua escrevendo.

- **A1.** `contas_delete` (`0024:281-282`) libera DELETE a qualquer papel, e `transacoes.conta_id ... on delete cascade` (`0003_tables.sql`) roda em trigger RI com row security desligada — o funcionário destrói todos os lançamentos sem tocar em policy nova. O bloco D da 0024 adiou isso "para a fase de papéis diferenciados", que **é esta**.
  **Ação:** na 0032, trocar o `using` de `contas_delete` por `espaco_id in (select public.espacos_meus_como_dono())` e acrescentar teste nos dois sentidos (membro recebe 42501 / dono apaga).
- **A2.** Acrescentar `and m.ativo` ao corpo **inteiro** (`create or replace` substitui tudo) de `espacos_meus()` e `espacos_meus_como_dono()` na 0032; a coluna nasce `true` na 0031, então o app pessoal não muda.
- **A3.** O teste "MEMBRO DESLIGADO perde tudo na hora" mede metade: o desligado nunca foi autor no fixture (plano 750-760), e `transacoes_select:1010` tem `or criado_por = auth.uid()` sem guarda de `ativo`.
  **Ação:** o desligado lança **antes** de ser desligado; assertar zero também em `contas`; se A2 não for aceita, renomear o teste e corrigir o cabeçalho da 0032 (912-914) para "desligar revoga transacoes; cadastro continua".
- **A4.** `transacoes_delete` sem recorte: **medido** — `delete from t` sem WHERE/RETURNING não lê coluna, então a policy de SELECT não recorta nada; quem tem o verbo apaga o que não enxerga. E o comentário 1045-1046 afirma que "a mitigação da 0024 é preservada" — a 0024 exigia `dono OU autor da linha` (`0024:322-331`); o plano preserva só a perna do dono e **alarga** a outra.
  **Ação:** `... and espaco_id in (select espacos_onde_posso('apagar_lancamento')) and (criado_por = (select auth.uid()) or espaco_id in (select espacos_escopo_tudo()))`, e reescrever o comentário 1045-1046.
- **A5.** O `drop function` da Task 6 devolve EXECUTE ao PUBLIC; a 0022 publica **três** instruções (`0022:767-769`), o plano fala só do grant.
  **Ação:** escrever no Step 3 da Task 6 (e no `0033_down.sql`) que as três instruções — `revoke all from public`, `revoke all from anon`, `grant execute to authenticated` — são republicadas na mesma transação.

---

## RAIZ B — `setor_id` não é governado, e o fallback "primeiro setor" é invenção do plano

*(6 achados: fallback do gatilho; escrita de setor_id livre; espaço sem setor ×3; comentário "nunca fica sem setor"; comentário do índice)*

O spec D9:225 manda "recebe, por omissão, o setor de **quem lançou**"; "primeiro setor do espaço" é regra do **backfill** (D9:230). O plano copiou o fallback para o gatilho, e o gatilho não confere nada quando `setor_id` vem preenchido. **Correção estrutural: autor sem setor deixa `setor_id` nulo, e nulo é visível ao autor e a quem tem escopo `tudo`; a escrita de `setor_id` passa a ser conferida no WITH CHECK.**

- **B1.** O dono nunca tem setor (`0029:338-339` insere sem `setor_id`) — todo lançamento dele (folha, pró-labore, fornecedores) cai no setor mais antigo e fica visível a quem tem escopo `setor` ali. Inversão exata do recorte que a fase existe para criar.
  **Ação:** remover o `select ... limit 1` das linhas 609-615; sem setor do autor, `new.setor_id` fica nulo. Teste: lançamento do dono **não** aparece para membro de escopo `setor`.
- **B2.** `transacoes_insert` (1016-1022) exige só o verbo; `transacoes_update` (1026-1043) tem USING e WITH CHECK idênticos, sem fixar `setor_id`, `criado_por` nem `espaco_id`. Um membro de escopo `setor` lança na Logística e some da própria vista; quem tem `editar_alheio` pode reescrever a autoria. O spec D9:225 diz que **só** escopo `tudo` escolhe outro setor.
  **Ação:** no WITH CHECK de INSERT e UPDATE, exigir `setor_id` = setor do autor **ou** `espaco_id in (select public.espacos_escopo_tudo())` (função de conjunto, nunca coluna dentro da chamada), e `criado_por = (select auth.uid())` para quem não entra por `escopo_tudo`.
- **B3.** Empresa sem nenhum setor é o caminho **padrão** (a entrevista é Task 9, Onda 2, cortável): o backfill vira no-op e o `comment on function` (621) afirma "nunca deixa lançamento de EMPRESA sem setor". Degradação é benigna hoje (sem setor, ninguém tem escopo `setor` efetivo), mas os lançamentos dessa janela ficam invisíveis para sempre quando o admin criar setores depois.
  **Ação:** corrigir o `comment on function`; tratar `setor_id is null` como visível dentro do espaço no ramo de escopo `setor` da 0032; acrescentar `raise notice` de contagem (`... where e.pessoal=false and t.setor_id is null`) no ensaio a seco, no padrão do bloco F da 0029. **Não** criar setor "Geral" automático — é preset nosso virando vocabulário do cliente, proibido pelo D6.
- **B4.** O comentário do `idx_transacoes_espaco_setor` (580-582) afirma um mecanismo impossível: sublink IN sob OR vira SubPlan hasheado, não usa índice. A justificativa verdadeira é a manutenção da FK (`on delete set null` varre `transacoes` inteira sem índice).
  **Ação:** trocar uma linha de comentário. **Não** mexer na forma da policy — `= any(array(...))` não ajudaria sob o OR.

---

## RAIZ C — Permissão que não pode ser concedida nem corrigida

*(5 achados: cargo nasce vazio; nenhuma task atribui cargo ×2; rebaixamento silencioso dos membros antigos; D5 regerar senha)*

**Este é o cruzamento que ameaça a entrega.** O cargo nasce `'{}'` (284), o único caminho de criação na Onda 1 é o inline do diálogo, **não existe UPDATE nem policy nem RPC que escreva `cargo_id`/`setor_id` no vínculo** (`0022:257` concede só `select, delete`; `0022:253-256` diz "mudar de papel não existe nesta fase"), e o editor de permissões só chega na Task 7, que o plano declara cortável. Se o corte do dia 24 acontecer, **todo funcionário fica sem poder nada, sem caminho de conserto que não seja SQL na mão** — enquanto o portão (1667) promete ao dono que "o cargo já governa o que a pessoa vê e faz". A Edge Function ainda escreve o comentário "a pessoa entra sem poder nada até o admin dar um cargo" (1499), descrevendo um caminho inexistente.

- **C1.** Default contra o spec D6:165-167 ("cargo novo abre com quase tudo desligado: lançar, anexar, editar o próprio" — a lista é o que fica **ligado**), sem constar em "Divergências deliberadas".
  **Ação:** `permissoes ... not null default '{lancar,anexar_nota,editar_proprio}'::public.permissao_cargo[]`, ajustando o teste 143 e o item 4 da Task 5 (o inline herda o default).
- **C2.** **Antecipar para a Onda 1** uma RPC `security definer` `definir_cargo_do_membro(p_espaco, p_usuario, p_cargo_id, p_setor_id)` restrita a `espacos_meus_como_dono()`, provada nos dois sentidos, e expor a ação na `PessoasPage` (Task 6). Alternativa mais barata: dobrar a RPC da Task 8 para aceitar cargo/setor e ativo, evitando uma migration a mais.
- **C3.** A 0032 rebaixa em silêncio todo membro não-`dono` pré-2B (hoje `0024:308-315` dá INSERT a qualquer membro; depois exige o verbo, e não há backfill de `cargo_id`). O próprio spec impôs contagem antes de mexer em `convites` (linha 116).
  **Ação:** acrescentar ao ensaio a seco da Task 3 `select papel, count(*) from public.espaco_membros where papel <> 'dono' group by 1` — se der zero, o item morre em 30 segundos; se der linhas, decidir com o dono entre cargo "Padrão" backfillado ou rebaixamento aceito por escrito.
- **C4.** D5 ("regerar senha invalida a anterior na hora") não tem task em nenhum dos dois planos, e não há `resetPasswordForEmail` no produto. Pior: `removerMembro` apaga só o vínculo, o usuário de auth continua e o e-mail fica ocupado — **senha provisória perdida = conta inutilizável sem acesso ao painel do Supabase.**
  **Ação:** rota irmã na `criar-funcionario` sob checagem de dono que gera senha nova via service_role e remarca `perfis.senha_provisoria`; se não couber, declarar como divergência **com a consequência escrita**.

---

## RAIZ D — Texto que promete o que o mecanismo não faz

*(7 achados: três verbos sem mecanismo ×3; comentário da 0032; coluna "Vê" ×2; D8 sem divergência; consultor com números parciais)*

A fase inteira nasceu de "9 casos de texto que promete o que não existe" e reintroduz a mesma classe. **Correção estrutural: um teste que exija, por verbo, a existência de um ponto de aplicação em `supabase/` ou `app/src/`.**

- **D1.** `anexar_nota`, `gerir_pessoas` e `usar_consultor` não aparecem em nenhuma policy, função ou checagem — só em enum e rótulo — e a Task 7 os entrega como checkbox **clicável** (`toHaveCount(7)`, 1712). É a Divergência 2 aplicada de forma inconsistente. Nuance: os dois primeiros nomeiam funcionalidades que **existem** (`consultor-ia`, `ler-nota`) — a mentira é "este checkbox controla o acesso", quando todo mundo tem. `anexar_nota` é nomeado pelo próprio spec D6, então cortá-lo seria divergência nova.
  **Ação:** amarrar `usar_consultor` (checagem na `consultor-ia`) e `gerir_pessoas` (a `criar-funcionario` aceita dono OR o verbo) agora — são baratos e o deploy está desbloqueado (P5); declarar `anexar_nota` como quarta divergência, o único verbo sem ponto de aplicação, com o motivo. Trocar o teste de rótulo (1174) por um que exija ponto de aplicação por verbo, e renomear o teste "os 7 verbos COM MECANISMO HOJE" (115).
- **D2.** Coluna "Vê" da `PessoasPage` continua `—` depois da fase inteira (a RPC da Task 6 devolve `setor_nome`, `cargo_nome`, `ativo`, sem `escopo`), e o bloco de comentário `PessoasPage.tsx:31-48` — que diz que `espaco_membros` não tem coluna de status — vira falso com a 0031.
  **Ação:** acrescentar `escopo public.escopo_cargo` ao `returns table` da 0033 e renderizar com `ROTULO_ESCOPO`; reescrever o comentário 31-48 no mesmo Step. Se ficar de fora, **apagar a coluna** antes da vistoria de design.
- **D3.** D8 (busca por CPF com três amarras) foi delegado a este plano pelo 2A (`2026-08-15-empresa2a...md:1822-1824`) e não tem task nem divergência.
  **Ação:** uma linha em "Divergências deliberadas": o CPF fica pela finalidade 1 (validar pessoa real, já construída); busca e limite de tentativas saem para a fase que precisar adicionar conta existente.
- **D4.** Depois da 0032, `consultar_saldo` e `consultar_orcamentos` da `consultor-ia` (`index.ts:634-662`, `745-791`) somam cadastro do espaço inteiro contra transações recortadas → número incoerente. Sem vazamento e sem caminho de UI hoje (`router.tsx:196` é `<div>Consultor</div>`).
  **Ação:** uma frase em "Riscos desta fase".

---

## RAIZ E — A rede de testes mede forma, não comportamento

*(12 achados: `'despesa'`; `contas` sem `tipo` ×2; `permissoes` string crua; `editar_proprio`/escopo `proprios` sem teste positivo; `apagar_lancamento` sem teste ×2; mutação 3 em bloco; backfill/gatilho sem teste; FKs sem teste; 44px; página em branco; teste 42501 ×2; matriz época 24)*

**Correção estrutural: o plano carrega código para ser transcrito literalmente — o código não roda, e as mutações prescritas não mordem.** Sem isso, o Step 2 ("rodar e ver falhar") falha pelo motivo errado, que é o pior estado de um plano TDD.

- **E1 (bloqueante, custo: minutos).** `'despesa'` não é valor de `tipo_transacao` (`0002_enums.sql:22` → `entrada|saida`) nas 8 ocorrências: **463, 481, 754, 758, 799, 812, 855, 871**. Nas linhas 799 e 855 o teste passaria **verde pelo motivo errado** se alguém "consertar" o expect.
  **Ação:** trocar por `'saida'` nas 8.
- **E2 (bloqueante).** `insert into public.contas` sem `tipo` (NOT NULL sem default, `0003_tables.sql:33`) nas linhas **435 e 732** — dentro de `empresaComMembro` e de `cenario`, logo 3/4 e 8/9 testes morrem com 23502.
  **Ação:** `insert into public.contas (espaco_id, nome, tipo, saldo_inicial) values ($1,'Caixa','banco',0)`, como `migration-0024.spec.ts:441`.
- **E3 (bloqueante).** **Medido no PGlite 0.5.4 deste repo:** array de enum nascido na própria migration volta como string crua `'{}'`, não `[]` — `expect(rows[0].permissoes).toEqual([])` (143) é inalcançável, e o conserto preguiçoso (`toBeTruthy`) apaga a asserção de menor privilégio do D6.
  **Ação:** `select escopo, permissoes::text[] as permissoes ...` na linha 140.
- **E4.** `editar_proprio` e o escopo `proprios` **não têm teste positivo**: apagar o ramo `criado_por = auth.uid() and espacos_onde_posso('editar_proprio')` de `transacoes_update`, ou o `or criado_por = auth.uid()` de `transacoes_select`, deixa os 9 verdes (refeito teste a teste). A pessoa poderia não ver nada e a suíte ficaria verde.
  **Ação:** dois testes (escopo `proprios` lança e vê a própria linha, continuando sem ver a do dono; `['lancar','editar_proprio']` edita o próprio com 1 linha em RETURNING) e as duas mutações correspondentes no Step 6.
- **E5.** `apagar_lancamento` não tem **nenhum** teste em espaço de empresa — o único DELETE (877) é o do app pessoal, que entra pelo curto-circuito de dono. `migration-0024.spec.ts:545` não cobre: é época fixa `bancoComMigrationsReais(24)`.
  **Ação:** dois testes (com o verbo apaga o próprio / sem o verbo recebe zero linhas) e uma quarta linha na tabela de mutações.
- **E6.** A mutação 3 do Step 6 roda as três funções em bloco e **mascara** que `meus_setores()` não está coberta (refeitas isoladamente: `escopo_tudo` vermelho, `onde_posso` vermelho, `meus_setores` **verde**). Caso descoberto: desligado com cargo de escopo `setor` continua vendo o setor inteiro.
  **Ação:** quebrar em três linhas da tabela, uma por função, mais um teste de desligado com escopo `setor`. Acrescentar a mutação "apagar `and m.ativo` de `espacos_meus()`" (ver A2).
- **E7.** O gatilho e o backfill da 0031 não são exercitados: `bancoComMigrationsReais` aplica as migrations com `transacoes` vazia, e nos 4 testes o membro **sempre** tem setor — o ramo de fallback nunca roda, embora a Task 5 grave `setor_id: setorId ?? null` de propósito.
  **Ação:** teste do ramo de fallback do gatilho (depois da correção B1: autor sem setor → nulo) e teste "empresa sem nenhum setor".
- **E8.** Contradição interna da Task 6: a linha 1629 manda copiar o corpo de `membros_do_espaco` **byte a byte** (que levanta 42501 para não-membro, `0022:745-751`) e a 1617 espera `toHaveLength(0)`. Perigo real: o conserto preguiçoso remove o `raise` e **nenhum** teste acusa — `migration-0022.spec.ts:107` é época fixa 22.
  **Ação:** trocar por `erroDe(...)` + `expect(erro.code).toBe('42501')`, espelhando `migration-0022.spec.ts:685-691`, e escrever no Step 3 que a guarda de pertencimento é intocável.
- **E9 (menores, aplicar se sobrar folga).** Duplicar o teste de FK composta para `fk_membro_setor` e `fk_transacao_setor` (só `fk_membro_cargo` tem); o teste dos 44px não abre o `EditorDeCargo` e o `if (caixa)` (1745) pula o alvo que quebraria — abrir o editor, contar alvos e mirar o elemento clicável, não o `input` cru; uma âncora positiva antes dos três `toHaveCount(0)` (1718-1724); o teste que falta na matriz de isolamento é o do **ex-membro** (linha removida de `espaco_membros`, zero linhas nos próprios lançamentos).
- **E10.** O `beforeEach` da Task 5 remove o catch-all `**/rest/v1/**`, e o POST `rpc/membros_do_espaco` sai para a **produção** (`app/.env.local` aponta para `ngqebrprfnxbkrcbptns`). Leitura sem sessão, 401, não viola a regra dura — mas é tráfego do CI para produção e fonte de flake.
  **Ação:** registrar o catch-all como **primeira** rota do `beforeEach` e os dois padrões específicos depois.

---

## RAIZ F — Os `Files` das tasks não listam os arquivos que declaram tipo e validação

*(7 achados: `database.ts` sem setores/cargos; `EntradaDeFuncionario`; mock `senhaProvisoria`; `validarCorpo`; `MembroDoEspaco` ×3; `membros.ts` TBD; interfaces sem argumento)*

Erros de compilação garantidos no portão, **depois** do trabalho feito — e, com `git add` de arquivos nomeados, um commit que quebra o build de quem clonar.

- **F1.** `supabase.from('setores')` / `.from('cargos')` não compilam: `Database` é escrito à mão (`app/src/types/database.ts:35-137`) e não há `supabase gen types` em nenhum script.
  **Ação:** acrescentar `app/src/types/database.ts` aos Files da Task 4 e escrever os blocos `setores`/`cargos` (Row/Insert/Update/Relationships).
- **F2.** Task 5, três defeitos no mesmo trecho: o tipo real é `NovoFuncionario` (`funcionarios.ts:11`), não `EntradaDeFuncionario`; o corpo do fio é snake_case (`funcionarios.ts:31-37`, `validacao.ts:24-30`, contrato em `index.ts:9`); e o mock (1455) devolve `senhaProvisoria` enquanto o serviço lê `usuario_id` + `senha_provisoria` (`funcionarios.ts:51-54`) — o teste **nunca** ficaria verde, independentemente do resto.
  **Ação:** `NovoFuncionario`; mostrar a alteração do `body`; padronizar `setor_id`/`cargo_id`; mock → `{ usuario_id: 'uid-teste', senha_provisoria: 'Abc12345xyz!' }`.
- **F3.** Os dois campos novos entram por fora de `validarCorpo` — o único ponto testado do corpo (`criar-funcionario.spec.ts:83-142`) — e o snippet lê `corpoBruto`, que é `unknown` (`index.ts:134`), então nem tipa.
  **Ação:** acrescentar `supabase/functions/criar-funcionario/validacao.ts` e `app/tests/criar-funcionario.spec.ts` aos Files da Task 5, com `setor_id`/`cargo_id` opcionais em `CorpoCriarFuncionario`/`CorpoValidado` e casos de teste (ausente ok, não-string recusado, não-uuid recusado).
- **F4.** Task 6 muda o formato de `membros_do_espaco` sem listar `app/src/types/espaco.ts:56-61` (`MembroDoEspaco`, com o comentário "EXATAMENTE quatro colunas") nem `app/src/types/database.ts:162-165`. `SecaoMembros.tsx` **não** quebra — lê só os campos antigos.
  **Ação:** acrescentar os dois arquivos aos Files **e ao `git add` do Step 7**, atualizando os dois comentários.
- **F5.** `app/src/lib/services/membros.ts` (1769) não existe; o domínio vive em `espacos.ts` (`membrosDoEspaco:31`, `removerMembro:55`) e o hook em `useEspacoGestao.ts` (`useMembros:27`). Nenhum arquivo de hook consta nos Files da Task 8, e a `PessoasPage` consome por hook.
  **Ação:** trocar por `Modify: app/src/lib/services/espacos.ts` + `Modify: app/src/lib/hooks/useEspacoGestao.ts`, nomeando `definirAtivoDoMembro` e `useDefinirAtivoDoMembro` (invalidando `CHAVE_MEMBROS`).
- **F6.** Linha 1149 declara `useCriarSetor()`, `useCriarCargo()`, `useAtualizarCargo()` sem argumento; as definições (1353, 1361, 1369) exigem `espacoId: UUID`.
  **Ação:** corrigir a linha 1149 e citar `useEspacoAtivo()` como origem do id nas Tasks 7 e 9.

---

## RAIZ G — Onda 2 subespecificada (e um portão cego)

*(5 achados: colisão "Hierarquia" ×2; 8º item de navegação; entrevista sem mecanismo; numeração 0033 ×3 + `LinhaDePessoa`)*

- **G1.** `AppShellEmpresa.tsx:29` **já** tem um item chamado "Hierarquia" apontando para `paths.empresaPessoas`, e o mockup que a Task 7 proíbe interpretar (1687) é **uma** tela com três abas (`aba-hierarquia.html:54` — Pessoas | Cargos | Setores), não "setores à esquerda, cargos à direita" (1752).
  **Ação:** decidir e escrever no plano antes do Step 3: (a) `HierarquiaPage` assume `paths.empresaPessoas` com as três abas do mockup, `PessoasPage` vira uma delas, navegação continua com 7 itens (dissolve G2); ou (b) o item existente vira "Pessoas" e nasce um 8º.
- **G2.** Se nascer o 8º item, `app/tests/visual/empresa-shell.spec.ts:21-26` e `:53` cravam 7 — e o portão do Step 6 é `npm test -- --project=unit`, que `testIgnore: /visual[\\/]/` torna cego ao único projeto que mede UI, numa task 100% UI. O portão entre as ondas vem **antes** da Task 7, não salva.
  **Ação:** acrescentar `app/tests/visual/empresa-shell.spec.ts` aos Files da Task 7 e trocar o portão do Step 6 por `npm run lint && npm run build && npm test -- --project=unit && npm test -- --project=visual`.
- **G3.** A Task 9 não define **nenhum** mecanismo de "primeiro login": não há flag no schema, no app nem no spec (D7:170-179 não diz onde mora a marca nem quem dispara o redirect). Um subagente inventaria — e as duas saídas óbvias são ruins (entrevista a cada login, ou `localStorage`).
  **Ação:** escrever no plano onde mora a marca (coluna em `espacos`, ou derivar de "sem setor, sem cargo, sem 2º membro") e a condição exata do redirect em `ProtectedRoute.tsx`, onde os gates de sessão/MFA/senha provisória já vivem.
- **G4.** `0033` é reivindicada por duas migrations (linha 89 vs. 1559 vs. 1767) e a tabela da Onda 1 omite a 0033 da Task 6; `LinhaDePessoa.tsx` (linha 90) não é criado por task nenhuma.
  **Ação:** corrigir a linha 89 para `0034_desligar_membro.sql`, acrescentar `0033_membros_com_cargo.sql` + `rollback/0033_down.sql` à tabela da Onda 1, e remover a linha 90 (ou pôr `LinhaDePessoa.tsx` nos Files da Task 8).

---

# Prioridade pelo prazo (hoje 20/08, entrega 26/08)

## BLOQUEIA COMEÇAR A ONDA 1 — corrigir no arquivo do plano ANTES da Task 1

Todas são edições de texto no plano. Tempo estimado: **1h a 1h30**.

| # | Ação em uma linha |
|---|---|
| E1 | Trocar `'despesa'` por `'saida'` nas linhas 463, 481, 754, 758, 799, 812, 855, 871. |
| E2 | Acrescentar `tipo` (`'banco'`) aos dois `insert into public.contas` das linhas 435 e 732. |
| E3 | Trocar a linha 140 para `select escopo, permissoes::text[] as permissoes`. |
| C1 | Decidir o default de `permissoes` (recomendado: `'{lancar,anexar_nota,editar_proprio}'`, alinhado ao D6) e ajustar o teste 143 e o item 4 da Task 5. |
| C2 | Escrever na Onda 1 a RPC de atribuir cargo/setor (dobrando a da Task 8) — sem ela a fase entrega um sistema onde ninguém pode nada se a Onda 2 cair. |
| A2 + A1 | Escrever na Task 3 o `and m.ativo` nas duas funções de conjunto e o `contas_delete` restrito ao dono. |
| B1 + B2 | Remover o fallback "primeiro setor" do gatilho e escrever o WITH CHECK de `setor_id`/`criado_por` na 0032. |
| — (0031) | Trocar as três FKs compostas para a forma de lista: `on delete set null (cargo_id)`, `(setor_id)`, `(setor_id)` — padrão já escrito em `0016:45-53`; sem isso, apagar cargo/setor em uso anula `espaco_id` NOT NULL → 23502. |
| G4 | Corrigir a numeração 0033/0034 e a tabela de estrutura (duas linhas). |
| P1/P3 | Confirmar que 0026–0029 foram aplicadas e `criar-funcionario` publicada — a Onda 1 numera a partir de 0030 e depende disso. |

## PODE SER CORRIGIDO DURANTE a execução da task

| Task | Itens |
|---|---|
| Task 2 | E7 (teste de fallback e de "empresa sem setor"), B3 (comentário + `raise notice` de contagem), B4 (comentário do índice), E9 (FKs restantes). |
| Task 3 | E4 (dois testes positivos), E5 (dois testes de DELETE), A4 (recorte + comentário 1045-1046), E6 (mutação em três linhas), A3 (refazer o teste do desligado), C3 (contagem no ensaio a seco). |
| Task 4 | F1 (`database.ts`), F6 (assinaturas), D1 (teste de ponto de aplicação por verbo). |
| Task 5 | F2, F3, E10. |
| Task 6 | E8 (42501), A5 (as três instruções de grant), F4 (`espaco.ts`/`database.ts` + `git add`), D2 (coluna "Vê" + comentário 31-48), C2 (ação de trocar cargo na tela). |
| Task 7 | G1 (decidir a estrutura antes do Step 3), G2 (portão visual), E9 (44px, âncora). |
| Task 8 | F5 (`espacos.ts` + `useEspacoGestao.ts`). |
| Task 9 | G3 (definir a marca de primeiro login) — **ou cortar, ver abaixo**. |

## DÍVIDA DATADA — registrar por escrito e seguir

1. **C4** — regerar senha provisória não existe; senha perdida hoje = conta inutilizável (o e-mail fica ocupado, `removerMembro` só apaga o vínculo). Se não couber, divergência **com a consequência escrita**.
2. **D1 parcial** — `anexar_nota` fica sem ponto de aplicação: quarta divergência declarada (o spec D6 o nomeia, cortá-lo seria divergência nova).
3. **D3** — busca por CPF (D8) sai para a fase que precisar adicionar conta existente.
4. **D4** — consumidores que misturam cadastro do espaço inteiro com transações recortadas devolvem número incoerente (`consultor-ia`, Painel futuro).
5. **A1 estendido** — restringir INSERT/UPDATE/DELETE de `categorias`, `orcamentos`, `metas` e `aportes`: registrar como dívida, **não** como "está coberto pelo spec" (o D9 justifica só visibilidade; escrita nunca foi considerada).
6. **E9/matriz** — segundo espaço de empresa no `migration-0032.spec.ts` e teste do ex-membro; `rls-invariante.spec.ts` continua congelado na época 19.

---

# Impacto no tamanho da fase

**Sim, isto aumenta a fase.** O acréscimo real é: uma RPC de atribuição de cargo (C2, ~meio dia com teste nos dois sentidos), a mudança em `espacos_meus()` e `contas_delete` (A1/A2, com risco de regressão no app pessoal — exige rodar a suíte inteira, 14 min, e não só `--project=unit`), o WITH CHECK de `setor_id` (B2, mexe na tarefa de maior risco do plano) e cerca de **10 testes novos** nas Tasks 2, 3 e 6. Some ~1,5 a 2 dias de Onda 1. Com 6 dias e uma aplicação de migration em produção pendente (0026–0029, instrução por instrução, com ensaio a seco), a Onda 1 corrigida consome praticamente a janela.

**Recomendação de corte, nesta ordem:**

1. **Cortar a Task 9 (entrevista)** — é a única task sem mecanismo definido (G3), obrigaria o implementador a inventar a persistência, e o spec D7 já declara todos os passos puláveis. Corte limpo, sem dívida técnica nova.
2. **Reduzir a Task 7 ao editor de permissões mínimo** (nome, escopo, os verbos com mecanismo) e resolver G1 pela opção (a) — a `HierarquiaPage` assume `paths.empresaPessoas`, sem 8º item — o que também elimina G2 e o retrabalho de navegação.
3. **Não cortar C2.** Se a escolha for entre a Task 7 completa e a RPC de atribuir cargo, a RPC vence: sem ela o motor da Onda 1, que é a parte não-cortável, entrega uma empresa onde nenhum funcionário pode fazer nada e o único conserto é SQL na mão.