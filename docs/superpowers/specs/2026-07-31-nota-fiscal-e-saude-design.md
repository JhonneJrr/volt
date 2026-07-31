---
tipo: spec
fase: "foto de NF (Trilha B, F12 antecipada) + Fase 6 (saúde financeira)"
status: aprovado-em-conversa, aguardando revisão do spec
data: 2026-07-31
projeto: meus-gastos
tags: [meus-gastos, spec, consultor, gastos]
---

# Foto de nota fiscal + Saúde financeira (Fase 6)

**Alvo: a demo de 2026-08-01.** Decisão do dono, tomada sabendo do risco de mexer
no `consultor-ia` na véspera (a Fase 6 toca a function que é o centro da demo; a
foto de NF fica numa function nova, isolada). Escopo cortado para o essencial.

---

## A. Foto de nota fiscal

### A.1 Backend — Edge Function NOVA `ler-nota`

`supabase/functions/ler-nota/index.ts`. **Não toca o `consultor-ia`.**

- **Auth idêntica ao consultor-ia:** valida o JWT do usuário com
  `sb.auth.getUser`; anon key sozinha → 401.
- **Request:** `{ imagem_base64: string, mime: 'image/jpeg'|'image/png'|'image/webp',
  categorias: string[] }` — o cliente manda os NOMES das categorias de despesa
  que já tem carregadas (evita query na function).
- **Modelo:** `gemini-3.6-flash` (visão melhor que o lite; é 1 requisição por
  foto, sem loop, então o limite de minuto não aperta). Mesmo endpoint
  compatível-OpenAI, mesma env `GEMINI_API_KEY` (com fallback
  `GITHUB_MODELS_TOKEN`, como no consultor-ia). **`reasoning_effort` não existe
  nesse endpoint — não enviar.**
- **Timeout de 25s** na chamada (`AbortSignal.timeout`) — o consultor-ia não tem
  e isso é um risco registrado; a function nova já nasce sem ele.
- **Prompt de extração** pede JSON estrito:
  `{ estabelecimento, total_centavos, data|null, categoria_sugerida|null,
  itens: [{nome, preco_centavos}] }`, com `categoria_sugerida` restrita à lista
  enviada (ou null). Parse defensivo: se o modelo devolver texto em volta do
  JSON, extrair o primeiro bloco `{…}`; se não parsear → 422
  `"Não consegui ler esta nota. Tente uma foto mais nítida."`.
- **Validações no servidor:** `total_centavos` inteiro > 0; `data` ISO válida e
  não-futura (senão null); `itens` limitados a 50.
- **Privacidade:** a imagem vai no body, é analisada e descartada. Nada é
  gravado pela function (ela não escreve no banco — quem grava é o app, depois
  do humano confirmar).
- **Limite de body:** cliente comprime antes (A.2); a function rejeita
  `imagem_base64` acima de ~1,5 MB com 413.

### A.2 Cliente — compressão e o miolo comum

`app/src/features/gastos/useFotoNota.ts` (hook) — usado pelas DUAS portas:

1. abre `<input type="file" accept="image/*" capture="environment">` (câmera do
   sistema; na galeria também funciona);
2. comprime via canvas: maior lado ≤ 1280px, JPEG qualidade 0.8;
3. chama `ler-nota` (via `lib/` — a regra "lib/ é a única porta" vale: a chamada
   vive em `lib/services/lerNota.ts`, o hook só orquestra UI);
4. estado: `lendo` (pill fixa "Lendo a nota…", `aria-live="polite"`) → sucesso
   abre o `AddGastoDialog` pré-preenchido / erro mostra a pill de erro com a
   mensagem da function e some em 6s.

**`AddGastoDialog` ganha 2 props aditivas:** `valorInicial?: number` (centavos) e
`categoriaInicial?: string` (id). Nada muda para quem não as passa.

**O gasto salvo:** `origem: 'manual'` + `origem_metadata: { fonte: 'nota' }`.
O enum `origem_transacao` não tem `'nota'` e **não vai ganhar migration na
véspera** — fica anotado como melhoria futura (`ALTER TYPE … ADD VALUE 'nota'`).

### A.3 Porta 1 — Leme (FAB de Gastos)

- `IdCriacao` ganha `'nota'` (rota: gastos; rótulo "Fotografar nota"; ícone
  `Camera`; dica "a IA lê a nota e preenche o gasto"). Entra **só no arco de
  Gastos**. A geometria do Leme já ladrilha N fatias — nenhuma mudança em
  `lib/leque.ts`.
- **Toque duplo no FAB abre a câmera direto** (pedido do dono). Regras:
  - Janela de 300ms. **Só na aba Gastos** (onde a ação `'nota'` existe).
  - Custo assumido: o toque ÚNICO em Gastos passa a esperar os mesmos 300ms
    antes de abrir "Novo gasto". Nas outras abas, instantâneo como hoje.
  - **Teclado (`e.detail === 0`) dispara a ação padrão imediatamente** — leitor
    de tela e teclado não pagam a espera nem alcançam o atalho (a câmera segue
    alcançável pelo arco e a ação padrão continua a mesma).
  - Implementação contida no `aoClicar` (timer + `e.detail`): **o escudo de
    clique, o `touch-none`, o `setPointerCapture` e o arrasto NÃO são tocados.**

### A.4 Porta 2 — Share Target

No `CompartilharPage`, quando `ehImagem`: chama o mesmo `useFotoNota` (variação
que recebe o blob em vez de abrir câmera), mostra a listinha de itens lidos no
card de prévia que já existe ("N itens · R$ total") e abre o `AddGastoDialog`
pré-preenchido com o resultado. **O fluxo de boleto (texto/PDF) não muda.**
Falhou a leitura? Cai no comportamento de hoje (formulário em branco com
descrição "Boleto") — a porta nunca fica pior do que era.

---

## B. Fase 6 — `calcular_saude_financeira` (no consultor-ia)

### B.1 A nota é determinística; o modelo só escreve o parecer

`supabase/functions/consultor-ia/saude.ts` — **puro, sem DB, sem Deno** (padrão
do `metas.ts`, testável em Node): recebe os agregados e devolve
`{ nota: 0..10, faixa, componentes }`.

| Componente | Peso | Cálculo (mês corrente, salvo indicado) |
|---|---|---|
| Poupança | 30% | `(entradas − saídas) / entradas`, clamp 0..1 |
| Orçamentos | 25% | média de `min(1, 2 − gasto/limite)` por orçamento, clamp 0..1 |
| Reserva | 25% | `saldo geral ÷ média de saídas dos últimos 3 meses`, escala 0..6 meses → 0..1 |
| Metas | 20% | `guardado total ÷ alvo total` das ativas, clamp 0..1 |

- **Componente sem dado sai da média e os pesos renormalizam** (sem orçamento →
  nota sai de poupança+reserva+metas). O retorno marca `ausentes: [...]` e o
  system prompt instrui o parecer a dizer o que falta medir. Nenhum número
  inventado — mesmo espírito do "nível é dado ou não existe".
- Faixas: `>= 8` saudável · `5–8` atenção · `< 5` crítico.
- `entradas === 0` no mês → poupança ausente (não é 0, é não-medível).

### B.2 O executor

Tool sem argumentos (`parameters: {type:'object', properties:{}}` — padrão já
provado no Gemini com `consultar_saldo`). O executor reusa as queries que a
function já faz (saldo, transações, orçamentos, metas) e chama `saude.ts`.
Devolve os números + nota + faixa; o modelo redige o parecer.

---

## C. Testes, portões e deploy

1. **Unit (Node):** `tests/saude.spec.ts` — fórmula pura (mês zerado, sem
   orçamento, poupança negativa, renormalização, faixas).
2. **Visual (Chromium, rede interceptada):**
   - Leme de Gastos mostra "Fotografar nota"; toque duplo dispara a câmera
     (asserção no `input[type=file]` via stub); toque único ainda abre "Novo
     gasto" (depois da janela); **teclado abre imediato**.
   - `ler-nota` interceptada → `AddGastoDialog` abre com descrição/valor/data/
     categoria preenchidos.
   - Share Target com imagem → mesma coisa + regressão do caminho de boleto.
3. **Contra a API real, antes do deploy:** nota fiscal sintética (HTML →
   screenshot Playwright) submetida ao `gemini-3.6-flash` de verdade; a
   extração tem que bater com os valores plantados.
4. **Deploy:** `ler-nota` (nova, `verify_jwt: true`) e `consultor-ia` (v10).
   **Sem `--no-verify-jwt`**; conferir `verify_jwt` por GET depois de cada
   deploy (armadilha de hoje, registrada no ROADMAP).
5. Portões de sempre: lint (zero jsx-a11y novos), build, suíte completa.

## D. Riscos aceitos

- OCR pode errar valor/estabelecimento → mitigado pelo formulário editável
  (humano confirma). Não há gravação automática em NENHUM caminho.
- Deploy do consultor-ia na véspera → mitigado por diff pequeno (1 tool + 1
  arquivo puro), teste real antes, e reversão fácil (redeploy do commit atual).
- Toque duplo atrasa o toque único em Gastos (300ms) → decisão do dono; se
  incomodar, remover o atalho é apagar o timer.
- Cota por minuto do Gemini compartilhada entre consultor e ler-nota — na demo,
  não fotografar e perguntar ao consultor no MESMO segundo.
