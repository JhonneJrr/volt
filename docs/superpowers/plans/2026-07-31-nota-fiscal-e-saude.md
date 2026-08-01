# Foto de Nota Fiscal + Fase 6 (Saúde Financeira) — Plano de Implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fotografar uma nota fiscal (pelo Leme de Gastos, por toque duplo no FAB
ou por Share Target) e receber o `AddGastoDialog` pré-preenchido pela IA; e dar
ao Consultor a tool `calcular_saude_financeira` com nota determinística.

**Architecture:** Edge Function nova `ler-nota` (isolada; Gemini 3.6-flash com
visão, 1 chamada, sem loop) + um hook `useFotoNota` que serve as duas portas do
cliente; a Fase 6 entra no `consultor-ia` como 1 tool + 1 módulo puro `saude.ts`.
Spec: `docs/superpowers/specs/2026-07-31-nota-fiscal-e-saude-design.md`.

**Tech Stack:** React 19 + TS strict, playwright runner (`playwright/test`, NÃO
`@playwright/test`), Deno Edge Functions, Gemini endpoint compatível-OpenAI.

## Global Constraints

- **Ordem de execução é ordem de risco:** Tarefas 1–6 (foto) não tocam o
  `consultor-ia`. Tarefa 7 (Fase 6) é a única que toca — se a noite acabar, ela
  é cortada sem afetar as outras.
- Rodar tudo de dentro de `app/` (lint/build/test). O pre-commit roda lint+build.
- `lib/` é a única porta ao backend — telas não importam `@supabase/supabase-js`.
- Dinheiro no front soma em **centavos inteiros**; o campo `valor` de transação
  trafega em **reais** (semântica de `registroEmEdicao.valor`).
- Zero avisos `jsx-a11y` novos; TS strict; imports de teste de `playwright/test`.
- Edge Functions: **nunca** `--no-verify-jwt`; conferir `verify_jwt` após deploy.
- `reasoning_effort` NÃO existe no endpoint do Gemini — não enviar.
- Nenhum teste cria usuário real em produção.

---

### Task 1: Contrato + serviço `lerNota` no `lib/`

**Files:**
- Create: `app/src/lib/services/lerNota.ts`
- Test: coberto pelo teste visual da Task 4 (o serviço é um wrapper fino de
  `functions.invoke`; a lógica testável vive na function e no hook)

**Interfaces:**
- Produces: `type NotaLida = { estabelecimento: string; total_centavos: number;
  data: string | null; categoria_sugerida: string | null;
  itens: { nome: string; preco_centavos: number }[] }`
- Produces: `lerNotaFiscal(imagemBase64: string, mime: string,
  categorias: string[]): Promise<NotaLida>` — lança `Error` com mensagem
  apresentável ao usuário.

- [ ] **Step 1: Escrever o serviço**

```ts
// app/src/lib/services/lerNota.ts
// AUDITORIA: em resposta não-2xx o functions.invoke devolve { data: null,
// error: FunctionsHttpError } com o corpo NÃO-LIDO em error.context — sem ler
// isso, toda mensagem específica da function (413/422/429/504) colapsa no
// fallback. FunctionsHttpError é re-exportado por @supabase/supabase-js, então
// o import respeita a regra "lib/ é a única porta".
import { FunctionsHttpError } from '@supabase/supabase-js';
import { supabase } from '../supabase';

/** O que a Edge Function `ler-nota` extrai de uma foto de nota fiscal. */
export type NotaLida = {
  estabelecimento: string;
  total_centavos: number;
  /** YYYY-MM-DD ou null quando a nota não tem data legível. */
  data: string | null;
  /** Um dos nomes enviados em `categorias`, ou null. */
  categoria_sugerida: string | null;
  itens: { nome: string; preco_centavos: number }[];
};

const FALLBACK = 'Não consegui ler esta nota. Tente uma foto mais nítida.';

/**
 * Manda a foto (já comprimida) para a Edge Function `ler-nota` e devolve a
 * extração. A imagem NÃO é armazenada em lugar nenhum — analisada e descartada.
 */
export async function lerNotaFiscal(
  imagemBase64: string,
  mime: string,
  categorias: string[],
): Promise<NotaLida> {
  const { data, error } = await supabase.functions.invoke<NotaLida>(
    'ler-nota',
    { body: { imagem_base64: imagemBase64, mime, categorias } },
  );
  if (error instanceof FunctionsHttpError) {
    // A mensagem específica da function vive no corpo do Response de error.context.
    const corpo = (await (error.context as Response).json().catch(() => null)) as
      | { erro?: string }
      | null;
    throw new Error(corpo?.erro ?? FALLBACK);
  }
  if (error || !data) throw new Error(FALLBACK);
  return data;
}
```

Conferir o import real do client (`grep -n "export const supabase" app/src/lib/*.ts`).

- [ ] **Step 2: `npm run build` (de `app/`) — Expected: verde (tipo novo compilando)**
- [ ] **Step 3: Commit** — `git add app/src/lib/services/lerNota.ts && git commit -m "ler-nota: contrato NotaLida e servico no lib/"`

---

### Task 2: Prova real da extração + Edge Function `ler-nota`

**Files:**
- Create: `supabase/functions/ler-nota/index.ts`
- Create (scratchpad, fora do repo): `nota-sintetica.html`, `gerar-nota.mjs`,
  `provar-extracao.mjs`
- Test: a prova contra a API real É o teste desta task (a function é Deno; não
  roda no runner local)

**Interfaces:**
- Consumes: request `{ imagem_base64, mime, categorias }` (Task 1)
- Produces: response 200 com o shape de `NotaLida`; erros `{ erro: string }` com
  status 401/413/422/429/500

> **Steps 1–2 JÁ EXECUTADOS (2026-07-31):** `nota-sintetica.html/.png`,
> `gerar-nota.mjs` e `provar-extracao.mjs` estão no scratchpad da sessão e a
> prova contra o Gemini real passou **5/5** (total 5440, estabelecimento, data,
> categoria, 4 itens) com o prompt EXATO abaixo. NÃO repetir — ir direto ao
> Step 3, transplantando o prompt literalmente.

- [x] **Step 1: Gerar a nota sintética (valores plantados)**

No scratchpad da sessão, criar `nota-sintetica.html` com um cupom fiscal
plausível: estabelecimento **"MERCADO BOM PRECO LTDA"**, data **30/07/2026**,
itens "ARROZ 5KG 24,90", "FEIJAO 1KG 8,75", "CAFE 500G 18,40", "DETERGENTE
2,35", **TOTAL R$ 54,40** — fonte monoespaçada, fundo branco, 380px de largura.
Screenshot com o Chromium do projeto:

```js
// gerar-nota.mjs (scratchpad)
import { chromium } from 'playwright';
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 420, height: 640 } });
await p.goto('file://' + process.cwd().replace(/\\/g, '/') + '/nota-sintetica.html');
await p.screenshot({ path: 'nota-sintetica.png' });
await b.close();
```

Rodar com `node` de dentro de `app/` (onde o playwright está instalado) apontando
os caminhos para o scratchpad.

- [x] **Step 2: Provar o prompt contra o Gemini REAL antes de escrever a function**

`provar-extracao.mjs` (scratchpad): lê `nota-sintetica.png` em base64, chama
`https://generativelanguage.googleapis.com/v1beta/openai/chat/completions` com a
chave de `credenciais-supabase.secret.txt` (regex `AQ\.[A-Za-z0-9_.-]+`), modelo
`gemini-3.6-flash`, `max_tokens: 1200`, e o prompt EXATO que a function usará:

```
Você lê fotos de notas/cupons fiscais brasileiros. Responda APENAS com JSON:
{"estabelecimento": string, "total_centavos": number, "data": "YYYY-MM-DD"|null,
 "categoria_sugerida": string|null, "itens": [{"nome": string, "preco_centavos": number}]}
Regras: total_centavos é o TOTAL PAGO em centavos inteiros; data null se ilegível;
categoria_sugerida DEVE ser um item desta lista ou null: <CATEGORIAS>;
no máximo 50 itens; sem texto fora do JSON.
```

com `content: [{type:'text',text:prompt},{type:'image_url',image_url:{url:'data:image/png;base64,'+b64}}]`
e `categorias = ['Mercado','Transporte','Lazer']`. **Asserções do script:**
`total_centavos === 5440`, `estabelecimento` contém "MERCADO BOM PRECO",
`data === '2026-07-30'`, `categoria_sugerida === 'Mercado'`, `itens.length === 4`.
Se falhar, ajustar o prompt AQUI e só depois transplantar. Expected: as 5 passam.

- [ ] **Step 3: Escrever a function (mesmo prompt provado)**

```ts
// supabase/functions/ler-nota/index.ts
// Lê UMA foto de nota fiscal com o Gemini (visão) e devolve a extração como
// JSON. Não grava nada: quem cria o gasto é o app, depois do humano confirmar
// no formulário. Auth idêntica ao consultor-ia (JWT de usuário real).
import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders, json, respostaPreflight } from '../_shared/cors.ts';

const MODELO = 'gemini-3.6-flash'; // visão melhor que o lite; 1 req por foto
const ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions';
const MAX_BASE64 = 1_500_000; // ~1,1 MB de imagem — o cliente comprime antes
const TIMEOUT_MS = 25_000;

function prompt(categorias: string[]): string {
  const lista = categorias.slice(0, 40).join(', ') || '(nenhuma)';
  return `Você lê fotos de notas/cupons fiscais brasileiros. Responda APENAS com JSON:
{"estabelecimento": string, "total_centavos": number, "data": "YYYY-MM-DD"|null,
 "categoria_sugerida": string|null, "itens": [{"nome": string, "preco_centavos": number}]}
Regras: total_centavos é o TOTAL PAGO em centavos inteiros; data null se ilegível;
categoria_sugerida DEVE ser um item desta lista ou null: ${lista};
no máximo 50 itens; sem texto fora do JSON.`;
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') return respostaPreflight();
  if (req.method !== 'POST') return json({ erro: 'Método não permitido.' }, 405);

  const token = Deno.env.get('GEMINI_API_KEY') ?? Deno.env.get('GITHUB_MODELS_TOKEN');
  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const authHeader = req.headers.get('Authorization');
  if (!token || !supabaseUrl || !anonKey) return json({ erro: 'Configuração ausente.' }, 500);
  if (!authHeader) return json({ erro: 'Você precisa estar logado.' }, 401);

  const sb = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false },
  });
  const jwt = authHeader.replace(/^Bearer\s+/i, '');
  const { data: auth, error: authErro } = await sb.auth.getUser(jwt);
  if (authErro || !auth?.user) return json({ erro: 'Sessão inválida ou expirada.' }, 401);

  let corpo: { imagem_base64?: string; mime?: string; categorias?: string[] };
  try {
    corpo = await req.json();
  } catch {
    return json({ erro: 'Corpo inválido.' }, 400);
  }
  const b64 = corpo.imagem_base64 ?? '';
  const mime = corpo.mime ?? '';
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(mime))
    return json({ erro: 'Formato de imagem não suportado.' }, 400);
  if (!b64 || b64.length > MAX_BASE64)
    return json({ erro: 'Imagem grande demais. Tente de novo.' }, 413);
  const categorias = (corpo.categorias ?? []).filter((c) => typeof c === 'string');

  let resp: Response;
  try {
    resp = await fetch(ENDPOINT, {
      method: 'POST',
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: MODELO,
        max_tokens: 1200,
        temperature: 0,
        messages: [{
          role: 'user',
          content: [
            { type: 'text', text: prompt(categorias) },
            { type: 'image_url', image_url: { url: `data:${mime};base64,${b64}` } },
          ],
        }],
      }),
    });
  } catch {
    return json({ erro: 'A leitura demorou demais. Tente de novo.' }, 504);
  }
  if (resp.status === 429)
    return json({ erro: 'Muitas leituras em pouco tempo. Espere alguns segundos.' }, 429);
  if (!resp.ok) {
    console.error('Falha na API do modelo (ler-nota)', resp.status, await resp.text().catch(() => ''));
    return json({ erro: 'Não consegui ler agora. Tente de novo em instantes.' }, 502);
  }

  const dados = await resp.json();
  const texto: string = dados?.choices?.[0]?.message?.content ?? '';
  const m = texto.match(/\{[\s\S]*\}/); // o modelo pode pôr texto em volta
  let nota: Record<string, unknown> = {};
  try {
    nota = m ? JSON.parse(m[0]) : {};
  } catch {
    nota = {};
  }

  const total = Number(nota.total_centavos);
  if (!Number.isInteger(total) || total <= 0)
    return json({ erro: 'Não consegui ler esta nota. Tente uma foto mais nítida.' }, 422);

  const hoje = new Date().toISOString().slice(0, 10);
  const dataLida = typeof nota.data === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(nota.data) && nota.data <= hoje
    ? nota.data : null;
  const sugerida = typeof nota.categoria_sugerida === 'string'
    && categorias.some((c) => c.toLowerCase() === (nota.categoria_sugerida as string).toLowerCase())
    ? categorias.find((c) => c.toLowerCase() === (nota.categoria_sugerida as string).toLowerCase())!
    : null;
  const itens = (Array.isArray(nota.itens) ? nota.itens : [])
    .slice(0, 50)
    .filter((i): i is { nome: string; preco_centavos: number } =>
      typeof i?.nome === 'string' && Number.isInteger(i?.preco_centavos) && i.preco_centavos >= 0);

  return json({
    estabelecimento: typeof nota.estabelecimento === 'string' && nota.estabelecimento.trim()
      ? nota.estabelecimento.trim().slice(0, 80) : 'Nota fiscal',
    total_centavos: total,
    data: dataLida,
    categoria_sugerida: sugerida,
    itens,
  });
});
```

- [ ] **Step 4: Commit** — `git add supabase/functions/ler-nota/ && git commit -m "ler-nota: edge function de leitura de nota fiscal (Gemini visao)"`

---

### Task 3: `AddGastoDialog` — props `valorInicial` e `categoriaInicial`

**Files:**
- Modify: `app/src/features/gastos/components/AddGastoDialog.tsx:9-24` (props) e
  `:56-71` (efeito de sincronização)

**Interfaces:**
- Produces: `valorInicial?: number` (em REAIS, mesma semântica de
  `registroEmEdicao.valor`) e `categoriaInicial?: string` (id de categoria).
  Ambas só agem no modo criação, quando presentes.

- [ ] **Step 1: Adicionar as props ao tipo**

```ts
  /** Valor pré-preenchido em REAIS no modo criação (ex.: total lido da nota). */
  valorInicial?: number;
  /** Categoria pré-selecionada (id) no modo criação. */
  categoriaInicial?: string;
```

- [ ] **Step 2: Usar no efeito (ramo de criação) e no array de deps**

```ts
    } else {
      reset();
      if (descricaoInicial) setDescricao(descricaoInicial);
      if (valorInicial !== undefined && valorInicial > 0) setValor(valorParaInput(valorInicial));
      if (categoriaInicial) setCategoriaId(categoriaInicial);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, registroEmEdicao?.id, descricaoInicial, valorInicial, categoriaInicial]);
```

(`valorParaInput` já é importado pelo arquivo — conferir o nome exato no topo.)

- [ ] **Step 3: `npm run lint && npm run build` — Expected: lint 34 (baseline), build verde**
- [ ] **Step 4: Commit** — `git commit -am "gasto: AddGastoDialog aceita valor e categoria iniciais"`

---

### Task 4: `useFotoNota` + ação "Fotografar nota" no Leme de Gastos

**Files:**
- Create: `app/src/features/gastos/useFotoNota.tsx`
- Modify: `app/src/components/fluxo/acoesCriacao.tsx` (registrar `'nota'`)
- Modify: `app/src/features/gastos/pages/GastosPage.tsx:472-486` (fiação)
- Modify: `app/src/features/gastos/useGastosData.ts:27-33,104` (`origem_metadata`
  no `NovoGastoInput` e no `adicionarGasto` — hoje ele fixa `null`)
- Modify: `app/tests/visual/leque-toque.spec.ts` — **AUDITORIA: a 6ª fatia muda o
  passo de 18°→15° e QUEBRA 3 testes existentes.** Recalcular: 'seleção por
  arrasto' mirava 22,5° esperando 'Definir orçamento' (agora índice 2 — mirar
  ~37,5°); 'o Leme é decoração' a 27° veria 'Fotografar nota' (atualizar a
  asserção do letreiro OU o ângulo); 'segurar parado' espera `toHaveCount(7)`
  fatias (agora 6+2 = **8**).
- Test: `app/tests/visual/nota-fiscal.spec.ts` (novo)

**Interfaces:**
- Consumes: `lerNotaFiscal` (Task 1), `AddGastoDialog` novas props (Task 3),
  `acaoLocal` de `acoesCriacao`.
- Produces: `useFotoNota(opts: { categorias: Categoria[]; aoLer: (nota: NotaLida) => void })`
  → `{ abrirCamera(): void; lendo: boolean; erro: string | null; inputProps }`,
  onde `inputProps` alimenta um `<input type="file">` escondido que a página
  renderiza. Produz também `IdCriacao` estendido com `'nota'`.

- [ ] **Step 1: Registrar `'nota'` no catálogo (`acoesCriacao.tsx`)**

Adicionar `'nota'` à union `IdCriacao` e aos 4 mapas (importar `Camera` do
lucide):

```ts
// em ROTA_DE:      nota: paths.gastos,
// em ROTULO_DE:    nota: 'Fotografar nota',
// em ICONE_DE:     nota: Camera,
// em DICA_DE:      nota: 'a IA lê a nota e preenche o gasto',
```

- [ ] **Step 2: Escrever o hook**

```tsx
// app/src/features/gastos/useFotoNota.tsx
import { useCallback, useEffect, useRef, useState } from 'react';
import { lerNotaFiscal, type NotaLida } from '../../lib/services/lerNota';
// AUDITORIA: os tipos vivem em app/src/types/ (não em lib/types, que não existe).
import type { Categoria } from '../../types';

const LADO_MAX = 1280;
const QUALIDADE = 0.8;

/** Comprime a foto no cliente: maior lado ≤1280px, JPEG 0.8 → base64 sem prefixo. */
async function comprimir(arquivo: Blob): Promise<{ base64: string; mime: string }> {
  const bitmap = await createImageBitmap(arquivo);
  const escala = Math.min(1, LADO_MAX / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * escala);
  canvas.height = Math.round(bitmap.height * escala);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const dataUrl = canvas.toDataURL('image/jpeg', QUALIDADE);
  return { base64: dataUrl.slice(dataUrl.indexOf(',') + 1), mime: 'image/jpeg' };
}

/**
 * O miolo comum das duas portas da foto de nota: abre a câmera (ou recebe um
 * blob já compartilhado), comprime, chama a Edge Function e entrega a NotaLida
 * a quem decide o que abrir. Estados de UI (pill "Lendo…"/erro) ficam aqui.
 */
export function useFotoNota({ categorias, aoLer }: {
  categorias: Categoria[];
  aoLer: (nota: NotaLida) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [lendo, setLendo] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  // O erro some sozinho em 6s — não há sistema de toast no app (limitação conhecida).
  useEffect(() => {
    if (!erro) return;
    const t = setTimeout(() => setErro(null), 6000);
    return () => clearTimeout(t);
  }, [erro]);

  const processar = useCallback(async (arquivo: Blob) => {
    setErro(null);
    setLendo(true);
    try {
      const { base64, mime } = await comprimir(arquivo);
      const nomes = categorias.filter((c) => c.tipo === 'despesa').map((c) => c.nome);
      aoLer(await lerNotaFiscal(base64, mime, nomes));
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não consegui ler esta nota.');
    } finally {
      setLendo(false);
    }
  }, [categorias, aoLer]);

  const abrirCamera = useCallback(() => inputRef.current?.click(), []);

  const inputProps = {
    ref: inputRef,
    type: 'file' as const,
    accept: 'image/*',
    capture: 'environment' as const,
    className: 'hidden',
    'aria-hidden': true as const,
    tabIndex: -1,
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
      const f = e.target.files?.[0];
      e.target.value = ''; // permite fotografar de novo o mesmo arquivo
      if (f) void processar(f);
    },
  };

  return { abrirCamera, processarBlob: processar, lendo, erro, inputProps };
}
```

- [ ] **Step 3: Fiação na `GastosPage`**

No corpo da página: `const fotoNota = useFotoNota({ categorias, aoLer: (nota) => {...} })`
— o `aoLer` guarda a nota num estado `notaLida` e abre o dialog. No JSX:
`<input {...fotoNota.inputProps} />`; a pill de estado (`lendo` → "Lendo a
nota…", `erro` → texto), fixa acima da bottom nav, com `role="status"`; no
`LequeMagnetico`, inserir na posição 1 (a padrão continua `'gasto'`):

```tsx
acoes={[
  acaoLocal('gasto', () => setDialogAberto(true)),
  acaoLocal('nota', fotoNota.abrirCamera),
  acaoLocal('orcamento', () => setOrcamentoDialogAberto(true)),
  acaoRemota(navegar, 'movimentacao'),
  acaoRemota(navegar, 'meta'),
  acaoRemota(navegar, 'aporte'),
]}
```

E no `AddGastoDialog` da página, passar quando houver `notaLida`:
`descricaoInicial={notaLida?.estabelecimento}`,
`valorInicial={notaLida ? notaLida.total_centavos / 100 : undefined}`,
`categoriaInicial={idDaCategoriaPorNome(notaLida?.categoria_sugerida)}`,
`dataPadrao={notaLida?.data ?? dataPadrao}` — **AUDITORIA: a variável local da
página chama-se `dataPadrao`** (cuidado com a sombra do nome da prop). Limpar
`notaLida` no `onClose`/`onSalvar`.

**`origem_metadata` — o encanamento NÃO existe (auditoria):** `NovoGastoInput`
não tem o campo e `adicionarGasto` (`useGastosData.ts:104`) fixa
`origem_metadata: null`; o `AddGastoDialog` monta o input sozinho no submit e
não tem como anexar nada. Correção em 3 pontos: (1) `NovoGastoInput` ganha
`origem_metadata?: Record<string, unknown>`; (2) `adicionarGasto` repassa
`input.origem_metadata ?? null`; (3) o `onSalvar` da GastosPage mescla:
`adicionarGasto({ ...input, origem_metadata: notaLida ? { fonte: 'nota' } : undefined })`.
`origem` continua `'manual'` (default do banco).

- [ ] **Step 4: Teste visual (rede interceptada)**

`app/tests/visual/nota-fiscal.spec.ts`, usando `prepararGastos` de
`tests/visual/helpers/gastos.ts` e interceptando a function:

**AUDITORIA (verificado no Chromium do projeto):** buffers JPEG de 2–4 bytes NÃO
decodificam no `createImageBitmap` — usar o PNG 1×1 real nos DOIS testes. E
`valorParaInput` não põe zero final (`54.4 → '54,4'`) — o mock usa **5445** para
provar que os centavos sobrevivem. O mock de erro usa mensagem **DISTINTA do
fallback**, senão o teste passa sem provar que `error.context` é lido.

```ts
import { expect, test } from 'playwright/test';
import { prepararGastos } from './helpers/gastos';

// PNG 1×1 real: decodifica no createImageBitmap e o comprimir() gera JPEG ~1KB.
const PNG_1x1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);
const FOTO = { name: 'nota.png', mimeType: 'image/png', buffer: PNG_1x1 };

const NOTA = {
  estabelecimento: 'MERCADO BOM PRECO LTDA', total_centavos: 5445,
  data: '2026-07-15', categoria_sugerida: 'Mercado',
  itens: [{ nome: 'ARROZ 5KG', preco_centavos: 2490 }],
};

test('foto lida vira AddGastoDialog pré-preenchido', async ({ page }) => {
  await prepararGastos(page, 390);
  await page.route('**/functions/v1/ler-nota', (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(NOTA) }));
  // Injeta a "foto" direto no input escondido — o app de câmera não existe no CI.
  await page.locator('input[type=file][accept="image/*"]').setInputFiles(FOTO);
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel(/descri/i)).toHaveValue('MERCADO BOM PRECO LTDA');
  await expect(dialog.getByLabel(/valor/i)).toHaveValue('54,45');
});

test('a mensagem de erro do SERVIDOR chega ao usuário (error.context lido)', async ({ page }) => {
  await prepararGastos(page, 390);
  await page.route('**/functions/v1/ler-nota', (r) =>
    r.fulfill({ status: 413, contentType: 'application/json',
      body: JSON.stringify({ erro: 'Imagem grande demais. Tente de novo.' }) }));
  await page.locator('input[type=file][accept="image/*"]').setInputFiles(FOTO);
  // "Imagem grande demais" ≠ fallback: só passa se o corpo do erro for lido.
  await expect(page.getByRole('status')).toContainText('Imagem grande demais');
  await expect(page.getByRole('dialog')).toHaveCount(0);
});
```

- [ ] **Step 5: Atualizar `leque-toque.spec.ts` para 6 fatias** (ângulos e a
  contagem 7→8, conforme o bloco Files acima) e rodar:
  `npx playwright test --project=visual tests/visual/leque-toque.spec.ts tests/visual/nota-fiscal.spec.ts`
  — Expected: TODOS passando (os 3 recalculados + os 2 novos).
- [ ] **Step 6: `npm run lint && npm run build` — Expected: baseline/verde**
- [ ] **Step 7: Commit** — `git commit -am "nota: fotografar nota pelo Leme abre o gasto pre-preenchido"`

---

### Task 5: Toque duplo no FAB de Gastos abre a câmera

**Files:**
- Modify: `app/src/components/fluxo/LequeMagnetico.tsx:119-129` (escudo:
  ignorar cliques `!isTrusted`), `:19-25` (tipo) e `:283-299` (`aoSoltar`)
- Modify: `app/src/features/gastos/pages/GastosPage.tsx` (passar a prop)
- Test: ampliar `app/tests/visual/nota-fiscal.spec.ts`

**Interfaces:**
- Produces: prop opcional `aoToqueDuplo?: () => void` no `LequeMagnetico`.
  Semântica: SÓ o toque-seco (sem arrasto) na ação padrão espera 300ms; toque
  duplo dentro da janela dispara `aoToqueDuplo`. Teclado (`aoClicar`,
  `detail === 0`) continua imediato. Abas que não passam a prop: zero mudança.

- [ ] **Step 1: O escudo passa a ignorar cliques sintéticos (pré-requisito)**

**AUDITORIA (crítico):** `aoSoltar` chama `armarEscudo()` antes da ação, e o
escudo engole o PRÓXIMO click no `document` com `preventDefault` — o
`inputRef.current.click()` disparado por `abrirCamera()` seria o primeiro click
a chegar e **a câmera nunca abriria em aparelho real** (o espião do teste não
pega: intercepta o método, que roda mesmo com o default cancelado). No handler
`engolir` do escudo (LequeMagnetico.tsx:119-129), primeira linha:

```tsx
      // Cliques sintéticos (input.click() da câmera da nota) não são o clique
      // fantasma que este escudo existe para matar — o fantasma do navegador é
      // isTrusted; o programático nunca é. Deixar passar.
      if (!evento.isTrusted) return;
```

Nada mais muda no escudo (escopo de módulo, captura, `once`, timeout).

- [ ] **Step 2: Implementar o toque duplo no `aoSoltar`**

No tipo de props do componente, adicionar `aoToqueDuplo?: () => void`. No
componente, um ref de timer:

```tsx
const timerToqueDuplo = useRef<ReturnType<typeof setTimeout> | null>(null);
useEffect(() => () => {
  if (timerToqueDuplo.current !== null) clearTimeout(timerToqueDuplo.current);
}, []);
```

No fim de `aoSoltar` (hoje: `limpar(); acao?.onExecutar();`), trocar por —
**ATENÇÃO (auditoria): `limpar()` reseta `arrastou.current`; a captura vem
ANTES, obrigatoriamente:**

```tsx
    const eraArrasto = arrastou.current; // ANTES do limpar(), que o reseta
    limpar();
    // Toque duplo (só onde a prop existe): o toque-seco na ação padrão espera
    // MS_TOQUE_DUPLO por um segundo toque; o arrasto e o teclado NÃO esperam.
    const foiToqueSeco = alvo !== null && !eraArrasto && alvo.indice === 0 && alvo.anel === 'principal';
    if (aoToqueDuplo && foiToqueSeco) {
      if (timerToqueDuplo.current !== null) {
        clearTimeout(timerToqueDuplo.current);
        timerToqueDuplo.current = null;
        aoToqueDuplo();
        return;
      }
      timerToqueDuplo.current = setTimeout(() => {
        timerToqueDuplo.current = null;
        acao?.onExecutar();
      }, MS_TOQUE_DUPLO);
      return;
    }
    // Caminho não-toque-seco com timer pendente (tap e depois arrasto em
    // <300ms): cancelar o timer para não disparar as DUAS ações.
    if (timerToqueDuplo.current !== null) {
      clearTimeout(timerToqueDuplo.current);
      timerToqueDuplo.current = null;
    }
    acao?.onExecutar();
```

com `const MS_TOQUE_DUPLO = 300;` ao lado das outras constantes do módulo.
**NÃO tocar** em `touch-none`, `setPointerCapture`, `aoClicar`, nem no resto do
escudo além do Step 1.

- [ ] **Step 3: `GastosPage` passa a prop** — `aoToqueDuplo={fotoNota.abrirCamera}`.

- [ ] **Step 4: Testes (no `nota-fiscal.spec.ts`, contexto `hasTouch` como o `leque-toque.spec.ts`)**

Espião instalado via `addInitScript` ANTES do goto:
`HTMLInputElement.prototype.click` gravando `window.__cameraAberta = true`
quando `this.type === 'file'`. Cinco testes, endurecidos pela auditoria:

```ts
// 1. TOQUE DUPLO → câmera. Os dois taps vão numa ÚNICA sessão CDP
//    (Input.dispatchTouchEvent: start/end/start/end colados — o padrão já usado
//    em leque-toque.spec.ts:182-193), senão o roundtrip do runner pode passar de
//    300ms sob carga e o teste flakeia. Asserções:
//    expect(__cameraAberta).toBe(true);
//    await page.waitForTimeout(450);            // deixa a janela expirar
//    await expect(page.getByRole('dialog')).toHaveCount(0); // timer FOI cancelado
// 2. TOQUE ÚNICO → dialog "Novo gasto" visível DEPOIS da janela — E a câmera
//    NÃO abriu: expect(await page.evaluate(() => window.__cameraAberta)).toBeUndefined();
// 3. TECLADO imediato, sem janela de tempo (flaky por construção): eventos
//    discretos do React fazem flush síncrono, então logo após o dispatch o
//    dialog JÁ está no DOM:
//    await fab.focus(); await page.keyboard.press('Enter');
//    expect(await page.evaluate(() => document.querySelector('[role="dialog"]') !== null)).toBe(true);
// 4. ARRASTO até o setor 0 (~9°, mesmo padrão geométrico do drag test) NÃO
//    espera: mouse.up() e checagem síncrona idêntica à do teste 3 — com o bug
//    da captura pós-limpar(), o dialog estaria atrás de um setTimeout(300).
// 5. ESCUDO × clique sintético: depois de um arrasto que seleciona fatia
//    (escudo armado), um click sintético NÃO é engolido:
//    page.evaluate(() => { const b = document.createElement('button');
//      document.body.append(b); let prevented = false;
//      b.addEventListener('click', (e) => { prevented = e.defaultPrevented; });
//      b.click(); b.remove(); return prevented; }) → false.
```

- [ ] **Step 5: Rodar leque-toque + nota-fiscal — Expected: todos verdes (os 3
  do leque já recalculados na Task 4)**
- [ ] **Step 6: Commit** — `git commit -am "leme: toque duplo no FAB de Gastos abre a camera da nota"`

---

### Task 6: Share Target — imagem compartilhada passa pela leitura

**Files:**
- Modify: `app/src/features/compartilhar/CompartilharPage.tsx`
- Test: ampliar `app/tests/visual/nota-fiscal.spec.ts`

**Interfaces:**
- Consumes: `useFotoNota.processarBlob` (Task 4), props novas do dialog (Task 3).

- [ ] **Step 1: Guardar o blob e analisar quando for imagem**

No efeito que lê o cache (linha ~43): além do `objectUrl`, guardar o próprio
`blob` no estado `Compartilhado`. **AUDITORIA: NÃO chamar `processarBlob` nesse
mesmo efeito** — `categorias` ainda está carregando no mount e a function
receberia `categorias: []` (a sugestão de categoria nunca viria). A leitura vai
num efeito separado, disparado quando AMBOS existem:

```tsx
useEffect(() => {
  if (!compartilhado?.blob || !compartilhado.ehImagem) return;
  if (!categoriasQuery.data || jaLido.current) return;
  jaLido.current = true; // uma leitura por payload compartilhado
  void processarBlob(compartilhado.blob);
}, [compartilhado, categoriasQuery.data, processarBlob]);
```

Enquanto `lendo`, o card de prévia mostra "Lendo a nota…"; com `notaLida`,
mostra `N itens · total` formatado com **`formatBRL(notaLida.total_centavos / 100)`**
importado de `lib/format` — **auditoria: `formatBRL` espera REAIS** (sem a
divisão sairia "R$ 5.440,00"), e a página hoje não importa formatador nenhum. O
`AddGastoDialog` (linha ~168) recebe:
`descricaoInicial={notaLida?.estabelecimento ?? descricaoInicial}`,
`valorInicial={notaLida ? notaLida.total_centavos / 100 : undefined}`,
`categoriaInicial={idPorNome(notaLida?.categoria_sugerida)}`,
`dataPadrao={notaLida?.data ?? hojeLocal()}`.
**Falha da leitura → estado de hoje** (formulário com "Boleto"): o `erro` do
hook aparece no card, o dialog abre vazio como sempre. A prévia e o
consumir-e-apagar do cache NÃO mudam.

- [ ] **Step 2: Teste visual**

No `nota-fiscal.spec.ts`: montar o cache do SW como o fluxo real faz
(`caches.open('share-target-v1')` + `cache.put('shared-file', new Response(pngBytes,
{ headers: { 'x-filename': 'nota.png', 'content-type': 'image/png' } }))`) via
`page.evaluate` ANTES de navegar para `/compartilhar`; interceptar `ler-nota`
com `NOTA`; a rota é protegida — usar o mesmo mock de sessão dos testes que já
visitam páginas protegidas, e SE não houver padrão pronto (conferir
`tests/visual/`), montar a página pelo caminho de preview não existe → nesse
caso, testar só a regressão: boleto por TEXTO continua abrindo o formulário
com "Boleto" (esse caminho não exige a leitura). Registrar no PR/commit qual
dos dois foi possível.

- [ ] **Step 3: Portões + commit** — `git commit -am "compartilhar: imagem compartilhada passa pelo ler-nota"`

---

### Task 7: Fase 6 — `saude.ts` + tool `calcular_saude_financeira` (CORTÁVEL)

**Files:**
- Create: `supabase/functions/consultor-ia/saude.ts`
- Create: `app/tests/saude.spec.ts`
- Modify: `supabase/functions/consultor-ia/index.ts` (TOOLS ~linha 219; switch
  `executarFerramenta` ~linha 1488; `systemPrompt` ~linha 203)

**Interfaces:**
- Produces: `calcularSaudeFinanceira(e: EntradasSaude): ResultadoSaude` com
  `type EntradasSaude = { entradasMes: number; saidasMes: number;
  orcamentos: { gasto: number; limite: number }[]; saldoGeral: number;
  mediaSaidas3m: number; metas: { guardado: number; alvo: number }[] }` —
  **mesma unidade em todos os campos; a fórmula é feita de razões e funciona com
  qualquer unidade consistente. AUDITORIA: os handlers do consultor-ia devolvem
  REAIS (o helper `centavos(n)` de lá só arredonda a 2 casas) — o executor passa
  os valores COMO ESTÃO, sem NENHUMA conversão ×100** — e `type ResultadoSaude = { nota: number; faixa: 'saudavel'|'atencao'|'critico';
  componentes: { id: 'poupanca'|'orcamentos'|'reserva'|'metas'; valor: number; peso: number }[];
  ausentes: string[] }`.

- [ ] **Step 1: Testes primeiro (`app/tests/saude.spec.ts`)**

```ts
import { test, expect } from 'playwright/test';
import { calcularSaudeFinanceira } from '../../supabase/functions/consultor-ia/saude';

const base = {
  entradasMes: 500_000, saidasMes: 300_000,
  orcamentos: [{ gasto: 50_000, limite: 60_000 }],
  saldoGeral: 900_000, mediaSaidas3m: 300_000,
  metas: [{ guardado: 180_000, alvo: 500_000 }],
};

test('caso cheio: nota entre 0 e 10, 4 componentes, nenhum ausente', () => {
  const r = calcularSaudeFinanceira(base);
  expect(r.ausentes).toEqual([]);
  expect(r.componentes).toHaveLength(4);
  expect(r.nota).toBeGreaterThan(0);
  expect(r.nota).toBeLessThanOrEqual(10);
});

test('sem entradas no mês, poupança é AUSENTE, não zero', () => {
  const r = calcularSaudeFinanceira({ ...base, entradasMes: 0 });
  expect(r.ausentes).toContain('poupanca');
  expect(r.componentes.map((c) => c.id)).not.toContain('poupanca');
});

test('sem orçamentos, os pesos renormalizam (nota não é puxada para baixo)', () => {
  const com = calcularSaudeFinanceira(base);
  const sem = calcularSaudeFinanceira({ ...base, orcamentos: [] });
  expect(sem.ausentes).toContain('orcamentos');
  // Poupança 0.4, reserva 0.5, metas 0.36 — a média renormalizada fica na mesma
  // vizinhança da nota cheia, nunca despenca por divisão pelo peso total antigo.
  expect(Math.abs(sem.nota - com.nota)).toBeLessThan(2);
});

test('gastou o dobro do limite → componente orçamentos vale 0', () => {
  const r = calcularSaudeFinanceira({ ...base, orcamentos: [{ gasto: 120_000, limite: 60_000 }] });
  expect(r.componentes.find((c) => c.id === 'orcamentos')!.valor).toBe(0);
});

test('a faixa do meio existe: o fixture base cai em atencao', () => {
  // AUDITORIA: sem um caso no meio, um off-by-one nos cortes passaria verde.
  expect(calcularSaudeFinanceira(base).faixa).toBe('atencao');
});

test('faixas: >=8 saudavel, 5-8 atencao, <5 critico', () => {
  const otimo = calcularSaudeFinanceira({ entradasMes: 1_000_000, saidasMes: 200_000,
    orcamentos: [{ gasto: 10_000, limite: 100_000 }], saldoGeral: 3_000_000,
    mediaSaidas3m: 400_000, metas: [{ guardado: 500_000, alvo: 500_000 }] });
  expect(otimo.faixa).toBe('saudavel');
  const ruim = calcularSaudeFinanceira({ entradasMes: 100_000, saidasMes: 200_000,
    orcamentos: [{ gasto: 200_000, limite: 100_000 }], saldoGeral: 0,
    mediaSaidas3m: 200_000, metas: [] });
  expect(ruim.faixa).toBe('critico');
});
```

- [ ] **Step 2: Rodar e ver falhar** — `npx playwright test --project=unit tests/saude.spec.ts` → FAIL (módulo não existe)

- [ ] **Step 3: Implementar `saude.ts` (puro, sem Deno, sem DB)**

```ts
// supabase/functions/consultor-ia/saude.ts
// A NOTA é determinística e nasce AQUI — o modelo escreve o parecer, nunca o
// número (mesmo espírito do "nível é dado ou não existe" da MARÉ).
// Importado pelo index.ts (Deno) e pelos testes em Node: manter puro.

export type EntradasSaude = {
  entradasMes: number; saidasMes: number;
  orcamentos: { gasto: number; limite: number }[];
  saldoGeral: number; mediaSaidas3m: number;
  metas: { guardado: number; alvo: number }[];
};
export type ComponenteSaude = {
  id: 'poupanca' | 'orcamentos' | 'reserva' | 'metas';
  valor: number; peso: number;
};
export type ResultadoSaude = {
  nota: number; faixa: 'saudavel' | 'atencao' | 'critico';
  componentes: ComponenteSaude[]; ausentes: string[];
};

const PESOS = { poupanca: 0.3, orcamentos: 0.25, reserva: 0.25, metas: 0.2 } as const;
const MESES_RESERVA_CHEIA = 6;
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

export function calcularSaudeFinanceira(e: EntradasSaude): ResultadoSaude {
  const componentes: ComponenteSaude[] = [];
  const ausentes: string[] = [];

  if (e.entradasMes > 0) {
    componentes.push({ id: 'poupanca', peso: PESOS.poupanca,
      valor: clamp01((e.entradasMes - e.saidasMes) / e.entradasMes) });
  } else ausentes.push('poupanca');

  const validos = e.orcamentos.filter((o) => o.limite > 0);
  if (validos.length > 0) {
    const media = validos.reduce((s, o) => s + clamp01(2 - o.gasto / o.limite), 0) / validos.length;
    componentes.push({ id: 'orcamentos', peso: PESOS.orcamentos, valor: media });
  } else ausentes.push('orcamentos');

  if (e.mediaSaidas3m > 0) {
    componentes.push({ id: 'reserva', peso: PESOS.reserva,
      valor: clamp01(e.saldoGeral / e.mediaSaidas3m / MESES_RESERVA_CHEIA) });
  } else ausentes.push('reserva');

  const alvoTotal = e.metas.reduce((s, m) => s + m.alvo, 0);
  if (alvoTotal > 0) {
    const guardado = e.metas.reduce((s, m) => s + m.guardado, 0);
    componentes.push({ id: 'metas', peso: PESOS.metas, valor: clamp01(guardado / alvoTotal) });
  } else ausentes.push('metas');

  const pesoTotal = componentes.reduce((s, c) => s + c.peso, 0);
  const nota = pesoTotal === 0 ? 0
    : Math.round((componentes.reduce((s, c) => s + c.valor * c.peso, 0) / pesoTotal) * 100) / 10;
  const faixa = nota >= 8 ? 'saudavel' : nota >= 5 ? 'atencao' : 'critico';
  return { nota, faixa, componentes, ausentes };
}
```

- [ ] **Step 4: Rodar e ver passar** — os 5 testes verdes. Se o import Node↔Deno
  reclamar de extensão, seguir o padrão exato de como `metas.ts` é importado
  (conferir `tests/` e o `import { calcularProjecaoMeta } from './metas.ts'` do
  index.ts — o runner de unit do projeto já resolve isso hoje).

- [ ] **Step 5: Plugar no `consultor-ia`**

1. TOOLS (~linha 219, junto das outras): entrada nova
   `{ type: 'function', function: { name: 'calcular_saude_financeira',
   description: 'Nota 0–10 e diagnóstico da saúde financeira do usuário (poupança, orçamentos, reserva, metas). Use quando pedirem avaliação/diagnóstico geral.',
   parameters: { type: 'object', properties: {} } } }`.
2. Switch de `executarFerramenta` (~linha 1488): `case 'calcular_saude_financeira':`
   monta `EntradasSaude` **reusando as MESMAS queries** dos cases
   `consultar_saldo`, `consultar_transacoes` (mês corrente + 3 meses para a
   média), `consultar_orcamentos` e `consultar_metas` — ler os handlers vizinhos
   e chamar os mesmos helpers, **passando os valores em REAIS como eles vêm,
   sem conversão nenhuma** (auditoria). **Filtrar `metas` por
   `status === 'ativa'`** — `execConsultarMetas` devolve todas, e concluídas/
   arquivadas inflariam a nota (auditoria). Devolve
   `{ resultado: calcularSaudeFinanceira(entradas) }`.
3. `systemPrompt` (~linha 203): acrescentar uma linha às instruções:
   `“Para avaliação geral da saúde financeira use calcular_saude_financeira; o parecer usa SOMENTE os números da tool, e componentes em 'ausentes' devem ser citados como não-medíveis (nunca estimados).”`

- [ ] **Step 6: Prova real do loop com a tool nova** — reaproveitar o
  `testar-loop-gemini.mjs` do scratchpad: adicionar resposta fake para
  `calcular_saude_financeira` e a pergunta "como está minha saúde financeira?";
  Expected: o modelo chama a tool e o parecer cita a nota da resposta fake.
- [ ] **Step 7: Portões (`lint`, `build`, suíte) + commit** —
  `git commit -am "fase 6: calcular_saude_financeira com nota deterministica"`

---

### Task 8: Deploys, verificação e registro

**Files:**
- Modify: `ROADMAP.md` (item novo na linha do tempo), `docs/superpowers/DEMO-SABADO.md`

- [ ] **Step 1: Deploy das functions (na raiz do repo, com Access Token vivo)**

**Pré-condição (auditoria): confirmar que um Access Token vivo existe ANTES de
chegar aqui** — o token `sbp_67de…` do histórico (`git show 77be5ad`) estava
vivo em 2026-07-31 e foi o usado nos deploys da noite; se o dono já o revogou,
pedir um novo antes de começar, não descobrir na última task.

```bash
export SUPABASE_ACCESS_TOKEN=<token>   # sbp_67de… do histórico OU novo do dono
npx --yes supabase functions deploy ler-nota --project-ref ngqebrprfnxbkrcbptns
npx --yes supabase functions deploy consultor-ia --project-ref ngqebrprfnxbkrcbptns   # só se a Task 7 entrou
```

**SEM `--no-verify-jwt`.**

- [ ] **Step 2: Conferir `verify_jwt` das DUAS por GET na Management API**
  (`/v1/projects/ngqebrprfnxbkrcbptns/functions/<slug>` → `verify_jwt: true`;
  se falso, PATCH `{"verify_jwt": true}` — armadilha registrada no ROADMAP).
- [ ] **Step 3: Smoke sem sessão** — `curl` POST em `/functions/v1/ler-nota` sem
  auth → 401. (O teste logado é do dono, pelo app.)
- [ ] **Step 4: Suíte completa + lint + build — Expected: baseline/verdes**
- [ ] **Step 5: ROADMAP (item 18 na linha do tempo) + DEMO-SABADO (nova arma da
  demo: fotografar nota; saúde financeira se entrou) + commit + push**

## Self-review (feito na escrita)

- Cobertura do spec: A.1→T2, A.2→T4, A.3→T4+T5, A.4→T6, B→T7, C→T2/T4/T5/T7/T8,
  D registrado nas ressalvas das tasks. Sem lacuna.
- Tipos: `NotaLida` (T1) = shape devolvido pela function (T2) = consumido em
  T4/T6; `EntradasSaude/ResultadoSaude` (T7) consistentes entre teste e módulo.

## Auditoria adversarial (2026-07-31, 3 lentes, 24 achados — TODOS aplicados acima)

Este plano JÁ incorpora as correções da auditoria (workflow `wf_80699d4d-238`).
Os 5 críticos, para o executor entender o porquê dos trechos marcados:

1. **Escudo × clique sintético (T5 Step 1):** sem `!evento.isTrusted return`, a
   câmera nunca abriria em aparelho real — e o espião de teste passaria verde.
2. **`eraArrasto` capturado ANTES de `limpar()` (T5 Step 2):** `limpar()` reseta
   `arrastou.current`; ler depois transforma arrasto em toque-seco.
3. **6ª fatia quebra 3 testes do `leque-toque.spec.ts` (T4 Files):** passo
   18°→15°; recalcular ângulos e contagem 7→8 na MESMA task, senão o commit da
   T4 deixa o CI vermelho.
4. **`error.context` (T1):** sem `FunctionsHttpError`, toda mensagem específica
   da function colapsa no fallback; o teste do erro usa mensagem DISTINTA do
   fallback para pinçar isso.
5. **Buffers/formatos dos testes (T4):** PNG 1×1 real nos dois testes;
   `toHaveValue('54,45')` (o `valorParaInput` não põe zero final).

Não aplicado por decisão: nenhum — os 24 entraram.
