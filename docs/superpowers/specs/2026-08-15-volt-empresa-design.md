---
tipo: spec
fase: "Empresa 2 — duas portas, admin master e permissão por cargo"
status: desenho aprovado pelo dono em 2026-08-15 — pronto para writing-plans
data: 2026-08-15
projeto: volt
tags: [volt, spec, empresa, rbac, cargos, setores, desktop, admin]
---

# Empresa 2 — duas portas, admin master e permissão por cargo

Segunda fase do modo empresa, desenhada em brainstorm com o dono em 2026-08-15.
Sucede a **Empresa 1** (`2026-08-06-login-empresa-design.md`), que entregou
tenancy, identidade PF/PJ e a re-chave `usuario_id → espaco_id`.

**Nenhuma linha desta spec está implementada.** Próximo passo:
`superpowers:writing-plans`, com auditoria adversarial do plano antes de T0 — a
prática que na E1 achou 34 problemas, 6 críticos, e pagou o próprio custo.

---

## O problema

O modo empresa da E1 subiu com dois buracos que se somam:

1. **A porta é ambígua.** Uma URL só, e o onboarding pergunta a quem chega se ele
   é pessoa física, quer criar empresa ou tem convite. Um funcionário nunca
   deveria ver esse garfo.
2. **Todo membro vê o caixa inteiro.** A hierarquia de papéis foi adiada
   conscientemente na E1 e registrada como retrocesso de segurança temporário.
   Esta fase é o pagamento dessa dívida.

E um terceiro, fora do código, que esta fase **derruba de lado**: o SMTP embutido
do Supabase entrega 2 e-mails por hora no projeto inteiro, então do terceiro
convite em diante ninguém confirma a conta. Com a conta nascendo pela mão do
admin, **nenhum e-mail é enviado para funcionário** — que era o caso de volume.

Precisão, para não vender mais do que se entrega: **o SMTP continua no caminho em
dois pontos**, ambos de baixo volume — a confirmação de e-mail do **admin master**
(uma por empresa) e a **recuperação de senha** de qualquer conta. O que deixa de
depender de SMTP é a entrada de gente em escala, que era o que travava o piloto.

## Escopo

Quatro blocos, decididos pelo dono para saírem **na mesma fase**, com a ressalva
de custo posta na mesa e aceita:

| | Bloco | Risco |
|---|---|---|
| **A** | Duas URLs — porta pessoal × porta empresa, com o tipo da conta barrando a porta errada | baixo |
| **B** | Admin master cria conta de funcionário (`service_role`, senha provisória, zero e-mail) | médio |
| **C** | Setores e cargos como cadastro da empresa + entrevista de primeiro login + aba Hierarquia | médio |
| **D** | Permissões editáveis por cargo, incluindo recorte de visibilidade, aplicadas em RLS | **alto** |

**Fora de escopo, registrado para não voltar como esquecimento:**
- XML de NFS-e (estruturado, sem OCR) — só vale quando se souber os municípios do
  cliente; são milhares de layouts.
- Duas datas no lançamento, contas a pagar/receber, DRE — são a fase seguinte, e a
  barra lateral já as prevê como destino.
- Migrar o Volt Empresa para um Supabase próprio.

---

## Decisões

### D1 — Um Supabase, duas URLs

Um projeto Vercel, dois domínios; o app decide o modo por hostname em runtime. As
telas de empresa já são chunks lazy, então quem entra pela porta pessoal não baixa
esse código. Um CI, um `vercel.json`, um push.

O dono avaliou separar em dois projetos Supabase (o que resolveria de uma vez a
propriedade do dado e a imprudência apontada na nota 10 da pesquisa) e **decidiu
manter um só enquanto não houver cliente pagante**. Consequências aceitas:

- **Um e-mail existe uma vez no projeto inteiro.** Conta de trabalho e conta
  pessoal da mesma pessoa exigem e-mails diferentes.
- **Uma pessoa não pode pertencer a duas empresas.** Sem convite, a empresa B não
  consegue criar um e-mail que a empresa A já criou. Aceitável com uma empresa no
  piloto; quando aparecer a segunda, a saída é o admin adicionar conta existente —
  e aí volta o cuidado com oráculo de enumeração.
- **Dado financeiro de empresa continua numa conta pessoal em plano gratuito.**
  Dívida conhecida, não resolvida aqui.

### D2 — O tipo da conta vive no banco, e só o servidor o escreve

`perfis.tipo_conta` recebe `'pessoal' | 'trabalho'`, e o gatilho
`handle_new_user()` decide o valor. Duas contas de trabalho nascem por caminhos
diferentes, e o gatilho precisa atender aos dois:

- **Funcionário** — criado pela Edge Function sob `service_role`, que grava
  `raw_app_meta_data.tipo_conta = 'trabalho'`. **`app_metadata` só o servidor
  escreve** — o cliente não alcança esse campo nem no `signUp`.
- **Admin master** — faz `signUp` normal na URL de empresa, então o único canal
  disponível é `raw_user_meta_data`, que **o cliente escreve**.

A regra do gatilho, portanto: `'trabalho'` se `raw_app_meta_data` disser (fonte
autoritativa do servidor) **ou** se `raw_user_meta_data` disser (dica do cliente);
`'pessoal'` por omissão. Aceitar a dica do cliente é seguro porque **forjar
`'trabalho'` é autolesão, não escalada**: o efeito é ficar sem espaço pessoal e
sem seed, ou seja, um app vazio. A direção perigosa é a oposta — uma conta de
funcionário se declarar `'pessoal'` —, e essa é impossível, porque quem cria
funcionário é a Edge Function e ela escreve em `app_metadata`, que vence.

Conta de trabalho **não recebe espaço pessoal nem seed de categorias**. Disso vem
a propriedade que importa: se ela entrar pela URL pessoal, não encontra espaço
nenhum. **A porta errada é barrada por mensagem, mas quem protege é o vazio do
outro lado** — nenhuma garantia depende de checagem no cliente.

### D3 — O convite por token é removido

Decisão do dono: com a conta nascendo pela mão do admin, o convite é caminho
redundante. Saem a tabela `convites`, as RPCs `criar_convite` e `aceitar_convite`,
`ConviteDialog`, `ConvitePage`, `CapturaConvite` e a rota pública do token.

A remoção da tabela vai com backup e **contagem de linhas antes**: zero linhas,
cai na mesma migration; qualquer linha, a execução para e reporta.

### D4 — Admin master é o `dono` que já existe

Quem cadastra a empresa vira admin master. No banco isso é `espaco_membros.papel =
'dono'`, que a 0022 já garante ser **único por espaço** via índice parcial.
"Admin master" é o nome na interface; nenhum conceito novo entra no schema.

### D5 — A criação de funcionário é uma Edge Function, e é ela que dispensa o SMTP

O admin informa nome, e-mail, CPF, data de nascimento, setor e cargo. A função,
sob `service_role`:

1. cria o usuário com `email_confirm: true` — **nenhum e-mail sai do Supabase**;
2. grava `app_metadata.tipo_conta = 'trabalho'`;
3. insere o vínculo em `espaco_membros` com cargo, setor e `ativo = true`;
4. devolve uma **senha provisória gerada no servidor**, mostrada **uma vez** e
   nunca registrada em log.

Requisitos, não detalhes:

- **A função verifica que o chamador é dono daquele espaço.** Ela ignora RLS por
  construção; a autorização é feita por ela mesma, lendo o JWT do chamador. Uma
  Edge Function com `service_role` sem essa checagem cria conta em empresa alheia
  — é a falha mais grave que este desenho comporta.
- **Primeiro acesso obriga troca de senha.** Enquanto `perfis.senha_provisoria`
  for verdadeiro, a única tela permitida é a de trocar senha; a troca limpa a
  marca. O admin conhece a senha inicial, logo ela tem de ter vida curta.
- **Regerar senha invalida a anterior na hora.** Não há "mostrar de novo": senha
  recuperável não é provisória.
- **Desligar não apaga.** O membro fica `ativo = false`, esmaecido na lista; os
  lançamentos dele permanecem com autoria. Remoção só para quem nunca lançou.

### D6 — Cargos e setores nascem vazios, criados pelo cliente

**Sem preset nosso.** Decisão do dono, e o motivo é bom: preset nosso vira
vocabulário nosso na boca do cliente — se a empresa chama de "Analista de contas",
nada nosso deveria chamar de "Lançador".

- **Os setores nascem na entrevista de primeiro login** (D7), e depois na aba
  Hierarquia.
- **Os cargos nascem na criação do primeiro funcionário**, inline — e também no
  passo 2 da entrevista e na aba Hierarquia. **Os três caminhos escrevem na mesma
  tabela**; são telas diferentes para o mesmo cadastro, não modelos paralelos.
- **Cargo continua sendo entidade reutilizável**, não texto por pessoa: criado uma
  vez, escolhido nas próximas. É o que garante o pedido original do dono — editar
  o cargo vale para todos que o têm. Criação inline é atalho de tela, não modelo
  diferente.
- **Cargo novo abre com quase tudo desligado** (lançar, anexar, editar o próprio).
  Isso é estado inicial de menor privilégio, não cargo pronto pela janela; o
  contrário — tudo ligado — seria preset disfarçado, e perigoso.
- **"Duplicar" existe** para o segundo cargo nascer de um que já funciona.

### D7 — A entrevista de primeiro login

Ideia do dono. No primeiro login do admin master, três passos que montam a
estrutura da empresa: **áreas/setores**, **primeiros cargos**, **primeiro
funcionário**.

**Todo passo é pulável.** Quem pula fica com um setor só e todo mundo vendo tudo —
estado que funciona. Entrevista obrigatória é onde o cliente desiste antes de ver
valor. A tela diz isso explicitamente: *"Se a sua empresa não separa por área,
pule — todo mundo vê tudo."*

### D8 — O CPF do funcionário tem finalidade declarada

O dono declarou duas finalidades, e elas justificam a coleta sob a minimização da
LGPD:

1. **Validar que a pessoa é real** — dígito verificador (grátis, sempre) mais a
   Edge Function `verificar-cpf`, já escrita na E1 e nunca publicada.
2. **Buscar pessoa sem ambiguidade** — "existem 100 Marias, mas um CPF só".

A busca por CPF nasce com três amarras, na mesma família da `definir_cpf` da 0021:
**só encontra membros do próprio espaço**, só para quem tem a permissão de gerir
pessoas, e com limite de tentativas. Sem isso, ela vira oráculo de enumeração:
quem tiver acesso testa CPFs e descobre quem tem conta.

### D9 — O motor de permissão fica no banco, lido por função estável

Escolhido entre três alternativas apresentadas ao dono:

1. **Permissão no banco, lida por função `STABLE`** — escolhida.
2. Permissão no JWT via Custom Access Token Hook — mais rápida, **mas a revogação
   só vale no refresh do token** (até uma hora). Atraso na revogação é a falha que
   não se explica a um cliente.
3. Híbrido — melhor no papel, pior de provar: duas fontes de verdade sobre
   permissão podem discordar em silêncio.

Com volume de empresa pequena o gargalo não é ler permissão, é acertar. E a 2 e a
3 continuam disponíveis: mover o escopo para claim depois é mudança localizada.

**Modelo:**

- `setores` (`id`, `espaco_id`, `nome`) — nome único por espaço, comparado sem
  diferenciar maiúscula de minúscula (para não conviverem "Comercial" e
  "comercial").
- `cargos` (`id`, `espaco_id`, `nome`, `escopo`, `permissoes`) — `escopo` é enum
  `tudo | setor | proprios`; `permissoes` é **array do enum de permissão**, não
  tabela filha: a policy lê isso a cada consulta e array evita um `join` no
  caminho quente.
- `espaco_membros` ganha `cargo_id`, `setor_id`, `ativo`.
- `transacoes` ganha `setor_id` — é a coluna que o recorte compara.

**O recorte vale para `transacoes`, e só.** Contas, categorias e demais cadastros
continuam sendo do espaço inteiro: esconder a categoria "Marketing" de quem não é
do Marketing quebraria os seletores de lançamento sem proteger nada.

**Lançamento nunca fica sem setor.** `transacoes.setor_id` recebe, por omissão, o
setor de quem lançou; quem tem escopo `tudo` pode escolher outro. Sem essa regra,
uma linha com `setor_id` nulo ficaria invisível para todo mundo de escopo `setor`
— um sumiço silencioso, que é a falha mais difícil de perceber. **O backfill da
migration segue a mesma regra**: cada linha existente herda o setor de
`criado_por`, e o que sobrar cai no primeiro setor do espaço.

**Duas funções `STABLE`, e é só o que as policies chamam:** `pode(espaco,
permissao)` para os verbos e `escopo_de(espaco)` para a visibilidade. `dono`
curto-circuita ambas para verdadeiro. As chamadas vão embrulhadas em `(select …)`
— lição medida da 0006 (20× e 1700×), não preferência.

**O enum `papel_espaco` ganha o valor `membro`.** Com os cargos prontos removidos,
cinco dos seis valores viraram letra morta; deixar alguém como `papel = 'leitura'`
com cargo "Diretor Financeiro" seria mentira no banco. Acrescentar valor a enum é
barato — a própria 0022 diz isso no comentário.

**O espaço pessoal não é tocado.** Lá todos são `dono` com `cargo_id` nulo,
`pode()` devolve verdadeiro e nenhuma consulta do app pessoal muda de
comportamento. É a propriedade que esta fase mais precisa preservar: **o Volt que
já está no ar não pode piorar porque o modo empresa nasceu.**

### D10 — Desktop primeiro, com a exceção que protege o diferencial

O Volt pessoal é mobile-first (PWA, share target, MARÉ). O Volt Empresa é trabalho
de mesa: navegação lateral em vez de barra inferior (e some a armadilha da 6ª
aba, que era limitação do celular), tabela em vez de cartão, densidade em vez de
gesto, teclado como cidadão de primeira classe.

**A régua é: gestão no desktop, lançamento no celular.** A pesquisa de mercado
concluiu que o Volt ganha de todos os concorrentes na *entrada* do dado — voz,
foto de nota, celular sem limitação. Desktop-only jogaria fora o único lugar onde
já se está à frente.

O desktop ganha três entradas que o celular não faz bem:

- **Arrastar e soltar, e colar com Ctrl+V** — colar é o gesto que ninguém oferece
  e todo mundo usa.
- **PDF pelo caminho barato:** o navegador renderiza a primeira página num canvas
  e envia como imagem. A `ler-nota` fica **intocada** — hoje ela aceita só
  `image/jpeg`, `image/png` e `image/webp`, até ~1,1 MB. A biblioteca de PDF entra
  apenas no pacote da empresa.
- **Lote** — soltar dez notas e ver uma fila processando. É o financeiro fechando
  o mês numa sentada.

### D11 — Tema claro é o padrão; escuro continua disponível

Para texto e número densos em ambiente iluminado, a legibilidade favorece o polo
positivo (escuro sobre claro), e software financeiro B2B é exatamente isso. Some
a expectativa do mercado (Conta Azul, Omie e Nibo são claros) e o fato de que
relatório impresso nasce claro. Os tokens dos dois temas já existem desde a MARÉ,
então manter o escuro como opção custa quase nada.

### D12 — Direção visual: "Recepção", sem perder a identidade

Escolhida pelo dono entre três direções apresentadas em mockup clicável. Painel de
marca à esquerda, formulário à direita — apresentada **com a ressalva de que é a
gramática que todo software B2B fala, e o risco é parecer com todo mundo**. O dono
escolheu ciente disso.

**A metáfora da MARÉ não sobrevive inteira no desktop**, e forçá-la numa tabela de
40 linhas viraria enfeite sem sentido — que é justamente como um design vira
genérico. Carregam a identidade, e são obrigatórios:

- o **raio** como âncora;
- o **violeta** (`#6d5efc` / `#a79cff`) como único acento, sem paleta nova;
- o **painel índigo profundo**, o gesto forte de um app claro e herdeiro direto da
  MARÉ;
- o **vidro** nos elementos flutuantes;
- o **Leme** reinterpretado — um quarto-de-disco no canto é lembrança visual
  barata de manter e ninguém mais tem.

O cadastro da empresa é **dois passos, não um paredão de seis campos**: a empresa,
depois você. O CNPJ preenche a razão social sozinho pela `consultar-cnpj` (escrita
na E1, nunca publicada), e a razão social vem travada — é dado da Receita, não
campo de digitação; o editável é o apelido que aparece no app.

### D13 — Vistoria de design ao fim da fase (portão, não sugestão)

Exigência explícita do dono. Ao fechar os blocos A–D, **lembrá-lo da vistoria sem
que ele peça**, com telas do Volt pessoal lado a lado com as do Volt Empresa. A
pergunta é **"virou genérico?"**, não "está bonito?". Ele decide design sentindo a
interação, não lendo descrição — então a vistoria é comparação visual clicável.

---

## Como isso é provado

**Toda permissão é provada nos dois sentidos.** Não basta o teste que mostra o
Financeiro vendo a DRE; é preciso o que mostra o Analista recebendo **zero linhas**
ao tentar. Permissão testada só pelo lado que funciona é a que passa verde com o
vazamento vivo — e o projeto já tem um caso assim no currículo: o teste de
navegação que pulava exatamente a largura que quebrava.

**A rede já existe.** A T0 da E1 refez o helper para aplicar as migrations reais e
rodar sob `set role authenticated`; antes disso os testes rodavam como
superusuário, que **ignora RLS** — nenhum teste provava policy nenhuma. É essa
rede que torna a matriz de verbos × escopos viável no PGlite, sem Docker e sem
tocar produção.

**Três provas inegociáveis:**

1. **A Edge Function recusa quem não é dono daquele espaço** (ver D5).
2. **Cada policy morre por mutação.** Inverter o escopo no SQL tem de deixar um
   teste vermelho; se não deixar, o teste mede forma, não comportamento.
3. **`handle_new_user()` sobrevive.** É a função que quase derrubou todo o cadastro
   na 0024 e volta a mudar aqui. Teste no PGlite antes de produção; migration com
   backup, ensaio a seco impresso e `BEGIN/COMMIT`.

---

## Riscos e limitações conhecidos

- **A superfície de teste é o custo real da fase.** Cada chave da matriz é uma
  policy, e cada combinação precisa de prova por comportamento. O dono viu a conta
  e escolheu A+B+C+D numa fase só. **Consequência para o passo seguinte:** é
  provável que isto não caiba num plano só — o `writing-plans` deve avaliar
  quebrar em planos encadeados (A+B, depois C, depois D), com portão verde entre
  eles. A fase continua sendo uma; o plano é que pode ser mais de um.
- **Uma pessoa não pode estar em duas empresas** (D1).
- **Dado de empresa segue em conta pessoal, plano gratuito** (D1, nota 10).
- **O acordo comercial continua em aberto** — o Volt é do dono, feito antes e fora
  do trabalho. Construir modo empresa com dado do cliente dentro turva a
  propriedade, e isso é decisão dele, não de engenharia.
- **O token de Management API segue revogado.** Sem token novo, nenhuma Edge
  Function sobe — nem as três da E1, nem a de criar funcionário. **Esta fase não
  chega em produção sem essa ação do dono.**
- **A direção visual escolhida é a mais convencional das três**, por escolha
  informada — e é exatamente por isso que a vistoria da D13 existe.
