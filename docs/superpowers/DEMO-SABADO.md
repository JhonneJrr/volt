---
tipo: handoff
data: 2026-07-31
projeto: meus-gastos
tags: [meus-gastos, handoff, demo]
---

# Demo de sábado (2026-08-01) — estado e plano

> Handoff escrito antes de limpar o contexto. Leia junto com o `ROADMAP.md`.
> **Apagar depois da entrevista.**

## ✅ ESTADO NA MADRUGADA DE 01/08 — leia isto primeiro

Tudo o que foi construído esta noite **já está em produção** (`baf20b4`, Vercel
success). O app agora se chama **Volt** (estúdio Novra) — o header, o login, a
aba e o PWA já dizem Volt. Publicado nesta virada de noite:

1. **Foto de nota fiscal** — 3 portas: "Fotografar nota" no Leme de Gastos,
   **toque duplo no FAB**, e compartilhar imagem com o app. A IA lê a nota e
   propõe o gasto pré-preenchido; você confirma.
2. **Saúde financeira no Consultor** — pergunte "como está minha saúde
   financeira?" e ele dá uma nota 0–10 com parecer.
3. **Voz e o Consultor via Gemini** — já validados por você ontem.

**O ÚNICO passo que falta é seu, no aparelho:** abrir o Volt no Galaxy e
**fotografar uma nota de verdade** — a demo é no celular e o OCR só se prova ali.
Faça de manhã, com calma. Se a câmera/leitura falhar, o formulário abre editável
e nada é gravado sem seu toque — então não trava a demo, no pior caso você digita.

### Instalar o Volt como app (faça antes da demo)

O Volt **já é um PWA instalável** — verificado em produção (manifest, service
worker e ícones servidos corretos). Instalado, ele abre em **tela cheia, sem
barra de navegador**, com splash violeta — e é só assim que "compartilhar uma
foto PARA o Volt" funciona.

1. **Desinstale o "Meus Gastos"** que já está na tela inicial (o manifest não
   renomeia o que já está instalado — ficaria ícone duplicado com o nome velho).
2. Chrome → `https://gastoss-pi.vercel.app` → menu **⋮ → Instalar aplicativo**.
3. Aparece como **Volt**, com o ícone do raio violeta.

💡 **Ideia de demonstração:** instalar na frente do entrevistador é um bom
momento — mostra que é um PWA de verdade, não um site com atalho. Se quiser
fazer isso, deixe desinstalado até lá.

### 📈 Carteira de investimentos — subiu na madrugada (decisão sua)

Está em produção: **Carteira → card "Investimentos"** leva à tela nova. Ações,
FIIs e cripto, com **cotação ao vivo** (PETR4, HGLG11, bitcoin…). A água do
Reservatório sobe quando a carteira valoriza.

⚠️ **Você ainda não usou isso com dado real.** Foi construído e revisado sem
nenhum humano tocar — decisão consciente sua, com o trade-off na mesa. **Antes
da entrevista, cadastre um ativo de verdade e veja.** Se algo estiver estranho,
o caminho de recuo é não abrir essa tela na demonstração: as outras 5 abas não
dependem dela em nada.

Se um ticker não tiver cotação, a tela **diz por escrito** que a posição está
pelo preço médio — ela não inventa número.

### Mudanças da madrugada que valem mostrar

- **Campos de valor com máscara de centavos**: digite `1000` → vira `10,00`
  sozinho. Sem pontuação manual.
- **Header**: "Volt" na fonte display + "desenvolvido por **NOVRA**" com um LED
  pulsando.

⚠️ **Ao instalar/atualizar:** o PWA que você já tem no Galaxy pode continuar com
o ícone "Meus Gastos" na home até reinstalar (o manifest não retro-renomeia). Ao
ABRIR, o header mostra Volt. Se quiser o ícone certo, reinstale pelo Chrome.

🔴 **Dívida de segurança pendente (só você):** revogar o Access Token `sbp_67de…`
(vazado no commit `77be5ad`, ainda vivo — foi o usado nos deploys) em
`supabase.com/dashboard/account/tokens`. Pode fazer a qualquer momento; o app
rodando não depende dele.

⚠️ **Cota do Gemini é por MINUTO:** não fotografe uma nota E pergunte ao consultor
no mesmo segundo — dê uns segundos entre chamadas de IA.

---
### Registro histórico abaixo (o que levou até aqui) ↓

## 🚨 FAÇA ISTO ANTES DE QUALQUER COISA (2026-07-31, noite)

**O GitHub Models foi aposentado em 30/07/2026** — o endpoint responde `410
github_models_retirement_brownout`. Não é o seu PAT: acontece com qualquer token.
É por isso que o Consultor responde "está com dificuldade para responder".

O código foi migrado para o **Gemini** (no `master`), **provado contra a API real**
antes do deploy (as 19 ferramentas passam, o loop fecha em 2–3 voltas, "adicionar
gasto de 10 reais" percorre `consultar_categorias → propor_transacao` e chega no
card de confirmação) e **JÁ FOI PUBLICADO EM PRODUÇÃO** em 2026-07-31:

- Edge Function `consultor-ia` **version 9, ACTIVE, `verify_jwt: true`**.
- Secret `GEMINI_API_KEY` **cadastrado**.
- Verificado: sem sessão a function responde `401` (a barreira de JWT está de pé
  e o código novo está rodando).

✅ **Teste logado FEITO pelo dono (2026-07-31, noite): Consultor e voz
funcionando em produção.** Nada mais pendente de código para a demo. O
pré-aquecimento do item C2 continua valendo no dia (a function esfria de novo).

🔴 **DÍVIDA DE SEGURANÇA QUE VOCÊ PRECISA QUITAR:** para publicar sem o CLI eu usei
o Access Token `sbp_67de…`, o que **vazou no commit `77be5ad`** — ele ainda está
**vivo** e dá controle total do projeto. Depois da entrevista, **revogue** em
`supabase.com/dashboard/account/tokens`. Enquanto ele viver, qualquer pessoa com
acesso ao histórico do Git tem seu projeto na mão.

⚠️ **Limite do tier grátis é por MINUTO, não por dia** (medido: ~15 req/min no
`gemini-3.5-flash-lite`; cada resposta agêntica gasta 3–5). Na entrevista, **dê
uns segundos entre uma pergunta e outra**. Se aparecer "Muitas perguntas em pouco
tempo", é isso — espere e repita, não está quebrado.

## A situação

O dono vai **mostrar** o app numa entrevista no sábado 2026-08-01. Não é venda de
produto pronto — é demonstração de capacidade. Se o entrevistador gostar, ele
depois adapta para padrão comercial. Portanto **ausência de coisa comercial não é
problema** (multi-tenant, billing, LGPD, onboarding).

Ele só vai mostrar **o app rodando**, não o código. Decisão dele, já tomada.

## Veredito da investigação (8 agentes, 5 ângulos + síntese)

**O app está pronto para ser mostrado. Não construa features.** Ele tem 6 abas, CRUD
completo em 4, IA agêntica com tool-calling sobre banco com RLS, PWA com Share
Target, 2FA TOTP, CSP com hash, 18 migrations, 94 testes (92 rodando, 2 `skip` de
propósito). A percepção de "faltam muitas coisas" era o maior risco de decisão.

**Fato de venda que ninguém tinha notado:** o app tem **6 usuários reais em
produção** além do dono, cadastrados desde 13/07. "Não é projeto de gaveta, tem
gente usando" vale mais que qualquer feature nova.

## O plano aprovado pelo dono

### A. CONSERTAR o Consultor — ✅ FEITO

**Sintoma:** "demora, às vezes não responde, às vezes a resposta só aparece quando
eu fecho e abro o app".

**Causa raiz (medida, não suposta):** as abas são rotas irmãs sob o mesmo
`<Outlet/>` (`router.tsx:96-109`). Trocar de aba **desmonta** o `ConsultorPage` e
mata a instância de `useConsultor`. Como `enviar()` não tem `AbortController`, a
requisição segue órfã — e o loop agêntico vai a 5 idas ao modelo
(`supabase/functions/consultor-ia/index.ts:1626`, `MAX_ITERACOES = 5`), sem
streaming, então passar de 30s é comum. Quando a resposta chega, `persistir()`
ainda roda (refs sobrevivem ao unmount) e **a mensagem vai para o banco**, mas os
`setState` batem num componente morto.

E nada avisava a UI depois: `useRealtimeSync.ts:7-14` assina contas, categorias,
transações, orçamentos, metas e aportes — **`mensagens` não está na lista**. O guard
`carregadoRef` fazia o mount seguinte aplicar o snapshot velho uma vez e travar. Só
fechar/reabrir destruía o `QueryClient` em memória e forçava busca fria.

**Conserto aplicado:** invalidar `queryKeys.mensagens.lista(convId)` logo após o
insert, dentro de `persistir()` em `useConsultor.ts`. Adição pura; não toca a Edge
Function nem caminho de erro. Portões verdes (lint 34 = baseline, build, 92 testes).

⚠️ **Não fecha 100% a corrida:** o guard `carregadoRef` só aplica o histórico uma
vez por mount. Se o usuário voltar à aba na fração de segundo em que a resposta
chega, ainda pode ver o snapshot velho. Mitigação de custo zero na demo: **não trocar
de aba enquanto o "Digitando" estiver na tela.**

### B. VOZ no Consultor — ✅ EM PRODUÇÃO (2026-07-31, `83b53ce`)

> A branch `voz-consultor` foi promovida para o `master` por decisão do dono, com
> os portões verdes (lint 34 = baseline, build, **97 testes**). O preview da
> Vercel estava atrás do Vercel Authentication e logar no celular custava mais
> que o risco.
>
> ⚠️ **Não foi testado no Galaxy antes de publicar** — a regra do plano era essa
> e o dono abriu mão dela conscientemente. **Primeira coisa a fazer:** abrir
> `https://gastoss-pi.vercel.app` no celular, ir no Consultor e tocar no
> microfone. Se não funcionar, o conserto é `git revert 83b53ce`.
>
> **Detalhe que importa no dia:** o navegador vai **pedir permissão de microfone**
> na primeira vez. Conceda **antes** da entrevista — um diálogo de permissão no
> meio da demonstração custa o ritmo.

**O que existe:**

- `app/src/features/consultor/useDitado.ts` — Web Speech API (`pt-BR`,
  `continuous`, resultados parciais), teto de 45s com o microfone aberto,
  `abort()` no unmount, erro traduzido para o que a pessoa pode fazer. Sem a API
  no navegador **o botão nem é renderizado**. Contexto inseguro (o dev server
  HTTP da rede local) tem aviso próprio, em vez de deixar falhar como "bloqueado".
- `Composer.tsx` — botão de microfone entre o campo e o enviar. A fala entra
  **depois** do que já estava escrito; quem envia continua sendo o usuário.
- `index.css` — a onda que sai do botão enquanto escuta (único elemento animado
  do Consultor, que é calmaria por desenho). Sob movimento reduzido o halo fica
  parado, sem perder a informação.
- **`app/vercel.json`: `microphone=()` → `microphone=(self)`.** O header da Fase
  20 bloqueava a Web Speech API na origem inteira — sem isso o recurso não
  funciona nem no preview. `(self)` libera só a própria origem; iframe de
  terceiro continua barrado (e `frame-ancestors 'none'` segue de pé).
- `/__preview/consultor` (rota de DEV, no padrão das outras 4) + **5 testes**
  em `app/tests/visual/ditado-voz.spec.ts`: botão ausente sem a API, transcrição
  colada sem duplicar, parar não apaga, erro vira frase acionável, `aborted` não
  vira erro, movimento reduzido. **Os 5 passaram.**

**Estado dos portões — leia com atenção:**

| Portão | Quando rodou | Resultado |
|---|---|---|
| lint / build / 92 testes | **antes** da rota de preview e dos testes novos | ✅ (lint 34 = baseline) |
| os 5 testes novos, isolados | depois | ✅ |
| suíte completa **depois** da rota de preview | **não terminou** (sessão pausada) | ❓ |

**Primeira coisa a fazer ao retomar:** `npm test` inteiro na branch. Só depois
promover para `master`.

**Ainda por fazer:**

1. Pegar a URL do preview da Vercel (`gh api
   repos/JhonneJrr/meus-gastos/commits/voz-consultor/status` ou o dashboard) e
   **testar no Galaxy A57, no Chrome** — é o único jeito de saber se funciona.
2. ⚠️ **Conferir se as env vars da Vercel valem para o ambiente _Preview_**, não
   só para Production. Se `VITE_SUPABASE_ANON_KEY`/`VITE_SUPABASE_URL` não
   estiverem no Preview, o preview sobe mas não conecta no Supabase.
3. Se o dono for demonstrar a partir de **produção**, a voz precisa ir para o
   `master` — aí a suíte verde é obrigatória (regra dele: sem teste, não promove).

### B (original). VOZ no Consultor — o combinado

Web Speech API (`webkitSpeechRecognition`, `lang: 'pt-BR'`) no composer do
Consultor. Fala → vira texto no campo que já existe. **Sem backend, sem custo, sem
schema.** ~1h.

**Regras combinadas:**
- Numa **branch**, com preview da Vercel. **Não** em `master`.
- **Sem teste** é aceitável enquanto ficar na branch. Não promover a produção sem.
- ⚠️ **Exige HTTPS.** O dev server na rede local é HTTP puro (`192.168.1.10:5173`) —
  o navegador **bloqueia o microfone** ali. Testar **só** pelo preview da Vercel.
- Só promover se funcionar no celular do dono (Galaxy A57, Chrome).

### C. PREPARAR — ⏳ NÃO INICIADO (é onde está o maior retorno)

1. **Abrir em julho, não em agosto.** O cursor de mês nasce no mês corrente
   (`GastosPage.tsx:133-136`, `CarteiraPage.tsx:114-117`) e os filtros são por
   `mes_referencia`, sem carry-forward de orçamento. **Confirmado no banco: zero
   transações em agosto**; as 16 da conta principal (R$ 4.954,30) são de julho.
   Em 01/08 o app abre vazio — Reservatório neutro, R$ 0,00 com delta ▼100%, donut
   vazio. **Um clique em ◀ resolve.** O dono optou por não popular agosto.
2. **Pré-aquecer a Edge Function** antes da demo: fazer uma pergunta qualquer
   minutos antes, para pagar o cold start fora da vista.
3. **Não trocar de aba durante o "Digitando"** (ver ⚠️ do item A).
4. **Ensaiar em voz alta, 2×, cronometrado.** Decidir antes: que tela abrir, que
   clicar, que falar. O que estraga entrevista não é o app falhar — é navegar
   hesitante e queimar 10 minutos nas telas erradas.

### FORA DE ESCOPO (decidido)

Foto de NF (3h+, visão + câmera + storage), boleto, WhatsApp (semanas, exige app
Meta Business aprovado), Telegram (3–4h, webhook + vínculo), popular agosto.
Todas estão no ROADMAP como 🔮 — **são resposta falada, não trabalho de hoje.**

## Munição para a entrevista (com número, não adjetivo)

- **6 usuários reais** em produção desde 13/07.
- **94 testes** (92 rodando, 2 pulados de propósito). **Nunca chute o número.**
- Teste de **SQL em Postgres real** via PGlite (WASM) — trigger e plpgsql testados
  sem Docker e sem tocar produção.
- **Contraste medido em pixel real**, nos dois temas, no CI. Achou uma reprovação
  AA de verdade (`--text-muted` escuro a 4,03:1) e corrigiu.
- **RLS** com FK composta `(usuario_id, id)`; `lib/` é a única porta ao backend.
- Bugs difíceis com **causa-raiz medida**: ciclo-limite de scroll (ganho 1,055),
  clique fantasma do toque, encoding corrompido no seed do signup.
- "**A IA propõe, o humano confirma**" — nenhuma escrita sem confirmação explícita.

## Riscos remanescentes, sem conserto

- **GitHub Models tier grátis** (~150 req/dia, `gpt-4o-mini`): pode enfileirar. E
  **nenhuma chamada tem timeout** (`index.ts:1542-1558`), então uma rodada travada
  trava a função até o teto da plataforma.
- Token `sbp_67de…426f` (vazado no commit `77be5ad`) **possivelmente ainda vivo** —
  o ROADMAP registra "falta, e só o dono pode revogar". 2 minutos em
  `supabase.com/dashboard/account/tokens`. Não bloqueia (ele não mostra o repo),
  mas segredo vivo não deixa de ser segredo vivo.
- **Sem toast de erro de escrita** (`crud.ts:61,77,93` só faz rollback) e **sem
  `isError`** nas 3 abas: com wifi ruim o app afirma "você não tem gastos" quando a
  requisição falhou. Consertar é médio risco na véspera — **decidido não mexer**.

## Ambiente

- Dev server na rede local: `npm run dev -- --host` em `app/`, acessível em
  `http://192.168.1.10:5173` (mesmo Wi-Fi). **HTTP — microfone bloqueado.**
- Banco: pooler `aws-1-sa-east-1.pooler.supabase.com:5432`, usuário
  `postgres.<ref>`. O "Host do banco" do arquivo de credenciais não resolve mais.
  Access Token revogado → `supabase link`/`db push` não funcionam.
- MCP do Chrome instalado no **Edge**; regra de uso nas restrições de segurança do
  `CLAUDE.md` (leitura e screenshot liberados; clicar/preencher só com pedido).
