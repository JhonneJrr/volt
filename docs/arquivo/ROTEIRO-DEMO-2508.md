# Roteiro da demonstração — 25/08/2026

> ⚠️ **ARQUIVADO em 2026-08-24.** O dono decidiu que o Volt Empresa não é para uma demo pontual — é para ser um app completo, no mesmo nível do Volt Pessoal. Este roteiro foi escrito em 23/08 sob essa premissa (uma única sessão de cliente, 25/08) e algumas decisões aqui — “A pagar/A receber não são clicadas”, “Análises sai do tour” — fazem sentido para UMA demo, não para o produto real. Mantido como registro histórico do que foi decidido e por quê; NÃO seguir como guia de uso do produto. A leitura de completude que substitui este enquadramento está em `docs/ROADMAP-EMPRESA.md`.

---


> **Escrito por mim (Task 12, batelada de 23/08), sozinho, sob o protocolo
> "o mesmo de sempre" (ausência combinada).** Não é uma decisão do dono — é a
> proposta para ele revisar antes do dia 25. Pontos que precisam da palavra
> dele estão marcados com **⚠️ REVISAR**. **Atualizado na revisão de 23/08:**
> as duas marcas que existiam (Análises no tour; qual opção para A pagar/A
> receber) foram decididas pelo CONTROLADOR, não pelo dono — cada decisão
> está marcada como tal, com a medição que a sustenta, no lugar onde entra em
> vigor. Se ele discordar de qualquer uma, é dele para reverter.
>
> **Para quem é esta demo:** um cliente que quer **revender** o Volt Empresa.
> Ele forneceu o mapa de processos (`docs/MAPA-DE-PROCESSOS.md`) que governa
> o vocabulário do produto — ele reconhece a numeração dos microprocessos, e
> isso é uma vantagem a usar, não um detalhe técnico a esconder.

---

## 0. Antes de o cliente entrar na sala — preparar os dados

**Medido em 23/08: o espaço de empresa (`padaria do jhonne`) tinha 0
transações.** As 33 do banco vivem todas no espaço `Pessoal`; o gatilho de
setor não mexe em espaço pessoal, então nada migra sozinho. **Sem este passo,
toda aba nova do roteiro abaixo renderiza vazia.**

### 🔴 Pré-requisito, ANTES do Passo 1 — o espaço precisa já ter um setor

**Important 6 da revisão (23/08).** O gatilho da migration `0034` roda uma
ÚNICA vez por espaço: no instante em que o PRIMEIRO setor de uma empresa
nasce, ele carimba **todo** lançamento com `setor_id` nulo daquele espaço com
o id desse setor recém-criado (`0034_backfill_primeiro_setor.sql:113-121`).
Do segundo setor em diante, o gatilho não mexe em nada.

Isto importa porque a ordem deste roteiro é **lançar (Etapa 0) → criar setor
(seção 3, Passo 1)**. Se o espaço ainda não tiver setor NENHUM quando você
criar "Comercial" na seção 3, esse seria o PRIMEIRO setor do espaço — e o
gatilho carimbaria os 5 lançamentos do admin nele. A pessoa nova, cadastrada
nesse mesmo setor, passaria a **ver tudo** — o oposto exato do que o Passo 5
da seção 3 promete.

- **Para o `padaria do jhonne`: já está resolvido.** O espaço tem o setor
  "carros" desde 23/08 (criado num teste anterior). O "Comercial" da seção 3
  nasce como o SEGUNDO setor — o gatilho não fica em jogo, os lançamentos do
  admin seguem sem setor para sempre (visíveis só a dono/escopo `tudo`/autor).
- **Se você for REPLICAR este roteiro num espaço novo** (cliente diferente,
  zero setores) — o caso normal de quem revende — **crie um setor qualquer
  primeiro** (ex.: "Geral", na aba Hierarquia → Setores), ANTES do Passo 2
  abaixo. Só depois disso lance os dados.

### Passo a passo

1. Entre como admin em `volt-empresa.vercel.app` → aba **Lançamentos**.
2. Clique **"Novo lançamento"** e cadastre pelo menos estes (ajuste
   valores/categorias ao que já existir no espaço):

   | Descrição | Valor | Categoria (o que existir de despesa) | Data |
   |---|---|---|---|
   | Aluguel do espaço | R$ 3.200,00 | Ocupação/estrutura | mês passado |
   | Fornecedor — insumos | R$ 1.850,00 | Operacional | mês passado |
   | Marketing digital | R$ 600,00 | Marketing | este mês |
   | Combustível da frota | R$ 340,00 | Operacional | este mês |
   | Material de escritório | R$ 95,00 | Administrativo | este mês |

   Os dois de "mês passado" são opcionais — servem só se alguém quiser
   abrir Análises informalmente depois (que NÃO é aba do Volt Empresa — ver
   a decisão do controlador na seção 2). Painel, DRE e Lançamentos não
   precisam deles — nenhuma tela do tour mostra "mês passado".

3. **Confirme, ANTES da demo, que os lançamentos DESTE MÊS** (os três
   últimos da tabela) **aparecem em Painel, DRE e Lançamentos.** ⚠️
   **Important 2 da revisão:** as três telas são fixas no mês corrente
   (`periodoDoMesCorrente`, sem seletor — `DrePage.tsx:80-81`,
   `PainelPage.tsx:73-75`, e `LancamentosPage.tsx:81-84` filtra `doMes` do
   mesmo jeito) — os dois lançamentos de "mês passado" **nunca** vão
   aparecer em NENHUMA delas, e isso é o comportamento CORRETO da tela, não
   um defeito a investigar na véspera. Se algum dos três de "este mês" não
   aparecer, aí sim o problema está aqui.

### ⚠️ Uma TERCEIRA coisa medida, além das duas que o brief já cobrava

Ao escrever este roteiro, medi o caminho de criação de transação
(`useGastosData.ts:126`, usado por Lançamentos, e `CompartilharPage.tsx:178`,
o compartilhamento de boleto) — **os dois gravam `efetivada: true` sempre,
sem exceção.** Não existe HOJE nenhum caminho de UI que crie uma transação
`efetivada: false` (pendente).

**Consequência: "A pagar", "A receber" e a lista de pendências da
"Conferência" ficarão VAZIAS mesmo depois do Passo 2 acima** — não é falta de
dado, é que a Etapa 0 não consegue alimentar essas três telas. Isto é
diferente da lacuna já registrada de "A receber" (que também não tem
produtor, mas por um motivo estrutural — `tipo: 'entrada'` — jamais
alcançável mesmo que `efetivada` fosse editável). Aqui o motivo é outro:
o CAMPO `efetivada` em si nunca é gravado como `false` por nenhuma tela.

Isto **não estava nas duas coisas que o brief me deu para encarar** — é
achado meu, desta sessão. Não decidi nada sobre ele; só o registro aqui e no
`docs/ROADMAP-EMPRESA.md` (PARTE 6) para a D13. Para o roteiro, a
consequência prática é: **a seção 4 abaixo trata as três telas como "não
demonstrar ao vivo com dado real"**, na mesma família da "A receber".

---

## 1. A abertura — três frases, ditas nesta ordem

Não é sobre a tela ainda. É sobre o que o mapa já mostrou:

> *"O mapa que vocês nos passaram tem 17 setores. Hoje o Volt cobre 4 deles
> de verdade: o 12 — Financeiro — na leitura: caixa e conferência manual,
> com apuração pela DRE (`2.3`). O ciclo de contas a pagar e receber ainda
> depende de um passo de faturamento que está no roadmap. O 2 —
> Controladoria — em boa parte; o 1 —
> Direção e estratégia — parcialmente; e o 14 — Pessoas — no cadastro e
> cargo. Comercial, Vendas, Contratos, Operações, Suporte, Renovação e CS, e
> o Fiscal ainda não têm nada aqui — não é uma lacuna que escondemos, é o
> recorte de produto que fizemos até agora, e a prioridade do que vem
> depois é conversa de vocês, não nossa."*

A estrutura ("17 setores, cobrimos 4, dito primeiro") é literalmente o texto
do próprio mapa (seção final de `docs/MAPA-DE-PROCESSOS.md`): dizer primeiro
é mais forte do que deixar o cliente descobrir sozinho, no meio do clique,
que o setor 4 não existe.

🔴 **CORRIGIDO na revisão (23/08), CRÍTICO:** a versão anterior desta frase
dizia "o 12 — Financeiro — inteiro". Isso é o que o mapa diz, mas o mapa foi
escrito ANTES da medição. A Dívida 19 (`docs/ROADMAP-EMPRESA.md`), registrada
no MESMO commit desta task, prova que do setor 12 — `12.1`/`12.3`/`12.6` não
têm produtor, `12.2` não existe, e `12.4` é declaradamente reduzida
(`ConferenciaPage.tsx`) — **só `12.5` roda de verdade**, e mesmo ele com dois
cartões zerados no Painel (ver seção 2 e Important 3 da revisão). Abrir a
demo afirmando cobertura total de um setor cujas quatro de seis partes o
próprio roteiro manda não demonstrar, vinte linhas depois, seria dizer em
voz alta — primeiro, para quem quer revender — o oposto do que os dados
provam.

---

## 2. O tour, aba por aba

Esta tabela é uma **referência de vocabulário por aba**, não
necessariamente a ordem de clique — essa é a da seção 3 (o centro da demo).
"Conferência" (quando vazia — o caso normal, ver Etapa 0) e "A pagar"/"A
receber" **não são clicadas**: são mencionadas ao passar pela navegação
lateral, com a numeração do mapa, nunca escondidas nem puladas em silêncio.

| Aba | Microprocessos (mapa) | O que mostrar | O que NÃO prometer |
|---|---|---|---|
| **Painel** | `12.5` fluxo de caixa | Saldo do mês com os lançamentos da Etapa 0 | `2.5` forecast — não existe. O Painel resume o passado, não projeta. **Important 3 da revisão:** os cartões "a pagar" e "a receber" deste Painel também são `efetivada: false` (`PainelPage.tsx:76-77`) — mostram **R$ 0,00 para sempre** pela mesma razão da Dívida 19. Diga a frase da seção 4 antes que o cliente pergunte, não depois. |
| **Lançamentos** | `13.1` lançamentos contábeis | Criar um lançamento ao vivo (ex.: mais uma despesa) | É só SAÍDA. Não diga "lance uma receita aqui" — não existe esse botão. |
| **DRE** | `2.3` DRE gerencial | Apuração por categoria (receita, despesa, saldo) | `13.4` balancete/balanço — não existe. |
| **Orçamento** | `2.6` orçado × realizado | O comparativo por centro de custo (que ganhou aba própria — decisão do dono em 23/08, ver nota abaixo) | Nenhum orçamento foi cadastrado na Etapa 0 — a tela abre em "Nenhum orçamento definido" até alguém clicar "Definir orçamento" ao vivo. Não prometa dado pronto. |
| **Conferência** | `12.4` conciliação bancária | **Não clicar** — mencionar ao passar: "conferência manual, sem importar extrato ainda". Se por algum motivo houver algo pendente de outra fonte, marcar "Conferir" ao vivo é um bônus, não o plano. | É baixa MANUAL, sem comparar contra extrato. Não chame de "conciliação automática". |
| **Hierarquia** | `3.1` matriz de alçadas · `14.2` cadastro e cargo · `14.6` avaliação e desligamento | **O centro da demo — ver seção 3.** | `3.5` controle de acessos é parcial: não há log de quem acessou o quê. |
| **Consultor** | `1.5` análise de resultado mensal · `2.5` forecast | **Aba viva desde a Task 18 (23/08)** — abra e pergunte algo real sobre os dados da Etapa 0 (ex.: "Como estão os gastos deste mês?"). A resposta vem da Edge Function `consultor-ia`, com os dados do ESPAÇO ATIVO (medido: a function exige `espaco_id` e filtra por ele desde 07/08 — não soma o caixa da empresa ao pessoal). | Não é forecast dedicado: `2.5` aqui é a IA respondendo perguntas sobre o que já aconteceu, não uma tela de projeção. E se a IA propuser um lançamento e você confirmar, ele nasce **sempre `efetivada: true`** (Dívida 19) — não demonstre a proposta como se fosse virar um pendente em "A pagar"/"A receber". |
| **A pagar / A receber** | `12.1`–`12.3`, `12.6`, `10.4` | **Não clicar** — mencionar ao passar pela navegação. Ver seção 4 (decisão do controlador, Opção A). | **Não demonstrar com dado ao vivo.** |

**Nota sobre o `2.6` (orçado × realizado):** o mapa de processos coloca esse
microprocesso em "Análises". Na madrugada de 23/08 o controlador o pôs dentro
da **DRE** em vez disso (Ruling 12) — decisão registrada como dívida de
posicionamento para a vistoria D13 (`docs/ROADMAP-EMPRESA.md`). **O dono
reverteu essa decisão no mesmo dia, por entrevista:** o comparativo ganhou
**aba própria** ("Orçamento", Task 14) — nem DRE, nem Análises. Se o cliente
perguntar "onde está o orçado × realizado que o mapa pede em Análises", a
resposta honesta é: "tem aba própria — o dono decidiu que o comparativo
merecia navegação dele, separada tanto da DRE quanto de Análises."

**🔧 DECISÃO DO CONTROLADOR (23/08) — Análises SAI do tour, marca `⚠️
REVISAR` resolvida.** Não é decisão do dono; registrada aqui por quem a
tomou, pelo mesmo princípio que proíbe inventar procedência. Medido: as 9
abas do `AppShellEmpresa` são Painel, Lançamentos, A pagar, A receber,
Conferência, DRE, Orçamento, Consultor e Hierarquia — **Análises não é uma
delas** (`AppShellEmpresa.tsx`, lista `ITENS`). Chegar nela exige sair da
porta de empresa e trocar o espaço ativo pelo app pessoal (`EspacosCard`,
Ajustes; confirmado contra `ProtectedRoute.tsx:266-285`) — o que contradiz
justamente a história de isolamento por porta que vende o produto. E o `2.6`
real, a saída principal que o mapa pede aqui, já tem aba própria dentro da
porta de empresa (Orçamento, Task 14). Se o dono quiser reverter esta
decisão, é dele para tomar — ela não está registrada como definitiva, só
como a que o roteiro segue até segunda ordem.

---

## 3. O centro da demo: o ciclo do critério de sucesso

Isto é o que prova, ao vivo, que o recorte por setor funciona — e é a coisa
mais forte para quem quer **revender** o produto: cada cliente final da
revenda vai ter gente que só deve ver o próprio setor.

**Preparo mental:** quem lança pelo admin (você, na Etapa 0) fica sem setor —
o gatilho do banco (`preencher_setor_da_transacao`, migration 0031) só herda
setor de quem tem um. Por isso, quando a pessoa nova entrar com escopo
"setor", os lançamentos da Etapa 0 **já nascem invisíveis para ela**, mesmo
sem nenhuma mágica ao vivo — é o próprio RLS (`0032:286-293`) fazendo o
trabalho.

### Passo a passo

1. **Aba Hierarquia → Setores → "Novo setor".** Preencha "Nome do setor" com
   algo que o cliente reconheça (ex.: "Comercial") e salve. **Pré-requisito
   já coberto na Etapa 0** (Important 6 da revisão): isto só é seguro
   demonstrar assim porque o espaço JÁ tinha pelo menos um setor antes de
   você lançar qualquer coisa — para o `padaria do jhonne`, o setor "carros"
   (23/08), então "Comercial" nasce como o SEGUNDO setor do espaço, e o
   gatilho da 0034 não recarimba nada. Se estiver replicando num espaço novo
   sem terem seguido a Etapa 0 corretamente, PARE e confira o pré-requisito
   antes de seguir.

2a. **Aba Cargos → "Novo cargo".** Preencha "Nome do cargo" com algo que o
    cliente reconheça (ex.: "Vendedor") e clique **"Salvar cargo"**.
    ⚠️ **Important 4 da revisão: isto grava só o NOME.** O formulário de
    criação (`CriacaoInline`, `HierarquiaPage.tsx:192-267`) não tem campo de
    escopo nem permissão — o cargo nasce com o default do banco,
    `escopo: 'proprios'` (`0030_setores_e_cargos.sql:80`), não `setor`.

2b. **O cargo recém-criado já aparece selecionado**, com o editor completo
    no painel à direita. Em **"O que ela vê"**, troque para **"Vê só os
    lançamentos do setor dela"** — o texto exato da tela
    (`lib/permissoes.ts:66`). Marque as permissões mínimas que fizerem
    sentido para a demo (ex.: só "Lançar despesa e receita"). Clique
    **"Salvar"** — este é o **SEGUNDO** salvamento do cargo; o primeiro
    (2a) só gravou o nome.

3. **Aba Pessoas → "Criar conta de funcionário".** Preencha nome, e-mail
   (qualquer formato válido — este fluxo não envia e-mail nenhum, a senha
   aparece na tela) e CPF (`111.444.777-35` é o CPF de teste que o próprio
   projeto já usa nos specs — não é de pessoa real). Escolha o setor e o
   cargo criados acima. Crie a conta e **copie a senha provisória exibida na
   tela** — ela só aparece uma vez.

4. **Abra uma janela anônima** (ou outro navegador) e faça login em
   `volt-empresa.vercel.app` com o e-mail e a senha da pessoa nova.

4b. ⚠️ **Important 5 da revisão — o login pousa em "Crie sua senha", não em
    Lançamentos.** A conta nasce com `senha_provisoria: true`
    (`criar-funcionario/index.ts:370`), e o gate de sessão redireciona TODA
    navegação para `/trocar-senha` até a troca acontecer
    (`ProtectedRoute.tsx:302-304`). **Mostre isto ao cliente em vez de
    pular** — é a própria promessa de segurança da tela de criação
    ("no primeiro acesso, ela é obrigada a trocar",
    `DialogoCriarFuncionario.tsx:483-485`) sendo cumprida na frente dele.
    Preencha "Nova senha" com algo válido e clique "Trocar senha". Ela cai
    no Painel de empresa dela.

5. **Navegue para Lançamentos na janela da pessoa nova, e mostre lado a
   lado:** na sua janela (admin), a aba Lançamentos tem os lançamentos
   deste mês da Etapa 0. ⚠️ **Achado ao reconciliar a contagem (rodada 2):**
   `LancamentosPage.tsx:81-84` filtra `doMes` pelo MESMO mês corrente que
   Painel/DRE usam — os dois lançamentos de "mês passado" da Etapa 0 nunca
   aparecem aqui também, então o "lado a lado" é sobre os lançamentos
   DESTE mês, não os 5. Na janela da pessoa nova, a MESMA aba está vazia —
   os lançamentos do admin não aparecem, porque nasceram sem setor e ela
   só enxerga o setor dela.

6. **A frase para dizer:** *"O que vocês acabaram de ver não é uma tela que
   escondemos manualmente — é o banco de dados recusando a leitura para
   quem não tem permissão. Isto é a matriz de alçadas de vocês, o processo
   3.1 do próprio mapa, rodando de verdade nos dados, não só desenhada na
   tela."*

### Depois da demo — limpeza

A conta criada no Passo 3 é **real, em produção**. Depois da demo, volte à
aba Pessoas como admin e clique **"Desligar"** na linha dela — não é
reversível apagar, mas desligar tira o acesso sem perder o histórico.

---

## 4. "A pagar" e "A receber" — como não tropeçar nelas

Nenhuma das duas tem produtor hoje (ver Etapa 0, Dívida 19).

**🔧 DECISÃO DO CONTROLADOR (23/08) — Opção A, marca `⚠️ REVISAR` resolvida.**
Não é decisão do dono; registrada aqui por quem a tomou, pelo mesmo
princípio que proíbe inventar procedência (a Task 10 levou um Important por
escrever "o controlador foi consultado" sobre consulta que não houve — aqui
não houve consulta, e digo isso). Se o dono discordar, é dele para reverter.

**A razão é medida, não preferência:** `TitulosPage.tsx:17` grava a frase de
vazio de "A pagar" como *"Nenhuma conta em aberto. Toda saída lançada já foi
liquidada."* — literalmente verdadeiro (nada nunca fica pendente, porque
nada nasce pendente), mas na demo isso **lê como "seu financeiro está em
dia"**: o cliente veria uma tela vazia e a leria como sucesso, não como
lacuna. Clicar ali arriscaria vender uma capacidade que não existe sem
ninguém perceber. **Opção B (mostrar a tela vazia) foi descartada por
isso** — não porque a frase minta, mas porque ela convence bem demais.

### Como executar a Opção A

- **Não clique** em "A pagar" nem em "A receber" durante o tour.
- **Mencione proativamente** ao passar pela navegação lateral, usando a
  numeração que o cliente reconhece — é mais forte que deixá-lo descobrir
  clicando: *"Essas duas — `12.1` contas a receber, `12.3` contas a pagar —
  ainda dependem de um passo de faturamento e de uma régua de cobrança,
  `12.2`, que estão no roadmap. Hoje elas mostram só o que está pendente de
  pagamento ou recebimento, e o produto ainda não tem como criar essa
  pendência sozinho — é a próxima peça, não uma que faltou por acidente."*
- Se o cliente perguntar antes de você chegar lá, a mesma frase serve.

Em nenhum caso diga "vamos lançar uma conta a pagar" — não existe esse
botão, e prometer isso ao vivo é o erro que este roteiro existe para evitar.

---

## 5. Checklist final antes de entrar na sala

- [ ] **Pré-requisito (Important 6):** confirmado que o espaço já tem
      pelo menos um setor ANTES de lançar qualquer coisa. (`padaria do
      jhonne`: já tem "carros" desde 23/08 — item satisfeito.)
- [ ] Etapa 0 feita: os 5 lançamentos da tabela. Os 2 de "mês passado" não
      aparecem em NENHUMA tela do tour (Painel, DRE e Lançamentos são todos
      fixos no mês corrente — `LancamentosPage.tsx:81-84` inclusive); são
      reserva para fora do tour, não os confira em tela nenhuma.
- [ ] Confirmado que os lançamentos DESTE MÊS aparecem em Painel, DRE e
      Lançamentos — os de "mês passado" não vão aparecer em lugar nenhum,
      e está certo.
- [ ] Uma janela anônima pronta para os Passos 4/4b da seção 3 (login +
      troca de senha obrigatória).
- [ ] Decorada a frase da seção 4 (A pagar/A receber, `12.1`/`12.2`/`12.3`)
      e a do Painel (Important 3) — ditas ANTES que o cliente pergunte.
- [ ] Depois da demo: desligar a conta de teste criada no Passo 3 da
      seção 3.
