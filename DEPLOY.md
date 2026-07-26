# Deploy do PWA (Vercel)

> **URL de produção:** <https://gastoss-pi.vercel.app>

O app web/PWA fica em **`app/`**. O `app/vercel.json` configura o fallback SPA
(rotas do React Router funcionam em deep-link, ex.: `/compartilhar`), o cache curto
do service worker e, desde a Fase 20, o **CSP e os demais cabeçalhos de segurança**
(HSTS, `X-Content-Type-Options`, etc.).

> ⚠️ O `share_target` (compartilhar boleto) e a instalação só funcionam em **HTTPS**
> — por isso o deploy é o que destrava o uso real no celular.

## Variáveis de ambiente (obrigatórias)

Defina no painel da Vercel (Project → Settings → Environment Variables), para
**Production** e **Preview**. São embutidas no bundle no build (a chave anon é
pública/segura — nunca use a `service_role` aqui):

| Nome | Valor |
|---|---|
| `VITE_SUPABASE_URL` | `https://ngqebrprfnxbkrcbptns.supabase.co` |
| `VITE_SUPABASE_ANON_KEY` | (a anon key — está em `credenciais-supabase.secret.txt`) |

> ⚠️ **Trocou de projeto Supabase? Atualize o CSP no mesmo passo.** O `connect-src`
> do CSP em `app/vercel.json` lista o host do Supabase duas vezes — em `https://` e em
> `wss://` (realtime). O `npm run build` roda antes de tudo o `scripts/check-csp-host.mjs`,
> que **falha o build** se o host do `VITE_SUPABASE_URL` não bater com o do `connect-src`.
> Como a Vercel usa esse mesmo `npm run build`, a divergência derruba o deploy — melhor
> mudar os dois em lockstep do que descobrir no log da Vercel.

## Caminho A — Vercel CLI (mais rápido, sem GitHub)

```bash
npm i -g vercel
cd "app"          # IMPORTANTE: a raiz do deploy é a pasta app/
vercel login      # abre o navegador (passo interativo, seu)
vercel            # primeiro deploy (preview) — aceite os padrões (framework: Vite)
# defina as env vars quando pedir, ou depois no painel, e então:
vercel --prod     # publica em produção
```

## Caminho B — GitHub + painel da Vercel (auto-deploy a cada push)

1. Crie um repositório no GitHub e faça push deste projeto (o `master`).
2. Na Vercel: **Add New → Project → Import** o repositório.
3. **Root Directory = `app`** (essencial — o app não está na raiz do repo).
4. Framework: **Vite** (autodetectado). Build: `npm run build`. Output: `dist`.
5. Adicione as env vars da tabela acima. **Deploy**.

## Depois do deploy — configurar o Supabase (obrigatório)

Faça isto **antes** de sair testando cadastro, no dashboard do Supabase em
**Authentication → URL Configuration**
(<https://supabase.com/dashboard/project/ngqebrprfnxbkrcbptns/auth/url-configuration>):

1. **Site URL** — ✅ **já configurado** pelo dono em 2026-07-26:

   ```
   https://gastoss-pi.vercel.app
   ```

   Era `http://localhost:3000`, o que quebrava todo link de confirmação.

2. **Redirect URLs** — recomendadas (adicione uma por uma em **Add URL**):

   ```
   https://gastoss-pi.vercel.app/**
   https://gastoss-pi-*.vercel.app/**
   http://localhost:5173/**
   ```

   A segunda cobre os deploys de *preview* da Vercel; a terceira, o `npm run dev`
   local (a porta padrão do Vite é **5173**, não 3000). Não são obrigatórias para o
   cadastro em produção — o `signUp` em `app/src/lib/hooks/useAuth.ts` **não** passa
   `emailRedirectTo`, então o link de confirmação usa o Site URL puro. Elas só passam
   a importar quando alguém testar cadastro fora do domínio de produção ou quando o
   código começar a mandar `emailRedirectTo`.

3. **Save**.

Sem o Site URL correto o cadastro parece funcionar e não funciona: o link de
confirmação que chega no e-mail aponta para a máquina do **usuário**, onde não há nada
rodando. Como o `signUp` não passa `emailRedirectTo`, o link depende inteiramente
desse campo do dashboard.

## Depois do deploy — checklist

- Abrir a URL no **Chrome do Android** → menu → **Instalar app** (ou o banner interno).
- **Cadastro** (conta nova): a senha precisa ter **12+ caracteres, com maiúscula,
  minúscula e número** — é a política do servidor, o app valida antes de enviar e
  recusa senhas menores. Depois de criar, o app avisa que **enviou um link de
  confirmação**; a conta só entra depois de abrir esse link no e-mail. Não receber a
  tela de "logado" na hora é o comportamento esperado, não bug.
- **Login** com uma conta **já confirmada**: aí sim deve entrar direto e cair no app
  (Supabase Auth por HTTPS).
- Se o e-mail de confirmação **não chegar**: não é o deploy. O projeto não tem SMTP
  próprio configurado (`smtp_host` null) e usa o embutido do Supabase, com limite de
  **2 e-mails por hora** — veja a pendência "Confirmação de e-mail bloqueia usuários
  novos" em `ROADMAP.md`.
- Compartilhar um **boleto** (imagem/PDF) de outro app → escolher **Meus Gastos** →
  cai em "Adicionar gasto" pré-preenchido.
- Testar offline: abrir instalado sem rede → o app abre (shell em cache).

## Domínio (opcional)

Em Project → Settings → Domains, aponte um domínio próprio (a Vercel emite HTTPS
automaticamente).
