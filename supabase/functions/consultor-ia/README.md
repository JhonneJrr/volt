# Edge Function `consultor-ia`

Ponte **segura** entre o app "Meus Gastos" e a API do **GitHub Models** (compatível com
OpenAI), com **tool-calling** sobre os dados reais do usuário. É o backend da 5ª aba
(Consultor IA). A UI de chat consome esta function — não fala com o GitHub Models direto.

> A chave da IA nunca vai para o bundle do app (PWA = código visível). Ela vive como
> **secret** desta function. E toda consulta ao banco usa o **JWT do próprio usuário**, então
> o **RLS** garante que a IA só enxerga os dados de quem perguntou. Nunca usamos `service_role`.

---

## Contrato (request / response)

### Request — `POST /functions/v1/consultor-ia`

Header obrigatório: `Authorization: Bearer <JWT do usuário>` (o `supabase-js` anexa isso
sozinho em `functions.invoke`). Body JSON:

```jsonc
{
  "messages": [
    { "role": "user", "content": "quanto gastei com mercado esse mês?" },
    { "role": "assistant", "content": "..." },
    { "role": "user", "content": "e o saldo?" }
  ],
  "espaco_id": "uuid-do-espaco-ativo",   // OBRIGATÓRIO
  "conversa_id": "uuid-da-conversa"      // opcional (habilita a busca no histórico antigo)
}
```

- Só `role` `user` e `assistant` são aceitos (histórico da conversa). O **system prompt é
  fixo dentro da function** — não mande `system` do app.
- **`espaco_id` é obrigatório** (migration 0024). Ausente ou fora do formato uuid → **400**
  com `{ "erro": "Corpo inválido: envie `espaco_id` (uuid do espaço ativo)." }`. Chamador que
  não é membro do espaço → **403**, com mensagem genérica (não distingue "não existe" de
  "existe e você não entra"). No app, quem monta o corpo é
  `app/src/lib/services/consultor.ts`, que lê o espaço ativo de `useEspacoAtivo()`.

> **Por que o espaço vem no corpo.** Depois da 0024, `contas`, `categorias`, `transacoes`,
> `orcamentos`, `metas` e `aportes` são chaveadas por `espaco_id`, e o RLS delas significa
> "TODOS os meus espaços" — deixou de ser o `where` e virou o teto. Sem `espaco_id` a
> function somaria o caixa da empresa ao bolso pessoal do dono e responderia a um
> funcionário convidado o total de tudo que ele alcança. Toda query às seis tabelas leva
> `.eq('espaco_id', espacoId)`; o tripwire `app/tests/consultor-espaco.spec.ts` quebra se
> alguma escapar. Já `conversas`, `mensagens`, `fatos_usuario` e `consultor_insights`
> **não** foram re-chaveadas: continuam por `usuario_id` e são pessoais por decisão da spec
> (um `espaco_id` ali quebraria em runtime com 42703).

### Response — sempre JSON

```jsonc
{
  "reply": "string",          // texto final do consultor (pt-BR, R$). Vazio se houve `erro`.
  "proposta": {               // OPCIONAL: presente só quando a IA usou `propor_transacao`
    "tipo": "saida",          // "entrada" | "saida"
    "valor": 50.0,            // number, positivo
    "descricao": "Mercado",
    "categoria_id": "uuid",
    "categoria_nome": "Mercado",
    "conta_id": "uuid",       // conta padrão (1ª não arquivada)
    "data": "2026-07-12"      // YYYY-MM-DD
  },
  "erro": "string"            // OPCIONAL: mensagem amigável (rate limit / falha). App mostra sem quebrar.
}
```

Regras que a UI deve seguir:

- `reply` é o texto para exibir no balão do assistente.
- Se vier `proposta`, mostre um **card de confirmação**. A gravação **NÃO acontece aqui** —
  a function só valida e devolve o rascunho. Ao confirmar, o app faz o `INSERT` em
  `transacoes` (com `origem = 'manual'`) usando `categoria_id`, `conta_id`, `valor`, `tipo`,
  `descricao`, `data` da proposta.
- Se vier `erro`, mostre a mensagem amigável e não quebre o fluxo. A function responde HTTP
  200 mesmo em rate limit (429 do provedor é traduzido para `erro`), então trate pelo campo
  `erro`, não só pelo status.

---

## Ferramentas (executadas server-side, respeitando RLS)

| Ferramenta | Parâmetros | O que retorna |
|---|---|---|
| `consultar_transacoes` | `{ mes?, categoria_nome?, tipo? }` | Totais (entradas/saídas), quebra por categoria e amostra. Só efetivadas. |
| `consultar_saldo` | `{}` | Saldo por conta e saldo geral (`saldo_inicial + entradas − saídas`; geral = contas com `incluir_no_saldo_geral`). |
| `consultar_categorias` | `{}` | Categorias (nome, tipo, ícone) para mapear nome→id. |
| `consultar_orcamentos` | `{ mes }` | Orçado vs. gasto vs. restante por categoria no mês. |
| `consultar_metas` | `{}` | Metas com valor atual, alvo, restante e percentual. |
| `consultar_aportes` | `{ meta_nome? }` | Aportes (de uma meta ou de todas) + total. |
| `calcular_projecao_meta` | `{ meta_nome }` | Ritmo médio mensal, data estimada e se cabe no prazo (porte de `app/src/lib/metas.ts`). |
| `propor_transacao` | `{ tipo, valor, descricao, categoria_nome?, data? }` | Valida categoria + resolve conta padrão e devolve a **proposta** (não grava). |
| `simular_cenario` | `{ salario_mensal, ate_mes, gasto_mensal_estimado?, meta_nome? }` | Sobra mensal e total possível de guardar; aporte necessário e viabilidade para a meta. |

O loop agêntico executa até **5 iterações** de tool-calling antes de exigir uma resposta
final em texto.

---

## Env vars

| Variável | Origem | Descrição |
|---|---|---|
| `GITHUB_MODELS_TOKEN` | **secret manual** | PAT do GitHub com permissão `models: read`. |
| `SUPABASE_URL` | injetada pelo runtime | URL do projeto. |
| `SUPABASE_ANON_KEY` | injetada pelo runtime | Anon key (segura: o RLS protege). |

`SUPABASE_URL` e `SUPABASE_ANON_KEY` são disponibilizadas automaticamente às Edge Functions
— não precisa configurá-las manualmente. Nunca defina `service_role` aqui.

---

## Modelo

- **Default:** `openai/gpt-4o-mini` (tier grátis mais generoso, ~150 req/dia).
- **Alternativa mais forte:** `openai/gpt-4.1` (~50 req/dia). Troque a constante `MODELO`
  no topo de [`index.ts`](./index.ts).
- Limites do tier grátis: 8K tokens de entrada / 4K de saída por request. As ferramentas
  agregam server-side e devolvem JSON enxuto para não estourar o contexto. `max_tokens` de
  saída fixado em 1500. **429** (rate limit) é tratado com mensagem amigável, sem retry.

---

## Deploy (passo a passo)

Pré-requisito: [Supabase CLI](https://supabase.com/docs/guides/cli) instalada e logada
(`supabase login`), projeto linkado (`supabase link --project-ref ngqebrprfnxbkrcbptns`).

1. **Gerar o PAT do GitHub** com escopo de modelos:
   - GitHub → Settings → Developer settings → **Fine-grained personal access tokens** →
     Generate new token.
   - Em **Permissions**, marque **Models: Read-only** (`models: read`).
   - Gere e **copie o token** (só aparece uma vez).

2. **Registrar o secret** na function (não commite o token em lugar nenhum):
   ```bash
   supabase secrets set GITHUB_MODELS_TOKEN=ghp_xxxxxxxxxxxxxxxxxxxx
   ```

3. **Deploy** da function:
   ```bash
   supabase functions deploy consultor-ia
   ```

4. **Testar** (troque `<ANON_KEY>` e `<JWT_DO_USUARIO>`):
   ```bash
   curl -i -X POST \
     "https://ngqebrprfnxbkrcbptns.supabase.co/functions/v1/consultor-ia" \
     -H "Authorization: Bearer <JWT_DO_USUARIO>" \
     -H "apikey: <ANON_KEY>" \
     -H "Content-Type: application/json" \
     -d '{"messages":[{"role":"user","content":"qual meu saldo?"}],"espaco_id":"<UUID_DO_ESPACO>"}'
   ```
   Sem `espaco_id` a resposta é **400** — é o smoke mais barato de que a versão nova subiu.

No app, a chamada passa por `lib/services/consultor.ts` (regra dura: `lib/` é a única porta
para o backend):

```ts
const { data, error } = await conversarComConsultor<RespostaConsultor>({
  messages,
  conversaId,
  espacoId, // de `useEspacoAtivo()`
});
// data = { reply, acoes?, erro? }
```

---

## Segurança — checklist

- [x] `GITHUB_MODELS_TOKEN` só como secret da function (nunca no app).
- [x] Cliente Supabase criado com o **JWT do usuário** (header `Authorization`) → RLS ativo.
- [x] Nada de `service_role` nesta function.
- [x] CORS: responde `OPTIONS` e libera `authorization`, `apikey`, `content-type`.
- [x] `propor_transacao` **não grava** — a escrita real exige confirmação do usuário no app.
- [x] `espaco_id` obrigatório + associação validada em `espaco_membros` **antes** de qualquer
      query de dado; as seis tabelas financeiras filtram por `espaco_id` explicitamente.
