# Fase Empresa 4 — De demo a produto · Spec de design

Estado: **aprovado pelo dono em 24/08/2026** (brainstorm por entrevista +
companheiro visual + auditoria ao vivo com conta de teste). Decisões dele
estão marcadas §a §b §c…; em conflito com qualquer plano, **este spec vence**.

## §1 · Contexto — a virada de frame

Em 24/08 o dono declarou (textual): a vistoria D13 e o roteiro de demo
"ainda estão com o pensamento de que estamos fazendo uma DEMO para
apresentação; precisamos corrigir isso **ou o app não vai evoluir**". A D13
foi **arquivada** — as dívidas registradas nela não somem: as que sobrevivem
ao frame novo estão neste spec; as que eram artefato de demo morreram com ele.

As dores dele, no texto original:

1. Painel incompleto — "só apresenta acho que 4 coisas do projeto até agora".
2. Lançamentos com fluxo lento — "clicar em algo e abrir um modal, para aí
   sim ele ter que clicar em mais coisas".
3. Redundância — "Orçamento, DRE, Pendência e Lançamentos no fundo
   compartilham da mesma finalidade, com desenhos diferentes".
4. Hierarquia "meio incompleta — criar um setor não vale de nada, nenhuma
   aba mostra de qual setor é"; visão do funcionário nunca testada.
5. "Não tem onde anexar notas fiscais pelo desktop ainda."

## §2 · A auditoria de 24/08 — o que foi MEDIDO antes de desenhar

Feita com a conta QA (`volt.teste.empresa.qa@gmail.com`, espaço
`2cf2bc68-eb4c-4e60-93cd-6dad889486c0`, 40 transações reais) e um
funcionário de teste provisionado pela Edge Function real
(`volt.teste.func.qa@gmail.com`, setor Comercial, cargo Analista
Financeiro escopo `setor`). Três achados:

- **A1 · BUG CRÍTICO — funcionário provisionado nasce `'pessoal'` e é
  expulso da porta da empresa.** `criar-funcionario/index.ts:339` grava
  `tipo_conta: 'trabalho'` em `app_metadata` — canal que NINGUÉM lê (o
  trigger `handle_new_user()` lê `raw_user_meta_data`); e o UPDATE de
  `perfis` da própria function (`:370`) escreve `cpf`/`nascimento`/
  `senha_provisoria` mas **não** `tipo_conta`. Reproduzido em produção com
  o funcionário QA (perfil nasceu `'pessoal'`; corrigido à mão só para o
  teste seguir). A feature "Provisionar funcionário", no ar, nunca funcionou
  de ponta a ponta — produção tem zero funcionários provisionados e os
  testes visuais mockam a rede, por isso ninguém viu.
- **A2 · O motor de setor FUNCIONA; a camada visível dele NÃO EXISTE.**
  Provado ao vivo: o backfill da 0034 carimbou as 39 transações com o
  primeiro setor criado; o gatilho carimbou o lançamento do funcionário com
  o setor dele (Comercial) sem a UI ter campo de setor; a RLS recortou a
  visão dele para exatamente 1 transação. Mas o Painel do funcionário
  aparece "completamente vazio" sem uma palavra de explicação — **até o
  dono, que sabe do recorte, achou que era bug**. Recorte que funciona e
  parece quebrado é o achado central de UX desta fase.
- **A3 · Funcionário comum vê a aba Hierarquia** (a nav é estática, 7 abas
  para todo mundo). Decisão do dono em §7.

## §3 · Decisões do dono (24/08, por entrevista) — o mapa completo

| # | Decisão | Escolha dele |
|---|---|---|
| a | Direção estrutural da redundância | **Painel vira o hub real**; abas mantidas, cada uma com papel único — sem fusão |
| b | Blocos novos do Painel | **Todos os 4**: mini-DRE, orçado x realizado, visão por setor, forecast |
| c | Indicador de contexto | Setor/cargo visíveis **no avatar** (hover) — pedido espontâneo dele |
| d | Perfil | **Perfil simples**: trocar nome "e algumas besteiras; por enquanto o simples serve" — pedido espontâneo |
| e | Fluxo de Lançamentos | **Planilha viva** (opção C do companheiro visual): linha rápida no topo + edição inline; o modal morre. Construída em 2 etapas |
| f | NF no desktop | **Clipe na linha + drawer de detalhes** |
| g | Hierarquia para funcionário comum | **Esconder a aba inteira** — só dono e `gerir_pessoas` veem |
| h | Forecast | Entra no produto (indicado já na rodada cancelada da D13 e confirmado em §3b) — versão **aritmética honesta**, sem modelo estatístico |

## §4 · Onda 0 — o conserto crítico (A1)

- No UPDATE de `perfis` de `criar-funcionario/index.ts` (~:370), incluir
  `tipo_conta: 'trabalho'`. O `app_metadata` da `:339` pode ficar (não faz
  mal; registro de intenção) — mas o comentário deve dizer que quem vale é
  a coluna.
- Teste: tripwire de texto no padrão existente
  (`app/tests/criar-funcionario.spec.ts`) travando que o UPDATE de perfis
  contém `tipo_conta`. O caso positivo de ponta a ponta continua proibido
  contra produção (regra dura do projeto).
- **Deploy da function é gate do dono**: pedir autorização explícita na
  hora (Management API funciona; token = `tail -1` dos `sbp_` do arquivo de
  credenciais). Ordem: fix commitado → autorização → deploy → smoke 403.
- Dívida irmã descoberta na mesma auditoria, registrar (não corrigir agora):
  o funcionário QA precisou de conserto manual no banco; qualquer
  funcionário provisionado antes do fix precisaria do mesmo (produção tem
  zero, então o universo afetado hoje é só o QA — já corrigido).

## §5 · Planilha viva em Lançamentos (§3e §3f)

**Etapa 1 — linha rápida no topo da lista.** Campos data / descrição /
categoria / setor* / valor / tipo (+/−) / pendente; teclado-first (Tab entre
campos, Enter grava e devolve o foco ao primeiro campo com a data mantida);
grava via `criarGasto` existente. \*Campo setor: visível só para quem pode
escolher (dono/escopo amplo); funcionário comum não vê — o gatilho do banco
carimba por ele (provado em §2-A2).

**Etapa 2 — edição inline.** Clicar numa célula da lista edita no lugar
(Enter grava, Esc cancela); PATCH parcial — só o campo tocado vai no corpo
(disciplina já existente em `editarGasto`, Task 10 da fase 3). O
`AddGastoDialog` **deixa de ser o caminho de edição da porta empresa**; o
Pessoal não muda (guards por props, mesmo desenho da fase 3).

**Anexo de NF.** Ícone de clipe por linha → seletor de arquivo direto
(2 cliques); grava a URL na coluna existente `transacoes.boleto_url`.
**Medido em 24/08: o Storage de produção está VAZIO** (zero buckets, zero
policies — o share-target mobile grava `boleto_url: null`, nunca subiu
arquivo). Criar o bucket + policies de `storage.objects` é mudança de infra
em produção: o plano traz o SQL exato e **para para autorização do dono**
antes de aplicar. **Drawer de detalhes** (o "B" do companheiro visual,
rebaixado a vista secundária): ver/remover anexo e os dados completos do
lançamento. Campo de observação NÃO entra (exigiria coluna nova = migration,
fora do escopo §9) — registrado como dívida da fase.

**Colunas da lista ganham o chip de setor** (ver §6).

## §6 · Painel-hub (§3a §3b) e a camada visível do setor (§3c, A2)

Blocos novos do Painel (os existentes — hero, rio, agenda, fita, consultor —
ficam):

1. **Mini-DRE do mês**: receita · despesa · resultado · margem → navega à DRE.
2. **Orçado x realizado compacto**: as barras dos centros com estouro em
   destaque → navega ao Orçamento. Só renderiza se houver orçamento no mês.
3. **Visão por setor**: gasto por setor no mês (valor e % do total) — o
   primeiro efeito visível de criar um setor. Respeita o recorte: quem só vê
   um setor, vê um bloco de um setor (com o empty-state de contexto abaixo).
4. **Forecast aritmético**: saldo projetado do fim do mês = saldo atual
   + pendências `entrada` − pendências `saída` com data ≤ fim do mês; no
   gráfico-rio, trecho futuro em tracejado. SEM modelo estatístico — a
   honestidade do número é a feature.

**Camada visível do recorte (o conserto do A2):**

- **Chip de setor** nas listas de Lançamentos e Pendências (nome curto,
  cor neutra de token).
- **Avatar**: hover/menu mostra "«nome» · setor X · cargo Y" (dono: "dona
  da empresa").
- **Empty-states com contexto**: toda tela/bloco vazio sob recorte diz o
  porquê — "Você está vendo só o setor Comercial. Nenhum lançamento dele
  ainda." Nunca mais um vazio mudo.

## §7 · Hierarquia recolhida (§3g) e Perfil simples (§3d)

- A aba Hierarquia sai da nav de quem não é dono nem tem `gerir_pessoas` no
  espaço ativo. Fonte da decisão: o banco — `espacos_onde_posso('gerir_pessoas')`
  (RPC da 0032, já usada pela Edge Function) + papel do vínculo; **nunca**
  reimplementar o motor no cliente. Deep link direto na rota, sem
  permissão → redirect ao Painel (a tela não deve nem carregar dados).
- **Perfil simples**: item "Perfil" no menu do avatar → editar `perfis.nome`
  (coluna com grant de update direto, padrão `salvarNome` existente) e ver
  e-mail/setor/cargo. Nada além disso nesta fase.

## §8 · Identidade por papel (anti-redundância, §3a)

Cada aba declara o papel no cabeçalho, no padrão de eyebrow da fase 3:
Lançamentos = **registrar** · Pendências = **cobrar e pagar** · DRE =
**apurar** · Orçamento = **planejar** · Painel = **ver tudo**. Copy curta,
pt-BR, tokens existentes.

## §9 · Fora de escopo (não fazer sem palavra nova do dono)

Fusão de abas · régua de cobrança/inadimplência (12.2/12.6) · forecast
estatístico · conciliação bancária com extrato · categorias por setor
(Dívida 22 continua dívida) · setores 4–9 do mapa · 2FA (recusa explícita)
· mini-Ajustes completo (o Perfil simples de §7 NÃO é ele) · migrations de
schema (fase inteira sem migration; a Onda 0 é function, não schema).

## §10 · Constraints técnicas

- Modelos: **spec/plano em Fable (esta sessão); roadmap por modelo barato;
  implementadores e revisores em Sonnet** — ordem do dono de 24/08.
- As globais do projeto seguem valendo: tokens de cor (nenhum hex solto),
  centavos inteiros, `cn()` sem tailwind-merge, `prefers-reduced-motion`
  com fallback, lucide-react, pt-BR com acentos, portas 5183/5184 do
  Playwright, `visual` isolada, proibido push/merge em master sem ordem.
- Branch: continuar em `worktree-empresa-2a` (fase 3 ainda não mesclada).
- Baselines de partida (medidas em 24/08, pós-fase 3 + fix wave):
  `unit 582` · `visual-empresa 89` · `visual 210+2 skipped` · `lint 0 erro`
  · `build` limpo.
- Fixtures vivas para teste manual: conta QA e funcionário QA (memória
  `project-volt-empresa-conta-teste`); servidor empresa em `localhost:5184`.

## §11 · Riscos nomeados

1. **Edição inline × PATCH parcial**: a disciplina "só envia campo tocado"
   precisa sobreviver célula a célula — o teste de mutação do corpo do
   PATCH (padrão da Task 10 da fase 3) é obrigatório por campo editável.
2. **Storage policy do upload desktop**: medir antes de codar (ver §5).
3. **Nav dinâmica da Hierarquia**: a consulta de permissão não pode piscar
   a aba (resolver junto do gate de espaço já existente no shell, não num
   segundo request tardio).
4. **Forecast**: pendência vencida e não paga conta no projetado? Decisão:
   **conta** (é caixa que ainda vai sair/entrar); rotular o número como
   "projetado" para não prometer certeza.
