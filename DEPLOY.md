# Deploy do PWA (Vercel)

O app web/PWA fica em **`app/`**. O `app/vercel.json` já configura o fallback SPA
(rotas do React Router funcionam em deep-link, ex.: `/compartilhar`) e o cache curto
do service worker.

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

## Depois do deploy — checklist

- Abrir a URL no **Chrome do Android** → menu → **Instalar app** (ou o banner interno).
- Login/cadastro deve funcionar (Supabase Auth por HTTPS).
- Compartilhar um **boleto** (imagem/PDF) de outro app → escolher **Meus Gastos** →
  cai em "Adicionar gasto" pré-preenchido.
- Testar offline: abrir instalado sem rede → o app abre (shell em cache).

## Domínio (opcional)

Em Project → Settings → Domains, aponte um domínio próprio (a Vercel emite HTTPS
automaticamente).
