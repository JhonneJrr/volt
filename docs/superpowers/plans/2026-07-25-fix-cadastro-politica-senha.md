---
tipo: plano
fase: Fix urgente
status: concluida
data: 2026-07-25
projeto: meus-gastos
tags: [meus-gastos, plano]
---

> Relacionado: [[ROADMAP]] · política de senha

# Fix — Cadastro bloqueado (política de senha da Fase 17 não refletida na UI) Implementation Plan

---

## ⚠️ Nota de fechamento (2026-07-25) — plano EXECUTADO, com divergências

Este plano foi executado e entregue em 7 commits (`87e8bdd`..`38f8c79`, já pushados). Ele fica aqui como **registro histórico** e **não** foi corrigido depois do fato — o que está escrito abaixo desta nota é o plano como foi escrito ANTES da implementação, e diverge da entrega nos pontos a seguir. Leia esta nota antes de copiar qualquer trecho do corpo.

**1. NÃO copie os trechos que importam `isAuthWeakPasswordError` de `@supabase/supabase-js` dentro do `LoginPage.tsx`.** O plano manda fazer isso em vários lugares (Task 2, Steps 1 e 2; seção "Interfaces" da Task 2; "Notas de design"). **Isso não foi feito assim, de propósito:** import direto do `supabase-js` numa tela viola a regra escrita em `app/src/lib/supabase.ts` de que nenhuma tela importa o `supabase-js` diretamente. A revisão final pegou a violação e a entrega (commit `cb36baf`) encapsulou a checagem em `ehErroDeSenhaFraca`, exportada de `app/src/lib/hooks/useAuth.ts` — é essa função que o `LoginPage` consome. Copiar os trechos do plano reintroduz um problema já corrigido.

**2. A seção "File Structure" está incompleta.** Ela lista 3 arquivos; o trabalho tocou **5**. Além de `app/src/features/auth/senhaPolitica.ts`, `app/src/features/auth/pages/LoginPage.tsx` e `ROADMAP.md`, também foram modificados:
- `app/src/lib/hooks/useAuth.ts` — passa a exportar `ehErroDeSenhaFraca` (ver ponto 1) e trata o recadastro (ver ponto 3);
- `app/src/components/ui/Input.tsx` — correção de um `aria-describedby` órfão.

**3. Duas coisas entregues não estavam no plano:**
- **Foco no campo Senha quando a validação falha** (commit `72b3aa1`) — acessibilidade: sem mover o foco, o erro inline não é anunciado a leitor de tela.
- **Aviso de conta já existente no recadastro** (commit `cb36baf`) — com confirmação de e-mail ligada, o Supabase esconde a existência do usuário e devolve **sucesso com `identities` vazio**; o app antes mentia "Conta criada!". Agora o caso é detectado e avisado.

**4. A política foi confirmada contra a Management API depois da entrega:** `password_min_length: 12` e classes exigidas minúscula / maiúscula / dígito, **sem símbolos** — ou seja, o espelho no cliente (`senhaPolitica.ts`) está exato, sem apertar nem afrouxar a regra do servidor.

---

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Corrigir o cadastro de usuários novos, que hoje é rejeitado com qualquer senha. Causa raiz confirmada (reproduzida ao vivo contra o Supabase Auth): a Fase 17 mudou a política de senha do projeto via Management API para **mínimo 12 caracteres + minúscula + maiúscula + dígito**, mas `LoginPage.tsx` nunca foi atualizado — ainda anuncia "pelo menos 6 caracteres" e, pior, a tradução de erro (`mensagemDeErro`) tinha um `if` que devolvia "pelo menos 6 caracteres" também para o erro do servidor, escondendo do usuário qual é a exigência real.

**Architecture:** Duas mudanças pequenas e independentes. (1) Um módulo novo e puro `senhaPolitica.ts` encapsula a regra (mín. 12 + minúscula + maiúscula + dígito) usada pelo servidor, pra validar no cliente ANTES de chamar `signUp` — evita o round-trip e mensagens erradas. (2) `LoginPage.tsx` passa a usar esse módulo: `minLength`/hint corretos (só no modo cadastro — login não pode exigir 12 de quem já tem senha antiga), um erro inline no campo quando a senha não atende à política, e `mensagemDeErro` corrigido para reconhecer `AuthWeakPasswordError` (via `isAuthWeakPasswordError` do `@supabase/supabase-js`, mais robusto que casar string) em vez do `if` antigo e errado. Verificação por Playwright interceptando a chamada de rede (`page.route`) — confirma que senha fraca nunca sai do cliente e que senha válida chega à rede intacta, sem criar usuário real no Supabase de produção.

**Tech Stack:** React 19 + TypeScript, `@supabase/supabase-js` (usa `isAuthWeakPasswordError`, já disponível via `export * from '@supabase/auth-js'`), Playwright (já é devDependency, sem instalar nada novo). Sem framework de teste unitário no projeto (Vitest é a Fase 22, ainda não decidida) — a função pura é verificada com um script `.ts` descartável rodado via `node --experimental-strip-types` (Node 22 já suporta, testado nesta máquina).

## Global Constraints

- **Política real do servidor (Fase 17, já em produção):** mínimo 12 caracteres + 1 minúscula + 1 maiúscula + 1 dígito. Confirmado ao vivo: `POST /auth/v1/signup` com senha `123456` devolve `error_code: "weak_password"`, `msg: "Password should be at least 12 characters. Password should contain at least one character of each: abcdefghijklmnopqrstuvwxyz, ABCDEFGHIJKLMNOPQRSTUVWXYZ, 0123456789."`. **Não mudar a política no servidor** — só alinhar a UI a ela.
- **Login não pode ficar mais restrito que hoje:** usuários que criaram conta antes da Fase 17 podem ter senha mais curta que 12. A validação de 12+complexidade só se aplica no modo **cadastrar**, nunca no modo **entrar**.
- **Nenhum teste deve criar usuário real no projeto Supabase de produção** (`ngqebrprfnxbkrcbptns`) — a verificação Playwright intercepta `**/auth/v1/signup` com `page.route` e nunca deixa a chamada chegar à rede real.
- **Nunca avançar de fase sem sinal do dono** (este fix é urgente e já autorizado pelo dono nesta conversa) — depois dele, a fila volta a ser Fase 21 ou Fase 6, decisão do dono.
- **Trabalho direto no `master`**, com consentimento explícito do dono (2026-07-25) — é a convenção do projeto, todas as 10 fases foram commitadas assim.
- **Escopo fechado no bug de senha** (decisão do dono, 2026-07-25): o bloqueio de confirmação de e-mail (`mailer_autoconfirm: false` + SMTP free limitado) fica registrado como pendência do dono no ROADMAP, não é corrigido aqui.
- Só ferramentas grátis; não adicionar dependências novas.

---

## File Structure

- **Create:** `app/src/features/auth/senhaPolitica.ts` — módulo puro: `SENHA_MIN_CARACTERES`, `senhaAtendePolitica(senha)`, `DICA_POLITICA_SENHA`.
- **Modify:** `app/src/features/auth/pages/LoginPage.tsx` — usa o módulo acima: `minLength`/hint condicionais ao modo, erro inline no campo Senha, `mensagemDeErro` corrigido.
- **Modify:** `ROADMAP.md` — registra o fix na "Linha do tempo real".
- **Create (throwaway, não commitado):** script Playwright de verificação em `$CLAUDE_JOB_DIR/tmp/test-fix-senha.mjs`.

Duas tasks de código (módulo puro primeiro, depois quem o consome) + uma task de verificação ponta-a-ponta e registro no roadmap.

---

### Task 1: `senhaPolitica.ts` — regra pura da política de senha

**Files:**
- Create: `app/src/features/auth/senhaPolitica.ts`
- Test (throwaway, deletado no fim da task): `app/src/features/auth/_test-senha-politica.ts`

**Interfaces:**
- Produces: `SENHA_MIN_CARACTERES: number`, `senhaAtendePolitica(senha: string): boolean`, `DICA_POLITICA_SENHA: string` — consumidos pela Task 2 em `LoginPage.tsx`.

- [ ] **Step 1: Escrever o script de teste (vai falhar — o módulo ainda não existe).** Criar `app/src/features/auth/_test-senha-politica.ts`:

```ts
import { senhaAtendePolitica, SENHA_MIN_CARACTERES } from './senhaPolitica';

const casos: Array<[string, boolean]> = [
  ['abc123', false], // curta demais
  ['abcdefghijkl', false], // 12 chars, só minúscula
  ['ABCDEFGHIJKL', false], // 12 chars, só maiúscula
  ['abcdefghijk1', false], // 12 chars, falta maiúscula
  ['Abcdefghij1', false], // 11 chars — abaixo do mínimo
  ['Abcdefghijk1', true], // 12 chars, maiúscula + minúscula + dígito
];

let falhas = 0;
for (const [senha, esperado] of casos) {
  const resultado = senhaAtendePolitica(senha);
  if (resultado !== esperado) {
    console.error(`FALHA: senhaAtendePolitica(${JSON.stringify(senha)}) = ${resultado}, esperado ${esperado}`);
    falhas++;
  }
}

if (SENHA_MIN_CARACTERES !== 12) {
  console.error(`FALHA: SENHA_MIN_CARACTERES = ${SENHA_MIN_CARACTERES}, esperado 12`);
  falhas++;
}

console.log(falhas === 0 ? 'OK: todos os casos passaram' : `${falhas} falha(s)`);
process.exit(falhas === 0 ? 0 : 1);
```

- [ ] **Step 2: Rodar o teste e confirmar que falha (módulo não existe).**

Run: `cd app && node --experimental-strip-types src/features/auth/_test-senha-politica.ts`
Expected: erro de módulo não encontrado (`Cannot find module './senhaPolitica'` ou equivalente).

- [ ] **Step 3: Implementar `senhaPolitica.ts`.**

```ts
/**
 * Política de senha exigida pelo Supabase Auth (Fase 17, configurada via
 * Management API): mínimo 12 caracteres, com minúscula, maiúscula e dígito.
 * Validar aqui evita depender de um round-trip ao servidor pra descobrir
 * que a senha foi rejeitada — e evita mostrar uma exigência errada.
 */
export const SENHA_MIN_CARACTERES = 12;

export function senhaAtendePolitica(senha: string): boolean {
  return (
    senha.length >= SENHA_MIN_CARACTERES &&
    /[a-z]/.test(senha) &&
    /[A-Z]/.test(senha) &&
    /[0-9]/.test(senha)
  );
}

export const DICA_POLITICA_SENHA = `Mínimo ${SENHA_MIN_CARACTERES} caracteres, com maiúscula, minúscula e número.`;
```

- [ ] **Step 4: Rodar o teste de novo e confirmar que passa.**

Run: `cd app && node --experimental-strip-types src/features/auth/_test-senha-politica.ts`
Expected: `OK: todos os casos passaram`, exit code `0`.

- [ ] **Step 5: Apagar o script de teste descartável.**

Run: `rm app/src/features/auth/_test-senha-politica.ts`

- [ ] **Step 6: Commit.**

```bash
git add app/src/features/auth/senhaPolitica.ts
git commit -m "Fix cadastro: módulo de política de senha (mín. 12 + complexidade, espelha a Fase 17)"
```

---

### Task 2: `LoginPage.tsx` — validar no cliente e corrigir a mensagem de erro

**Files:**
- Modify: `app/src/features/auth/pages/LoginPage.tsx`

**Interfaces:**
- Consumes: `SENHA_MIN_CARACTERES`, `senhaAtendePolitica`, `DICA_POLITICA_SENHA` de `../senhaPolitica` (Task 1); `isAuthWeakPasswordError` de `@supabase/supabase-js` (já instalado, re-exportado de `@supabase/auth-js`).
- Produces: cadastro com senha fraca é bloqueado no cliente (mensagem correta, sem round-trip); qualquer `AuthWeakPasswordError` que ainda chegue do servidor mostra a exigência real (12+complexidade), não mais "6 caracteres".

- [ ] **Step 1: Atualizar os imports** no topo do arquivo:

```tsx
import { useState } from 'react';
import type { FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { Zap } from 'lucide-react';
import { isAuthWeakPasswordError } from '@supabase/supabase-js';
import { Button, GlassCard, Input } from '../../../components/ui';
import { useCadastrarComEmail, useEntrarComEmail, useSessao } from '../../../lib/hooks';
import { paths } from '../../../routes/paths';
import { DICA_POLITICA_SENHA, SENHA_MIN_CARACTERES, senhaAtendePolitica } from '../senhaPolitica';
```

- [ ] **Step 2: Corrigir `mensagemDeErro`** — trocar a função inteira por:

```tsx
/**
 * Traduz os erros do Supabase Auth (em inglês) para mensagens amigáveis em pt-BR.
 * Casa por trechos estáveis da mensagem — o Supabase não expõe códigos de erro
 * consistentes o suficiente para depender só deles (exceto senha fraca, que tem
 * um tipo de erro dedicado — `isAuthWeakPasswordError` — mais robusto que string).
 */
function mensagemDeErro(erro: unknown, modo: Modo): string {
  if (isAuthWeakPasswordError(erro)) {
    return `A senha não atende aos requisitos do servidor: ${DICA_POLITICA_SENHA.toLowerCase()}`;
  }

  const bruta = erro instanceof Error ? erro.message.toLowerCase() : '';

  if (bruta.includes('invalid login credentials')) return 'E-mail ou senha incorretos.';
  if (bruta.includes('email not confirmed')) return 'Confirme seu e-mail antes de entrar.';
  if (bruta.includes('user already registered') || bruta.includes('already been registered'))
    return 'Já existe uma conta com este e-mail. Tente entrar.';
  if (bruta.includes('unable to validate email') || bruta.includes('invalid email'))
    return 'E-mail inválido.';
  if (bruta.includes('rate limit') || bruta.includes('too many'))
    return 'Muitas tentativas. Aguarde um momento e tente de novo.';
  if (bruta.includes('network') || bruta.includes('fetch'))
    return 'Sem conexão com o servidor. Verifique sua internet.';

  return modo === 'entrar'
    ? 'Não foi possível entrar. Tente novamente.'
    : 'Não foi possível criar a conta. Tente novamente.';
}
```

Note: removida a checagem antiga `bruta.includes('password should be at least')` que retornava (errado) "pelo menos 6 caracteres" — o caso de senha fraca agora é tratado no topo da função, via `isAuthWeakPasswordError`, com o texto certo.

- [ ] **Step 3: Adicionar o estado do erro inline do campo Senha.** Dentro de `LoginPage`, junto aos outros `useState`:

```tsx
  const [erroSenha, setErroSenha] = useState<string | null>(null);
```

- [ ] **Step 4: Limpar `erroSenha` ao trocar de modo.** Em `trocarModo`:

```tsx
  function trocarModo(proximo: Modo) {
    setModo(proximo);
    setErro(null);
    setAviso(null);
    setErroSenha(null);
  }
```

- [ ] **Step 5: Validar a senha no cliente antes de chamar a API, só no modo cadastrar.** Em `aoEnviar`, logo após `setAviso(null);` e antes de `const credenciais = ...`:

```tsx
  async function aoEnviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    setErro(null);
    setAviso(null);
    setErroSenha(null);

    if (modo === 'cadastrar' && !senhaAtendePolitica(senha)) {
      setErroSenha(DICA_POLITICA_SENHA);
      return;
    }

    const credenciais = { email: email.trim(), senha };
    // ... resto do try/catch inalterado
```

- [ ] **Step 6: Ligar o campo Senha ao módulo de política e ao erro inline.** Substituir o `<Input label="Senha" ...>` por:

```tsx
          <Input
            label="Senha"
            type="password"
            name="senha"
            autoComplete={ehEntrar ? 'current-password' : 'new-password'}
            placeholder="••••••••"
            required
            minLength={ehEntrar ? undefined : SENHA_MIN_CARACTERES}
            value={senha}
            onChange={(e) => {
              setSenha(e.target.value);
              if (erroSenha) setErroSenha(null);
            }}
            hint={ehEntrar ? undefined : DICA_POLITICA_SENHA}
            error={erroSenha ?? undefined}
          />
```

- [ ] **Step 7: Checar tipos e build.**

Run: `cd app && npx tsc -b 2>&1 | tail -10 && npm run build 2>&1 | tail -5`
Expected: sem erro de TypeScript; build conclui (`built in ...`).

- [ ] **Step 8: Commit.**

```bash
git add app/src/features/auth/pages/LoginPage.tsx
git commit -m "Fix cadastro: validar senha no cliente (12+complexidade) e corrigir mensagem de erro"
```

---

### Task 3: Verificação ponta-a-ponta (sem criar usuário real) + ROADMAP

**Files:**
- Create (throwaway): `$CLAUDE_JOB_DIR/tmp/test-fix-senha.mjs`
- Modify: `ROADMAP.md`

**Interfaces:**
- Consumes: `npm run dev` do app (`app/.env.local` já tem `VITE_SUPABASE_URL`/`VITE_SUPABASE_ANON_KEY`).
- Produces: prova de que (a) senha fraca é bloqueada no cliente, sem nenhuma chamada a `/auth/v1/signup`, com a mensagem certa; (b) senha que atende à política chega intacta na chamada de rede (interceptada e nunca enviada ao Supabase real — não cria usuário em produção).

- [ ] **Step 1: Subir o servidor de dev em background.**

Run:
```bash
cd app && (npm run dev > /tmp/dev-fix-senha.log 2>&1 &) 
sleep 2 && curl -s -o /dev/null -w "%{http_code}" http://localhost:5173
```
Expected: `200`.

- [ ] **Step 2: Escrever o script Playwright** em `$CLAUDE_JOB_DIR/tmp/test-fix-senha.mjs`:

```js
import { chromium } from 'playwright';

const BASE_URL = 'http://localhost:5173';
const browser = await chromium.launch();
const page = await browser.newPage();

const chamadasSignup = [];
await page.route('**/auth/v1/signup', async (route) => {
  chamadasSignup.push(route.request().postDataJSON());
  await route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ user: { id: 'fake-id', email: 'fake@example.com' }, session: null }),
  });
});

await page.goto(BASE_URL);
await page.getByRole('tab', { name: 'Criar conta' }).click();

const campoSenha = page.getByLabel('Senha');

// Antes de submeter, o campo NÃO pode estar marcado como inválido.
console.log('RESULTADO aria-invalid antes de submeter:', await campoSenha.getAttribute('aria-invalid'));

// Caso 1: senha fraca (atende ao que a UI antiga anunciava, mas não à política real).
await page.getByLabel('E-mail').fill('teste-fix-senha@example.com');
await campoSenha.fill('abc123');
await page.getByRole('button', { name: 'Criar conta' }).click();
await page.waitForTimeout(300);

// `aria-invalid` só é setado pelo componente Input quando a prop `error` existe —
// diferente do texto da dica, que é idêntico ao do erro e portanto não prova nada.
console.log('RESULTADO aria-invalid após senha fraca:', await campoSenha.getAttribute('aria-invalid'));
console.log('RESULTADO chamadas de rede após senha fraca:', chamadasSignup.length);

// Caso 2: senha que atende à política de 12+complexidade.
await campoSenha.fill('Abcdefghijk1');
console.log('RESULTADO aria-invalid após corrigir a senha:', await campoSenha.getAttribute('aria-invalid'));
await page.getByRole('button', { name: 'Criar conta' }).click();
await page.waitForTimeout(500);

console.log('RESULTADO chamadas de rede após senha forte:', chamadasSignup.length);
console.log('RESULTADO senha enviada na chamada:', chamadasSignup[0]?.password);

// Caso 3: o modo "entrar" NÃO pode exigir a política (contas anteriores à Fase 17
// podem ter senha curta). Uma senha de 6 caracteres deve chegar à rede.
const chamadasLogin = [];
await page.route('**/auth/v1/token*', async (route) => {
  chamadasLogin.push(route.request().postDataJSON());
  await route.fulfill({
    status: 400,
    contentType: 'application/json',
    body: JSON.stringify({ error: 'invalid_grant', error_description: 'Invalid login credentials' }),
  });
});
await page.getByRole('tab', { name: 'Entrar' }).click();
await page.getByLabel('E-mail').fill('antigo@example.com');
await page.getByLabel('Senha').fill('abc123');
await page.getByRole('button', { name: 'Entrar' }).click();
await page.waitForTimeout(500);
console.log('RESULTADO chamadas de login com senha curta:', chamadasLogin.length);

await browser.close();
```

- [ ] **Step 3: Rodar o script e conferir a saída.**

Run: `node "$CLAUDE_JOB_DIR/tmp/test-fix-senha.mjs"`
Expected (as 7 linhas `RESULTADO`, nessa ordem e com estes valores exatos):
```
RESULTADO aria-invalid antes de submeter: null
RESULTADO aria-invalid após senha fraca: true
RESULTADO chamadas de rede após senha fraca: 0
RESULTADO aria-invalid após corrigir a senha: null
RESULTADO chamadas de rede após senha forte: 1
RESULTADO senha enviada na chamada: Abcdefghijk1
RESULTADO chamadas de login com senha curta: 1
```
Interpretação de cada falha:
- `aria-invalid após senha fraca` ≠ `true` → o erro inline não está sendo exibido (Task 2, Steps 3/5/6).
- `chamadas de rede após senha fraca` > `0` → a validação client-side não está bloqueando (Task 2, Step 5).
- `aria-invalid após corrigir a senha` ≠ `null` → o erro não é limpo ao digitar (Task 2, Step 6, handler `onChange`).
- `chamadas de rede após senha forte` ≠ `1` → senha válida está sendo bloqueada indevidamente (Task 1, regra da política).
- `chamadas de login com senha curta` ≠ `1` → **regressão grave**: a política vazou para o modo "entrar" e trancaria usuários antigos fora da conta (Task 2, Step 5 — a guarda `modo === 'cadastrar'`).

- [ ] **Step 4: Parar o dev server e apagar os arquivos descartáveis.**

Run:
```bash
pkill -f "vite" || true
rm -f "$CLAUDE_JOB_DIR/tmp/test-fix-senha.mjs" /tmp/dev-fix-senha.log
```

- [ ] **Step 5: Atualizar `ROADMAP.md`.** Na seção "Linha do tempo real", adicionar um item novo ao final da lista numerada (após o item 10, Fase 20) e mover o marcador "última entrega":

```markdown
11. **Fix urgente:** cadastro de usuários novos bloqueado — a política de senha
    da Fase 17 (mín. 12 caracteres + minúscula/maiúscula/dígito, aplicada via
    Management API) nunca foi refletida na UI: `LoginPage` anunciava "6
    caracteres" e a tradução de erro escondia a exigência real atrás de uma
    mensagem genérica ou errada. Corrigido: validação client-side com a mesma
    regra do servidor + `isAuthWeakPasswordError` pra mostrar a exigência
    certa. Verificado com Playwright (senha fraca bloqueada no cliente sem
    round-trip; senha válida chega intacta à chamada de rede — sem criar
    usuário real em produção).
    ← **última entrega (2026-07-25)**
```

E remover o `← **última entrega (2026-07-17)**` do item 10 (fica só um marcador, no item novo).

- [ ] **Step 6: Registrar o risco de confirmação de e-mail** como pendência do dono. Na seção "Decisões/pendências do dono (fora do código)" do `ROADMAP.md`, adicionar como PRIMEIRO item da lista:

```markdown
- **⚠️ Confirmação de e-mail pode bloquear usuários novos** (descoberto em 2026-07-25,
  ao corrigir o bug de senha): `/auth/v1/settings` do projeto retorna
  `mailer_autoconfirm: false` — todo cadastro novo exige confirmar o e-mail antes de
  entrar. O SMTP embutido do Supabase no plano free é fortemente limitado (poucos
  e-mails por hora e, em projetos novos, entrega restrita a membros do projeto), então
  quem for testar o app pode criar a conta e nunca receber o link. **Ação do dono:**
  conferir no dashboard (Authentication → Emails/SMTP) se um SMTP próprio está
  configurado e se o e-mail de confirmação chega a um endereço externo. Se não chegar,
  as saídas são configurar um SMTP grátis (ex.: Resend) ou desligar a confirmação
  temporariamente para os testes. Fora do escopo do fix de senha por decisão do dono.
```

- [ ] **Step 7: Commit.**

```bash
git add ROADMAP.md
git commit -m "ROADMAP: fix de cadastro (política de senha da Fase 17 refletida na UI) + pendência de confirmação de e-mail"
```

---

## Notas de design (por que assim)

- **Por que validar client-side em vez de só corrigir a mensagem de erro:** só corrigir a mensagem deixaria todo cadastro passar por um round-trip fadado a falhar sempre que a senha não seguir a política — pior experiência e mais carga no Supabase. Bloquear no cliente com a mesma regra é a fix real; a correção de `mensagemDeErro` é a rede de segurança caso a política do servidor mude de novo sem o cliente ser atualizado (drift futuro).
- **Por que não validar no modo `entrar`:** contas criadas antes da Fase 17 podem ter senha mais curta que 12 (a política só passou a valer dali pra frente). Se a UI exigisse 12+ também pra logar, usuários antigos ficariam trancados fora da própria conta — um bug novo pra substituir o atual.
- **Por que `isAuthWeakPasswordError` em vez de casar string:** o Supabase expõe um tipo de erro dedicado (`AuthWeakPasswordError`, `code: 'weak_password'`) pra esse caso específico — mais robusto que `message.includes(...)`, que já causou o bug atual (o texto do servidor mudou/nunca bateu direito com o `if` antigo).
- **Por que interceptar a rede no Playwright em vez de deixar o cadastro completar de verdade:** um cadastro bem-sucedido dispara o trigger `handle_new_user` (`0007_signup_trigger.sql`), que grava linhas reais em `perfis` e `categorias` no banco de produção — não é um teste "grátis" de se repetir. Interceptar com `page.route` prova o mesmo comportamento (senha bloqueada vs. senha chega à rede) sem sujar dados reais.

## Residual conhecido (fora do escopo deste fix)

- **Copy do erro genérico de "e-mail já registrado" quando `email_confirm` está ativo:** o Supabase às vezes devolve uma mensagem ambígua pra e-mail já cadastrado mas não confirmado (fora do escopo — não é o bug relatado).
- **HIBP (senha vazada):** citado no commit da Fase 17 como pulado por ser pago — continua fora de escopo.
