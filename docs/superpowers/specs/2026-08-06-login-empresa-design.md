---
tipo: spec
fase: "Empresa 1 — login novo, cadastro PF/PJ e tenancy"
status: desenho consolidado (8 rodadas de arquitetura, 2026-08-06) — pronto para writing-plans
data: 2026-08-06
projeto: volt
tags: [volt, spec, empresa, login, tenancy, cpf, cnpj]
---

# Empresa 1 — Login novo, cadastro PF/PJ e tenancy

Primeira fase de desenvolvimento do modo empresa, escolhida pelo dono em
2026-08-06. Consolida oito rodadas de desenho de arquitetura (subagentes Opus,
registradas em `Obsidian-MeusGastos/Sessoes/2026-08-06-login-empresa-arquitetura.md`).
Fundamentação de pesquisa: notas 06, 09 e 10 de `Obsidian-MeusGastos/Volt-Empresa/`.

**Nenhuma linha desta spec está implementada.** Próximo passo:
`superpowers:writing-plans` → plano em `docs/superpowers/plans/`, com auditoria
adversarial antes de executar (prática validada na fase nota-fiscal).

---

## Decisões fechadas (com a rodada que as decidiu)

1. **Login é sempre e-mail + senha.** Para todo mundo — PF, dono de empresa,
   funcionário. CPF/CNPJ **nunca são credencial**: o GoTrue só autentica por
   e-mail/telefone/OAuth (limite de schema). A alternativa via Edge Function
   proxy com `service_role` foi desenhada (R5) e **descartada pelo dono** (R7).
   A tela e o hook atuais (`LoginPage.tsx`, `useAuth.ts`) já são exatamente
   isso — a autenticação não muda. (R5→R7)
2. **Documento nunca entra no `signUp`.** CPF/CNPJ são coletados num
   **onboarding pós-signup, autenticado**. Motivo: colisão de índice único
   dentro do `signUp` é oráculo de enumeração para quem nem confirmou o
   e-mail. Erros de colisão no onboarding são sempre **genéricos**. (R2)
3. **CNPJ é atributo do espaço (a empresa); CPF é de cada pessoa.** Não é
   "CPF ou CNPJ" — na criação de empresa os dois convivem: CPF do responsável
   **sempre**, CNPJ **opcional** (MEI sem CNPJ, empresa em abertura). Essa
   mudança dissolveu o problema do "segundo cadastro": quem chega depois não
   recadastra a empresa, **entra por convite**. (R2+R4)
4. **Tenancy agora, hierarquia depois.** Constrói-se `espacos` +
   `espaco_membros` + `convites` nesta fase, com **um comportamento só de
   papel** (todo membro tem acesso igual). Os 6 papéis diferenciados
   (dono/financeiro/aprovador/lancador/leitura/contador) ficam para quando a
   call responder as perguntas da nota 09 — mas o **enum nasce completo** e a
   **coluna `papel` nasce agora** (aditivo depois é barato; coluna nova em
   tabela cheia não é). (R4)
5. **Espaço pessoal reaproveita o id; espaço de empresa nasce com id novo.**
   Backfill do pessoal: `espacos.id = usuario_id` (zero linha movida —
   veredito da nota 09, padrão Basejump). Empresa: **RPC autenticado**
   `criar_espaco_empresa(nome, cnpj)` na primeira tela pós-cadastro, nunca no
   trigger de signup (que não pode crescer nem falhar). (R4)
6. **Re-chave `usuario_id → espaco_id` em SÓ 6 tabelas**: `contas`,
   `categorias`, `transacoes`, `orcamentos`, `metas`, `aportes`. Ficam
   pessoais (intocadas): `perfis`, `conversas`, `mensagens`, `fatos_usuario`,
   `consultor_insights`, `ativos`, `metas_reabertas_0017`. IA de empresa e
   investimentos de empresa são outras fases. (R4)
7. **Verificação de documento em três camadas** (R7+R8):
   - **Dígito verificador** (client para UX + revalidado no server): CPF
     módulo 11; CNPJ **alfanumérico** (IN RFB 2.229/2024, em vigor desde
     31/07/2026) — ASCII−48 antes do módulo 11, um validador cobre legado e
     novo. Blacklist de repetidos. Erro de DV **bloqueia** (é erro de
     digitação; avisar na hora poupa suporte).
   - **CNPJ na Receita** (grátis): cascata de APIs públicas já testadas na
     nota 06, via Edge Function, **nunca bloqueante**.
   - **CPF via API de terceiro** (tipo CPFHub): **decisão do dono**, risco de
     procedência da base aceito conscientemente — revisão marcada na
     **Fase 24** do ROADMAP. Coleta-se **data de nascimento** para comparar
     com o retorno. Nem CPF nem nascimento são dado sensível (art. 5º II,
     lista taxativa).
8. **"Sair do Supabase" avaliado e descartado** (R6). Dor de infra se resolve
   dentro do Supabase (Pro/org própria/self-host); login por documento não
   existe em nenhum provedor; migrar custaria as 26 policies + 75 `auth.uid()`
   que são o modelo de segurança inteiro do app.

---

## Fluxos

### Login (tela atual, sem mudança de autenticação)
E-mail + senha → MFA se ativo → app. O **espaço ativo** é escolhido depois,
num seletor dentro do app (Pessoal / Empresa X). Ninguém "loga na empresa".

### Cadastro — três caminhos na tela de criar conta
Todos começam igual: e-mail + senha → confirmação de e-mail → onboarding.

| Caminho | Onboarding |
|---|---|
| **Pessoal** | Nome · CPF **opcional** · nascimento opcional. Tudo pulável ("Pular por agora"). |
| **Criar empresa** | Nome · **CPF obrigatório** · nascimento · Nome da empresa (pode ser informal) · **CNPJ opcional** → RPC cria o espaço, membro `dono`. |
| **Entrar numa empresa** | **Código do convite obrigatório** · Nome · **CPF obrigatório** · nascimento → `aceitar_convite(token)`. |

Quem entra por convite e já tem conta: faz login normal e informa o código
numa rota `/convite/:token` (token sobrevive ao redirect via `localStorage`).

Texto fixo ao lado do CPF na criação de empresa, para matar a confusão do
"ou" na origem: *"Cada pessoa da empresa tem o próprio CPF. O CNPJ é da
empresa, informado uma vez só."*

### Convite
Gerado pelo **dono do espaço** (única pessoa que convida/remove nesta fase).
Token **uso único**, gerado com pgcrypto, **expira em 7 dias**, exibido como
código curto copiável/QR — **circula por WhatsApp** (não há e-mail de produto;
ver pré-requisitos). `aceitar_convite(token)` é `security definer` com
`set search_path = ''` (quem aceita ainda não é membro; o RLS não o deixaria
ler o convite). Código de empresa reutilizável foi **recusado**: quem vaza o
código entra; uso único é a versão segura do que o dono pediu.

### Colisão de CNPJ na criação de empresa
`unique` parcial em `espacos.cnpj` bloqueia o segundo cadastro da mesma
empresa. Mensagem: *"Essa empresa já está no Volt — peça o código de convite
a quem a cadastrou."* Sem RPC de busca por CNPJ (seria oráculo de "quem usa o
Volt"); o gatilho é só o erro da constraint, dentro do onboarding autenticado.

---

## Modelo de dados (esboço — o plano detalha)

```
tipo_pessoa: 'fisica' | 'juridica'          -- enum, em perfis
papel_espaco: 'dono' | 'financeiro' | 'aprovador'
            | 'lancador' | 'leitura' | 'contador'   -- nasce completo, R4

espacos
  id            uuid pk default gen_random_uuid()   -- pessoal: = usuario_id (backfill)
  nome          text not null
  pessoal       boolean not null default false
  cnpj          text                                -- unique parcial where cnpj is not null
  razao_social  text
  criado_em     timestamptz not null default now()

espaco_membros
  espaco_id     uuid not null references espacos on delete cascade
  usuario_id    uuid not null references auth.users on delete cascade
  papel         papel_espaco not null               -- comportamento único nesta fase
  criado_em     timestamptz not null default now()
  pk (espaco_id, usuario_id) · index (usuario_id)
  uq_espaco_um_dono: unique (espaco_id) where papel = 'dono'

convites
  id · espaco_id · papel · token text unique · convidado_por
  expira_em timestamptz default now() + interval '7 days' · aceito_em
  email text NULL                                    -- sem e-mail de produto; WhatsApp

perfis (colunas novas, todas nuláveis, sem default que altere linha existente)
  tipo_pessoa   tipo_pessoa
  cpf           text        -- 11 dígitos crus; unique parcial where cpf is not null
  data_nascimento date      -- DATE, nunca timestamptz (bug clássico de fuso)
  email_login   text        -- preenchido pelo trigger com new.email (leitura interna)

transacoes
  criado_por    uuid references auth.users ON DELETE SET NULL   -- nunca cascade
```

Regras que o plano precisa carregar:
- `cpf`/`cnpj` gravados **crus e normalizados** (sem máscara, uppercase);
  CHECKs de forma tolerantes a NULL (`x is null or x ~ '...'`, `not valid` +
  validate); DV valida no app (`lib/documento.ts`), o CHECK é só rede.
- **Documento jamais em `raw_user_meta_data`** (editável pelo usuário e vaza
  no JWT). Só em `perfis`, sob o RLS existente.
- `unique(perfis.cpf)` global funciona agora porque **uma pessoa = um login =
  N espaços** — o caso "PF e PJ da mesma pessoa" virou dois espaços do mesmo
  login, não duas contas.
- Idade mínima **não vai em CHECK** (`current_date` não é IMMUTABLE); vai na
  aplicação. Limite estático `>= '1900-01-01'` pode.
- **Funções de policy** (`espacos_meus()` etc.): `stable`, `security definer`,
  `set search_path = ''`, e usadas **sem correlação** com colunas da linha
  (`espaco_id in (select ...)`) — a variante correlacionada é o caso medido
  de 178 s da nota 09.
- **RLS de toda tabela nova na MESMA migration da criação** — a `0016` deixou
  `alter default privileges ... grant DML to authenticated`: tabela nova nasce
  aberta. Policies de `espaco_membros` usam as funções, nunca `exists` na
  própria tabela (recursão garantida).
- Seed do cadastro PJ: **categorias de empresa, mínimas e marcadas
  provisórias** (a nota 04 vai redesenhar; o que semear vira dado de produção
  de cliente). Acentos por escape Unicode (`U&'...'`), lição da 0018.

### A re-chave (o único passo não-aditivo)
Nas 6 tabelas: rename `usuario_id → espaco_id` (Postgres preserva índices/FKs
por número de atributo — **provar no PGlite antes**), `drop default` (o
`auth.uid()` mantido gravaria o uid do funcionário como espaço — bomba
silenciosa nº 1 da nota 09), FKs compostas recriadas como `(espaco_id, fk)`,
`unique(usuario_id,id) → (espaco_id,id)`, e os **5 índices únicos
re-escopados** — atenção aos dois venenosos: `uq_conversas_usuario_ativa` e
`uq_consultor_insights_usuario_dia` ficam **fora** da re-chave (tabelas de IA
não migram), `uq_transacoes_dedupe_key` vira `(espaco_id, criado_por,
dedupe_key)`. Índice novo `(espaco_id, criado_por)` em `transacoes`.
Frontend: `CamposGerados` perde `usuario_id`; **todo insert passa a mandar
`espaco_id` explícito**; os 14 services ganham filtro pelo espaço ativo (RLS
deixa de ser o `where` e vira só o teto — sem o filtro não há vazamento, há
**mistura**); `useRealtimeSync` assina com `filter: espaco_id=eq.<ativo>` e
re-assina na troca (mitiga custo por assinante e o vazamento de DELETE).

---

## Verificação de documento — detalhe operacional

**CNPJ** (onboarding, ao sair do campo com DV válido): Edge Function proxy
(sem segredo, sem `service_role`) → cascata BrasilAPI → OpenCNPJ → CNPJá Open
→ CNPJ.ws → ReceitaWS, cache TTL 30–90 dias. Preenche `razao_social` e mostra
badge de situação (`BAIXADA`/`INAPTA` **avisa, não bloqueia**). Nunca usar
`nome_fantasia` como nome de exibição (Carrefour vem vazio; BB vem "DIRECAO
GERAL"). API fora do ar → segue sem erro na cara do usuário.

**CPF** (onboarding, após DV válido): Edge Function com a chave da API de
terceiro como secret → envia o CPF, **compara** nome/data de nascimento
retornados com o que o usuário digitou. Divergência → **aviso não bloqueante**
("confira seu CPF — os dados não batem"). O retorno da API **não é
armazenado** — só o resultado (`cpf_verificado_em`, status); guardar a base de
terceiro seria herdar o passivo dela. Free tier (50/mês) cobre o piloto.
⚠️ Registrado: a origem da base dessa classe de API não é declarada; a
consulta oficial da Receita tem hCaptcha e não é automatizável. **Decisão
consciente do dono; reavaliar na Fase 24.** Datavalid (o caminho correto)
exige e-CNPJ, que não existe hoje.

---

## Sequência de implementação (esqueleto do plano)

0. **PGlite como `authenticated`** (`set role` + grants) provando o invariante
   atual antes de mudar qualquer coisa. RLS violado devolve **zero linhas, não
   erro** — todo teste afirma estado. É o único bloqueador real da nota 09 e
   depende de nós, não da call.
1. **Migration aditiva com valor próprio**: policies das 13 tabelas para
   `(select auth.uid())` + `to authenticated` (20×/1700× medidos) **e** o
   conserto de `conversas_update`/`mensagens_update` sem `with check` (bug
   real, permite mover linha para outro dono). Serve de ensaio do pipeline.
2. **Aditiva**: enum + `espacos` + `espaco_membros` + `convites` + funções +
   RLS na mesma migration + backfill do espaço pessoal + `handle_new_user()`
   cria espaço/membro (sem poder falhar — documento inválido grava NULL).
3. **Aditiva**: `criado_por` em `transacoes`, backfill = `usuario_id`.
4. **A não-aditiva** (re-chave acima). Dump antes; instrução por instrução com
   ensaio a seco (armadilhas 0018/0019 do CLAUDE.md); releitura do banco como
   prova.
5. **Camada de código**: `lib/documento.ts` (puro, testável, reusado depois
   pela tabela `contato` da nota 06) · tipos · services com `espaco_id` +
   filtro · provider de espaço ativo · Realtime com filtro.
6. **Telas**: cadastro com três caminhos (radiogroup, não tablist aninhada —
   a11y) · onboarding (bloqueante/não bloqueante conforme acima) ·
   `/convite/:token` · seletor de espaço · tela de membros (com policy nova de
   leitura de `perfis` entre membros do mesmo espaço, senão vira lista de
   UUIDs) · Edge Functions de verificação.
7. **Fora desta fase**: papéis diferenciados (fila: respostas da call).

---

## O retrocesso temporário, sem meias palavras

Até os papéis existirem, **quem aceitar o convite vê, edita e apaga o caixa
inteiro da empresa** — inclusive CNPJ, saldos e histórico. Serve para sócio e
financeiro; **não serve para o motoboy** (a frase competitiva da nota 09 fica
suspensa). Mitigações baratas que **entram já**, sem decidir papel nenhum:
- Só o **dono** convida, remove membro, altera dados do espaço e apaga
  contas/categorias (policies simples).
- DELETE de transação: só dono ou `criado_por = auth.uid()`.
- Quem sai (ou é removido) **deixa os lançamentos** — a linha é do espaço.

---

## Fora de escopo desta fase

Papéis granulares e aprovação · enriquecimento além do descrito · login por
documento (arquivado, R5) · "Entrar com gov.br" (futuro possível, exige
homologação ITI) · KYC/biometria (dado sensível — quebraria o regime
simplificado ANPD que a nota 10 preservou) · e-mail transacional de convite ·
Fase 23 (recuperação de senha — volta a ser trivial sem login por CPF) ·
migração/backfill de PF existentes (ficam `tipo_pessoa = NULL`, tratados como
PF; **teste de aceite: a pessoa física não percebe nada**).

## Pré-requisitos operacionais (bloqueiam o piloto, não o código)

1. **SMTP próprio (Resend/Brevo, grátis)** — o embutido só entrega para
   membros da organização Supabase: hoje **nenhum funcionário da empresa
   confirma cadastro**, independente da cota de 2/h.
2. **Revogar `sbp_67de…426f`** — só o dono pode.
3. **Confirmar a região do projeto** (`sa-east-1`?) antes de decidir onde o
   dado da empresa mora (nota 10: free/conta pessoal é imprudência para dado
   de terceiro; região não se troca depois).

## Perguntas em aberto

- Onboarding do caminho Pessoal: pulável (recomendado) — confirmar.
- As 16 perguntas da call (`Perguntas-da-call.md`) seguem sem resposta; os
  papéis da etapa 7 dependem delas.
- e-CNPJ: se um dia existir, Datavalid substitui a API de terceiro (3.000
  consultas grátis de teste).
- Se em 12 meses a verificação de CPF não estiver ativa, `data_nascimento`
  sai (coleta com finalidade e prazo é minimização; coletar e esquecer não é).
