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

### 39. A prova de que o documento do cliente NÃO vazou (fase Fiscal, passo 8 do roteiro)

**O que fazer:** com um usuário de escopo `setor` que tenha recebido
`gerir_clientes`, salvar o CPF/CNPJ de um cliente pessoa física e confirmar
que ele **não** consegue ver o documento em lugar nenhum — nem na ficha, nem
na lista, nem numa "confirmação" do que acabou de gravar. Depois, com o
**dono**, confirmar que ele vê o CPF normalmente.

**Por que só você:** é a única prova do lado da TELA de que a dívida 78
continua fechada — nenhum teste desta fase cobre isso (o caso 36 prova a
policy, não a tela). ⚠️ **NÃO é a pergunta do antigo portão da T3: aquela
decisão já está tomada** (Fiscal usa `cliente_documentos`, RPC de gravação
com colisão cega) e não volta a ser pergunta.

**Custo de não fazer:** um vazamento de dado pessoal entre pessoas da mesma
empresa passaria despercebido até alguém notar.

🔴 **Se o CPF aparecer para esse usuário, PARE A FASE** — é a dívida 78
reaberta, e a fase volta ao desenho (§4.5 da spec).

**Detalhe:** `docs/superpowers/specs/2026-09-07-fiscal-design.md`, §15 passo 8.

### 80. Aplicar a `0070` e a `0071` em produção — ✅ FEITO em 24/09/2026

**Feito com autorização explícita do dono na conversa ("tudo: aplicar e depois
publicar").** `0070`: 8 instruções, 8/8, enum de 19 para 27 valores. `0071`: 105
instruções, ensaio a seco conferido por categoria contra o arquivo (105 = 105),
aplicada instrução por instrução com `lock_timeout` de 10 s. **A primeira
tentativa ABORTOU na asserção F2** e o Postgres desfez tudo: o `revoke` da função
do gatilho não incluía `authenticated`, que recebe `execute` por grant explícito
do martelo de privilégios padrão da `0016` — estado que o PGlite não reproduz, e
por isso a suíte local ficava verde. Corrigido no arquivo e reaplicado: 105/105.
Foto antes e depois idêntica nos dados (28 espaços, 12 cargos, 478 transações, 33
contas, 10 clientes, 13 oportunidades, 5 pedidos, 6 contratos, 17 faturas, 15
chamados, 128 policies) e o que tinha de mudar mudou: 10 funções com o marcador
`-- 0071 `, as 3 views com `security_barrier`, o gatilho pendurado sem `execute`
para `anon`/`authenticated`, a coluna `criado_por` com as 13 oportunidades
preenchidas e **zero** backfill torto, e os 12 cargos com `ver_contas` e
`usar_consultor` (D5: ninguém perdeu acesso).

<details><summary>o roteiro original, para a próxima migration</summary>


**O que fazer:** aplicar as duas, **nesta ordem**, pelo pooler, **instrução por
instrução**, com ensaio a seco listando as instruções contra o arquivo, e foto do
banco antes e depois (contagem de cargos por verbo, policies por tabela, funções
com o marcador `0071`).

**Por que era só você:** é a sua base de produção. A `0071` reescreve **catorze**
policies de SELECT — um erro aqui esconde dado de quem deveria ver, ou o
contrário.

**Custo de não fazer:** o código no ar continua com a barra e a rota novas, mas
com a RLS **velha** — ou seja, a aba some e a API continua respondendo. **Pior
que não ter feito nada**, porque parece resolvido.

**Detalhe:** as duas são separadas por causa do `55P04` (valor de enum não é
utilizável na transação que o cria). A `0070` é oito `alter type` e nada mais.

🔴 **Pré-voo obrigatório antes da `0071`:** imprimir `qual` das policies
`pedidos_select`, `contratos_select`, `oportunidades_select`, `faturas_select`,
`fatura_itens_select`, `chamados_select`, `orcamentos_select`, `metas_select`,
`contas_select`, `fornecedores_select`, `clientes_select` (as onze que o BLOCO G
afere por POSIÇÃO da perna) e conferir que o texto que o Postgres 17.6 emite
casa com o que a asserção `c_pos` e a regex de B2 (`fatura_itens_select` sem
referência a `faturas`) esperam — medido só no PGlite 18.3 (dívida 276 do
`ROADMAP-EMPRESA.md`).

🔴 **Aplique como `postgres`, e SEM JWT de usuário.** `oportunidades.criado_por`
nasce com `default auth.uid()` — se a conexão que aplica a migration carregar
um JWT (de qualquer usuário), **todas** as oportunidades antigas herdariam
esse usuário como autor no backfill, e a asserção A4 abortaria a migration
inteira (fail-closed — mas melhor não descobrir isso em produção, na hora).
Conexão direta pelo pooler como `postgres`, sem token.
</details>


### 82. Push de `worktree-hierarquia` para `origin/master` — ✅ FEITO em 24/09/2026

**Feito com a mesma autorização, e só depois do item 80.**

<details><summary>o porquê da ordem, para a próxima vez</summary>


**O que fazer:** dar `git push`, **só depois** do item 80 (a `0070`/`0071`
aplicadas) — o front passa a ler as views de escolha e a esperar os oito
verbos; publicar antes faria o app no ar exigir um verbo que o banco ainda
não cobra em lugar nenhum.

**Por que só você:** é o auto-deploy da Vercel — todo push publica.

**Custo de não fazer:** o código fica pronto e parado neste worktree
indefinidamente.

**Detalhe:** depois do push, a matriz de um cargo **novo** mostra só
Lançamentos marcado (`{lancar, anexar_nota, editar_proprio}`, escopo
`proprios`) — vale conferir na tela. O Consultor pausado (dívidas 262 a 265
do `ROADMAP-EMPRESA.md`) pode retomar a fase 3 dele (cobertura) a qualquer
momento depois disso — ela dependia desta fase estar pronta, não aplicada.
</details>


### 83. Validar à mão o "fino" desta fase

**O que fazer:** a matriz de cargo bloco a bloco, o Painel com um cargo
restrito (só alguns blocos aparecem), e as listas de escolha em Vendas,
Contratos, Faturamento e Suporte para um cargo sem `ver_comercial`/
`ver_contas` (o nome do cliente/conta continua aparecendo pela view, mesmo
sem o cadastro).

**Por que só você:** é a política do projeto desde 02/09 — o fino a suíte
automatizada não cobre; só um smoke de aceitação (o que a T13 já prova).

**Custo de não fazer:** um detalhe visual ou um recorte errado na view
passaria sem ninguém notar até um funcionário reclamar.

**Detalhe (onda de conserto, 24/09) — TRÊS NOTAS DE DOMÍNIO para conferir nesta
mesma passada, e a segunda CORRIGE o que se acreditava antes:**

1. **Quem FATURA precisa de `ver_contratos`** — a lista de cobranças faturáveis
   delega a `contratos`, e sem o verbo ela vem vazia. O aviso está na matriz, na
   linha de Faturamento.
2. **Quem ATENDE chamado NÃO precisa de `ver_contratos`** — e essa é a novidade.
   O diálogo "Abrir chamado" lia a tabela `contratos`: sem o verbo a lista de
   contratos em vigor vinha vazia e **todo chamado nascia avulso, com a hora
   faturada por `valor_hora_avulsa` em vez de consumir o pacote do contrato** —
   dinheiro errado, sem sinal nenhum na tela. Consertado: a view
   `contratos_para_escolha` passou a ser liberada por `ver_suporte` /
   `atender_chamados` e o diálogo passou a lê-la. **O que conferir à mão:** com
   um cargo de Suporte SEM `ver_contratos`, abrir um chamado para um cliente que
   tem contrato vigente e checar que o `<select>` "Contrato em vigor" oferece o
   contrato (e não só "Sem contrato (tempo e material)"). O rótulo da opção é
   `Contrato #<número>` — sem o título, que é texto de negócio e não entra na
   view.
3. **Quem fecha período precisa de `ver_contratos` e também de `Ver chamados`**
   (`ver_suporte`) — a coerência liga `gerir_contratos ⇒ ver_contratos`, nunca
   `⇒ ver_suporte`, e um cargo com `gerir_contratos` sem `ver_suporte` é legal.
   As RPCs `periodos_a_fechar` e `consumo_de_horas` (a segunda já estava atrás
   de `ver_suporte` antes desta onda) respondem `42501` para esse cargo. **O que
   conferir à mão:** com um cargo de Contratos com `gerir_contratos` e SEM
   `ver_suporte`, abrir a ficha de um contrato com pacote de horas e checar que
   as duas seções ("Fechamentos" e "Pacote de horas") mostram a mensagem
   pedindo a permissão "Ver chamados" — nunca "Nenhum período pendente de
   fechamento" nem a barra de consumo simplesmente ausente sem aviso.

### 84. Decidir sobre `* text=auto` no `.gitattributes`

**O que fazer:** decidir se o repo adota `* text=auto` (renormaliza todo
blob para o fim de linha nativo do sistema, num commit próprio) ou continua
com a mistura atual — `.sql` já forçado a LF, o resto do repo com blobs
`.ts`/`.tsx` em CRLF e LF convivendo.

**Por que só você:** é custo (um commit gigante de churn, uma vez) contra
benefício (edição em qualquer editor deixa de reescrever fim de linha na
primeira mudança) — decisão de convenção do repo, não de código.

**Custo de não fazer:** continua como hoje — quem editar um blob CRLF com
uma ferramenta LF-only gera milhares de linhas de diff por engano.

**Detalhe:** dívida 274 do `ROADMAP-EMPRESA.md`.

### 85. 🔴 Aplicar a `0072` e a `0073` em produção e publicar o Painel novo

**O que fazer:** autorizar, **na hora e naquela conversa**, a aplicação das duas migrations pelo roteiro de toda migration deste projeto (pré-voo só leitura, ensaio a seco por categoria, pooler `aws-1-sa-east-1` em sessão, instrução por instrução com `rowCount`, `0072` e depois `0073`, as asserções contra o banco real, foto de depois, prova por comportamento em transação com `rollback`) — e **só então** o push que publica o front. A ordem é **migration primeiro, deploy depois** (as duas só acrescentam; o Painel antigo segue intacto no intervalo).

🔴 **Antes do passo 1 do pré-voo**, imprimir `pg_get_expr(indpred, indrelid)` dos três índices que a `0073` cria (`idx_transacoes_pendentes_painel`, `idx_faturas_emitidas_painel`, `idx_cobrancas_a_faturar_painel`) contra o catálogo do PG **17.6** de produção. A asserção M9 da migration compara **igualdade EXATA** do deparse contra formas medidas no PGlite (PG 18.3) — se a forma real de produção diferir (profundidade de parênteses do deparse já mudou entre versões, medido na Task 8), **acrescente essa forma ao array `formas` do índice ANTES de aplicar**; sem isso a `0073` aborta a transação inteira na M9 (seguro, mas não silencie — ajuste a forma e rode de novo).

**Por que só você:** exige autorização explícita na hora; nenhum plano deste repo autoriza aplicação sozinho.

**Custo de não fazer:** o Painel novo não existe para ninguém; o antigo continua somando lista crua e errando calado acima de 1.000 lançamentos no mês.

**Detalhe:** spec `2026-09-26-painel-novo-design.md` §7.3; plano `2026-09-27-painel-novo.md`, Task 25; `docs/ROADMAP-EMPRESA.md`, seção "Da fase Painel novo".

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

### ~~22. Aplicar a `0059` e a `0060` em produção~~ ✅ FEITO em 07/09

Aplicadas às 20h (fora do expediente, pela janela de lock do `alter table` em
`pedido_parcelas`). `0059` em transação própria, `0060` com **84 de 84**, as duas
provadas por catálogo e pelo PostgREST, com foto de antes. O enum foi de 11 para
13 e a concessão dos verbos alcançou os **3** cargos nível 1 protegidos.
**Nada aqui espera você.**

### 23. O acoplamento de `pedidos.ts` (fase Faturamento)

🔴 **O embed `fatura_substituta:faturas(numero)` faz a lista de Vendas — em
produção, em uso hoje — depender da tabela `faturas`.** Publicar o front
**antes** de aplicar a `0060` derruba a lista inteira com `PGRST200`, que
`ehTabelaAusente` **não** trata (não é um dos cinco códigos que ela reconhece).
**A saída, se o dono quiser essa ordem, é tirar o membro do literal `COLUNAS`
e o `#N` do rótulo** — o fallback "substituído por uma fatura" continua
funcionando com a coluna sozinha. ⚠️ **Estender `ehTabelaAusente` com
`PGRST200` NÃO é a saída** — faria a lista de Vendas sumir em silêncio, que é
pior. **Regra geral: migration primeiro, deploy depois.**

### 24. Dar `faturar` e/ou `creditar_fatura` aos cargos que não são o Admin

**É de OPERAÇÃO, não de revisão.** O Admin recebe os dois verbos pela
migration `0060`; mais ninguém. Mesmo tipo de item do `editar_alheio` (item 4,
"Configuração que só o dono faz", abaixo), com a diferença de que este nasce
com dono, prazo e uma tela onde ser feito (a tela de cargos). Detalhe: dívida 208.

### 25. Roteiro de Faturamento (8 passos)

**Detalhe:** §15 da spec (`docs/superpowers/specs/2026-09-06-faturamento-design.md`).

🔴 **Condição de parada geral:** qualquer dado que apareça para quem não
deveria ver **para a fase**. Não é bug de tela, é vazamento.

1. **Confira a régua ANTES de faturar** (`10.2`). 🔴 Se aparecer uma cobrança
   de um contrato CANCELADO, pare a fase.
2. **Emita uma fatura de duas competências** (`10.4`, N4). 🔴 Se nascer um
   lançamento só, com a soma, PARE — é N4 não implementado. Confira também que
   as duas cobranças somem da lista de faturáveis, e que a ficha mostre um
   título recebido e outro a receber lado a lado depois de marcar um deles.
3. 🔴 **A dupla contagem (D3) — irreversível.** PARE ANTES DE CONFIRMAR: a
   prévia tem de dizer quantas parcelas serão substituídas e QUAIS. Se não
   disser, PARE A FASE. Depois de emitir, confira em Vendas: parcela
   **recebida** tem de continuar recebida, com o mesmo valor. **Se uma parcela
   recebida sumir ou mudar de valor, PARE A FASE.**
4. **O pro rata** (`10.3`). 🔴 Se o **plano mudar sozinho** depois de faturar
   a competência que termina no meio do mês, pare a fase.
5. 🔴 **Void × nota de crédito (`10.5`) — o passo mais importante.** (a) anular
   fatura não recebida devolve as cobranças à aba. (b) a fatura mais antiga,
   de outro mês, ainda anula (prova de N2). (c) **fatura recebida não pode ser
   anulada** — se conseguir, PARE A FASE. (d) nota de crédito sobre fatura
   recebida: a entrada continua intacta, nasce uma saída pendente. (e) fatura
   de dois títulos: o diálogo tem de perguntar contra qual título o crédito
   incide. (f) 🔴 **o alarme falso:** um título creditado pelo valor cheio tem
   de aparecer como "creditado — a nota de crédito N zerou este título", nunca
   como "removido do caixa". **Se aparecer como "removido", PARE A FASE.**
6. **`10.6` não existe, e é para ser assim.** 🔴 Nenhum botão de enviar ao
   cliente, nem desabilitado. Se houver, pare.
7. 🔴 **A segregação de funções (N1).** Os dois verbos têm de aparecer na tela
   de cargos com nome de gente. Dê a um cargo só `faturar` e confira que ele
   NÃO vê os botões de anular e creditar. Se conseguir anular, PARE.
8. 🔴 **A leitura por setor (N3).** Funcionário de escopo `setor` não pode ver
   fatura, item nem crédito de OUTRO setor. Se vir, PARE A FASE — é vazamento.
   E tem de ver as do próprio setor e as que ele mesmo emitiu; se a tela dele
   estiver vazia, pare também.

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

### 38. 🔴 Dar `parametrizar_fiscal` e/ou `gerir_clientes` aos cargos que não são o Admin (dívida 213)

**É de OPERAÇÃO, não de revisão.** O Admin recebe os dois verbos pela
migration `0062`; mais ninguém. Mesma família do item 24 (`faturar`/
`creditar_fatura`) e do `editar_alheio` (item 4, abaixo).

⚠️ **`gerir_clientes` é urgente: sem ele o operador não preenche o CNPJ do
tomador, e sem o CNPJ a emissão de fatura recusa.** Tela: `/empresa/cargos`.

### 51. 🔴 Aplicar a `0063` e a `0064` em produção (fase Suporte, T14)

**O que fazer:** as DUAS migrations, **NUNCA na mesma transação**, `0063`
primeiro (os dois verbos, uma instrução por verbo — mais que isso levanta
`55P04`), `0064` depois, instrução por instrução, com o pré-voo dias antes
(que recusa se qualquer uma das doze tabelas já existir) e a janela **fora
do expediente**.

🔴 **No pré-voo, rode também** `select max(sla_horas) from public.contratos;`
— **PARE se o valor passar de 35.791.394**: a migração de `sla_horas` para
política calcula `sla_horas*60` em `integer`, e acima disso estoura.

**Por que só você:** exige autorização explícita na hora, naquela conversa —
nenhum plano deste repo autoriza aplicação sozinho.

**Custo de não fazer:** o setor 8 continua fora do ar; a fila, a ficha do
chamado, o pacote de horas e a cobrança de excedente não existem para
ninguém.

**Detalhe:** `docs/superpowers/specs/2026-09-14-suporte-fase1-design.md`,
§10 e §16; `docs/ROADMAP-EMPRESA.md`, seção "Da fase Suporte 1".

### 52. 🔴 Combinar a numeração com a campanha Controladoria ANTES de qualquer migration dela (dívida 242)

**O que fazer:** antes de escrever a primeira migration da fase A da
campanha Controladoria (que também parte de `origin/master`), combinar com
quem for implementar qual número de migration vem depois — as duas fases não
podem nascer chamando o mesmo `00NN`.

🔴 **A resposta medida em 20/09, que esta linha já não tinha:** a fase
**Contas** ocupou a `0066` (`0066_verbos_financeiros.sql`), a `0067`
(`0067_contas.sql`) e a `0068` (`0068_contas_fase2.sql`) — **as três já
APLICADAS em produção** (17/09 as duas primeiras, 18/09 a terceira) e
publicadas. Logo **a campanha Controladoria começa em `0069`**, e isso
precisa ser dito a quem implementa, porque nenhuma das duas frentes "sabe"
da outra sozinha. A `0065` ficou **vaga** e continua livre: nenhum worktree
a escreveu.

⚠️ **Esta linha já dizia `0068` para a Controladoria, e a T7 da fase Contas
ocupou a `0068`.** Duas `0068_*.sql` diferentes chegando na mesma produção é
o defeito silencioso clássico — o número foi corrigido aqui, em 20/09, com a
migration já aplicada como prova.

**Por que só você:** é decisão de ordem entre duas frentes de trabalho, não
de código — nenhuma das duas fases "sabe" da outra sozinha.

**Custo de não fazer:** a segunda fase a aplicar em produção encontra um
número de migration já ocupado, ou (pior) duas migrations com o mesmo
número em worktrees diferentes, sem ninguém notando até a hora de aplicar.

### 36. Roteiro de Fiscal (10 passos)

**Detalhe:** §15 da spec (`docs/superpowers/specs/2026-09-07-fiscal-design.md`).

🔴 **Condição de parada geral:** qualquer dado que apareça para quem não
deveria ver **para a fase**. Não é bug de tela, é vazamento.

As **quatro** condições de parada mais duras, das dez:

1. **Passo 1 — os parâmetros em mãos.** 🔴 PARE se faltar regime, ISS,
   município, item da LC 116, PIS/COFINS (ou RBT12/folha no Simples) —
   aplicar sem eles trava o faturamento até o contador responder.
2. **Passo 8 — o CPF aparecendo para um usuário de escopo `setor`.** 🔴 PARE
   A FASE — é a dívida 78 reaberta. Ver item 39 acima; é a mesma condição.
3. **Passo 9 — o título de receita nascendo com o LÍQUIDO em vez do bruto.**
   🔴 PARE — é o defeito que a fase inteira existe para não cometer.
4. **Passo 9 — a fatura de dois setores saindo SEM retenção nenhuma** porque
   cada setor foi testado sozinho contra os R$ 10,00 do piso. 🔴 PARE — no
   mundo real isso só aparece quando o cliente paga a menos.

⚠️ **Duas lacunas que o passo 9 também cobre, sem condição de PARE mas com
atenção:** a despesa de retenção caindo no setor **pessoal** do emissor em
vez do setor certo; e a soma das retenções (fatura de dois setores) tendo de
bater com a retenção sobre o valor **cheio** do vencimento, não com a de
cada metade separada (§7.2 da spec). **O setor pessoal fica de fora das
quatro condições mais duras porque a própria spec, no passo 9 da §15, marca
esse item só com ⚠️ — não com a frase de PARE que os outros quatro têm.**

🔴 **As QUATRO lacunas que NENHUM teste desta fase vê, e o passo que cobre
cada uma:** a tela da parametrização (§9.5 da spec — é formulário; passo 9),
o gate dos verbos nos botões (passo 7 — pergunta explicitamente se o
não-dono com `gerir_clientes` vê "Salvar documento" e NÃO vê "Remover
documento"), o documento visível ou não NA TELA para quem tem o verbo e não
tem escopo `tudo` (passo 8 — o caso 36 de teste prova a policy, não a tela)
e a conferência com o contador (passo 10 — **a única prova real de que a
conta está certa**; nenhum teste de PGlite a substitui). ⚠️ São lacunas
**declaradas**, não esquecimento.

⚠️ **Worktree de sonda a apagar:** `.claude/worktrees/sonda-grafico`, usado
para provar que `gasto-por-setor-grafico.spec.ts:37` já falhava em
`origin/master` (dívida 228-D). A remoção foi negada por permissão do
agente; é ato de terminal simples.

### 54. Roteiro de Suporte (12 passos)

**Detalhe:** §16 da spec (`docs/superpowers/specs/2026-09-14-suporte-fase1-design.md`).

1. Em `perfil/suporte`, conferir o calendário padrão, cadastrar feriados e o
   valor da hora avulsa. 🔴 **PARE se a prévia mostrar prazo que pula o fim
   de semana errado.**
2. Numa ficha de contrato, registrar aditivo de escopo com o pacote de
   horas.
3. Abrir um chamado para um cliente com esse contrato, criando um contato
   novo na hora. 🔴 **PARE se os dois prazos mostrados não baterem com a
   política.**
4. Tentar pôr em "aguardando cliente" antes de responder: 🔴 **tem de
   recusar.**
5. Registrar uma nota interna e conferir que o relógio de resposta **não**
   parou; depois uma resposta ao cliente e conferir que parou.
6. Pôr em "aguardando cliente", esperar alguns minutos, retomar. O prazo de
   resolução deve ter andado para frente. Mudar a prioridade: o prazo novo
   deve **manter** a pausa.
7. Editar a política de SLA e voltar ao chamado: 🔴 **o prazo não pode
   mudar.**
8. Apontar horas acima da franquia. A barra deve mostrar excedente.
9. Com um usuário de escopo `setor` de **outro** setor: 🔴 **PARE A FASE se
   ele vir o chamado.**
10. Depois do fim do período: fechar; tentar corrigir um apontamento (🔴
    **PARE se deixar**); reabrir e fechar de novo (🔴 **PARE se não
    deixar**); emitir a fatura com o excedente; tentar reabrir o fechamento
    (🔴 **PARE se deixar**).
11. Num chamado de cliente **sem contrato**, apontar e emitir a fatura: o
    item de atendimento tem de aparecer. Cancelar a fatura e conferir que o
    excedente e o atendimento voltaram a "a faturar".
12. Criar uma empresa nova de teste: ela tem de nascer com calendário e
    política.

🔴 **Condição de parada geral:** qualquer dado que apareça para quem não
deveria ver **para a fase**. Não é bug de tela, é vazamento.

### 86. Roteiro do Painel novo (5 passos) — depois do item 85

**Antes do passo 1, o orquestrador** roda, para o seu espaço e o mês corrente, a soma direta de `transacoes` (entradas e saídas do mês, `transferencia_id is null`, sem filtro de `efetivada`) sob a sua sessão, e te entrega os dois números — **esse é o oráculo do saldo**, não o Painel antigo.

1. **Abrir o Painel de manhã.** A chegada termina em pouco mais de um segundo, sem a tela pular quando os dados caem; os números contam uma vez. Mês com **menos de 1.000 lançamentos** (a barra mostra a contagem): o Painel novo, o antigo e a conferência **batem os três** — divergência é defeito. Mês com **1.000 ou mais**: o novo bate com a **conferência**; se diferir do antigo, **a diferença é a correção**. 🔴 **PARE** se o saldo do mês diferir da conferência do banco, ou se algum bloco mostrar "R$ 0,00" onde há movimento.
2. **Faixa Hoje.** Os itens estão na trilha que faz sentido e clicar em um abre a fila filtrada **com a mesma quantidade** (se um dia a fila não couber, o destino diz *"Mostrando N de M"*). Resolva algo no módulo (uma baixa, atribuir um chamado) e volte: o item confirma e sai, e a célula do placar fica verde. 🔴 **PARE** se a quantidade do item e o tamanho da lista filtrada divergirem **sem** o aviso de lista parcial.
3. **Trocar de mês** para trás e para a frente. O conteúdo desliza do lado de onde o mês vem, os números do mês rolam, o rio se transforma, as partículas correm em sentidos opostos. A linha de variação diz o recorte ("1–26/09 vs 1–26/08"). O Caixa, os Contratos, a faixa Hoje e as linhas marcadas `HOJE` **ficam parados**. 🔴 **PARE** se algum número marcado `HOJE` mudar com a troca de mês, ou se algum número do mês ficar parado.
4. **Recolher e personalizar.** Recolher um bloco: o número-chave viaja até o resumo. Esconder, reordenar arrastando e pelo teclado, restaurar padrão, concluir. **Abrir no celular**: a mesma ordem e os mesmos recolhidos. 🔴 **PARE** se a ordem não chegar ao outro aparelho.
5. **Movimento reduzido** ligado no sistema: nada conta, nada voa, as partículas somem, tudo aparece pronto. E **um cargo de escopo `setor`**: 🔴 **PARE** se os totais dele forem iguais aos do dono numa empresa com movimento em outro setor — é vazamento.

**Detalhe:** spec §10.5.

---

## Configuração que só o dono faz

### 4. Dar `editar_alheio` a um cargo

**Por que só você:** é decisão de política da empresa, não de código. O verbo
existe desde a fase de Hierarquia e **nenhum cargo o tem** — então a
funcionalidade está no ar e inalcançável.

### 53. Dar `atender_chamados` e `gerir_suporte` aos cargos que não são o Admin

**É de OPERAÇÃO, não de revisão.** O Admin recebe os dois verbos pela
migration `0064` (Bloco L2, a concessão retroativa) — a `0063` só acrescenta
os dois valores ao enum, então logo depois dela os cargos ainda **não** têm os
verbos, e isso não é defeito. Mais ninguém recebe — só o nível 1 protegido. Mesma família do
item 38 (`parametrizar_fiscal`/`gerir_clientes`), do item 24 (`faturar`/
`creditar_fatura`) e do `editar_alheio` (item 4, acima). Tela: `/empresa/cargos`.

### ~~12. Aplicar a `0058` em produção~~ ✅ FEITO em 06/09

Aplicada às 20h30 de domingo (fora do expediente, como a janela do
`drop function` exige), 40 de 40 instruções numa transação, com foto de antes
(`void`) e depois (`integer`) de `encerrar_contrato`, prova por catálogo e
prova pelo PostgREST. **Nada aqui espera você.**

⚠️ **A regra de ordem que valeu, e que vale de novo em toda fase que mexer na
lista:** o `count` embutido `cobrancas:contrato_cobrancas(count)` em `COLUNAS`
(`services/contratos.ts`) faz a consulta da **lista de contratos inteira**
depender de `contrato_cobrancas`. Publicar o front antes da migration faria o
PostgREST responder `PGRST200`, código que **não** está entre os cinco que
`ehTabelaAusente` trata — e não é a seção 5 que degradaria, **é a lista inteira
que sumiria**. Migration primeiro, deploy depois.

### 79. Apertar os verbos dos cargos das empresas já existentes

**O que fazer:** na tela Hierarquia, cargo por cargo, desmarcar os módulos que
aquele cargo não deve ver. A migration `0071` deu os **oito** `ver_<módulo>` a
**todo** cargo existente (decisão D5: ninguém perde acesso no deploy) — então,
até você fazer isso, **o controle novo não recorta nada para quem já estava
dentro**.

🔴 **Só depois do item 82 (push)** — a tela Hierarquia com a matriz por módulo
só existe no código publicado; antes disso não há onde apertar. Ordem
completa: item 80 (aplicar `0070`/`0071`) → item 82 (push) → este item.

**Por que só você:** é a matriz de alçadas da SUA empresa (`3.1`). Nenhum
agente sabe quem deve ver contratos com valores e quem não deve.

**Custo de não fazer:** a fase inteira fica inerte para os cargos de hoje. Cargo
**novo** já nasce certo (só Lançamentos), e é por aí que a diferença aparece
primeiro.

**Detalhe:** `docs/superpowers/specs/2026-09-22-hierarquia-ver-por-modulo-design.md`, D5 e §7.5.

### 81. Decidir quem mantém a aba Consultor, e se `gerir_cargos` passa a exigir `gerir_pessoas`

**O que fazer:** duas decisões de alçada, as duas na tela Hierarquia.

1. **Consultor (D7).** Até esta fase a aba aparecia para **todo** membro. Agora
   ela exige `usar_consultor`, e a reversão de 23/09 pôs o verbo na concessão em
   massa da `0071` — **nenhum cargo existente perde a aba no deploy**. O que
   sobra é o cargo **novo**, que continua nascendo sem `usar_consultor` (D7 não
   foi revertida, só a concessão em massa). Marque o verbo nos cargos novos que
   devem ter a aba.
2. **Equipe.** A entrevista de 23/09 já decidiu isso — `gerir_cargos ⇒
   gerir_pessoas` **vale**, e a `0071` (BLOCO E) concede `gerir_pessoas` a todo
   cargo que já tinha `gerir_cargos`, antes do gatilho. Este item fica só como
   registro de que a decisão foi tomada; nada pendente aqui.

**Por que só você:** é a matriz de alçadas da SUA empresa (`3.1`). Nenhum agente
sabe quem deve falar com o Consultor.

**Custo de não fazer:** um cargo **novo** criado sem `usar_consultor` some com a
aba Consultor para quem o ocupa, sem aviso.

**Detalhe:** dívida 272 (Consultor, ainda aberta) e 273 (Equipe, fechada em
23/09) do `ROADMAP-EMPRESA.md`; spec D7, D9 e §4.2.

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
| 26 | 🔴 **O pro rata é dias corridos sobre os dias REAIS do período da cobrança**, inclusivo nas duas pontas | Faturamento, §14.1 | Baixo — uma linha da conta e o caso 5 do teste |
| 27 | 🔴 **Nota de crédito sobre fatura RECEBIDA cria uma SAÍDA pendente** — a entrada fica intacta | Faturamento, §14.2 | Médio — a perna do `efeito` e o caso 8 do teste |
| 28 | 🔴 **O título agrupa por `(vencimento, SETOR)`, não só por vencimento** — colisão entre N4 e N5 | Faturamento, §14.3 | Médio — o `group by` de §8.4, a quinta asserção do caso 2 e a pura `titulosDaFatura` |
| 29 | 🔴 **O crédito EXIGE escolher o título**, em vez de a RPC distribuir | Faturamento, §14.4 | Médio — a guarda 7, a coluna `titulo_id` e o caso 8 |
| 30 | `faturas.primeiro_vencimento` é MATERIALIZADO, como o `total` | Faturamento, §14.5 | Baixo — a coluna, o índice 4 e a ordenação da lista |
| 31 | 🔴 **As duas RPCs de escrita e a prévia devolvem `jsonb`**, não `integer` — primeiro retorno composto do repositório | Faturamento, §14.6 | Baixo hoje (nada aponta para o retorno), alto depois — a prévia deixa de existir com ele |
| 32 | 🔴 **`pedido_parcelas` ganha coluna** (`substituida_por_fatura_id`), em vez de reusar rótulo existente — altera tabela de Vendas já em produção | Faturamento, §14.7 | Baixo hoje (a coluna some), alto depois — o dado de quais parcelas foram substituídas não volta |
| 33 | O `efeito` do crédito é GRAVADO em coluna com `check`, não deduzido | Faturamento, §14.8 | Baixo em SQL, alto em consequência — a coluna some e a distinção com ela |
| 34 | Não existe `faturas.valor_creditado` nem status `'creditada'` — saldo calculado na leitura | Faturamento, §14.9 | Médio — uma coluna e um gatilho que passaria a existir |
| 35 | 🔴 **`fk_item_contrato` é `on delete restrict`, não `cascade`** — contrato faturado não se apaga | Faturamento, §14.10 | Baixo — uma palavra na constraint, **e a reversão é errada**: as duas alternativas corrompem documento |
| 40 | 🔴 **O título nasce BRUTO, com um título de retenção separado ao lado** — contra o pedido literal do dono | Fiscal, §13.1 | Alto — a soma das duas linhas é o efeito pedido; nascer líquido faz a empresa pagar tributo duas vezes |
| 41 | 🔴 **Fail-closed BLOQUEANTE** sem parâmetro fiscal: não emite | Fiscal, §13.2 | Alto — reverter deixaria emitir fatura sem apurar, que é o defeito que a fase existe para acabar |
| 42 | **IRRF nasce na emissão, CSRF só no pagamento** — fatos geradores diferentes por lei | Fiscal, §13.3 | Médio — mudaria o `fato_gerador_regra` gravado em cada linha |
| 43 | ⚠️ **PALPITE — a dispensa dos R$ 10,00 no IRRF é `'acumula'` por padrão, não `'dispensa'`.** As duas leituras convivem no mercado; **vira parâmetro (`irrf_regra_minimo`), e é a pergunta 4 (§14.3) da lista abaixo** | Fiscal, §13.4 | Baixo — é parâmetro por vigência, não código |
| 44 | ⚠️ **PALPITE — `retencao_federal='sempre'` aplica as alíquotas do parâmetro, não a tabela da IN RFB 1.234/2012** (pagamentos de órgão público federal têm tabela própria) | Fiscal, §13.5 | Alto — exigiria uma segunda tabela de alíquotas e uma ramificação nova |
| 45 | **MEI não é regime atendido** — recolhe DAS fixo, sem alíquota sobre receita | Fiscal, §13.6 | Alto — um quarto valor de enum devolvendo zero seria lido como "sem tributo", resposta perigosa |
| 46 | **Anexo IV semeado e não consumido** (não inclui CPP; o INSS patronal depende de `14.3`, custo-hora e encargos, **que não existe**) — é o "default de encargos" que ainda falta | Fiscal, §13.7 | Alto — depende de fase inteira nova (`14.3`) antes de poder fechar |
| 47 | **CBS e IBS gravados com `recolhimento='informativo'` em 2026, e só fora do Simples** (LC 214/2025, art. 348) | Fiscal, §13.8 | Alto — a virada é de calendário (2027), não de código; reverter cedo demais contaria dívida que não é do Volt |
| 48 | **Um verbo só (`parametrizar_fiscal`), não dois** — não há dois atos humanos a segregar | Fiscal, §13.9 | Baixo — um segundo verbo e uma policy a mais |
| 49 | 🔴 **`gerir_clientes` abre `insert`/`update` de `clientes` E de `cliente_documentos`, e NÃO abre `delete`** — apagar continua do dono | Fiscal, §13.10 | Baixo — uma linha de grant; mas reabre a dívida 227 (cliente duplicado só o dono corrige) |
| 50 | 🔴 **O verbo alcança a ESCRITA de `cliente_documentos` e NÃO a leitura** — quem cadastra já tem o CNPJ na mão | Fiscal, §13.11 | Alto — abrir a leitura exporia o CPF de todo cliente PF a quem só precisava digitar um CNPJ (reabriria a dívida 78) |
| 55 | ⚠️ **Metas do seed:** urgente 60/240 · alta 240/960 · normal 480/2400 · baixa 960/4800 minutos, todas em horas úteis — valores comuns em contrato de TI, **não** fato pesquisado da empresa do dono | Suporte 1, §14.1 | Médio — muda o `sla_snapshot` só dos chamados abertos DEPOIS da mudança; os já abertos mantêm o snapshot antigo |
| 56 | ⚠️ **`dias_para_encerrar` = 4** — o default do Zendesk | Suporte 1, §14.2 | Baixo — um parâmetro da configuração |
| 57 | ⚠️ **Saldo: padrão não acumula** (teto 0); o contrato pode ligar teto e validade | Suporte 1, §14.3 | Médio — muda o comportamento padrão de todo contrato que ainda não ligou teto/validade |
| 58 | ⚠️ **`sla_horas` migrado como horas corridas na prioridade normal** (§4.8) | Suporte 1, §14.4 | Alto — é migração de dado já gravado; reverter exige nova migration reclassificando o histórico |
| 59 | ⚠️ **Fator de consumo por cargo, default 1** (§4.10) | Suporte 1, §14.5 | Baixo — coluna com default; muda quem já tem fator diferente de 1 |
| 60 | **Lista de origens inclui `reuniao` separada de `presencial`** — consultoria registra reunião como origem própria | Suporte 1, §14.6 | Baixo — um valor de enum a mais ou a menos |
| 61 | ⚠️ **Crédito de fatura não reabre fechamento** (§7.8, dívida 244) | Suporte 1, §14.7 | Alto — horas já consumidas do pacote não voltam ao saldo mesmo com a fatura creditada; reverter exige rastrear qual fechamento cada item veio e reabri-lo |
| 62 | ⚠️ **Tempo e material agrupa UM item por chamado** na fatura — legível para o cliente, o detalhe fica na ficha | Suporte 1, §14.8 | Médio — muda a granularidade da linha de fatura já emitida, não só a próxima |
| 63 | 🔴 **Horas de chamado CANCELADO não entram no consumo** do fechamento nem em `consumo_de_horas` — coerência com `horas_a_faturar` (que já filtra cancelado); cancelado = serviço não prestado | Suporte 1, ledger T5 | Alto — hora trabalhada num chamado cancelado deixa de abater franquia/gerar excedente, e **não há reversão hoje** (reabrir o chamado não desfaz isso) |
| 64 | 🔴 **O pacote do período é FOTOGRAFADO no PRIMEIRO fechamento**; refechamento de linha reaberta reusa a foto da linha (franquia, valor hora, teto, validade), nunca lê o pacote atual do contrato | Suporte 1, ledger T6 | Alto — uma correção legítima de pacote num período JÁ passado não tem caminho hoje; exigiria fluxo novo |
| 65 | O oráculo `P0002`×`42501` (mensagem igual para "não existe" e "é de outra empresa") **continua** nas guardas VIVAS de `montar_linhas_de_fatura`/`cancelar_fatura`/`registrar_aditivo_de_contrato` e em `chamado_para_escrita` — só as guardas NOVAS desta fase unificaram | Suporte 1, ledger T6 | Baixo — o oráculo de existência entre empresas continua nas funções antigas, mas a chave é UUID não adivinhável |
| 66 | **Tempo e material só vale para chamado SEM contrato e NÃO cancelado** — um chamado cancelado sem contrato não gera item de fatura nenhum | Suporte 1, ledger T6 | Médio — cobrar T&M de um chamado cancelado cobraria por serviço não prestado; reverter exige decidir o que cobrar num cancelamento parcial |

⚠️ **A número 8 é a que mais alcança o futuro:** um `where status = 'vigente'`
cru numa fase futura fatura contrato que ainda não começou.

⚠️ **Das novas (13–21), as três que mais mudam o produto, na ordem que a spec
manda revisar primeiro: a 13** (aditivo exige contrato em curso), **a 14** (o
plano não aparece no financeiro) **e a 15** (a lista sem coluna de total). **A
16 é a mais barata de reverter hoje e a mais cara depois** — decida-a antes de
qualquer fase de Faturamento.

⚠️ **Das dez de Faturamento (26–35), na ordem que a spec manda revisar
primeiro — começando pelas duas que a colisão entre N4 e N5 produziu, e que
mais mudam o produto: a 28** (título agrupado por vencimento e setor) **e a
29** (o crédito que exige escolher o título). **A 31 é a mais barata de
reverter hoje e a mais cara depois** (a prévia deixa de existir com ela).
⚠️ **As quatro perguntas que a spec já tinha antes de 06/09 não voltam a ser
pergunta** — viraram as decisões N1, N2, N3 e N5 da spec, e ficam registradas
no `ROADMAP-EMPRESA.md`, não aqui.

⚠️ **Das onze de Fiscal (40–50), DUAS carregam o ⚠️ da própria spec (§13,
itens 4 e 5) — não decisão fechada por pesquisa de mercado, e sim palpite —
a 43** (dispensa dos R$ 10,00 do IRRF: as duas leituras da lei convivem, e
quem decide é o contador do dono, pergunta 4 abaixo) **e a 44**
(`retencao_federal='sempre'`: falta a tabela própria da IN RFB 1.234/2012
para pagamento de órgão público federal). **As outras nove têm base de
mercado ou de lei citada na spec sem o ⚠️** e são revisão, não pergunta em
aberto — inclusive a 46 (Anexo IV/encargo), que depende de uma fase inteira
que não existe (`14.3`) mas não é palpite: é dependência declarada.

⚠️ **Das oito de Suporte 1 vindas da spec (55–62), nenhuma carrega o ⚠️ de
palpite sem base — todas são "assumido, revisar" por decisão de produto, não
por dúvida de lei.** As duas que mais mudam comportamento se revertidas: **a
58** (`sla_horas` migrado como horas corridas — reverter é migração de
dado, não código) e **a 61** (crédito não reabre fechamento, a mesma dívida
244 — a que mais alcança o futuro, porque toda fase de Controladoria que
ler horas fechadas herda essa regra).

🔴 **As quatro (63–66) NÃO vêm da spec — são decisões tomadas DURANTE a
execução, com o dono ausente, e por isso pedem revisão com prioridade
maior que as 55–62 (que ao menos a spec já tinha pensado):** **a 63**
(hora cancelada não abate franquia, sem caminho de volta) e **a 64** (o
pacote é fotografado no primeiro fechamento, sem caminho de correção de
período passado) são as duas sem reversão simples hoje — se o dono
discordar de alguma das duas, a correção exige desenhar um fluxo novo, não
mudar uma linha.

---

## 🔴 Perguntas em aberto — a fase Fiscal ainda não decidiu

> Sete perguntas, spec `docs/superpowers/specs/2026-09-07-fiscal-design.md`,
> §14. **A ordem abaixo é de PRIORIDADE (a 2 primeiro, porque tem PRAZO), não
> a ordem da spec** — por isso cada item leva o número original da §14 entre
> parênteses. Use esse número para achar o item na spec; use a posição na
> lista para saber o que responder primeiro.

1. **(§14.2)** 🔴 **A janela de opção do Simples pelo regime regular de
   IBS/CBS fecha em 30/09/2026** (Resolução CGSN 186/2026, para o 1º
   semestre de 2027). Se a empresa do dono for do Simples, é decisão **do
   contador dele**, não do Volt — só está aqui porque a pesquisa desta fase
   encontrou o prazo.
2. **(§14.1)** 🔴 **O regime tributário da própria empresa do dono, e a
   alíquota de ISS do município.** Sem isso a fase não pode nem ser
   demonstrada — é o passo 1 do roteiro manual.
3. **(§14.4)** **A alíquota de IRRF do serviço que a empresa presta:** 1,5%
   (profissional, RIR/2018 art. 714) ou 1% (limpeza, conservação,
   segurança, vigilância, locação de mão de obra, art. 716)?
4. **(§14.3)** **`irrf_regra_minimo`: `'dispensa'` ou `'acumula'`?** —
   pergunta para o contador (item 43 acima).
5. **(§14.5)** **Quais cargos além do Admin recebem `parametrizar_fiscal` e
   `gerir_clientes`** — ver item 38 acima; o segundo é urgente.
6. **(§14.7)** **Se a retenção deve aparecer na DRE gerencial como despesa
   (o que este desenho faz) ou como redução de receita** — a escolha muda o
   número da receita bruta do mês na tela do dono.
7. **(§14.6)** **Se a próxima fase Fiscal é o registro da NFS-e (`11.4`,
   dívida 214) ou a apuração (`11.5`)** — ou se a fila volta para Suporte,
   como o roadmap prevê.

---

## 🔴 Perguntas em aberto — a fase Suporte 1 ainda não decidiu

> Cinco perguntas, spec `docs/superpowers/specs/2026-09-14-suporte-fase1-design.md`,
> §15. Cada item leva o número original da §15 entre parênteses.

1. **(§15.1)** Os **feriados municipais** e o **expediente real** da empresa
   do dono — hoje o calendário padrão semeado não tem feriado nenhum
   cadastrado. É o passo 1 do roteiro manual.
2. **(§15.2)** O **valor da hora avulsa** — até ele ser preenchido, tempo
   sem contrato (tempo e material) fica **não faturável**.
3. **(§15.3)** Se o **excedente** (hora acima da franquia do pacote) é
   cobrado **sempre** ou só **acima de uma tolerância** — hoje: sempre.
4. **(§15.4)** Se o dono quer contratar **domínio + provedor de e-mail** —
   destrava a dívida 234 (e-mail de entrada/notificação) e o `10.6`
   (envio de fatura).
5. **(§15.5)** **Qual setor** da empresa é o de Suporte — a fila de
   chamados precisa de um `setor_id` para existir.

---

## Da fase Contas (setor 12) — FECHADA em 20/09

> A fase está **fechada** (T25 e T26 rodaram; portão medido verde — ver
> `docs/ROADMAP-EMPRESA.md`, seção "Da fase Contas"). As migrations `0066`,
> `0067` e `0068` já estão **aplicadas em produção** (17–18/09) e a fase está
> publicada em `origin/master`. Os itens abaixo já estão registrados nos
> relatórios de tarefa e no ledger; entram aqui porque exigem decisão ou ação
> do dono, não conserto de código.
>
> ⚠️ **Não existe item "aplicar a `0066`/`0067`" nesta lista** — as duas (e a
> `0068`) foram aplicadas antes do fecho, e item feito não fica aqui. O
> registro de como foram aplicadas está no `ROADMAP-EMPRESA.md`.

### 69. Conciliação fechada e fatura paga não têm desfazer

**O que fazer:** decidir se deve existir um caminho de reabertura para
conciliação fechada (`fechar_conciliacao`) e para fatura de cartão paga
(`pagar_fatura_de_cartao`) — hoje as duas são ações definitivas por desenho,
sem estorno.

**Por que só você:** é decisão de risco operacional, não bug — abrir um
caminho de desfazer facilita corrigir um erro humano, mas também facilita
mexer em dado já conferido/pago sem controle. É escolha de produto.

**Custo de não fazer:** um fechamento de conciliação ou um pagamento de
fatura feito por engano fica definitivo; a única saída hoje é lançamento
manual de ajuste, fora do fluxo guiado.

**Detalhe:** `docs/superpowers/specs/2026-09-16-contas-fase1-design.md`, §8
(conciliação) e §10 (cartão); `task-22-report.md`, texto do `ConfirmDialog`
de fechamento ("Esta ação não tem desfazer…").

### 70. Baixa de compra de cartão contra o próprio cartão some da projeção e continua devida na fatura

**O que fazer:** decidir se `baixar_titulo` deve continuar aceitando
`p_conta` igual ao próprio cartão da compra — hoje aceita, e o resultado é
que o valor some do fluxo de caixa projetado, mas a compra segue cobrada na
fatura normalmente (é herança da `0067`, já em produção).

**Por que só você:** é escolha entre restringir o que a RPC aceita como
conta de destino (mudança em função de produção) ou conviver com a
divergência.

**Custo de não fazer:** quem baixa por engano uma compra de cartão contra o
próprio cartão vê o valor desaparecer da projeção de caixa sem perceber que
ele continua devido na fatura.

**Detalhe:** `.superpowers/sdd/2026-09-16-contas-fase1/progress.md`, T12
re-revisão ("M3, parqueado p/ revisão final: baixar_titulo aceita p_conta =
o próprio cartão").

**Atenuado pela 0069 (21/09):** a fatura passou a somar o saldo da compra, então uma compra de cartão baixada pelo banco não é mais cobrada de novo no pagamento da fatura. **Continua aberto:** a baixa contra o próprio cartão ainda some da projeção de 13 semanas.

### 71. Compra lançada depois de a fatura ser paga fica fora das duas faturas

**O que fazer:** decidir a regra de mercado para uma compra de cartão
lançada com data anterior ao fechamento de uma fatura que já foi paga —
hoje ela não entra na fatura paga (já fechada) nem na próxima (porque
`gerar_fatura_de_cartao` não recalcula fatura paga), e fica sem fatura
nenhuma até alguém notar.

**Por que só você:** é regra de negócio sobre uma RPC de produção
(`gerar_fatura_de_cartao`/`emitir_fatura` da família de cartão).

**Custo de não fazer:** a compra fica invisível para o ciclo de cobrança do
cartão, e só aparece se alguém for conferir o extrato ou a projeção.

**Detalhe:** `.superpowers/sdd/2026-09-16-contas-fase1/progress.md`, T12
("Residuais do implementador: compra lançada DEPOIS da fatura paga some da
projeção — divida do bloco 7, a julgar na revisão final").

**Atenuado pela 0069 (21/09):** a fatura já paga agora é recusada com erro, em vez de devolver o id como se tivesse gerado. **Continua aberto:** a compra lançada depois do pagamento ainda cai fora das duas faturas, e a decisão de onde ela entra é sua.

### 73. Itens do mockup que ficaram fora: cenários e janela de 30 dias no fluxo, barra de limite do cartão

**O que fazer:** decidir se e quando construir: (a) cenários de simulação no
fluxo de caixa ("recebimento 15 dias mais tarde", "despesa 10% menor") —
exige migration para parametrizar `projecao_de_caixa`, paridade em PGlite e
alternância na tela; (b) uma janela de 30 dias como alternativa às 13
semanas fixas; (c) a barra de limite do cartão do mockup — exige coluna nova
(`contas.limite`), mudança no `AddContaDialog` (compartilhado com o app
Pessoal) e uma regra de "limite usado".

**Por que só você:** são cortes de escopo desta fase, não bugs — cada um tem
custo de construção próprio, já estimado pelo implementador.

**Custo de não fazer:** o fluxo de caixa não simula cenário nem mostra a
janela de 30 dias; o cartão não mostra quanto do limite já foi usado.

**Detalhe:** `task-22-report.md`, seção "Decisões do dono (I5/M9, não
implementadas, com o custo)", itens 1 a 3.

### 75. O teto de 1.000 linhas do PostgREST na lista de títulos e no extrato

**O que fazer:** decidir quando retomar a fase **Escala 1** (paginação
geral), hoje pausada por pedido seu — é ela quem resolve isto de vez. Até
lá, conta com mais de 1.000 lançamentos no período ou espaço com mais de
1.000 títulos em aberto tem a lista e o extrato cortados no teto do
PostgREST (a tela avisa no rodapé; não pagina).

**Por que só você:** é decisão de sequenciamento de fases — quem escolhe a
próxima fase é você, a cada fase.

**Custo de não fazer:** em espaço com muito volume, a lista de títulos e o
extrato ficam incompletos sem paginação, só com o aviso na tela.

**Detalhe:** memória `project-volt-fase-escala1`; `docs/ROADMAP-EMPRESA.md`,
seção "Da fase Contas".

### 76. Revogar o GitHub PAT que vazou

**O que fazer:** revogar o Personal Access Token do GitHub que vazou (o
mesmo item já registrado em `docs/ROADMAP-EMPRESA.md`, PARTE 7, item 3 —
"Rotacionar o GitHub PAT e a senha do Postgres", vazado em 22/08) e, se
ainda não foi feito, trocar a senha do Postgres junto.

**Por que só você:** é credencial da sua conta/infraestrutura; nenhum
agente pode revogar ou rotacionar por você.

**Custo de não fazer:** o token continua válido e utilizável por quem quer
que o tenha visto, com o mesmo alcance que ele tinha no dia do vazamento.

**Detalhe:** `docs/ROADMAP-EMPRESA.md`, PARTE 7, item 3.

### 77. 🔴 Marcar `baixar_titulo` e `conciliar_banco` nos cargos que não são o Admin

**O que fazer:** em `/empresa/cargos`, marcar os dois verbos novos nos cargos
que devem dar baixa em título e conciliar extrato. A `0068` já concedeu os
dois ao cargo **nível 1 protegido** de todo espaço, na mesma transação que
os criou (senão o verbo nasceria inalcançável por omissão, como aconteceu
com o `editar_alheio`) — mas **só a esse cargo**.

**Por que só você:** é configuração do cliente, não decisão da fase — quem
pode baixar título e fechar conciliação numa empresa é escolha do Admin
daquela empresa. Mesma família dos itens **24** (`faturar`/
`creditar_fatura`), **38** (`parametrizar_fiscal`/`gerir_clientes`), **53**
(`atender_chamados`/`gerir_suporte`) e **4** (`editar_alheio`).

**Custo de não fazer:** só o cargo nível 1 consegue dar baixa e conciliar;
todo o resto da empresa **vê a tela de Contas** e recebe `42501` ao tentar
conferir um título ou fechar uma conciliação.

**Detalhe:** `supabase/migrations/0068_contas_fase2.sql:2028-2036` (os dois
`update` por verbo, `where nivel = 1 and protegido`); a guarda em
`0067_contas.sql:340` e `:403`.

### 78. Em 360px o documento rola na horizontal por causa da pílula da topbar

**O que fazer:** decidir se a **pílula de ações da topbar** do
`AppShellEmpresa` deve encolher, quebrar ou virar menu em telas estreitas —
hoje ela é o que faz o documento inteiro rolar na horizontal em **360px de
largura**. É dívida **pré-existente**, anterior à fase Contas: nenhum bloco
da tela de Contas transborda (cada um foi medido e cabe na janela), e o
índice rola por dentro **de propósito**, como no mockup aprovado.

**Por que só você:** mexer na topbar do shell alcança **todas as telas do
Volt Empresa**, não só Contas — é decisão de desenho de escopo geral, da
mesma família da dívida 9 (contraste do `--text-muted`), que também espera
uma janela sua.

**Custo de não fazer:** em celular estreito o usuário esbarra numa rolagem
lateral que não leva a lugar nenhum, em qualquer aba da empresa.

**Detalhe:** medido e documentado em
`app/tests/visual-empresa/contas-tela-unica.spec.ts:211-214` — o teste afere
**por elemento**, não pelo documento, exatamente porque a medição do
documento ficaria vermelha por esta dívida. Registrada no ledger da fase
(`.superpowers/sdd/2026-09-16-contas-fase1/progress.md`, última linha) e
levantada pela revisão da T25.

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

✅ **Faturamento (setor 10) foi implementado em 07/09**, sobre as cobranças que
a fase 2 de Contratos criou (`contrato_cobrancas`, já em produção). 🔴 **As
migrations `0059`/`0060` NÃO estão aplicadas** (item 22 acima) — Faturamento
não entra em produção até isso acontecer, e a ordem migration-antes-de-deploy
vale em dobro aqui por causa do acoplamento de `pedidos.ts` (item 23).

✅ **Fiscal (setor 11) foi implementado em 08/09 e está em produção desde
14/09** — as migrations `0061`/`0062` foram aplicadas (COMMIT às 11:58:43 e
11:59:10) e a fase foi publicada no `master` (push `5b2ff93..81aaae4`). Ver
o item 39 acima (prova pendente do dono) e `docs/ROADMAP-EMPRESA.md`, seção
"Da fase Fiscal".

✅ **Suporte (setor 8) foi implementado em 14/09**, sobre as RPCs de
Faturamento e Contratos que as fases anteriores criaram — inclusive a
QUINTA republicação de função viva (`montar_linhas_de_fatura`, item 51
acima). 🔴 **As migrations `0063`/`0064` NÃO estão aplicadas** (item 51
acima) — Suporte não entra em produção até isso acontecer, e **a numeração
tem de ser combinada com a campanha Controladoria antes de qualquer
migration dela** (item 52 acima, dívida 242).

**Ordem que respeita a dependência:** ~~Contratos fase 2~~ → ~~Faturamento~~ →
~~Fiscal~~ → ~~Suporte~~ → Renovação e CS.

✅ **A pergunta sobre contrato cancelado antes de vigorar foi resolvida em
06/09** (dívida 179 do `ROADMAP-EMPRESA.md`): o alcance do cancelamento
depende de `v_ja_vigorou`. Não é mais pendência.
