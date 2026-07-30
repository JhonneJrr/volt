---
tipo: plano
fase: Fase 20
status: concluida
data: 2026-07-17
projeto: meus-gastos
tags: [meus-gastos, plano]
---

> Relacionado: [[ROADMAP]] · CSP e PWA

# Fase 20 — Frontend/PWA (Segurança) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Endurecer a superfície web/PWA do "Meus Gastos": Content-Security-Policy + headers de segurança no deploy, e blindar o fluxo de boleto compartilhado (consumir-e-apagar o payload do cache; só aceitar o POST do Web Share Target legítimo, com tipo/tamanho validados).

**Architecture:** Três mudanças independentes e pequenas. (1) `app/vercel.json` ganha um bloco `headers` com CSP (script estrito por hash + `connect-src` do Supabase) e cabeçalhos padrão (HSTS, nosniff, frame-ancestors, referrer, permissions). (2) `app/src/features/compartilhar/CompartilharPage.tsx` passa a apagar o payload do cache assim que o lê (não espera Salvar/Fechar). (3) `app/src/sw.ts` só trata o POST `/compartilhar` quando `request.mode === 'navigate'` e valida tipo (imagem/PDF) e tamanho (≤10 MB) do arquivo. Verificação por Playwright servindo o build com os headers reais aplicados.

**Tech Stack:** Vite + vite-plugin-pwa (injectManifest, SW próprio em `src/sw.ts`), Workbox, React, Vercel (headers estáticos), Playwright + um servidor estático Node de teste que injeta os headers da CSP.

## Global Constraints

- **CSP — script estrito:** `script-src 'self' 'sha256-W2jhGjZ/OLK+bVCTvorCzDBjP2DbrM8okYCuRKzHpOk='`. O hash é do ÚNICO `<script>` inline (o de tema em `index.html`). O bundle é `/assets/*.js` (mesma origem, nome com hash) → coberto por `'self'`. **Se o script de tema em `index.html` for editado, o hash muda e precisa ser recomputado** (senão o tema pré-paint é bloqueado — degrada para FOUC, não quebra o app).
- **CSP — Supabase:** `connect-src 'self' https://ngqebrprfnxbkrcbptns.supabase.co wss://ngqebrprfnxbkrcbptns.supabase.co` (REST + Auth + Edge Function via https; Realtime via wss). A chave do GitHub Models NUNCA vai ao browser (fica na Edge Function) — não entra na CSP.
- **CSP — Google Fonts:** o app carrega Inter via `<link>` de `fonts.googleapis.com` (CSS) que referencia `fonts.gstatic.com` (arquivos). Logo `style-src ... https://fonts.googleapis.com` e `font-src 'self' https://fonts.gstatic.com`.
- **`style-src` inclui `'unsafe-inline'`** de propósito: estilos inline são vetor de XSS fraco e o custo de quebrar a UI glass/Recharts é alto; o endurecimento crítico é o `script-src`, que fica estrito (sem `unsafe-inline`, sem `unsafe-eval`). Documentar essa escolha.
- **Não quebrar o app real:** login, as 5 abas, Realtime e o Consultor devem seguir funcionando sob a CSP. A verificação falha se aparecer QUALQUER violação de `script-src`/`connect-src` no console.
- **SW só ativo no build de produção** (`devOptions.enabled=false`). Testar SEMPRE via `npm run build && npm run preview` (ou o servidor estático de teste), nunca via `npm run dev`.
- **Supabase project ref:** `ngqebrprfnxbkrcbptns`. Host do app em produção: domínio Vercel (HTTPS).
- **Nunca avançar de fase sem sinal do dono; verificar ponta-a-ponta com Playwright antes de dar por pronto; só ferramentas grátis.**

---

## File Structure

- **Modify:** `app/vercel.json` — adiciona o array `headers` global (CSP + segurança) mantendo os `rewrites` e o header de cache do `sw.js` já existentes.
- **Modify:** `app/src/features/compartilhar/CompartilharPage.tsx` — apagar o cache do share logo após ler o payload (consumir-e-apagar).
- **Modify:** `app/src/sw.ts` — guarda `mode==='navigate'` + validação de tipo/tamanho no handler POST de `/compartilhar`.
- **Create (throwaway, não commitado):** um servidor estático Node em `$CLAUDE_JOB_DIR/tmp` que serve `app/dist` aplicando os headers do `vercel.json`, para o Playwright testar a CSP real localmente (o `vite preview` NÃO aplica `vercel.json`).

Cada arquivo tem responsabilidade única e as três mudanças não se cruzam — daí três tasks independentes + uma task de verificação integrada.

---

### Task 1: CSP + headers de segurança no `vercel.json`

**Files:**
- Modify: `app/vercel.json`

**Interfaces:**
- Consumes: nada (config estática).
- Produces: o header `Content-Security-Policy` e cabeçalhos de segurança aplicados a todas as rotas no deploy Vercel.

- [ ] **Step 1: Ler o `vercel.json` atual** para preservar `rewrites` e o header de `sw.js`.

Run: `cat app/vercel.json`
Expected: contém `"rewrites"` e um `"headers"` com a entrada de `/sw.js` (Cache-Control).

- [ ] **Step 2: Reescrever `app/vercel.json`** adicionando os headers globais. Conteúdo COMPLETO do arquivo:

```json
{
  "$schema": "https://openapi.vercel.sh/vercel.json",
  "framework": "vite",
  "rewrites": [
    { "source": "/(.*)", "destination": "/index.html" }
  ],
  "headers": [
    {
      "source": "/sw.js",
      "headers": [
        { "key": "Cache-Control", "value": "public, max-age=0, must-revalidate" }
      ]
    },
    {
      "source": "/(.*)",
      "headers": [
        {
          "key": "Content-Security-Policy",
          "value": "default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; script-src 'self' 'sha256-W2jhGjZ/OLK+bVCTvorCzDBjP2DbrM8okYCuRKzHpOk='; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob:; connect-src 'self' https://ngqebrprfnxbkrcbptns.supabase.co wss://ngqebrprfnxbkrcbptns.supabase.co; manifest-src 'self'; worker-src 'self'; upgrade-insecure-requests"
        },
        { "key": "Strict-Transport-Security", "value": "max-age=63072000; includeSubDomains; preload" },
        { "key": "X-Content-Type-Options", "value": "nosniff" },
        { "key": "Referrer-Policy", "value": "strict-origin-when-cross-origin" },
        { "key": "X-Frame-Options", "value": "DENY" },
        { "key": "Permissions-Policy", "value": "camera=(), microphone=(), geolocation=(), browsing-topics=()" }
      ]
    }
  ]
}
```

- [ ] **Step 3: Validar que o JSON é válido.**

Run: `node -e "JSON.parse(require('fs').readFileSync('app/vercel.json','utf8')); console.log('JSON válido')"`
Expected: `JSON válido`

- [ ] **Step 4: Confirmar que o hash da CSP casa com o script inline do build atual.**

Run:
```bash
cd app && npm run build >/dev/null 2>&1 && node -e '
const fs=require("fs"),c=require("crypto");
const h=fs.readFileSync("dist/index.html","utf8");
const m=/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/.exec(h);
const hash=c.createHash("sha256").update(m[1],"utf8").digest("base64");
const csp=fs.readFileSync("vercel.json","utf8");
console.log("hash do build:", "sha256-"+hash);
console.log("casa com vercel.json:", csp.includes("sha256-"+hash));
'
```
Expected: `casa com vercel.json: true`. Se `false`, atualizar o hash no `vercel.json` com o valor impresso e repetir.

- [ ] **Step 5: Commit.**

```bash
git add app/vercel.json
git commit -m "Fase 20: CSP + headers de segurança no vercel.json"
```

---

### Task 2: Boleto — consumir-e-apagar o payload do cache

**Files:**
- Modify: `app/src/features/compartilhar/CompartilharPage.tsx`

**Interfaces:**
- Consumes: o cache `share-target-v1` gravado pelo SW (chaves `shared-file`, `shared-text`).
- Produces: comportamento em que o payload compartilhado é removido do cache assim que a página o lê (não fica residente esperando Salvar/Fechar).

- [ ] **Step 1: No `useEffect` que lê o payload, apagar as entradas do cache logo após lê-las.** Localize o bloco `(async () => { ... })();` dentro do `useEffect` (hoje termina definindo `setCompartilhado(...)` no `try` e no `catch`). Após abrir o cache e ler `shared-text` e `shared-file`, apague ambas as chaves ANTES de montar o estado. Substitua o corpo do `try` do effect por:

```tsx
        const cache = await caches.open(SHARE_CACHE);
        const respTexto = await cache.match('shared-text');
        const texto = (respTexto ? await respTexto.text() : '').trim();

        const respArquivo = await cache.match('shared-file');
        let arquivoUrl: string | undefined;
        let arquivoNome: string | undefined;
        let ehImagem = false;
        if (respArquivo) {
          const blob = await respArquivo.blob();
          arquivoNome = decodeURIComponent(respArquivo.headers.get('x-filename') || 'boleto');
          ehImagem = (blob.type || '').startsWith('image/');
          objectUrl = URL.createObjectURL(blob);
          arquivoUrl = objectUrl;
        }

        // Consumir-e-apagar: o payload (boleto de banco) não deve ficar residente
        // no cache do SW após ser lido. O objectUrl em memória mantém a prévia viva;
        // Salvar/Fechar não dependem mais do cache. Um reload perde o compartilhado
        // de propósito (privacidade — o fluxo é de uso único).
        await Promise.all([cache.delete('shared-file'), cache.delete('shared-text')]);

        setCompartilhado({ texto, arquivoUrl, arquivoNome, ehImagem });
```

- [ ] **Step 2: Manter `limparCache()` e suas chamadas em `salvar`/`fechar`** — viram idempotentes (o cache já foi limpo na leitura), servindo de rede de segurança se a leitura falhar. Não remover.

- [ ] **Step 3: Verificar tipos e build.**

Run: `cd app && npx tsc -b 2>&1 | tail -5 && npm run build 2>&1 | tail -3`
Expected: sem erro de TypeScript; build conclui (`built in ...`).

- [ ] **Step 4: Commit.**

```bash
git add app/src/features/compartilhar/CompartilharPage.tsx
git commit -m "Fase 20: boleto consumir-e-apagar do cache do SW ao ler (não espera Salvar/Fechar)"
```

---

### Task 3: SW — endurecer o handler POST `/compartilhar`

**Files:**
- Modify: `app/src/sw.ts`

**Interfaces:**
- Consumes: o evento `fetch` de POST em `/compartilhar` (Web Share Target).
- Produces: só grava o payload no cache `share-target-v1` quando o POST é uma navegação real do share target (`mode==='navigate'`) e o arquivo é imagem/PDF de até 10 MB.

- [ ] **Step 1: Substituir o listener de `fetch` de share-target em `app/src/sw.ts`** (bloco a partir de `self.addEventListener('fetch', ...)`) por:

```ts
// ── Web Share Target ───────────────────────────────────────────────────────
// O manifest declara POST multipart em /compartilhar. Aqui interceptamos esse
// POST, guardamos o payload (arquivo do boleto + texto) num cache e redirecionamos
// para GET /compartilhar?compartilhado=1, que a SPA abre em "Adicionar gasto".
const SHARE_CACHE = 'share-target-v1';
const SHARE_MAX_BYTES = 10 * 1024 * 1024; // 10 MB — boletos são pequenos.

/** Só imagem ou PDF, como o manifest anuncia (accept: image/*, application/pdf). */
function arquivoCompartilhadoOk(arquivo: File): boolean {
  const tipo = arquivo.type || '';
  const tipoOk = tipo.startsWith('image/') || tipo === 'application/pdf';
  return arquivo.size > 0 && arquivo.size <= SHARE_MAX_BYTES && tipoOk;
}

self.addEventListener('fetch', (event: FetchEvent) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'POST' || url.pathname !== '/compartilhar') return;
  // Só o Web Share Target do SO gera uma navegação (mode 'navigate'). Um POST de
  // script na mesma origem (mode 'cors'/'same-origin') é ignorado — evita injeção
  // de payload forjado no cache do share.
  if (event.request.mode !== 'navigate') return;

  event.respondWith(
    (async () => {
      try {
        const form = await event.request.formData();
        const arquivo = form.get('arquivo');
        const texto = ['title', 'text', 'url']
          .map((k) => form.get(k))
          .filter((v): v is string => typeof v === 'string' && v.length > 0)
          .join(' ');

        const cache = await caches.open(SHARE_CACHE);
        if (arquivo instanceof File && arquivoCompartilhadoOk(arquivo)) {
          await cache.put(
            'shared-file',
            new Response(arquivo, {
              headers: {
                'content-type': arquivo.type || 'application/octet-stream',
                'x-filename': encodeURIComponent(arquivo.name || 'boleto'),
              },
            }),
          );
        } else {
          // Sem arquivo, ou tipo/tamanho inválido: não guarda arquivo (só o texto).
          await cache.delete('shared-file');
        }
        await cache.put('shared-text', new Response(texto));
      } catch {
        // Se algo falhar, ainda abrimos a tela — o usuário lança manualmente.
      }
      return Response.redirect('/compartilhar?compartilhado=1', 303);
    })(),
  );
});
```

- [ ] **Step 2: Verificar tipos e build (o SW é transpilado pelo vite-plugin-pwa).**

Run: `cd app && npm run build 2>&1 | tail -6`
Expected: build conclui; a saída do PWA lista `dist/sw.js` gerado, sem erro.

- [ ] **Step 3: Confirmar no `sw.js` compilado que a guarda entrou.**

Run: `cd app && grep -c "navigate" dist/sw.js && grep -c "SHARE_MAX_BYTES\|10 \* 1024\|10485760" dist/sw.js`
Expected: primeiro `grep` ≥ 1 (a checagem de `mode==='navigate'` está no bundle); o segundo pode aparecer inlined — se `0`, confirmar manualmente que a validação de tamanho está presente com `grep -o "size.*1024.*1024" dist/sw.js` ou lendo o trecho.

- [ ] **Step 4: Commit.**

```bash
git add app/src/sw.ts
git commit -m "Fase 20: SW exige navigate e valida tipo/tamanho no share-target /compartilhar"
```

---

### Task 4: Verificação ponta-a-ponta (CSP real + app + share) e ROADMAP

**Files:**
- Create (throwaway): servidor estático de teste em `$CLAUDE_JOB_DIR/tmp/serve-csp.mjs`
- Modify: `ROADMAP.md`

**Interfaces:**
- Consumes: `app/dist` (build de produção) + os headers de `app/vercel.json`.
- Produces: prova de que sob a CSP real o app funciona (login + abas + Realtime + Consultor) sem violação de `script-src`/`connect-src`; que o SW rejeita POST não-navigate; e que o boleto é apagado do cache ao ler.

- [ ] **Step 1: Build de produção.**

Run: `cd app && npm run build 2>&1 | tail -3`
Expected: `built in ...`, `dist/` gerado.

- [ ] **Step 2: Escrever um servidor estático que aplica os headers do `vercel.json`.** Crie `$CLAUDE_JOB_DIR/tmp/serve-csp.mjs` que: lê `app/vercel.json`, serve `app/dist` na porta 4599, injeta em toda resposta os headers do bloco `source: "/(.*)"` (inclusive a CSP) e faz fallback SPA para `index.html`. Serve `/sw.js` com o Content-Type `text/javascript`. (Isso reproduz fielmente a CSP de produção, que o `vite preview` não aplica.)

- [ ] **Step 3: Rodar o servidor em background e checar que a CSP vem no header.**

Run:
```bash
node "$CLAUDE_JOB_DIR/tmp/serve-csp.mjs" &   # background
sleep 1
curl -s -D - -o /dev/null http://localhost:4599/ | grep -i "content-security-policy"
```
Expected: uma linha `content-security-policy: default-src 'self'; ... script-src 'self' 'sha256-W2jhGjZ...'`.

- [ ] **Step 4: Playwright — login + abas sob a CSP, coletando violações.** Escreva um script Playwright (em `$CLAUDE_JOB_DIR/tmp/`) que:
  - Cria um usuário de teste descartável (o controlador fornece as credenciais ao implementer — ver dispatch) OU reutiliza um informado. Coleta `console` (inclui violações de CSP, que aparecem como erro `Refused to ... because it violates the following Content Security Policy directive`), `pageerror` e respostas `>=400`.
  - Abre `http://localhost:4599/`, faz login (getByLabel 'E-mail'/'Senha', botão 'Entrar'), navega por Gastos, Carteira, Metas, Análises, Consultor. Screenshot de cada aba.
  - Falha se houver QUALQUER mensagem de console contендo `Content Security Policy` referente a `script-src` ou `connect-src`, ou qualquer resposta 401/403 do Supabase durante o uso normal.

Run: `node "$CLAUDE_JOB_DIR/tmp/<script>.mjs"`
Expected: login OK, 5 abas renderizam, **zero** violações de `script-src`/`connect-src`, Realtime conecta (sem erro de `connect-src` para `wss://...supabase.co`).

- [ ] **Step 5: Testar a guarda do SW (POST não-navigate é ignorado).** No mesmo script Playwright (já com o SW ativo no build), execute no contexto da página um `fetch('/compartilhar', { method:'POST', body: new FormData() })` e confirme que NÃO redireciona para `?compartilhado=1` (a resposta não é o redirect 303 do handler — o SW deixou passar para a rede/SPA). Isso prova que um POST de script (mode diferente de 'navigate') não é tratado pelo share handler.
Expected: o `fetch` de script não recebe o redirect 303 do share-target (guarda funcionando).

- [ ] **Step 6: Parar o servidor e limpar os arquivos de teste.**

Run: `pkill -f serve-csp.mjs; rm -f "$CLAUDE_JOB_DIR"/tmp/serve-csp.mjs "$CLAUDE_JOB_DIR"/tmp/*fase20*.mjs`
Expected: sem processo remanescente.

- [ ] **Step 7: Atualizar `ROADMAP.md`** — Fase 20 de ⏳ para ✅; acrescentar item na "Linha do tempo real"; ajustar "Próxima da fila" (Fase 21 — bugs de produto — ou Consultor Fase 6, decisão do dono).

- [ ] **Step 8: Commit.**

```bash
git add ROADMAP.md
git commit -m "Fase 20: concluída (CSP/headers + share-target endurecidos, verificados ponta-a-ponta)"
```

---

## Notas de design (por que assim)

- **Por que hash e não nonce no script:** o app é estático (Vercel serve arquivos prontos; não há render server-side para injetar nonce por request). O único script inline é o de tema, cujo conteúdo é estável — um hash sha256 fixo é a forma correta e mais simples. Se o script mudar, o Step 4 da Task 1 detecta e regenera o hash.
- **Por que `style-src 'unsafe-inline'`:** o vetor de XSS sério é script, não estilo. Manter `script-src` estrito (sem `unsafe-inline`/`unsafe-eval`) é o que importa; afrouxar estilo evita quebrar a UI glass/Recharts sem custo de segurança relevante.
- **Por que `connect-src` com `wss:`:** o Supabase Realtime (sync entre abas/dispositivos, usado no `AppLayout`) abre WebSocket em `wss://<ref>.supabase.co`. Sem isso, o Realtime seria bloqueado silenciosamente.
- **Por que `mode==='navigate'` no SW:** o Web Share Target do SO dispara uma navegação de verdade (mode 'navigate'). Um `fetch` POST de qualquer script same-origin tem mode 'cors'/'same-origin' — barrá-lo impede que um script forje um "boleto compartilhado" no cache que a tela depois exibiria como se o usuário tivesse compartilhado.
- **Por que consumir-e-apagar:** um boleto de banco compartilhado não deve ficar residente no Cache Storage do SW após ser lido. A prévia sobrevive via `objectURL` em memória (revogado no unmount). Perder o payload num reload é intencional (privacidade; fluxo de uso único).

## Residual conhecido (fora do escopo da Fase 20)

- **CSRF-ish no share-target:** a guarda `mode==='navigate'` barra POST de *script* same-origin, mas um `<form method=POST action=".../compartilhar">` de auto-submit cross-origin também é `mode: 'navigate'` e ainda chega ao handler. O atacante só consegue injetar `title`/`text` (o navegador proíbe setar `<input type=file>` cross-origin, então nada de boleto forjado), a rota é atrás de login, e o usuário confirma no card "Adicionar gasto" antes de salvar — severidade baixa. Endurecimento futuro possível: no SW, rejeitar quando `event.request.headers.get('Sec-Fetch-Site')` for `cross-site` (exposto em navegações no Chromium, a única plataforma de share target). Não aplicado agora para não arriscar o fluxo legítimo de compartilhamento; registrado para o threat-model futuro do endpoint.
- **Guardrail do host no CSP:** `connect-src` fixa o host do Supabase, que duplica `VITE_SUPABASE_URL`. `scripts/check-csp-host.mjs` roda no `build` e falha se divergirem (com skip quando a env não está definida). Ainda assim, ao trocar o project ref, atualize ambos em lockstep.
