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
> "só o dono do espaço pode chamar isto" é feita à mão, lendo `espaco_membros`
> com o **cliente do usuário** (JWT dele, RLS valendo — nunca `service_role`).
> Se essa checagem estiver ausente, errada, ou puder ser contornada, qualquer
> usuário logado cria conta de funcionário em empresa alheia e recebe a senha
> dela de volta na resposta.

---

## Contrato (request / response)

### Request — `POST /functions/v1/criar-funcionario`

Header obrigatório: `Authorization: Bearer <JWT do admin>`.

```jsonc
{
  "espaco_id": "uuid-do-espaco-da-empresa",
  "nome": "Fulano de Tal",
  "email": "fulano@empresa.com",
  "cpf": "529.982.247-25",       // com ou sem máscara
  "data_nascimento": "1990-05-17" // YYYY-MM-DD
}
```

### Respostas

| Status | Corpo | Quando |
|---|---|---|
| `200` | `{ usuario_id, senha_provisoria }` | Conta criada e vinculada ao espaço com `papel: 'membro'`. |
| `400` | `{ erro }` | Corpo inválido (campo faltando) ou dígito verificador do CPF errado. |
| `401` | `{ erro }` | Sem `Authorization`, ou sessão inválida/expirada. |
| `403` | `{ erro }` | Quem chamou não é `dono` daquele `espaco_id`. |
| `405` | `{ erro }` | Método diferente de `POST`/`OPTIONS`. |
| `409` | `{ erro }` | Já existe uma conta com este e-mail (e-mail é único no projeto). |
| `500` | `{ erro }` | Falha ao gravar perfil/vínculo — o usuário criado foi **apagado** (compensação). |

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
`app/tests/senha-provisoria.spec.ts` (gerador de senha). A orquestração em si
(`index.ts`: `Deno.serve`, chamadas reais ao Supabase, a compensação que
apaga o usuário) **não tem teste automatizado** — exige o runtime Deno e uma
instância Supabase de verdade. Ver `task-6-report.md` da spec para o detalhe
do que ficou sem cobertura.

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
  -H "Authorization: Bearer <JWT_DO_ADMIN>" \
  -H "apikey: <ANON_KEY>" \
  -H "Content-Type: application/json" \
  -d '{"espaco_id":"<UUID_DO_ESPACO>","nome":"Fulano de Tal","email":"fulano@empresa.com","cpf":"529.982.247-25","data_nascimento":"1990-05-17"}'
```

Chamar com o JWT de alguém que **não** é dono do espaço deve responder `403`
— é o smoke mais barato de que a autorização está de pé.

---

## Segurança — checklist

- [x] `service_role` só é usado **depois** da checagem de dono passar (passo
      3 em diante do `index.ts`).
- [x] A checagem de dono (`espaco_membros`) usa o cliente do **usuário** (JWT
      dele, RLS valendo) — nunca `service_role`. Ver `autorizacao.ts`.
- [x] Compensação: se o vínculo (`perfis`/`espaco_membros`) falhar depois do
      usuário criado, o usuário é apagado (`auth.admin.deleteUser`). Sem
      isso, o e-mail fica queimado para sempre (e-mail é único no projeto) e
      o admin veria "já existe" para alguém que nunca entrou.
- [x] A senha **nunca** vai para log — nem em erro, nem em depuração. Nenhuma
      branch do `index.ts` loga `senha` nem o corpo da requisição.
- [x] CORS: responde `OPTIONS` e libera `authorization`, `apikey`,
      `content-type` (`_shared/cors.ts`).
- [x] DV do CPF roda **antes** de qualquer chamada ao Supabase
      (`validacao.ts`) — barato e recusa lixo cedo.
