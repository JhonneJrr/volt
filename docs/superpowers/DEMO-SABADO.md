---
tipo: handoff
data: 2026-07-31
projeto: meus-gastos
tags: [meus-gastos, handoff, demo]
---

# Demo de sábado (2026-08-01) — estado e plano

> Handoff escrito antes de limpar o contexto. Leia junto com o `ROADMAP.md`.
> **Apagar depois da entrevista.**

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

### B. VOZ no Consultor — ⏳ NÃO INICIADO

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
