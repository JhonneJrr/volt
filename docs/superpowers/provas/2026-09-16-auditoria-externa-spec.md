# Relatório de Auditoria Externa: Especificação da Fase Contas

**Documentos auditados:**
- [docs/superpowers/specs/2026-09-16-contas-fase1-design.md](file:///C:/Users/felip/Documents/app%20financ/.claude/worktrees/contas/docs/superpowers/specs/2026-09-16-contas-fase1-design.md)
- [docs/superpowers/provas/2026-09-16-prova-titulo-baixas.md](file:///C:/Users/felip/Documents/app%20financ/.claude/worktrees/contas/docs/superpowers/provas/2026-09-16-prova-titulo-baixas.md)

---

## 1. CONTRADIÇÃO INTERNA

- **CRÍTICO** — [docs/superpowers/specs/2026-09-16-contas-fase1-design.md](file:///C:/Users/felip/Documents/app%20financ/.claude/worktrees/contas/docs/superpowers/specs/2026-09-16-contas-fase1-design.md) (§5, linhas 153–161) em contradição com [docs/superpowers/provas/2026-09-16-prova-titulo-baixas.md](file:///C:/Users/felip/Documents/app%20financ/.claude/worktrees/contas/docs/superpowers/provas/2026-09-16-prova-titulo-baixas.md) (§1, linhas 51–60 e § "O que isto muda", linhas 219–222): O documento instrui ajustar apenas a guarda do teto de `emitir_credito_de_fatura` e promete que o usuário nunca verá erro de FK, mas não especifica o tratamento da perna `titulo_removido` que executa `delete from public.transacoes` quando o crédito liquida o saldo restante. Confirmado no código de produção em [supabase/migrations/0060_faturamento.sql](file:///C:/Users/felip/Documents/app%20financ/.claude/worktrees/contas/supabase/migrations/0060_faturamento.sql#L1763-L1804).
  O que aconteceria de errado na prática: Em um título de R$ 1.000 com baixa parcial de R$ 300, a concessão de um crédito no valor exato do saldo remanescente (R$ 700) passará pelo teto, mas a RPC elegerá o efeito `titulo_removido` (`0060_faturamento.sql:1763`) e tentará apagar a linha de `transacoes` (`0060_faturamento.sql:1800`), colidindo com a FK `restrict` de `titulo_baixas` e abortando a transação com erro de banco `23001`/`23503` em vez de uma objeção de domínio.
  > Citação literal:
  > Spec:
  > *"| `emitir_credito_de_fatura` | guarda do teto passa a usar o **saldo real** (face − baixas) | não se credita mais do que o cliente ainda deve |"* e *"A mensagem tem de ser objeção de domínio, não erro de FK. O usuário precisa ler 'esta fatura tem R$ 300 já recebidos', nunca 'violates foreign key constraint'."*
  > Prova:
  > *"crédito de R$ 1.000... o efeito eleito é `titulo_removido`, que emite `delete from public.transacoes`; com a FK `on delete restrict`: morre em 23001 (PGlite) / 23503 (produção), a RPC inteira rola de volta... Qualquer spec da terceira forma precisa responder, antes de qualquer linha: 1. o que acontece com um título **parcialmente baixado** em cada um dos caminhos que hoje o apagam (`emitir_fatura`/D3, `cancelar_fatura`, a perna `titulo_removido` de `emitir_credito_de_fatura`) — e a resposta tem de ser uma **objeção de domínio**, não um erro de FK;"*

- **CRÍTICO** — [docs/superpowers/specs/2026-09-16-contas-fase1-design.md](file:///C:/Users/felip/Documents/app%20financ/.claude/worktrees/contas/docs/superpowers/specs/2026-09-16-contas-fase1-design.md) (§4.1, linhas 88–91 e §4.2, linha 114): A tabela `titulo_baixas` define campos específicos para `desconto`, `juros` e `multa`, mas a fórmula canônica de `saldo_do_titulo(t)` deduz unicamente `valor_principal`, tornando o cálculo de saldo matematicamente incompatível com a liquidação de títulos com desconto concedido (o código desta fase ainda não existe; achado sobre o documento).
  O que aconteceria de errado na prática: Em um título de R$ 1.000 liquidado com R$ 50 de desconto e R$ 950 de pagamento principal, o cálculo `saldo_do_titulo` resultará em R$ 50 restantes (`1000 - 950`), a projeção `saldo <= 0` nunca ativará `efetivada = true`, e o título permanecerá eternamente pendente e inadimplente na interface.
  > Citação literal:
  > *"valor_principal numeric(14,2) not null check (valor_principal > 0),
  > juros numeric(14,2) not null default 0 check (juros >= 0),
  > multa numeric(14,2) not null default 0 check (multa >= 0),
  > desconto numeric(14,2) not null default 0 check (desconto >= 0),"*
  > e
  > *"saldo_do_titulo(t) = transacoes.valor − Σ titulo_baixas.valor_principal"*

- **IMPORTANTE** — [docs/superpowers/specs/2026-09-16-contas-fase1-design.md](file:///C:/Users/felip/Documents/app%20financ/.claude/worktrees/contas/docs/superpowers/specs/2026-09-16-contas-fase1-design.md) (§6, linhas 176–187 e §14, linhas 303–306): A spec proíbe o cliente de agregar listas cruas de transações devido ao teto de 1.000 linhas do PostgREST, mas simultaneamente declara agregação no servidor como fora de escopo por estar pausada na fase Escala 1 (o código desta fase ainda não existe; achado sobre o documento).
  O que aconteceria de errado na prática: O implementador não terá como calcular a Posição de Caixa nem a Projeção de 13 Semanas para organizações com mais de 1.000 transações sem violar a restrição de não processar listas no cliente ou a restrição de não criar agregações no banco.
  > Citação literal:
  > *"- Paginação e agregação no banco — é a fase Escala 1, pausada pelo dono, com spec e plano prontos. ⚠️ Mas o teto de 1.000 linhas do PostgREST é medido e real: a projeção de 13 semanas e o extrato desta fase não podem somar lista crua no cliente sem cair nele."*
  > e
  > *"1. Posição de caixa — saldo por conta, saldo consolidado e a diferença entre efetivado e projetado... 5. Fluxo de caixa (12.5) — projeção em janela móvel de 13 semanas, o padrão de tesouraria, com o ponto em que o saldo fica negativo."*

---

## 2. REQUISITO AMBÍGUO

- **CRÍTICO** — [docs/superpowers/specs/2026-09-16-contas-fase1-design.md](file:///C:/Users/felip/Documents/app%20financ/.claude/worktrees/contas/docs/superpowers/specs/2026-09-16-contas-fase1-design.md) (§4.1, linhas 83–97 e §4.3, linhas 130–138): A instrução de que a tabela `titulo_baixas` recusa títulos pessoais "por constraint" exige um mecanismo impossível no PostgreSQL para tabelas separadas, enquanto o DDL apresentado em §4.1 não declara constraint nem chave estrangeira composta que contenha a coluna `pessoal` (o código desta fase ainda não existe; achado sobre o documento).
  O que aconteceria de errado na prática: Um implementador tentará aplicar uma `CHECK constraint` com subquery na tabela `espacos` e terá erro de compilação SQL (`cannot use subquery in check constraint`); outro poderá optar por um trigger; e um terceiro poderá omitir a validação, permitindo que baixas sejam vinculadas a títulos de espaços pessoais e quebrando os relatórios do app Pessoal.
  > Citação literal:
  > *"> `titulo_baixas` recusa, por constraint, qualquer título cujo espaço seja pessoal. Enquanto não houver baixa numa linha, valor == saldo e o app Pessoal não muda de comportamento em nada. Isso é o que transforma 'fora de escopo' em fato mensurável."*

- **IMPORTANTE** — [docs/superpowers/specs/2026-09-16-contas-fase1-design.md](file:///C:/Users/felip/Documents/app%20financ/.claude/worktrees/contas/docs/superpowers/specs/2026-09-16-contas-fase1-design.md) (§4.1, linhas 83–98; §4.2, linhas 117–122; §6.1, linhas 191–198): O documento não especifica se transações à vista (não pendentes) geram linha no livro `titulo_baixas` ou se continuam existindo exclusivamente em `transacoes`. Confirmado o formato atual de lançamento rápido em [app/src/features/empresa/components/LinhaRapidaLancamento.tsx](file:///C:/Users/felip/Documents/app%20financ/.claude/worktrees/contas/app/src/features/empresa/components/LinhaRapidaLancamento.tsx#L54-L61).
  O que aconteceria de errado na prática: Se o implementador não criar registros em `titulo_baixas` para despesas imediatas, a função `saldo_do_titulo(t)` avaliará `valor - 0 = valor`, fazendo com que toda despesa paga à vista permaneça com saldo em aberto para as guardas; se criar baixa automática via trigger, poderá duplicar baixas quando importações de extrato (OFX/CSV) forem processadas.
  > Citação literal:
  > *"`transacoes.valor` passa a ser o valor de face. `efetivada` continua existindo e é mantida por gatilho como projeção de `saldo <= 0` — mas ela deixa de ser fonte da verdade para qualquer guarda. Toda guarda passa a perguntar pelo saldo."*

- **IMPORTANTE** — [docs/superpowers/specs/2026-09-16-contas-fase1-design.md](file:///C:/Users/felip/Documents/app%20financ/.claude/worktrees/contas/docs/superpowers/specs/2026-09-16-contas-fase1-design.md) (§12, linhas 274–280): A especificação designa a migration 0066 para "verbos" para evitar a armadilha do erro `55P04`, mas não elenca quais novos valores de enum estão sendo criados nem a quais cargos eles devem ser concedidos (o código desta fase ainda não existe; achado sobre o documento).
  O que aconteceria de errado na prática: Dois implementadores criarão migrações divergentes — um adicionando permissões operacionais (ex.: `baixar`, `conciliar`) ao enum `permissao_cargo` e outro alterando tipos de origem ou criando enums locais —, correndo o risco de deixar novas rotas inacessíveis por omissão de concessão a cargos.
  > Citação literal:
  > *"Esta fase toma 0066 (verbos) e 0067 (a fase), e isso precisa ser combinado com quem tocar a Controladoria antes de aplicar. O par verbo/fase em migrations separadas é obrigatório: 55P04 — valor novo de enum não é utilizável na mesma transação que o cria."*

---

## 3. LACUNA DE VERIFICAÇÃO

- **CRÍTICO** — [docs/superpowers/specs/2026-09-16-contas-fase1-design.md](file:///C:/Users/felip/Documents/app%20financ/.claude/worktrees/contas/docs/superpowers/specs/2026-09-16-contas-fase1-design.md) (§13, linhas 284–287) em contraste com [docs/superpowers/provas/2026-09-16-prova-titulo-baixas.md](file:///C:/Users/felip/Documents/app%20financ/.claude/worktrees/contas/docs/superpowers/provas/2026-09-16-prova-titulo-baixas.md) (§4, linhas 140–144): A spec prevê reaproveitar o teste da prova de `projecaoFimDoMes` invertendo a asserção, mas a função em TypeScript consome apenas a tipagem crua de `Transacao` e nenhuma tarefa especifica como o saldo real do título chegará a esse cálculo no cliente. Confirmado em [app/src/lib/agregacao.ts](file:///C:/Users/felip/Documents/app%20financ/.claude/worktrees/contas/app/src/lib/agregacao.ts#L272-L286) e [app/tests/prova-titulo-baixas.spec.ts](file:///C:/Users/felip/Documents/app%20financ/.claude/worktrees/contas/app/tests/prova-titulo-baixas.spec.ts#L632-L661).
  O que aconteceria de errado na prática: O teste de unidade passará verde fornecendo um objeto mockado com o valor deduzido manualmente, mas o componente real continuará fornecendo `transacoes.valor` (o valor de face) lido do PostgREST, preservando o erro de superestimação de recebíveis em tela sem ser detectado por teste.
  > Citação literal:
  > Spec:
  > *"- Os quatro casos da prova viram teste permanente, não descartável: a D3 com baixa parcial, o void com baixa parcial, o teto do crédito e a projeção. ⚠️ Eles hoje passam provando que o modelo quebra. Depois da fase, passam provando que foi consertado — e é a mesma asserção, com o sinal trocado."*
  > Prova:
  > *"A regressão não está na função. Ela está na mudança de significado de valor. A função só recebe valor e efetivada, e nenhum dos dois carrega a baixa. Todo consumidor cliente que lê transacoes.valor como 'o que ainda se deve' passa a superestimar o recebível — e este arquivo tem apenas um deles."*

- **IMPORTANTE** — [docs/superpowers/specs/2026-09-16-contas-fase1-design.md](file:///C:/Users/felip/Documents/app%20financ/.claude/worktrees/contas/docs/superpowers/specs/2026-09-16-contas-fase1-design.md) (§7, linhas 223–229 e §13, linhas 282–293): O documento elege a deduplicação de extratos bancários via FITID e a normalização de CSV como requisitos centrais de conciliação, mas não prevê testes automatizados cobrindo reimportação de arquivo ou colisão de transações (o código desta fase ainda não existe; achado sobre o documento).
  O que aconteceria de errado na prática: Reimportações consecutivas de um mesmo arquivo bancário poderão duplicar registros ou sugestões de conciliação sem que a bateria de testes aponte falha.
  > Citação literal:
  > *"🔴 FITID é a chave de deduplicação, dentro do arquivo e entre arquivos. Reimportar o mesmo extrato não pode duplicar nada... CSV não tem FITID. Para CSV a identidade é (conta, data, valor, descrição) normalizada, e a tela diz ao usuário que a garantia é mais fraca — sem fingir que é igual."*

- **MENOR** — [docs/superpowers/specs/2026-09-16-contas-fase1-design.md](file:///C:/Users/felip/Documents/app%20financ/.claude/worktrees/contas/docs/superpowers/specs/2026-09-16-contas-fase1-design.md) (§4.1, linhas 88 e §13, linhas 282–293): A spec estipula `check (valor_principal > 0)`, mas não projeta nenhuma validação ou teste para barrar baixas cujo valor acumulado ultrapasse o valor de face do título (o código desta fase ainda não existe; achado sobre o documento).
  O que aconteceria de errado na prática: Baixas cumulativas acima do valor de face serão aceitas pelo banco, resultando em títulos com `saldo_do_titulo` negativo e distorcendo a conciliação sem que nenhum teste falhe.
  > Citação literal:
  > *"valor_principal numeric(14,2) not null check (valor_principal > 0),"*

---

## 4. RISCO DE PERMISSÃO

- **CRÍTICO** — [docs/superpowers/specs/2026-09-16-contas-fase1-design.md](file:///C:/Users/felip/Documents/app%20financ/.claude/worktrees/contas/docs/superpowers/specs/2026-09-16-contas-fase1-design.md) (§4.1, linhas 82–98) em contraste com [docs/superpowers/provas/2026-09-16-prova-titulo-baixas.md](file:///C:/Users/felip/Documents/app%20financ/.claude/worktrees/contas/docs/superpowers/provas/2026-09-16-prova-titulo-baixas.md) (§ "O que este experimento NÃO cobriu", linhas 198–199): A especificação não define políticas de Row Level Security (RLS), alçadas por setor ou regras de grant para a tabela `titulo_baixas`, nem formaliza uma RPC controlada para registrar ou estornar baixas (o código desta fase ainda não existe; achado sobre o documento).
  O que aconteceria de errado na prática: Qualquer usuário autenticado no espaço poderá disparar inserções ou exclusões diretas em `titulo_baixas` via PostgREST, permitindo baixar títulos de setores onde não possui alçada e forjar o campo `criado_por`.
  > Citação literal:
  > Spec:
  > Seção 4.1 inteira omite declarações de `ENABLE ROW LEVEL SECURITY`, `CREATE POLICY` ou alçadas.
  > Prova:
  > *"- **Alçada e RLS de `titulo_baixas`.** A policy do rascunho é forma, não prova. Não existe RPC de baixar/estornar — o teste escreve no livro direto."*

- **CRÍTICO** — [docs/superpowers/specs/2026-09-16-contas-fase1-design.md](file:///C:/Users/felip/Documents/app%20financ/.claude/worktrees/contas/docs/superpowers/specs/2026-09-16-contas-fase1-design.md) (§4.1, linhas 83–98): A tabela `titulo_baixas` não estabelece chave estrangeira composta vinculando `(espaco_id, transacao_id)` a `transacoes (espaco_id, id)` nem a `contas (espaco_id, id)` (o código desta fase ainda não existe; achado sobre o documento).
  O que aconteceria de errado na prática: Um cliente mal-intencionado autenticado no Espaço A poderá inserir uma baixa com o `espaco_id` do seu próprio espaço, mas referenciando um `transacao_id` ou `conta_id` do Espaço B, provocando contaminação e alteração de saldo entre diferentes tenants.
  > Citação literal:
  > *"create table public.titulo_baixas (
  >   id uuid primary key default gen_random_uuid(),
  >   espaco_id uuid not null,
  >   transacao_id uuid not null, -- o TÍTULO (transacoes)
  >   ...
  >   conta_id uuid not null, -- em QUAL conta o dinheiro entrou/saiu
  >   ...
  > );"*

---

## 5. PROMESSA NÃO CUMPRIDA

- **CRÍTICO** — [docs/superpowers/specs/2026-09-16-contas-fase1-design.md](file:///C:/Users/felip/Documents/app%20financ/.claude/worktrees/contas/docs/superpowers/specs/2026-09-16-contas-fase1-design.md) (§9, linhas 242–250; §10, linhas 252–258; §11, linhas 259–269): O documento promete faturas de cartão de crédito com ciclos de fechamento e vencimento, operações de transferência amarradas e neutras na DRE, e contrapartes (fornecedores) para contas a pagar, mas não apresenta nenhuma modelagem de banco de dados, tabela ou RPC para essas três estruturas (o código desta fase ainda não existe; achado sobre o documento).
  O que aconteceria de errado na prática: O implementador encarregado da execução precisará inventar tabelas, regras fiscais e esquemas relacionais sem direcionamento prévio de arquitetura, gerando implementações que corromperão DRE, fluxo de caixa e relatórios analíticos existentes.
  > Citação literal:
  > *"- Cartão é **conta de passivo**, separada de contas a pagar... Data de fechamento × data de vencimento... Pagar a fatura é uma **transferência** (§10)..."*
  > e
  > *"Passa a ser operação de primeira classe: **duas pernas amarradas numa função do banco**, que nascem e morrem juntas. Transferência **não é receita nem despesa** e não pode aparecer na DRE nem no fluxo como tal."*
  > e
  > *"Então esta fase cria a **contraparte** (fornecedor) no mínimo necessário para o título a pagar ter origem."*

- **IMPORTANTE** — [docs/superpowers/specs/2026-09-16-contas-fase1-design.md](file:///C:/Users/felip/Documents/app%20financ/.claude/worktrees/contas/docs/superpowers/specs/2026-09-16-contas-fase1-design.md) (§8, linhas 234–241): O documento promete armazenar o saldo informado pelo banco, a data de conferência e o usuário responsável pela conciliação, mas não define estrutura de persistência nem colunas de amarração no schema (o código desta fase ainda não existe; achado sobre o documento).
  O que aconteceria de errado na prática: O usuário realizará o processo de conciliação bancária na tela, porém, ao atualizar a página, nenhum dado de amarração ou auditoria permanecerá registrado, inviabilizando o fechamento de caixa e auditorias contábeis.
  > Citação literal:
  > *"- A conciliação guarda **o saldo informado pelo banco**, **a data em que bateu** e **quem conciliou** — a 'amarração do saldo do banco' do padrão de tesouraria.
  > - A tela mostra o que ainda não bateu e **quanto falta fechar**."*

---

## Suspeitas Não Confirmadas

- **Suspeita sobre distorção nas faixas de aging e totalizadores de Pendências absorvidos:** Suspeita-se que o componente `PainelPorFaixas` e os totalizadores herdados de `PendenciasPage.tsx` ([app/src/features/empresa/pages/PendenciasPage.tsx](file:///C:/Users/felip/Documents/app%20financ/.claude/worktrees/contas/app/src/features/empresa/pages/PendenciasPage.tsx#L97-L100)) continuem somando `transacoes.valor` bruto para títulos parcialmente recebidos/pagos. Não foi possível confirmar se haverá transformação de dados antes da renderização porque o código da tela unificada ainda não foi escrito.

---

O achado mais caro de todos é o **1.1**, porque deixa desprotegida a perna `titulo_removido` de `emitir_credito_de_fatura` e fará com que qualquer crédito que liquide integralmente o saldo restante de um título parcialmente pago exploda com erro não tratado de integridade referencial (`23001`/`23503`) no banco em produção, violando justamente a evidência e o mandato central que motivaram a realização da prova técnica.
