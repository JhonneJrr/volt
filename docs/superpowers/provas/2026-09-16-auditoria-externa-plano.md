# Relatório de Auditoria Externa: Fase Contas (Setor 12 Financeiro, Fase 1)

**Documentos Auditados:**
- [docs/superpowers/specs/2026-09-16-contas-fase1-design.md](file:///C:/Users/felip/Documents/app%20financ/docs/superpowers/specs/2026-09-16-contas-fase1-design.md)
- [docs/superpowers/plans/2026-09-16-contas-fase1.md](file:///C:/Users/felip/Documents/app%20financ/docs/superpowers/plans/2026-09-16-contas-fase1.md)

---

## 1. CONTRADIÇÃO INTERNA

### Achado 1.1
- **Severidade:** CRÍTICO
- **Localização:** [docs/superpowers/plans/2026-09-16-contas-fase1.md](file:///C:/Users/felip/Documents/app%20financ/docs/superpowers/plans/2026-09-16-contas-fase1.md#L2678) — Task 9 (linhas 2678, 2705–2710) vs Task 10 (linhas 2966–2967)
- **Defeito:** A RPC `gerar_fatura_de_cartao` e o teste executado no Step 5 da Task 9 dependem da coluna `transacoes.transferencia_id`, que só é adicionada à tabela no Bloco 8 da Task 10.
- **Consequência prática:** A execução do Step 5 da Task 9 falha no Postgres com erro `42703 (column t.transferencia_id does not exist)`, interrompendo a esteira de execução TDD antes de alcançar a Task 10.
- **Citação literal:**
  > Task 9 (linhas 2705–2708):  
  > `⚠️ t.transferencia_id is null na soma do ciclo depende da coluna da T10 (bloco 8). Ela NÃO existe na T9 isolada — por isso o teste 12.5: a fatura soma so o ciclo ficará vermelho com 42703 se alguém rodar a T9 depois de reordenar as tarefas.`  
  > Task 10 (linhas 2966–2967):  
  > `alter table public.transacoes add column if not exists transferencia_id uuid;`

---

### Achado 1.2
- **Severidade:** CRÍTICO
- **Localização:** [docs/superpowers/plans/2026-09-16-contas-fase1.md](file:///C:/Users/felip/Documents/app%20financ/docs/superpowers/plans/2026-09-16-contas-fase1.md#L4164) — Interfaces (linhas 278–284) e Task 12-bis (linhas 4164–4180) vs Task 15 (linhas 5287–5297, 5398–5423) e [docs/superpowers/specs/2026-09-16-contas-fase1-design.md](file:///C:/Users/felip/Documents/app%20financ/docs/superpowers/specs/2026-09-16-contas-fase1-design.md#L122) — §4.2 (linhas 122–130)
- **Defeito:** A spec e a Task 12-bis criam a view `public.titulos_em_aberto` proibindo categoricamente o cliente de derivar saldos via embed de baixas para não estourar o teto de 1.000 linhas do PostgREST, mas a Task 15 ignora a view e implementa `listarTitulosEmAberto` somando baixas em JavaScript a partir do embed reverso `titulo_baixas`.
- **Consequência prática:** Em contas empresariais com volume relevante de baixas ou títulos, a consulta é truncada silenciosamente pelo limite de 1.000 linhas da API, corrompendo os saldos exibidos em tela e omitindo lançamentos pendentes sem qualquer alerta de erro.
- **Citação literal:**
  > Task 12-bis (linhas 4169–4178):  
  > `Sem esta view, a Onda C teria de derivar saldo no cliente a partir do embed reverso titulo_baixas(...) — e isso: - viola a spec §4.2, que diz saldo no cliente, NUNCA; - 🔴 cai no teto de 1.000 linhas do PostgREST em silêncio quando uma empresa tem centenas de títulos com baixas parciais; - obriga useTitulos a baixar todas as baixas da história da empresa para somar um número.`  
  > Task 15 (linhas 5290–5291, 5410–5418):  
  > `expect(TITULOS).toContain('titulo_baixas(valor_principal, desconto)');`  
  > `const baixas = (t.titulo_baixas ?? []) as Array<{ valor_principal: number; desconto: number }>;`  
  > `saldo: saldoDoTitulo(face, baixas),`

---

### Achado 1.3
- **Severidade:** IMPORTANTE
- **Localização:** [docs/superpowers/specs/2026-09-16-contas-fase1-design.md](file:///C:/Users/felip/Documents/app%20financ/docs/superpowers/specs/2026-09-16-contas-fase1-design.md#L434) — §11 (linhas 434–442) e [docs/superpowers/plans/2026-09-16-contas-fase1.md](file:///C:/Users/felip/Documents/app%20financ/docs/superpowers/plans/2026-09-16-contas-fase1.md#L124) — Global Constraints (linhas 124–126) vs Task 11 (linhas 3300–3305, 3483–3505)
- **Defeito:** A spec §11 e as restrições globais do plano exigem que `fornecedores` seja uma tabela selada (`revoke insert, update, delete from authenticated`), enquanto a Task 11 declara expressamente o oposto e libera policies diretas de INSERT, UPDATE e DELETE para usuários autenticados.
- **Consequência prática:** Se o desenvolvedor selar a tabela conforme a diretriz da spec e das restrições globais, `services/fornecedores.ts` quebra com erro de permissão `42501` em qualquer gravação (pois não existe RPC para fornecedor); se mantiver aberta conforme a T11, anula a arquitetura de tabelas seladas descrita na spec.
- **Citação literal:**
  > Spec §11 (linhas 434–442):  
  > `Então, para cada tabela nova desta fase (titulo_baixas, conciliacoes, fatura_de_cartao, a contraparte de §14): ... 3. revoke insert, update, delete from authenticated (tabela selada, §9);`  
  > Plano, Global Constraints (linhas 124–126):  
  > `Todas as tabelas novas desta fase são seladas: titulo_baixas, conciliacoes, fatura_de_cartao e fornecedores. Nenhum insert/update/delete direto do cliente via PostgREST.`  
  > Plano, Task 11 (linhas 3300–3305):  
  > `⚠️ fornecedores é a ÚNICA tabela desta fase que NÃO é selada, e a decisão é consciente... Selar fornecedores sem porta faria o cadastro nascer impossível de criar.`

---

### Achado 1.4
- **Severidade:** IMPORTANTE
- **Localização:** [docs/superpowers/plans/2026-09-16-contas-fase1.md](file:///C:/Users/felip/Documents/app%20financ/docs/superpowers/plans/2026-09-16-contas-fase1.md#L335) — Interfaces (linhas 335–341) vs Task 14 (linhas 4997–5003) e Task 15 (linhas 5463–5469, 5478)
- **Defeito:** O bloco de Interfaces especifica que `baixar_titulo` e `estornar_baixa` retornam `ResultadoDeBaixa` (sem valor de face), mas as Tasks 14 e 15 tipam o retorno como `SaldoDeTitulo` e a Task 15 calcula sinteticamente `valor_de_face` somando a baixa pontual com o saldo restante (ou fixando-o como o saldo no estorno).
- **Consequência prática:** Em títulos que sofreram baixas parciais prévias, o cálculo sintético `e.valor + e.desconto + saldo_restante` gera um `valor_de_face` adulterado e menor que o valor original do título, corrompendo o cache e o estado da tela.
- **Citação literal:**
  > Interfaces (linhas 335–339):  
  > `// O retorno de baixar_titulo / estornar_baixa (T4). NAO traz valor de face: quem precisa dos dois numeros le a view. export interface ResultadoDeBaixa { baixa_id?: string; saldo_restante: number; efetivada: boolean; }`  
  > Task 15 (linhas 5465–5467, 5478):  
  > `valor_de_face: e.valor + (e.desconto ?? 0) + Number(retorno.saldo_restante),`  
  > `return { transacao_id: transacaoId, valor_de_face: saldo, saldo, efetivada: retorno.efetivada };`

---

### Achado 1.5
- **Severidade:** MENOR
- **Localização:** [docs/superpowers/specs/2026-09-16-contas-fase1-design.md](file:///C:/Users/felip/Documents/app%20financ/docs/superpowers/specs/2026-09-16-contas-fase1-design.md#L488) — §13.2 (linhas 488–489) vs [docs/superpowers/plans/2026-09-16-contas-fase1.md](file:///C:/Users/felip/Documents/app%20financ/docs/superpowers/plans/2026-09-16-contas-fase1.md#L6169) — Task 16 (linhas 6169–6175)
- **Defeito:** A spec determina que `projecaoFimDoMes` receba saldo vindo da RPC `projecao_de_caixa`, enquanto o plano a implementa alimentada pelos dados resolvidos de `useTitulosEmAberto`.
- **Consequência prática:** Gera desalinhamento sobre a fonte de dados do cálculo mensal, criando dependência de hooks de títulos onde a arquitetura previa agregação direta do banco.
- **Citação literal:**
  > Spec §13.2 (linha 488):  
  > `A função passa a receber saldo, vindo de projecao_de_caixa (§6.7). É tarefa de código, não de teste, e sem ela o caso 4 é impossível de fechar.`  
  > Plano, Task 16 (linhas 6169–6171):  
  > `// 0067: a projecao soma SALDO, nao valor de face -- useTitulosEmAberto devolve o titulo com o saldo ja resolvido por services/titulos.ts.`

---

## 2. REQUISITO AMBÍGUO

### Achado 2.1
- **Severidade:** IMPORTANTE
- **Localização:** [docs/superpowers/plans/2026-09-16-contas-fase1.md](file:///C:/Users/felip/Documents/app%20financ/docs/superpowers/plans/2026-09-16-contas-fase1.md#L302) — Interfaces (linhas 302–310), Task 14 (linhas 4985–4989) e Task 23 (linhas 8868, 8882–8885)
- **Defeito:** O tipo `BaixaInput.data` é definido como opcional/anulável (`string | null`) nas Interfaces para permitir delegação da data ao banco via `hoje_no_espaco`, mas é tipado estritamente como `data: string` (obrigatória) na Task 14, gerando conflito ao passar `data: null` na Task 23.
- **Consequência prática:** O compilador TypeScript falha na compilação da Task 23 (`Type 'null' is not assignable to type 'string'`), quebrando o fluxo de baixa rápida ("Conferir").
- **Citação literal:**
  > Interfaces (linha 310):  
  > `data: string | null;`  
  > Task 14 (linha 4988):  
  > `data: string;`  
  > Task 23 (linhas 8882–8885):  
  > `⚠️ BaixaInput.data é string no bloco Interfaces. Para o null acima, a Onda C precisa aceitar data: string | null. Se useBaixarTitulo não aceitar, alinhe o tipo em types/titulo.ts nesta tarefa e anote como dívida`

---

### Achado 2.2
- **Severidade:** MENOR
- **Localização:** [docs/superpowers/plans/2026-09-16-contas-fase1.md](file:///C:/Users/felip/Documents/app%20financ/docs/superpowers/plans/2026-09-16-contas-fase1.md#L6896) — Task 19 (linhas 6896–6897 e 7125–7127)
- **Defeito:** A regra de desempate por descrição normalizada na conciliação bancária avalia `descricaoDaLinha.includes(normalizar(t.descricao))` sem prever o comportamento para títulos sem descrição ou com string vazia.
- **Consequência prática:** Como em JavaScript `includes("")` sempre avalia para `true`, títulos com descrição vazia vencem indevidamente títulos válidos cuja descrição textual não coincida com a linha do extrato bancário.
- **Citação literal:**
  > Task 19 (linha 7126):  
  > `contida: descricaoDaLinha.includes(normalizar(t.descricao)),`

---

## 3. LACUNA DE VERIFICAÇÃO

### Achado 3.1
- **Severidade:** IMPORTANTE
- **Localização:** [docs/superpowers/plans/2026-09-16-contas-fase1.md](file:///C:/Users/felip/Documents/app%20financ/docs/superpowers/plans/2026-09-16-contas-fase1.md#L9302) — Task 25 (linhas 9302–9303) vs [app/tests/helpers/pglite-rls.ts](file:///C:/Users/felip/Documents/app%20financ/app/tests/helpers/pglite-rls.ts#L171) (linhas 171–183)
- **Defeito:** O teste de regressão e vazamento multi-tenant da Prova 1 na Task 25 invoca `criarUsuario(db, 'a@teste.dev')` passando uma string solta, violando a assinatura real do helper que exige um objeto de opções (`criarUsuario(db, { email: '...' })`).
- **Consequência prática:** O teste da Prova 1 quebra na compilação ou instancia usuários com email indefinido (`[object Object]`), impedindo a execução limpa da suíte final de segurança.
- **Citação literal:**
  > Task 25 (linhas 9302–9303):  
  > `const a = await criarUsuario(db, 'a@teste.dev');`  
  > `const b = await criarUsuario(db, 'b@teste.dev');`  
  > `app/tests/helpers/pglite-rls.ts` (linhas 171–175):  
  > `export async function criarUsuario(`  
  > `  db: PGlite,`  
  > `  opts: { id?: string; email?: string; role?: string; app_metadata?: Record<string, unknown>; user_metadata?: Record<string, unknown> } = {}`  
  > `)`

---

### Achado 3.2
- **Severidade:** IMPORTANTE
- **Localização:** [docs/superpowers/plans/2026-09-16-contas-fase1.md](file:///C:/Users/felip/Documents/app%20financ/docs/superpowers/plans/2026-09-16-contas-fase1.md#L2050) — Task 8 (linhas 2050–2083) e Task 25 (linhas 9432–9454)
- **Defeito:** Todos os testes de congelamento de estorno cobrem exclusivamente a recusa quando `data_baixa <= data_referencia`, omitindo o caso afirmativo de que um estorno com data POSTERIOR à conciliação fechada deve ser permitido.
- **Consequência prática:** Se uma falha de implementação inverter a condição SQL `c.data_referencia >= v_data`, a suíte de testes continuará passando, mas em produção todas as baixas futuras ficarão bloqueadas para estorno indevidamente.
- **Citação literal:**
  > Task 4 (linha 1157):  
  > `where c.conta_id = v_conta and c.data_referencia >= v_data and c.fechada_em is not null`  
  > Task 8 (linhas 2051–2053):  
  > `it('12.4: baixa anterior ou igual a conciliacao fechada nao pode ser estornada', async () => {`

---

## 4. RISCO DE PERMISSÃO

### Achado 4.1
- **Severidade:** CRÍTICO
- **Localização:** [docs/superpowers/plans/2026-09-16-contas-fase1.md](file:///C:/Users/felip/Documents/app%20financ/docs/superpowers/plans/2026-09-16-contas-fase1.md#L2216) — Task 8 (linhas 2216–2222 vs linhas 2271–2287)
- **Defeito:** `fechar_conciliacao` recalcula `v_sistema := public.saldo_efetivado_da_conta(v_conta, v_data)` sem exigir `espacos_escopo_tudo()`, diferentemente de `abrir_conciliacao` que impõe essa verificação para evitar leitura recortada por setor.
- **Consequência prática:** Um usuário com alçada de conciliação restrita a um setor pode invocar `fechar_conciliacao` diretamente, fazendo com que o saldo do sistema seja calculado apenas sobre o seu setor e gravando uma diferença de conciliação falsa no histórico auditado do banco.
- **Citação literal:**
  > Task 8 (linhas 2216–2220):  
  > `ESCOPO tudo E EXIGIDO, e o motivo e o NUMERO, nao a burocracia: saldo_efetivado_da_conta copia o predicado da policy, entao para quem tem escopo de SETOR ela devolve um saldo RECORTADO. Fechar caixa contra um saldo parcial assina uma diferenca falsa.`  
  > Task 8 (linhas 2271–2274, 2287):  
  > `if not coalesce(v_espaco in (select public.espacos_onde_posso('conciliar_banco'::public.permissao_cargo)), false) then raise exception 'sem permissao para conciliar banco' using errcode = '42501'; end if;`  
  > `v_sistema := public.saldo_efetivado_da_conta(v_conta, v_data);`

---

### Achado 4.2
- **Severidade:** IMPORTANTE
- **Localização:** [docs/superpowers/plans/2026-09-16-contas-fase1.md](file:///C:/Users/felip/Documents/app%20financ/docs/superpowers/plans/2026-09-16-contas-fase1.md#L3030) — Task 10 (linhas 3030–3038)
- **Defeito:** A função `transferir_entre_contas` valida apenas `espacos_onde_posso('lancar')` no nível do espaço, não checando se o usuário possui escopo total (`espacos_escopo_tudo()`) ou autorização específica para movimentar contas patrimoniais gerais.
- **Consequência prática:** Usuários operacionais com permissão de lançamento restrita a um setor específico ganham capacidade de transferir quantias arbitrárias entre as contas bancárias da empresa.
- **Citação literal:**
  > Task 10 (linhas 3030–3033):  
  > `if not coalesce(v_espaco_o in (select public.espacos_onde_posso('lancar'::public.permissao_cargo)), false) then raise exception 'sem permissao para lancar neste espaco' using errcode = '42501'; end if;`

---

## 5. PROMESSA NÃO CUMPRIDA

### Achado 5.1
- **Severidade:** CRÍTICO
- **Localização:** [docs/superpowers/specs/2026-09-16-contas-fase1-design.md](file:///C:/Users/felip/Documents/app%20financ/docs/superpowers/specs/2026-09-16-contas-fase1-design.md#L419) — §10 (linha 419) e [docs/superpowers/plans/2026-09-16-contas-fase1.md](file:///C:/Users/felip/Documents/app%20financ/docs/superpowers/plans/2026-09-16-contas-fase1.md#L3075) — Task 10 (linhas 3075–3128) vs Task 15 (linhas 5673–5690) e Task 22 (linhas 8504–8508)
- **Defeito:** A spec §10 e a Task 10 criam a RPC `pagar_fatura_de_cartao` especificamente para marcar `paga_em` e amarrar `transferencia_id` na fatura selada, mas a Task 15 não cria serviço nem hook para ela e a Task 22 liga o botão "Pagar fatura" diretamente à transferência genérica `transferir_entre_contas`.
- **Consequência prática:** O usuário clica em "Pagar fatura", o saldo é transferido entre as contas, mas a tabela `fatura_de_cartao` nunca tem `paga_em` preenchido, permanecendo eternamente como fatura não paga no banco.
- **Citação literal:**
  > Task 10 (linhas 3075–3079):  
  > `PAGAR A FATURA E UMA TRANSFERENCIA (spec §10), nunca dois lancamentos soltos... e fatura_de_cartao e SELADA, entao sem esta funcao a fatura nasceria impagavel`  
  > Task 22 (linhas 8504–8507):  
  > `// 🔴 Pagar a fatura e uma TRANSFERENCIA (spec §10/§12), nunca dois lancamentos soltos que se anulam -- o botao abre o dialogo de transferencia, ja com o cartao no destino.`

---

### Achado 5.2
- **Severidade:** IMPORTANTE
- **Localização:** [docs/superpowers/plans/2026-09-16-contas-fase1.md](file:///C:/Users/felip/Documents/app%20financ/docs/superpowers/plans/2026-09-16-contas-fase1.md#L164) — File Structure (linha 164), Task 15 (linha 5139) e Task 22 (linhas 8290–8292)
- **Defeito:** O hook `useTransferirEntreContas` é prometido na estrutura de arquivos e declarado na seção `Produces` da Task 15, mas seu código não é implementado em nenhum arquivo gerado pela referida tarefa.
- **Consequência prática:** Falha de compilação em qualquer componente da interface que tente importar o hook de `@/lib/hooks/useTitulos` ou `@/lib/services/transferencias`.
- **Citação literal:**
  > Task 15 (linha 5139):  
  > `Produces: ... useTransferirEntreContas`  
  > Task 22 (linhas 8290–8292):  
  > `Consumes: ... useTransferirEntreContas (lib/hooks/useTitulos.ts ou services/transferencias.ts — use o nome do File Structure; se a Onda C divergiu, alinhe e relate)`

---

## Suspeitas não confirmadas

1. **Trigger de contenção e `new.desconto` nulo em `tg_titulo_baixas_contencao`:**  
   Na Task 3 (linha 868), a verificação `if v_ja + new.valor_principal + new.desconto > v_face` poderia avaliar para `NULL` caso `new.desconto` fosse nulo, ignorando o bloqueio; todavia, a coluna `desconto` possui constraint DDL `NOT NULL DEFAULT 0`, o que impede a entrada de nulos diretamente no Postgres.
2. **Ausência de chave estrangeira com `espaco_id` composto entre `transacoes` e `fornecedores`:**  
   A constraint referencia apenas `fornecedores(id)` e não `(id, espaco_id)` devido a limitações de índices únicos descritas na própria Task 11; o isolamento multi-tenant de fornecedores é garantido em tempo de execução pelas policies RLS da tabela `transacoes` e pelo serviço.

---

O achado individual mais caro de todos é a contradição entre a view `titulos_em_aberto` e a função `listarTitulosEmAberto` (Achado 1.2), pois neutraliza silenciosamente em produção o motivo central de toda a arquitetura de banco da fase, reintroduzindo a corrupção e perda de saldos em tela pelo teto de 1.000 linhas do PostgREST sem disparar qualquer exceção.
