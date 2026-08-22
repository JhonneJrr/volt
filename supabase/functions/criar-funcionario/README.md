# Edge Function `criar-funcionario`

O admin master (dono de um espaço de empresa) cria a conta de um funcionário.
**Nenhum e-mail é enviado** (`email_confirm: true` no `auth.admin.createUser`):
a senha provisória volta na resposta e o admin a entrega **fora da banda**
(WhatsApp, papel, pessoalmente). É isto que tira o SMTP do projeto — que
entrega só **2 e-mails/hora** — do caminho do piloto.

> ⚠️ **Esta função ignora RLS; a autorização é o passo 2 do `index.ts`.**
> Ela roda com `service_role`, a credencial que ignora Row Level Security por
> construção — toda política por espaço e todo isolamento entre empresas que
> as migrations construíram não valem nada dentro dela. A autorização de
> "só quem manda nas pessoas de um espaço de EMPRESA pode chamar isto" é feita
> à mão, lendo `espaco_membros` (com `espacos.pessoal` junto) com o **cliente do usuário**
> (JWT dele, RLS valendo — nunca `service_role`). Se essa checagem estiver
> ausente, errada, ou puder ser contornada, qualquer usuário logado cria conta
> de funcionário em empresa alheia (ou na própria conta pessoal — ver abaixo)
> e recebe a senha dela de volta na resposta.
>
> **Não basta checar "é dono DESTE espaço".** Achado de uma revisão
> adversarial (rodada de correção 1): todo usuário do Volt pessoal é `dono`
> do PRÓPRIO espaço pessoal (`handle_new_user()` v5 em `0026_tipo_conta.sql` +
> o backfill de `0022_tenancy.sql`, Bloco G, inserem
> `espaco_membros(uid, uid, 'dono')` para toda conta 'pessoal'). Sem checar
> `espacos.pessoal = false`, qualquer usuário comum passaria
> `espaco_id: <o próprio uid>` e seria aprovado de verdade. A query e
> `podeCriarFuncionario()` (`autorizacao.ts`) exigem as duas coisas juntas:
> `espaco.pessoal === false` **e** (`papel === 'dono'` **ou** o verbo
> `gerir_pessoas`).
>
> **Desde a Task 5 (Empresa 2B) não é mais só o dono.** Quem tem o verbo
> `gerir_pessoas` no cargo (enum `permissao_cargo`, migration `0030`) também
> cria conta — e quem responde "ela tem o verbo?" é o BANCO, pela função
> `public.espacos_onde_posso('gerir_pessoas')` (migration `0032`), chamada
> **com o cliente do usuário**. Duas armadilhas ficaram travadas em teste:
> `espacos_onde_posso` devolve TAMBÉM o espaço PESSOAL de quem é dono dele
> (o ramo `papel = 'dono'` curto-circuita lá dentro), então o verbo sozinho
> nunca autoriza; e o vínculo precisa estar `ativo` (0031/0032), senão um
> ex-sócio desligado continuaria criando contas.

---

## Contrato (request / response)

### Request — `POST /functions/v1/criar-funcionario`

Header obrigatório: `Authorization: Bearer <JWT do admin>`.

```jsonc
{
  "espaco_id": "uuid-do-espaco-da-empresa",
  "nome": "Fulano de Tal",
  "email": "fulano@empresa.com",
  "cpf": "529.982.247-25",        // com ou sem máscara
  "data_nascimento": "1990-05-17", // YYYY-MM-DD
  "setor_id": null,               // OPCIONAL (spec D7): uuid de `setores`, ou ausente/nulo
  "cargo_id": null                // OPCIONAL (spec D7): uuid de `cargos`, ou ausente/nulo
}
```

### Respostas

| Status | Corpo | Quando |
|---|---|---|
| `200` | `{ usuario_id, senha_provisoria }` | Conta criada e vinculada ao espaço com `papel: 'membro'`. |
| `400` | `{ erro }` | Corpo inválido (campo faltando), e-mail malformado, dígito verificador do CPF errado, ou `setor_id`/`cargo_id` que não é um uuid. |
| `400` | `{ erro: "Você só pode cadastrar pessoas no seu próprio setor." }` | Quem chamou NÃO é dono e o `setor_id` do corpo não é nulo nem igual ao `setor_id` do PRÓPRIO vínculo dele. |
| `400` | `{ erro: "Você não pode dar um cargo com mais permissões que o seu." }` | Quem chamou NÃO é dono e o `cargo_id` do corpo aponta para um cargo cujas `permissoes` não são subconjunto das do cargo do chamador, ou cujo `escopo` é maior (`proprios < setor < tudo`) — inclusive quando o chamador não tem cargo nenhum no vínculo. Outorgar é sempre DENTRO DO QUE O CHAMADOR JÁ TEM (achado Crítico da Task 5, versão ratificada pelo dono em 2026-08-22) — ver `podeOutorgarCargoOuSetor` em `autorizacao.ts`. |
| `400` | `{ erro: "Esse setor ou cargo não é desta empresa." }` | `23503` no vínculo: as FKs compostas da `0031` recusam setor/cargo de OUTRO espaço. O banco é a barreira; a function só traduz o código. |
| `401` | `{ erro }` | Sem `Authorization`, ou sessão inválida/expirada. |
| `403` | `{ erro }` | Quem chamou não é `dono` nem tem `gerir_pessoas` num espaço de **empresa**, ou o vínculo está inativo — inclui ser dono do próprio espaço pessoal. |
| `405` | `{ erro }` | Método diferente de `POST`/`OPTIONS`. |
| `409` | `{ erro: "Já existe uma conta com este e-mail." }` | E-mail já existe (e-mail é único no projeto). |
| `409` | `{ erro: "Este CPF já está cadastrado no Volt. ..." }` | Colisão em `perfis.cpf` (índice único parcial `uq_perfis_cpf`, 0021) — mensagem específica, ver "Dívidas conhecidas" abaixo. |
| `429` | `{ erro: "Muitas contas criadas para este espaço na última hora. ..." }` | Teto de **20 contas por espaço, por hora** estourado (migration `0029`) — ver "Teto de contas" abaixo. |
| `500` | `{ erro }` | Falha ao gravar perfil/vínculo por outro motivo, ou exceção inesperada — o usuário criado foi **apagado** (compensação). |

A senha provisória é o **único** meio de entrega — não existe reenvio por
e-mail. Se o admin perder a senha antes de repassá-la, a única saída hoje é
apagar a conta e criar de novo (não há endpoint de "gerar nova senha" nesta
v1).

---

## Como o código está dividido

- **`index.ts`** — o handler HTTP (`Deno.serve`). Só orquestra: lê o JWT,
  chama os dois módulos abaixo, fala com o Supabase.
- **`autorizacao.ts`** — `ehDonoDoEspaco(vinculo)`, função pura. Decide se o
  vínculo lido em `espaco_membros` autoriza a chamada.
- **`validacao.ts`** — `validarCorpo(corpo)`, função pura. Valida os cinco
  campos e o DV do CPF (via `_shared/documento.ts`) antes de qualquer chamada
  ao Supabase.
- **`senha.ts`** — `gerarSenhaProvisoria()`, função pura. Gera a senha
  ditável por telefone que satisfaz a política do servidor.

Os três módulos puros não importam nada de Deno-específico e são testados
pela suíte normal do projeto, fora do Deno runtime:
`app/tests/criar-funcionario.spec.ts` (autorização e validação) e
`app/tests/senha-provisoria.spec.ts` (gerador de senha). O mesmo arquivo
também tem oito **tripwires de texto** (leem `index.ts` como string, não o
executam — mesmo padrão de `app/tests/sem-convite.spec.ts`): a consulta a
`espaco_membros` está pendurada em `sbUsuario`, não `sbAdmin`; o embed
`espacos!inner(pessoal)` está presente nessa consulta; `SUPABASE_SERVICE_ROLE_KEY`
só é lido depois do retorno 403; o teto de contas é checado antes de
`auth.admin.createUser`; o 429 do teto só sai com o código `54000` (não
qualquer erro da RPC); `status === 422` do GoTrue nunca aparece sozinho
(só em conjunto com o regex); `novoId` é zerado depois de uma compensação
bem-sucedida; e o `catch` externo captura o erro e loga `name`/`code`. A
orquestração real (`index.ts`: `Deno.serve`, chamadas reais ao Supabase, a
compensação que apaga o usuário, o retorno de `deleteUser` sendo conferido, o
próprio teto de contas rodando de ponta a ponta) **não tem teste
automatizado** — exige o runtime Deno e uma instância Supabase de verdade.
Ver `task-6-report.md` da spec (seção "Rodada de correção 1") e
`task-6b-report.md` (task 6b) para a lista explícita do que ficou sem
cobertura.

---

## Env vars

| Variável | Origem | Descrição |
|---|---|---|
| `SUPABASE_URL` | injetada pelo runtime | URL do projeto. |
| `SUPABASE_ANON_KEY` | injetada pelo runtime | Usada no cliente do USUÁRIO (autorização, com RLS). |
| `SUPABASE_SERVICE_ROLE_KEY` | injetada pelo runtime | Usada só depois da autorização passar (criar usuário, gravar perfil/vínculo). |

Todas as três são injetadas automaticamente pelo runtime das Edge Functions
— não precisa configurar nada manualmente.

---

## Deploy (passo a passo)

Pré-requisito: [Supabase CLI](https://supabase.com/docs/guides/cli) instalada
e logada, projeto linkado.

```bash
# login (abre o navegador) — ou exporte o token de acesso da Management API
supabase login
# ou, sem navegador:
export SUPABASE_ACCESS_TOKEN=$SUPABASE_ACCESS_TOKEN   # placeholder — nunca cole o token aqui

supabase link --project-ref ngqebrprfnxbkrcbptns

supabase functions deploy criar-funcionario
```

> Confira que a migration `0026` (que criou o valor `'membro'` do enum
> `papel_espaco` e as colunas `tipo_conta`/`senha_provisoria` de `perfis`) já
> foi aplicada em produção **antes** de publicar esta function. Sem ela, o
> `insert` em `espaco_membros` com `papel: 'membro'` falha com `22P02`
> (valor de enum inválido).

### Testar (troque os placeholders)

```bash
curl -i -X POST \
  "https://ngqebrprfnxbkrcbptns.supabase.co/functions/v1/criar-funcionario" \
  -H "Authorization: Bearer <JWT_DE_QUEM_NAO_E_DONO_E_NAO_TEM_gerir_pessoas>" \
  -H "apikey: <ANON_KEY>" \
  -H "Content-Type: application/json" \
  -d '{"espaco_id":"<UUID_DO_ESPACO>","nome":"Fulano de Tal","email":"fulano@empresa.com","cpf":"529.982.247-25","data_nascimento":"1990-05-17","setor_id":null,"cargo_id":null}'
```

Chamar com o JWT de alguém que **não é dono e não tem `gerir_pessoas`** no
espaço deve responder `403` — é o smoke mais barato de que a autorização está
de pé, e é o **ÚNICO caso que este roteiro de produção testa**: `403` não cria
nada, nem usuário nem vínculo. Inclui o caso do achado da rodada de correção 1
— o dono do PRÓPRIO espaço pessoal passando o próprio uid como `espaco_id`
também precisa dar `403`, nunca `200`.

> ⚠️ **Não rode o caso positivo (`200`) contra este `curl`.** Um `200` aqui é
> `auth.admin.createUser` executado DE VERDADE: conta real em produção,
> `handle_new_user()` disparado, linhas novas em `perfis`/`categorias`/`contas`.
> "Nenhum teste cria usuário real em produção" é regra dura deste projeto (ver
> `CLAUDE.md`) — **sem exceção condicional**, nem "com conta de teste que você
> apaga depois". Achado da revisão desta onda (Importante 3): a versão anterior
> deste parágrafo *instruía* explicitamente testar o par positivo (JWT de quem
> tem `gerir_pessoas`) contra `ngqebrprfnxbkrcbptns.supabase.co` — transformando
> em roteiro oficial exatamente o defeito que este item existia para consertar.

O caminho positivo — dono OU `gerir_pessoas` recebendo `200`, e a regra de
outorga (dono outorga qualquer `setor_id`/`cargo_id`; não-dono só DENTRO DO QUE
ELE JÁ TEM, achado Crítico da revisão da Task 5, versão RATIFICADA pelo dono em
2026-08-22) — já está **coberto pela suíte unit**
(`app/tests/criar-funcionario.spec.ts`, funções `podeCriarFuncionario` e
`podeOutorgarCargoOuSetor`), que roda sem rede e sem criar usuário nenhum. Não
há necessidade de reproduzi-lo contra produção; se algum dia for preciso
validar o caminho positivo de ponta a ponta, faça isso contra um projeto
Supabase que **não seja** `ngqebrprfnxbkrcbptns` (staging/local), nunca contra
produção.

Resumo das mensagens do eixo de outorga (ver `podeOutorgarCargoOuSetor` em
`autorizacao.ts` para a implementação, e a suíte unit para a prova): mandar um
`setor_id` diferente do PRÓPRIO vínculo do chamador dá `400` com `"Você só
pode cadastrar pessoas no seu próprio setor."`; mandar um `cargo_id` cujas
`permissoes` não sejam subconjunto das do cargo do chamador, ou cujo `escopo`
seja maior (`proprios < setor < tudo`), dá `400` com `"Você não pode dar um
cargo com mais permissões que o seu."`

---

## Teto de contas (migration `0029`)

No máximo **20 contas de funcionário por espaço, por hora**. Checado e
incrementado pela RPC `security definer` `public.registrar_provisionamento_funcionario`
(tabela selada `public.funcionarios_provisionados`, mesmo desenho de
`tentativas_cpf` — `0021_perfis_identidade.sql`, Bloco I). A function chama
essa RPC com `sbAdmin` **antes** de `auth.admin.createUser` — se o teto já
estourou, a function nem tenta criar o usuário. A mensagem de erro diz que o
limite estourou e para tentar de novo mais tarde; **não expõe quantas contas
já foram criadas**.

Existe um segundo teto, separado deste: **3 espaços de empresa por usuário,
por dia**, dentro da própria RPC `criar_espaco_empresa` (também `0029`,
`supabase/migrations/0029_cnpj_obrigatorio_e_teto.sql`) — fora do escopo
desta function, mas do mesmo pacote de mudanças (fecha a amplificação de
"criar muitos espaços para contornar o teto por espaço").

**Diferença deliberada de comportamento entre os dois tetos.** O de espaços
roda dentro da transação de `criar_espaco_empresa` — se qualquer coisa depois
do incremento lançar (nome vazio, CNPJ inválido, colisão), a transação
inteira reverte e o incremento junto, então **só conta tentativa
bem-sucedida** (mesmo limite documentado no bloco J da `0021` para
`tentativas_cpf`). Já o de contas é uma chamada RPC separada que **commita
antes** de esta function tentar criar o usuário, então **conta toda
tentativa autorizada**, sucesso ou falha do passo seguinte — efeito colateral
bem-vindo: isso estreita (não elimina) a dívida abaixo sobre a colisão de CPF
não ter rate limit dedicado, porque um admin sondando CPF esbarra no teto de
20/hora depois de 20 tentativas.

## Dívidas conhecidas (registradas de propósito, não corrigidas nesta rodada)

- **Sem limite de tentativas DEDICADO na colisão de CPF** (parcialmente
  estreitado pelo teto de contas acima, não eliminado). O 409 de CPF
  duplicado devolve uma mensagem honesta e específica (decisão consciente:
  depois da correção do "quem pode chamar", quem chama é um admin de empresa
  cadastrando um funcionário real cujo CPF ele legitimamente possui —
  esconder a causa tornaria o cadastro legítimo indiagnosticável). Isso
  significa que um admin **identificado** ainda pode usar esta function como
  oráculo de "este CPF já está no Volt?" — só que agora limitado a 20
  tentativas por hora pelo teto de contas (migration `0029`), que não foi
  desenhado para isto e é bem mais frouxo que os 5/hora de `definir_cpf`
  (`0021_perfis_identidade.sql`, Bloco I/J, tabela `tentativas_cpf`). Esta
  function ainda se beneficiaria de um limite dedicado, mais apertado, antes
  de o produto ter muitos clientes.
- **A situação cadastral do CNPJ (baixada/inapta/nula) não é checada aqui.**
  Isso é bloqueio do fluxo de CADASTRO DE EMPRESA (`criar_espaco_empresa` +
  a função pura `decidirPorSituacaoCnpj`, `app/src/lib/situacaoCnpj.ts`,
  migration `0029`), não da criação de FUNCIONÁRIO — o admin master que já
  tem uma empresa cadastrada continua podendo criar contas de funcionário
  independente da situação cadastral atual do CNPJ dela.
- **O 409 de e-mail duplicado depende, em parte, de texto em inglês.**
  `erroCriar.code` (`'email_exists'`/`'user_already_exists'`) e
  `erroCriar.status` (`422`) são o critério PRIMÁRIO; o regex
  `/already|registered|exists/i` sobre `erroCriar.message` é só o critério
  SECUNDÁRIO — mas ele ainda existe, porque nem toda versão do GoTrue garante
  `code`/`status` preenchidos em todo caminho de erro. Se o `code`/`status`
  mudarem de forma incompatível numa atualização do GoTrue e o texto da
  mensagem também mudar, o 409 pode degradar em silêncio para um 400
  genérico. Sinal de alerta: um admin reportando "recebi 'não foi possível
  criar a conta' para um e-mail que juro que já existe".
- **Sem endpoint de "gerar nova senha".** Ver nota na seção Contrato acima.

---

## Segurança — checklist

- [x] `service_role` só é usado **depois** da checagem de dono passar (passo
      3 em diante do `index.ts`) — travado por tripwire de texto em
      `app/tests/criar-funcionario.spec.ts`.
- [x] A checagem de dono (`espaco_membros`) usa o cliente do **usuário** (JWT
      dele, RLS valendo) — nunca `service_role`. Ver `autorizacao.ts`, também
      travado por tripwire de texto.
- [x] A checagem exige **`espaco.pessoal === false`**, não só o papel/verbo —
      sem isso, o dono do próprio espaço pessoal (que é todo usuário do Volt)
      se autorizaria. Vale também para o caminho novo do verbo, porque
      `espacos_onde_posso` devolve o espaço pessoal de quem é dono dele. Ver
      `autorizacao.ts`.
- [x] O verbo `gerir_pessoas` é decidido **pelo banco**
      (`espacos_onde_posso`, migration `0032`, chamada com o cliente do
      usuário), nunca por uma reimplementação do motor em TypeScript — duas
      fontes de verdade para uma regra de acesso divergem, e a que diverge
      calada é a do app.
- [x] O vínculo precisa estar **`ativo`** (`0031`/`0032`): desligar alguém tem
      de valer na chamada seguinte, sem esperar refresh de token.
- [x] Compensação: se o vínculo (`perfis`/`espaco_membros`) falhar depois do
      usuário criado — por `error` de retorno OU por exceção lançada — o
      usuário é apagado (`auth.admin.deleteUser`), dentro de um `try/catch`
      que cobre todo o trecho entre a criação e a resposta. Sem isso, o
      e-mail fica queimado para sempre (e-mail é único no projeto) e o admin
      veria "já existe" para alguém que nunca entrou.
- [x] O **retorno da compensação é conferido**: se o próprio `deleteUser`
      falhar (ou lançar), isso vai para o log (`usuario_id` + código do erro).
      Sem esse log, um órfão é indetectável.
- [x] A senha **nunca** vai para log — nem em erro, nem em depuração. Nenhuma
      branch do `index.ts` loga `senha`, o corpo da requisição, nem a exceção
      crua (que pode carregar CPF/e-mail na mensagem).
- [x] A falha da PRÓPRIA consulta de autorização é logada (só o código do
      PostgREST, sem PII) — sem isso, um GRANT quebrado vira "403 para todo
      mundo" sem diagnóstico nenhum.
- [x] CORS: responde `OPTIONS` e libera `authorization`, `apikey`,
      `content-type` (`_shared/cors.ts`).
- [x] DV do CPF e formato de e-mail rodam **antes** de qualquer chamada ao
      Supabase (`validacao.ts`) — barato e recusa lixo cedo.
- [x] **Teto de 20 contas por espaço, por hora** (migration `0029`), checado
      **antes** de `auth.admin.createUser` — ver "Teto de contas" acima.
      Travado por tripwire de ordem em `app/tests/criar-funcionario.spec.ts`.
- [x] **O 429 do teto só sai quando o erro da RPC tem código `54000`** —
      qualquer outro erro (função inexistente depois de um rollback sem a
      Edge Function revertida junto, rede, RLS) cai no 500 genérico, nunca
      no 429 (que mentiria "muitas contas criadas"). Mesma classe do achado
      do 422. Travado por tripwire de ordem em
      `app/tests/criar-funcionario.spec.ts`.
- [x] `status === 422` do GoTrue **não basta sozinho** para "e-mail já
      existe" — só conta em conjunto com o regex de mensagem (achado da
      re-revisão da T6). O GoTrue também usa 422 para senha fraca e e-mail
      malformado; sem essa correção esses dois casos mostravam "já existe
      uma conta" — ativamente errado. Travado por tripwire de texto.
- [x] `novoId` é **zerado** depois de uma compensação bem-sucedida — sem
      isso, um throw posterior faria o `catch` externo tentar apagar de novo
      um usuário que já não existe, e registrar "ficou ÓRFÃO" para ninguém.
      Travado por tripwire de texto.
- [x] O `catch` externo captura o erro (`catch (err)`, não `catch { }`) e
      registra `name`/`code` — nunca `message` (pode carregar CPF/e-mail).
      Antes, um 500 aqui era completamente mudo no log. Travado por tripwire
      de texto.
- [x] O embed `espacos!inner(pessoal)` no `select` de `espaco_membros` está
      **coberto por tripwire dedicado** — sem ele, todos os testes de
      `podeCriarFuncionario` continuam verdes (a função pura só decide a
      partir do que a consulta devolve) e a function vira 403 para todo mundo.
- [x] **OUTORGAR cargo/setor é DENTRO DO QUE O CHAMADOR JÁ TEM, separado de
      CADASTRAR** (achado Crítico da revisão da Task 5, versão RATIFICADA
      pelo dono em 2026-08-22). O DONO outorga qualquer cargo/setor do
      espaço. Um portador de `gerir_pessoas` que não é dono cadastra
      normalmente, mas recebe `400` se outorgar um `setor_id` diferente do
      PRÓPRIO vínculo dele, ou um `cargo_id` cujas `permissoes` não sejam
      subconjunto das do cargo dele, ou cujo `escopo` seja maior
      (`proprios < setor < tudo`) — sem esta guarda, o insert (sob
      `service_role`, RLS desligada) gravaria qualquer cargo do espaço na
      conta que ele mesmo está criando, cuja senha ele mesmo recebe na
      resposta. Ver `podeOutorgarCargoOuSetor` em `autorizacao.ts`, provado
      nos dois sentidos em `app/tests/criar-funcionario.spec.ts`.
- [x] **O recorte por espaço do verbo `gerir_pessoas` está preso por teste na
      LIGAÇÃO, não só na função pura.** `vereditoDoVerbo(espacosComVerbo,
      espacoId)` tem par positivo/negativo por espaço, e um tripwire dedicado
      confere que `index.ts` chama exatamente essa função — sem isso, uma
      gerente com o verbo na empresa A poderia criar funcionário na empresa B.
