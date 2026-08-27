# Polimento visual/UX do Volt Empresa (pós nav-retrátil) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fechar 5 frentes de polimento visual/UX do Volt Empresa levantadas pelo dono após a rodada de navegação retrátil: aba Contas marcada como WIP, cabeçalhos consolidados (sem duplicidade Topbar/página), os dois gráficos hand-rolled reconstruídos com `recharts`, e a tela de Hierarquia (Pessoas/Cargo/Setores) redesenhada.

**Architecture:** Dez tarefas, quatro frentes independentes entre si (Contas, Cabeçalhos, os dois gráficos) mais a Hierarquia (3 tarefas dependentes em cadeia: Pessoas → popover compartilhado → Setores, que consome o popover). Um portão `frontend-design` roda **primeiro** (Tarefa 1) porque quatro tarefas posteriores (Contas, Cabeçalhos, popover da Hierarquia, aba Cargo) precisam de valores visuais que nenhum documento ainda fechou — mesmo padrão que a Tarefa 3 do plano de navegação retrátil já validou neste projeto.

**Tech Stack:** React 19 + Tailwind v4 (tokens em `app/src/index.css`) + `recharts` (já instalado, `^3.9.2`, usado em outros gráficos do Pessoal — zero dependência nova) + `lucide-react` + runner do `playwright` (`from 'playwright/test'`, **não** `@playwright/test`).

**Spec:** `docs/superpowers/specs/2026-08-27-hierarquia-polimento-visual-design.md` (Hierarquia — Pessoas/Cargo/Setores/`CriacaoInline`). Os outros 4 itens (Contas, Cabeçalhos, gráfico DRE, gráfico por setor) foram aprovados em conversa de brainstorming (27/08/2026), sem spec próprio — bounded, decisões registradas diretamente nas tarefas abaixo.

## Global Constraints

- **Comandos de qualidade rodam de dentro de `app/`:** `npm run lint` (oxlint, **zero avisos `jsx-a11y`**), `npm run build` (`check:csp && tsc -b && vite build`, TypeScript strict), `npm test` (projetos `unit`, `visual` e `visual-empresa`).
- **Import de teste é `from 'playwright/test'`.** `@playwright/test` não está instalado.
- **Zero dependência nova em `app/package.json`.** `recharts` já está instalado — todo trabalho de gráfico usa ele, nunca outra lib.
- **Nenhuma string de classe copiada de template pronto.** `cn()` deste projeto é `join(' ')` puro (`app/src/components/ui/utils.ts`) — classe da base vence a que você passa, em silêncio.
- **`routes/AppShell.tsx` NÃO deve ser aberto.** É a casca do lado Pessoal, fora do escopo. Nenhum arquivo fora de `app/src/features/empresa/`, `app/src/index.css`, `app/src/components/ui/Badge.tsx` e `app/tests/` é tocado.
- **`PessoasPage` mantém o aviso de recorte por setor** (a frase gerada sobre "acesso no seu setor" / "acesso, sem setor definido") — nenhuma tarefa deste plano toca nisso.
- **Contrato de DOM da navegação não muda:** `<nav data-nav-empresa>`, itens `<a>` filhos diretos, contagem 9 (8 sem `gerir_pessoas`) — a Tarefa 2 só adiciona um LED decorativo, não um novo `<a>`.
- **Commits vão direto no branch de trabalho** (criar via `superpowers:using-git-worktrees` na execução), um por tarefa, formato `tipo(escopo): descricao` em português **sem acento na primeira linha**, terminando com `Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>`. Nada de push nem merge em `master` sem palavra do dono.

---

## Estrutura de arquivos

| Arquivo | Responsabilidade | Tarefa |
|---|---|---|
| `docs/superpowers/plans/2026-08-27-polimento-visual-direcao.md` (novo) | Saída da skill `frontend-design`: hex exato do âmbar, elevação do popover, paleta dos gráficos, direção da aba Cargo. | 1 |
| `app/src/features/empresa/itensDeNavegacao.ts` (modificar) | Campo `emDesenvolvimento?: boolean` em `ItemDeNavegacao`; `Contas` marcada. | 2 |
| `app/src/index.css` (modificar) | Token `--color-warning`/`--warning-soft` (4 blocos de tema); classe `.led-wip` reusando a keyframe `pulso-led`. | 2 |
| `app/src/features/empresa/components/NavEmpresa.tsx` (modificar) | Renderiza o LED no item da nav quando `emDesenvolvimento`. | 2 |
| `app/src/features/empresa/components/PaletaComandos.tsx` (modificar) | Mesmo LED na opção da paleta. | 2 |
| `app/src/features/empresa/pages/ContasPage.tsx` (modificar) | `<h1>` ganha o LED também. | 2 |
| `app/src/features/empresa/components/TopbarEmpresa.tsx` (modificar) | Mostra o nome da PÁGINA atual (não mais saudação por horário) + ícone da nav; nome da empresa como linha pequena. | 3 |
| `app/src/features/empresa/AppShellEmpresa.tsx` (modificar) | Passa rótulo/ícone da página atual para `TopbarEmpresa`. | 3 |
| 8 páginas do Empresa (modificar) | Removem seu `<header><h1>...</h1></header>` próprio (título mudou para a Topbar). | 3 |
| `app/src/features/empresa/components/graficos/CascataDre.tsx` (reescrever) | Waterfall com `recharts` (`computeWaterfallData` + `Bar`/`Rectangle` customizado), sem vazamento. | 4 |
| `app/src/features/empresa/components/paineis/GastoPorSetor.tsx` (modificar) | `BarChart` horizontal do `recharts` no lugar das `<div>` de largura em %. | 5 |
| `app/src/features/empresa/pages/PessoasPage.tsx` (modificar) | Remove duplicidade setor/cargo; `Badge` negativo; botões Desligar/Remover com affordance real. | 6 |
| `app/src/features/empresa/pages/HierarquiaPage.tsx` (modificar) | `CriacaoInline` vira popover ancorado, com foco preso. | 7 |
| `app/src/features/empresa/components/CategoriasDoSetor.tsx` (modificar) | Recebe a criação em um passo (nome+ícone+cor) via a nova prop de `CriacaoInline`. | 8 |
| `docs/ROADMAP-EMPRESA.md` (modificar) | Registro da rodada e dívidas. | 10 |
| `RETOMAR-AQUI.md` (modificar) | Ponteiro de retomada. | 10 |

---

## Tarefa 1: `frontend-design` — direção visual do polimento

**PORTÃO OBRIGATÓRIO, primeira tarefa do plano.** As Tarefas 2, 3, 7, 8 e 9 dependem de valores que nenhum spec fechou ainda (a cor do LED de Contas já foi decidida como âmbar em chat, mas o hex exato é desta tarefa).

**Files:**
- Create: `docs/superpowers/plans/2026-08-27-polimento-visual-direcao.md`

**Interfaces:**
- Consumes: tokens de `.tema-empresa` em `app/src/index.css` (mesmo bloco que a Tarefa 3 do plano de navegação retrátil já usou).
- Produces: valores exatos que as Tarefas 2, 3, 7, 8, 9 copiam sem re-decidir.

- [ ] **Step 1: Invocar a skill**

Invocar `frontend-design` com este briefing:

> Quatro decisões visuais pendentes no Volt Empresa, depois da navegação retrátil: (1) cor exata do LED "em desenvolvimento" — âmbar/aviso, seguindo o padrão do `.led-novra` já existente (`--color-accent` da assinatura, agora precisa de um `--color-warning` equivalente, com contraste AA em claro e escuro, dentro de `.tema-empresa`); (2) o cabeçalho consolidado da Topbar (ícone da página + nome da página como `<h1>`, nome da empresa como linha pequena abaixo) — proporções, peso de fonte, se o ícone muda de tamanho/fundo em relação ao que já existe hoje (ícone da saudação, `size-11` com `bg-accent-soft`); (3) o popover de criação rápida (nome/ícone/cor de setor, ou só nome de cargo/categoria) — elevação (sombra/fundo), largura, como o seletor de ícone e cor se organizam quando aparecem juntos versus quando só o campo de nome aparece; (4) direção geral de polimento da aba Cargo (hoje sem problema pontual nomeado, só "mal estilizada") — usar o mesmo vocabulário visual (`GlassCard`, espaçamento) que `ContasPage`/`DrePage` já usam. **Restrições duras:** zero dependência nova; `cn()` deste projeto é `join(' ')` puro, nenhuma classe de template pronto; `--mare-faixa-lateral` e `--nav-empresa-largura` não são tocadas (fora do escopo desta rodada); popover não pode ter mecanismo de flip/colisão sofisticado — só não vazar do `<main>` nas larguras já testadas.

- [ ] **Step 2: Escrever a direção fechada**

Criar `docs/superpowers/plans/2026-08-27-polimento-visual-direcao.md` com, no mínimo:

1. **`--warning`/`--warning-soft`:** hex exato para os 4 blocos de tema (Pessoal claro/escuro, Empresa claro/escuro), com contraste AA conferido contra `--surface`/`--surface-strong` de cada tema.
2. **Cabeçalho consolidado:** tamanho/peso do `<h1>` do nome da página (herda `text-lg font-extrabold sm:text-xl` que a saudação já usa, ou muda?), tratamento do ícone (mesmo `size-11 bg-accent-soft`, ou o ícone de cada página ganha destaque próprio?), tamanho/cor da linha do nome da empresa.
3. **Popover de criação:** largura fixa ou responsiva; sombra/fundo (`shadow-glass-lg` + `bg-surface-strong`, ou outra combinação já usada em `DrawerDetalhes`/`PaletaComandos` — apontar a fonte exata); layout dos campos ícone+cor quando presentes (grid, lado a lado, empilhado); distância do gatilho (offset em px).
4. **Aba Cargo:** paleta/espaçamento a seguir — pode ser "replica o padrão de `ContasPage`" com justificativa, não precisa reinventar.

O documento também registra o que foi considerado e recusado, no molde dos documentos de design anteriores deste projeto.

- [ ] **Step 3: Commit**

```bash
git add docs/superpowers/plans/2026-08-27-polimento-visual-direcao.md
git commit -m "$(cat <<'EOF'
docs(design): direcao visual do polimento pos nav-retratil

Saida da skill frontend-design: hex do LED de aviso, cabecalho consolidado,
elevacao do popover de criacao rapida, e paleta da aba Cargo.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

## Tarefa 2: Aba Contas — LED "em desenvolvimento"

**Depende da Tarefa 1** (o hex exato do `--warning` vem de lá). Independente das demais. `itensDeNavegacao.ts` já é a fonte única que a barra E a paleta consomem (fechado na rodada anterior) — um campo novo ali propaga para as duas superfícies de graça.

**Files:**
- Modify: `app/src/features/empresa/itensDeNavegacao.ts`
- Modify: `app/src/index.css`
- Modify: `app/src/features/empresa/components/NavEmpresa.tsx`
- Modify: `app/src/features/empresa/components/PaletaComandos.tsx`
- Modify: `app/src/features/empresa/pages/ContasPage.tsx`
- Test: `app/tests/nav-item-wip.spec.ts` (novo)

**Interfaces:**
- Produces: `ItemDeNavegacao.emDesenvolvimento?: boolean`.

- [ ] **Step 1: Escrever o teste que falha**

Criar `app/tests/nav-item-wip.spec.ts` — Node puro, testa só a função `itensParaNav`:

```ts
import { test, expect } from 'playwright/test';
import { itensParaNav } from '../src/features/empresa/itensDeNavegacao';

test('Contas vem marcada como emDesenvolvimento; nenhum outro item vem', () => {
  const itens = itensParaNav(true); // com gerir_pessoas, pega todos os 9
  const contas = itens.find((i) => i.rotulo === 'Contas');
  expect(contas?.emDesenvolvimento).toBe(true);
  const outros = itens.filter((i) => i.rotulo !== 'Contas');
  for (const item of outros) {
    expect(item.emDesenvolvimento, item.rotulo).toBeFalsy();
  }
});
```

Rodar: `cd app && npx playwright test --project=unit tests/nav-item-wip.spec.ts` — esperado: falha, `emDesenvolvimento` não existe no tipo/objeto.

- [ ] **Step 2: Campo novo em `itensDeNavegacao.ts`**

```ts
export interface ItemDeNavegacao {
  para: string;
  rotulo: string;
  Icone: typeof PieChart;
  grupo: GrupoDeNav;
  /**
   * Marca o item como ainda não pronto pra uso real — hoje só `Contas`
   * (a tela existe, tem CRUD, mas `LinhaRapidaLancamento` sempre grava o
   * lançamento na PRIMEIRA conta da lista, sem seletor — empresas com mais
   * de uma conta veem as outras paradas no saldo inicial). Renderiza um LED
   * de aviso na nav, na paleta e no título da própria tela — nada de texto
   * concatenado no rótulo, que quebraria o nome acessível e a busca.
   */
  emDesenvolvimento?: boolean;
}
```

No array de `itensParaNav`, a linha de Contas ganha o campo:

```ts
    { para: paths.empresaContas, rotulo: 'Contas', Icone: Landmark, grupo: 'operacao', emDesenvolvimento: true },
```

- [ ] **Step 3: Token de cor e a classe do LED em `index.css`**

**Leia primeiro `docs/superpowers/plans/2026-08-27-polimento-visual-direcao.md`** (saída da Tarefa 1) — ele já fechou o hex exato de `--warning`/`--warning-soft` para os 4 blocos de tema. Use os valores de lá, não invente.

Dentro de CADA um dos 4 blocos de tema que já declaram `--negative` (Pessoal claro, Pessoal escuro, `.tema-empresa` claro, `.tema-empresa` escuro — usar `grep -n "\-\-negative:" app/src/index.css` para achar as 4 linhas exatas), acrescentar ao lado, com os valores do documento da Tarefa 1:

```css
  --warning: #b45309; /* placeholder de FORMATO -- troque pelo hex real do documento da Tarefa 1, um valor por bloco de tema */
  --warning-soft: rgb(180 83 9 / 0.13); /* idem -- RGB do mesmo hex, alpha 0.13 (mesmo padrão de --negative-soft) */
```

E no bloco `@theme`/`:root` que expõe os `--color-*` (mesmo bloco que expõe `--color-negative: var(--negative)`):

```css
  --color-warning: var(--warning);
  --color-warning-soft: var(--warning-soft);
```

Reaproveitar a keyframe `pulso-led` que já existe (não duplicar):

```css
/* LED de aviso "em desenvolvimento" — mesma keyframe `pulso-led` da
   assinatura NOVRA, cor de aviso em vez da marca. Ver `.led-novra` acima
   para o precedente: só opacity+transform, nunca o texto piscando. */
.led-wip {
  animation: pulso-led 2.8s ease-in-out infinite;
}
```

E no bloco `@media (prefers-reduced-motion: reduce)` que já trata `.led-novra`, acrescentar ao lado:

```css
  .led-wip {
    animation: none;
    opacity: 0.8;
  }
```

- [ ] **Step 4: Renderizar o LED em `NavEmpresa.tsx`**

Em `ItemDaNav`, ao lado do `<span>{rotulo}</span>`:

```tsx
      <span className={recolhida ? 'lg:sr-only' : undefined}>{rotulo}</span>
      {item.emDesenvolvimento && (
        <span
          aria-hidden
          className="led-wip size-[5px] shrink-0 rounded-full bg-warning"
          title="Em desenvolvimento"
        />
      )}
```

`aria-hidden` porque é decoração — o nome acessível do link continua só o rótulo. Não precisa de anúncio a leitor de tela: a tela em si, quando entrarem nela, não tem nenhuma barreira de uso, só está incompleta para múltiplas contas.

- [ ] **Step 5: Mesmo LED na paleta**

Em `PaletaComandos.tsx`, no `useMemo` de `acoes`, o `.map` que gera as ações de navegação ganha o LED junto do rótulo (mesma lógica — ver como o componente renderiza cada opção da lista e acrescente o `<span className="led-wip .../>` ao lado do texto "Ir para Contas").

- [ ] **Step 6: LED no título da `ContasPage`**

```tsx
      <header className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-2">
          <h1 className="text-xl font-bold text-text-primary">Contas</h1>
          <span aria-hidden className="led-wip size-[6px] shrink-0 rounded-full bg-warning" title="Em desenvolvimento" />
        </div>
        <Button onClick={abrirNovaConta} className="shrink-0">
          Nova conta
        </Button>
      </header>
```

⚠️ **A Tarefa 3 (Cabeçalhos consolidados) desfaz este Step 6** — se ela ainda não rodou quando você chegar aqui, tudo bem, é o comportamento esperado; se ela JÁ rodou (plano executado fora de ordem), pule este Step 6 e vá direto para a instrução equivalente na Tarefa 3 Step 5.

- [ ] **Step 7: Rodar o teste e os portões**

```bash
cd app && npx playwright test --project=unit tests/nav-item-wip.spec.ts
cd app && npm run lint && npm run build
cd app && npx playwright test --project=visual-empresa
```

Esperado: teste novo verde; lint sem `jsx-a11y`; build limpo; `visual-empresa` sem quebra (nenhum teste conta `<a>`/opções por texto exato que colidiria com um `<span>` novo — mas rode mesmo assim e confira; se algo quebrar por causa do LED, é porque um seletor de teste usava `getByText('Contas')` exato — ajuste esse teste para `getByRole('link', { name: /Contas/ })` em vez de string exata, nunca remova o LED para o teste passar).

- [ ] **Step 8: Commit**

```bash
git add app/src/features/empresa/itensDeNavegacao.ts app/src/index.css app/src/features/empresa/components/NavEmpresa.tsx app/src/features/empresa/components/PaletaComandos.tsx app/src/features/empresa/pages/ContasPage.tsx app/tests/nav-item-wip.spec.ts
git commit -m "$(cat <<'EOF'
feat(empresa): LED de aviso "em desenvolvimento" na aba Contas

Contas tem CRUD real mas LinhaRapidaLancamento sempre grava na primeira
conta -- empresas com mais de uma ficam com as outras paradas. Campo
emDesenvolvimento em itensDeNavegacao.ts propaga pra nav, paleta e titulo
da tela via LED ambar, reaproveitando a keyframe pulso-led ja usada na
assinatura NOVRA.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

## Tarefa 3: Cabeçalhos consolidados

**Depende da Tarefa 1.** Independente das Tarefas 4-9.

**Files:**
- Modify: `app/src/features/empresa/components/TopbarEmpresa.tsx`
- Modify: `app/src/features/empresa/AppShellEmpresa.tsx`
- Modify: `app/src/features/empresa/pages/PainelPage.tsx:175-178`
- Modify: `app/src/features/empresa/pages/LancamentosPage.tsx:294-299`
- Modify: `app/src/features/empresa/pages/PendenciasPage.tsx:187`
- Modify: `app/src/features/empresa/pages/DrePage.tsx:117-120`
- Modify: `app/src/features/empresa/pages/OrcamentoPage.tsx:29-32`
- Modify: `app/src/features/empresa/pages/ContasPage.tsx` (o header da Tarefa 2 perde o `<h1>`, mantém o LED — ver Step 5)
- Modify: `app/src/features/empresa/pages/AnalisesEmpresaPage.tsx:122-128`
- Modify: `app/src/features/empresa/pages/HierarquiaPage.tsx:157`
- Test: `app/tests/visual-empresa/topbar-titulo.spec.ts` (novo)

**Interfaces:**
- Consumes: `itensParaNav`/`ItemDeNavegacao` (`itensDeNavegacao.ts`), `useLocation` de `react-router-dom`.
- Produces: `TopbarEmpresa` ganha a prop `podeGerirPessoas: boolean` (para resolver o rótulo/ícone corretos via `itensParaNav`).

### O que NÃO muda

`PessoasPage` **não é tocada por esta tarefa** — ela já não tinha `<h1>` duplicado com a Topbar (a rota é `/empresa/pessoas`, que hoje é servida por dentro de `HierarquiaPage`, cujo `<h1>Hierarquia</h1>` É removido; `PessoasPage` mantém seu próprio conteúdo interno, incluindo o aviso de recorte por setor, intocado).

- [ ] **Step 1: Escrever o teste que falha**

Criar `app/tests/visual-empresa/topbar-titulo.spec.ts` (mesmo molde de mocks de `nav-retratil.spec.ts` — sessão falsa, empresa, `espacos_onde_posso`):

```ts
import { expect, test } from 'playwright/test';
import { interceptarPerfilAcesso, interceptarRest } from '../visual/helpers/mock-rest';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';

const EMPRESA_ID = 'empresa-topbar-titulo';

test.beforeEach(async ({ page }) => {
  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [{ id: EMPRESA_ID, nome: 'Empresa Topbar', pessoal: false }]);
  await injetarSessaoFake(page, 'usuario-topbar-titulo');
  await page.setViewportSize({ width: 1280, height: 800 });
});

test('a Topbar mostra o nome da página atual, não uma saudação', async ({ page }) => {
  await page.goto('/empresa/pendencias');
  await expect(page.getByRole('heading', { level: 1, name: 'Pendências' })).toBeVisible();
  await expect(page.getByText('Empresa Topbar')).toBeVisible();
  // A saudação por horário não existe mais em lugar nenhum.
  await expect(page.getByText(/^Bom dia$|^Boa tarde$|^Boa noite$/)).toHaveCount(0);
});

test('a página não desenha seu próprio <h1> — só um <h1> por tela', async ({ page }) => {
  await page.goto('/empresa/pendencias');
  await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
});

test('trocar de rota troca o título da Topbar', async ({ page }) => {
  await page.goto('/empresa/pendencias');
  await expect(page.getByRole('heading', { level: 1, name: 'Pendências' })).toBeVisible();
  await page.goto('/empresa/dre');
  await expect(page.getByRole('heading', { level: 1, name: 'DRE' })).toBeVisible();
});
```

Rodar: `cd app && npx playwright test --project=visual-empresa tests/visual-empresa/topbar-titulo.spec.ts` — esperado: os 3 falham (ainda existe "Bom dia" e 2 `<h1>` por tela).

- [ ] **Step 2: `TopbarEmpresa.tsx` — trocar saudação por título da página**

Apagar `saudacaoPorHorario` e o `useEffect`/`useState` do relógio (não são mais necessários — nada na Topbar depende mais da hora). Importar `itensParaNav`:

```tsx
import { useLocation } from 'react-router-dom';
import { itensParaNav } from '../itensDeNavegacao';
```

Nova prop e lógica de título:

```tsx
export interface TopbarEmpresaProps {
  nomeEmpresa: string;
  podeGerirPessoas: boolean;
  aoBuscar?: () => void;
  aoAbrirNavegacao?: () => void;
}

export function TopbarEmpresa({ nomeEmpresa, podeGerirPessoas, aoBuscar, aoAbrirNavegacao }: TopbarEmpresaProps) {
  const { pathname } = useLocation();
  // A mesma fonte que a barra lateral e a paleta usam -- o título da página
  // nunca pode divergir do rótulo que a pessoa já viu no menu (mesma
  // correção de raiz da Tarefa 2/paleta do plano de navegação retrátil).
  const itemAtual = itensParaNav(podeGerirPessoas).find((item) => pathname.startsWith(item.para));
  const TituloIcone = itemAtual?.Icone;
  const tituloDaPagina = itemAtual?.rotulo ?? 'Empresa';
```

Substituir o bloco do `<span aria-hidden>`+`<h1>`+`<p>` (que hoje usa `IconeSaudacao`/`saudacao`/`nomeEmpresa`):

```tsx
      <div className="mr-auto flex items-center gap-3.5">
        <span
          aria-hidden
          className="flex size-11 shrink-0 items-center justify-center rounded-glass-sm bg-accent-soft text-accent-strong"
        >
          {TituloIcone && <TituloIcone size={21} />}
        </span>
        <div>
          <h1 className="m-0 text-lg font-extrabold tracking-tight text-text-primary sm:text-xl">
            {tituloDaPagina}
          </h1>
          <p className="m-0 mt-0.5 text-[13px] text-text-secondary">{nomeEmpresa}</p>
        </div>
      </div>
```

⚠️ **Se a Tarefa 1 tiver fechado valores diferentes** para tamanho de fonte/ícone neste bloco, use os dela — o bloco acima é o "de partida", herdado 1:1 do que a saudação já tinha (mesma classe, só trocando o conteúdo).

`pathname.startsWith(item.para)` cobre sub-rotas (ex.: `/empresa/lancamentos?novo=1` continua batendo com `/empresa/lancamentos`). A ordem de checagem importa pouco aqui porque os `para` de `itensParaNav` não têm prefixo um do outro (cada rota é um segmento próprio) — **exceto** `/empresa` sozinho, que não é o `para` de nenhum item (todos têm um segundo segmento: `/empresa/painel`, `/empresa/lancamentos` etc.), então não há colisão.

- [ ] **Step 3: `AppShellEmpresa.tsx` passa `podeGerirPessoas`**

No ponto onde `<TopbarEmpresa nomeEmpresa={...} aoBuscar={...} aoAbrirNavegacao={...} />` é renderizado, acrescentar:

```tsx
        <TopbarEmpresa
          nomeEmpresa={empresaDoUsuario.nome}
          podeGerirPessoas={podeGerirPessoas}
          aoBuscar={() => setPaletaAberta(true)}
          aoAbrirNavegacao={() => setGavetaAberta(true)}
        />
```

(`podeGerirPessoas` já existe como variável na casca — é a mesma que `NavEmpresa` e `PaletaComandos` já recebem.)

- [ ] **Step 4: Remover o `<header><h1>` de 7 páginas**

Cada uma perde só o bloco de cabeçalho — o resto do JSX (o que vem depois) fica igual.

`PainelPage.tsx` — remove o `<header>...</header>` inteiro (linhas 175-178):
```tsx
    <div data-painel className="flex flex-col gap-6 p-6 lg:p-8">
      {/* header removido -- título vem da Topbar (AppShellEmpresa) */}

      {algumErro ? (
```

`PendenciasPage.tsx` — remove só a linha do `<h1>` (187), sem wrapper pra tirar junto.

`DrePage.tsx` — remove o `<header>...</header>` (117-120).

`OrcamentoPage.tsx` — remove o `<header>...</header>` (29-32).

`AnalisesEmpresaPage.tsx` — remove só o `<div>` interno com `<h1>`+`<Eyebrow>` (122-128), mas o `<SeletorJanela>` irmão (que estava em `justify-between` com o `<div>`) **continua**, agora sozinho:
```tsx
      <header className="flex flex-wrap items-start justify-end gap-4">
        <SeletorJanela janela={janela} aoMudar={setJanela} />
      </header>
```
(troca `justify-between` por `justify-end` já que só sobrou um filho à direita.)

`LancamentosPage.tsx` — o `<header data-lancamentos-acoes>` tinha `<div><h1>Lançamentos</h1></div>` como único filho (a Tarefa 1 do plano de nav-retrátil já tinha simplificado a linha 3 dali). Sem o `<h1>`, o `<div>` fica vazio — remove o `<div>` inteiro. Se o `<header>` ficar sem filho nenhum, remove o `<header>` também; confira o JSX real antes de decidir (pode haver outro elemento irmão que esta descrição não capturou).

`HierarquiaPage.tsx` — remove só a linha do `<h1>` (157).

- [ ] **Step 5: `ContasPage.tsx` perde o `<h1>`, mantém o LED**

O header desta tarefa (Tarefa 2, Step 6) tinha `<h1>Contas</h1>` + LED dentro de um `<div className="flex items-center gap-2">`. Remove só o `<h1>`, o LED fica sozinho ao lado de nada — **decisão explícita:** neste caso específico, o LED perde o sentido sem o texto ao lado (ninguém entende um pontinho colorido sozinho). Mova o LED para dentro do `<h1>` da Topbar via um mecanismo novo: `TopbarEmpresa` (Step 2) ganha uma checagem extra —

```tsx
          <h1 className="m-0 flex items-center gap-2 text-lg font-extrabold tracking-tight text-text-primary sm:text-xl">
            {tituloDaPagina}
            {itemAtual?.emDesenvolvimento && (
              <span aria-hidden className="led-wip size-[6px] shrink-0 rounded-full bg-warning" title="Em desenvolvimento" />
            )}
          </h1>
```

Isso substitui o Step 6 da Tarefa 2 por completo — se a Tarefa 2 já rodou e commitou aquele header próprio, esta tarefa desfaz aquele trecho específico (o `<h1>` some, o LED muda de lugar). Documentar essa correção no relatório desta tarefa.

- [ ] **Step 6: Rodar o teste novo até verde**

```bash
cd app && npx playwright test --project=visual-empresa tests/visual-empresa/topbar-titulo.spec.ts
```

- [ ] **Step 7: Rodar a suíte inteira de empresa**

```bash
cd app && npx playwright test --project=visual-empresa
cd app && npx playwright test --project=visual --workers=1
```

Esperado: verde. Testes que contam `getByRole('heading', { level: 1 })` por página específica podem quebrar se esperavam o `<h1>` antigo — ajuste-os para procurar na Topbar (agora fora do `<Outlet/>`), nunca reintroduza o `<h1>` da página para o teste passar.

- [ ] **Step 8: Portões**

```bash
cd app && npm run lint && npm run build
```

- [ ] **Step 9: Commit**

```bash
git add app/src/features/empresa/components/TopbarEmpresa.tsx app/src/features/empresa/AppShellEmpresa.tsx app/src/features/empresa/pages app/tests/visual-empresa/topbar-titulo.spec.ts
git commit -m "$(cat <<'EOF'
refactor(empresa): consolida cabecalho -- Topbar mostra o titulo da pagina

A saudacao por horario ("Bom dia") e o <h1> proprio de cada pagina eram
redundantes -- duas linhas de titulo empilhadas. A Topbar agora le
itensDeNavegacao.ts (mesma fonte da nav/paleta) e mostra o nome da pagina
atual com o icone correspondente; nome da empresa vira a linha pequena.
As 8 paginas param de desenhar seu proprio header.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

## Tarefa 4: Gráfico do DRE — reconstrução com `recharts`

Independente das demais. Reescreve `CascataDre.tsx` do zero usando o padrão oficial de waterfall chart do Recharts (`computeWaterfallData` + `Bar` customizado via `Rectangle`), adaptado aos três degraus reais do modelo de dados (Receita → Despesas → Resultado).

**Files:**
- Modify: `app/src/features/empresa/components/graficos/CascataDre.tsx` (reescrita quase total — mantém a assinatura pública `CascataDreProps`)
- Test: `app/tests/visual-empresa/cascata-dre.spec.ts` (novo)

**Interfaces:**
- Consumes: `formatBRL`/`formatBRLCompacto`/`formatPercent` (`lib/format.ts`); `ChartTooltipRow`/`ChartTooltipShell` (`components/charts/ChartTooltip.tsx` — reusar se o layout do tooltip do `recharts` permitir; se não couber, o tooltip customizado do `recharts` pode desenhar por conta própria, mas reaproveitando as mesmas classes visuais que `ChartTooltipShell` já usa, não inventando um novo vocabulário).
- Produces: `export interface CascataDreProps { receita: number; despesa: number }` — **assinatura pública não muda**, `DrePage.tsx:135` continua chamando `<CascataDre receita={...} despesa={...} />` sem alteração.

### O defeito que esta tarefa fecha

`CascataDre.tsx` hoje é SVG puro com geometria calculada à mão (`viewBox` fixo `560×260`, função `y()` de escala manual) e `className="overflow-visible"` explícito no `<svg>`. Quando um valor é grande o bastante para o rótulo de texto (`topo - 8`) calcular uma posição fora do `viewBox`, o texto **vaza visualmente** para fora da área do gráfico — é exatamente o `overflow-visible` que permite isso.

- [ ] **Step 1: Escrever o teste que falha**

Criar `app/tests/visual-empresa/cascata-dre.spec.ts` (mesmo molde de sessão falsa de `nav-retratil.spec.ts`, navegando para `/empresa/dre` com transações mockadas que produzam receita/despesa GRANDES o bastante pra ter vazado no componente antigo):

```ts
import { expect, test } from 'playwright/test';
import { interceptarPerfilAcesso, interceptarRest } from '../visual/helpers/mock-rest';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';

const EMPRESA_ID = 'empresa-cascata-dre';

test.beforeEach(async ({ page }) => {
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [{ id: EMPRESA_ID, nome: 'Empresa Cascata', pessoal: false }]);
  // Transações com valores grandes o bastante para expor vazamento de texto
  // no componente SVG antigo (a régua de rótulo do "topo" saía do viewBox).
  await interceptarRest(page, 'transacoes', [
    { id: 't1', tipo: 'entrada', valor: 987654.32, categoria_id: null, conta_id: 'c1', criado_em: new Date().toISOString() },
    { id: 't2', tipo: 'saida', valor: 123456.78, categoria_id: null, conta_id: 'c1', criado_em: new Date().toISOString() },
  ]);
  await injetarSessaoFake(page, 'usuario-cascata-dre');
  await page.setViewportSize({ width: 1280, height: 800 });
});

test('a cascata do DRE não deixa nenhum texto fora dos limites do próprio SVG', async ({ page }) => {
  await page.goto('/empresa/dre');
  const svg = page.locator('svg[aria-label*="Cascata da DRE"]');
  await expect(svg).toBeVisible();

  const caixaSvg = await svg.boundingBox();
  expect(caixaSvg).not.toBeNull();

  const textos = svg.locator('text');
  const total = await textos.count();
  expect(total).toBeGreaterThan(0);
  for (let i = 0; i < total; i += 1) {
    const caixaTexto = await textos.nth(i).boundingBox();
    if (!caixaTexto) continue; // texto sr-only/fora do fluxo não tem caixa — ok
    expect(caixaTexto.y, `texto ${i} acima do svg`).toBeGreaterThanOrEqual(caixaSvg!.y - 2);
    expect(
      caixaTexto.y + caixaTexto.height,
      `texto ${i} abaixo do svg`,
    ).toBeLessThanOrEqual(caixaSvg!.y + caixaSvg!.height + 2);
  }
});

test('os três degraus (Receita, Despesas, Resultado) aparecem com os valores certos', async ({ page }) => {
  await page.goto('/empresa/dre');
  await expect(page.getByText('Receita')).toBeVisible();
  await expect(page.getByText('Despesas')).toBeVisible();
  await expect(page.getByText('Resultado')).toBeVisible();
});
```

Rodar: `cd app && npx playwright test --project=visual-empresa tests/visual-empresa/cascata-dre.spec.ts` — esperado: o primeiro teste falha (algum `text` vaza) ou o segundo falha se a rota/mocks não baterem com a real — ajuste os mocks conforme a interceptação real de `DrePage` (conferir `interceptarRest`/nomes de tabela usados em outros specs de `visual-empresa/` que testam `/empresa/dre`, ex. `hierarquia-autoridade.spec.ts` ou similar, para copiar o padrão exato de mock de transações).

- [ ] **Step 2: Reescrever `CascataDre.tsx`**

```tsx
import { Bar, BarChart, CartesianGrid, Rectangle, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { BarProps } from 'recharts';
import { formatBRL, formatBRLCompacto, formatPercent } from '../../../../lib/format';
import { ChartTooltipRow, ChartTooltipShell } from '../../../../components/charts/ChartTooltip';

export interface CascataDreProps {
  receita: number;
  despesa: number;
}

interface DegrauCru {
  nome: string;
  valor: number;
  isTotal?: boolean;
}

interface Degrau extends DegrauCru {
  faixa: [number, number];
}

/**
 * Adapta o padrão oficial de waterfall chart do Recharts
 * (recharts.github.io/en-US/examples/Waterfall) para os TRÊS degraus reais
 * do modelo de dados (`lib/agregacao.ts`, `resultado()`): Receita → Despesas
 * → Resultado. Não existe bucket "custos" separado no banco — só
 * `entrada`/`saida` — então não há um 4º degrau aqui.
 */
function computeWaterfallData(cru: readonly DegrauCru[]): Degrau[] {
  let corrente = 0;
  return cru.map((d) => {
    let de: number;
    let ate: number;
    if (d.isTotal) {
      de = Math.min(0, d.valor);
      ate = Math.max(0, d.valor);
    } else if (d.valor >= 0) {
      de = corrente;
      ate = corrente + d.valor;
    } else {
      de = corrente + d.valor;
      ate = corrente;
    }
    if (!d.isTotal) corrente += d.valor;
    return { ...d, faixa: [de, ate] };
  });
}

/** Verde pro ganho, vermelho pra perda, indigo pra Receita (não é ganho nem
 * perda -- é a entrada da cascata), positivo/negativo pro Resultado conforme
 * o sinal -- mesma semântica de cor que a versão SVG anterior já usava. */
function corDoDegrau(d: Degrau): string {
  if (d.isTotal) return d.valor >= 0 ? 'var(--color-positive)' : 'var(--color-negative)';
  if (d.nome === 'Receita') return 'var(--color-accent)';
  return 'var(--color-negative)';
}

function BarraDaCascata(props: BarProps & { payload?: Degrau }) {
  const cor = props.payload ? corDoDegrau(props.payload) : 'var(--color-accent)';
  return <Rectangle {...props} fill={cor} radius={[6, 6, 6, 6]} />;
}

function TooltipDaCascata({
  active,
  payload,
  receita,
}: {
  active?: boolean;
  payload?: Array<{ payload: Degrau }>;
  receita: number;
}) {
  if (!active || !payload?.length) return null;
  const d = payload[0]!.payload;
  return (
    <ChartTooltipShell>
      <p className="mb-1.5 font-semibold text-text-primary">{d.nome}</p>
      <ChartTooltipRow
        cor={corDoDegrau(d)}
        rotulo="Valor"
        valor={formatBRL(d.valor)}
        secundario={receita > 0 ? `${formatPercent(Math.abs(d.valor) / receita)} da receita` : '—'}
      />
    </ChartTooltipShell>
  );
}

export function CascataDre({ receita, despesa }: CascataDreProps) {
  const resultado = receita - despesa;
  const dados = computeWaterfallData([
    { nome: 'Receita', valor: receita },
    { nome: 'Despesas', valor: -despesa },
    { nome: 'Resultado', valor: resultado, isTotal: true },
  ]);

  const ariaLabel = `Cascata da DRE: receita de ${formatBRL(receita)}, despesas de ${formatBRL(
    despesa,
  )}, resultado de ${formatBRL(resultado)}.`;

  return (
    <div role="img" aria-label={ariaLabel} className="h-[260px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={dados} margin={{ top: 24, right: 12, bottom: 8, left: 46 }}>
          <CartesianGrid vertical={false} stroke="var(--color-border-glass)" />
          <XAxis
            dataKey="nome"
            tickLine={false}
            axisLine={false}
            tick={{ fill: 'var(--color-text-secondary)', fontSize: 11 }}
          />
          <YAxis
            tickLine={false}
            axisLine={false}
            tickFormatter={(v: number) => formatBRLCompacto(Math.abs(v))}
            tick={{ fill: 'var(--color-text-muted)', fontSize: 9.5 }}
            width={40}
          />
          <Tooltip content={<TooltipDaCascata receita={receita} />} cursor={{ fill: 'var(--color-surface-hover)' }} />
          <Bar dataKey="faixa" shape={BarraDaCascata} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>

      {/* Resumo acessível: leitor de tela lê a tabela, não o SVG do gráfico. */}
      <table className="sr-only" aria-label="Cascata da DRE: receita, despesas e resultado">
        <thead>
          <tr>
            <th>Degrau</th>
            <th>Valor</th>
            <th>% da receita</th>
          </tr>
        </thead>
        <tbody>
          {dados.map((d) => (
            <tr key={d.nome}>
              <td>{d.nome}</td>
              <td>{formatBRL(d.valor)}</td>
              <td>{receita > 0 ? formatPercent(Math.abs(d.valor) / receita) : '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
```

**Desvios deliberados do componente anterior, registrados:**
- A animação de entrada (dupla `requestAnimationFrame`, barras "nascendo" de baixo) **sai**. `recharts` tem `isAnimationActive`, mas o efeito de entrada elaborado do SVG anterior era feito à mão para imitar o protótipo; replicá-lo com `recharts` exigiria `isAnimationActive={true}` (que já respeita `prefers-reduced-motion` só parcialmente — confira no `recharts` instalado) ou reimplementar a mesma técnica por cima do `recharts`, o que é trabalho considerável para um efeito cosmético que não fazia parte da reclamação original (vazamento de números). Se o dono sentir falta, é um ajuste pequeno e isolado depois.
- Os **fios tracejados** conectando o fim de um degrau ao início do próximo (o efeito "escada" visual) **saem** — o padrão oficial do Recharts não os tem, e adicioná-los exigiria uma camada de desenho customizada por cima do `BarChart` (um `Line`/`Customized` adicional lendo as posições X/Y calculadas pelo próprio Recharts, que não são triviais de acessar de fora). Os degraus continuam legíveis pela cor + posição vertical relativa, só sem o fio ligando visualmente um ao outro. Registrar como dívida se o dono achar que faz falta.
- A **zona de hover cobrindo a coluna inteira** (que o SVG anterior desenhava à mão) é substituída pelo `<Tooltip>` nativo do Recharts, que já cobre a área da barra + um `cursor` de destaque no fundo (`cursor={{ fill: ... }}`) — comportamento equivalente, mecanismo diferente.

- [ ] **Step 3: Rodar o teste até verde**

```bash
cd app && npx playwright test --project=visual-empresa tests/visual-empresa/cascata-dre.spec.ts
```

Se o teste de vazamento ainda pegar algo, confira o `margin` do `BarChart` — `left: 46` precisa ser largo o bastante para o maior rótulo do eixo Y (`formatBRLCompacto`) não cortar; ajuste o número, não remova o teste.

- [ ] **Step 4: Rodar a suíte de DRE e os portões**

```bash
cd app && npx playwright test --project=visual-empresa --grep "dre|Dre|DRE"
cd app && npm run lint && npm run build
```

- [ ] **Step 5: Commit**

```bash
git add app/src/features/empresa/components/graficos/CascataDre.tsx app/tests/visual-empresa/cascata-dre.spec.ts
git commit -m "$(cat <<'EOF'
fix(empresa): reconstroi a cascata do DRE com recharts -- sem vazamento

O SVG feito a mao tinha overflow-visible e calculo de posicao manual --
valores grandes empurravam o rotulo de texto pra fora do viewBox. Adapta o
exemplo oficial de waterfall chart do Recharts (computeWaterfallData) aos
tres degraus reais do modelo (Receita -> Despesas -> Resultado). ResponsiveContainer
+ margens corretas eliminam o vazamento por design.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

## Tarefa 5: Gráfico "por setor" (Painel Hub 1.2) — `recharts`

Independente das demais.

**Files:**
- Modify: `app/src/features/empresa/components/paineis/GastoPorSetor.tsx`
- Test: `app/tests/visual-empresa/gasto-por-setor-grafico.spec.ts` (novo)

**Interfaces:**
- Consumes: `gastoPorSetor` (`lib/agregacao.ts` — não muda), `useSetores`/`useMeuVinculo` (não mudam).
- Produces: assinatura pública de `GastoPorSetor` **não muda** — mesmas props (`espacoId`, `itens`, `itensPending`, `itensError`, `mesLabel`).

### Risco nomeado: o card inteiro é um `<Link>`

`GastoPorSetor` hoje é um `<Link to={paths.empresaLancamentos}>` que envolve TODO o conteúdo — clicar em qualquer lugar do card navega para Lançamentos. Trocar as `<div>` de barra por um `BarChart` interativo do `recharts` (com `Tooltip` no hover) **mantém esse comportamento**: o `Tooltip` do Recharts só reage a `mouseover`/`mousemove` (não intercepta `click`), então clicar em qualquer parte do gráfico — inclusive uma barra — ainda dispara a navegação do `<Link>` por cima. Não há necessidade de `event.stopPropagation()` nem de tornar as barras não-clicáveis. Isso é assumido pela implementação abaixo; se o teste do Step 3 revelar o contrário (Recharts capturando o clique antes do `<Link>`), pare e registre como achado — não silencie removendo o `<Link>` do card sem avisar.

- [ ] **Step 1: Escrever o teste que falha**

Criar `app/tests/visual-empresa/gasto-por-setor-grafico.spec.ts`:

```ts
import { expect, test } from 'playwright/test';
import { interceptarPerfilAcesso, interceptarRest } from '../visual/helpers/mock-rest';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';

const EMPRESA_ID = 'empresa-gasto-setor-grafico';

test.beforeEach(async ({ page }) => {
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [{ id: EMPRESA_ID, nome: 'Empresa Setor Grafico', pessoal: false }]);
  await interceptarRest(page, 'setores', [
    { id: 's1', nome: 'Comercial', espaco_id: EMPRESA_ID },
    { id: 's2', nome: 'Operações', espaco_id: EMPRESA_ID },
  ]);
  await interceptarRest(page, 'transacoes', [
    { id: 't1', tipo: 'saida', valor: 3000, setor_id: 's1', criado_em: new Date().toISOString() },
    { id: 't2', tipo: 'saida', valor: 1000, setor_id: 's2', criado_em: new Date().toISOString() },
  ]);
  await injetarSessaoFake(page, 'usuario-gasto-setor-grafico');
  await page.setViewportSize({ width: 1280, height: 800 });
});

test('o painel "por setor" mostra um gráfico de barras com tooltip, não divs de largura fixa', async ({ page }) => {
  await page.goto('/empresa/painel');
  const painel = page.getByTestId('gasto-por-setor');
  await expect(painel).toBeVisible();

  // Barras do recharts são <rect> dentro de um <svg>, não mais <div style="width">.
  const barras = painel.locator('svg .recharts-bar-rectangle, svg rect');
  await expect(barras.first()).toBeVisible();

  await barras.first().hover();
  await expect(page.locator('.recharts-tooltip-wrapper, [role="tooltip"]')).toBeVisible();
});

test('clicar no gráfico ainda navega para Lançamentos (o card continua um link)', async ({ page }) => {
  await page.goto('/empresa/painel');
  const painel = page.getByTestId('gasto-por-setor');
  const barra = painel.locator('svg rect').first();
  await barra.click({ force: true });
  await expect(page).toHaveURL(/\/empresa\/lancamentos$/);
});
```

Rodar: `cd app && npx playwright test --project=visual-empresa tests/visual-empresa/gasto-por-setor-grafico.spec.ts` — esperado: falha (ainda são `<div>`).

- [ ] **Step 2: Reescrever o corpo do painel com `BarChart` horizontal**

Substituir o `<ul>...</ul>` (linhas 127-150) por:

```tsx
import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
// (acrescentar ao import já existente de 'recharts' -- ou criar um novo se
// este arquivo ainda não importa nada de lá)
```

```tsx
        <div className="h-[max(180px,--spacing(--linhas)*40px)]" style={{ height: `${Math.max(180, linhas.length * 40)}px` }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              layout="vertical"
              data={linhas.map((l) => ({
                nome: nomeDoSetor(l.setorId, setoresQuery.data, setoresQuery.isPending),
                valor: l.total,
                percentual: totalCent > 0 ? (Math.round(l.total * 100) / totalCent) * 100 : 0,
              }))}
              margin={{ top: 4, right: 16, bottom: 4, left: 4 }}
            >
              <XAxis type="number" hide domain={[0, 'dataMax']} />
              <YAxis
                type="category"
                dataKey="nome"
                width={110}
                tickLine={false}
                axisLine={false}
                tick={{ fill: 'var(--color-text-primary)', fontSize: 11 }}
              />
              <Tooltip
                cursor={{ fill: 'var(--color-surface-hover)' }}
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const p = payload[0]!.payload as { nome: string; valor: number; percentual: number };
                  return (
                    <div className="rounded-glass-sm border border-border-glass bg-surface-strong px-3 py-2 text-xs shadow-glass-lg">
                      <p className="font-semibold text-text-primary">{p.nome}</p>
                      <p className="text-text-secondary">
                        {formatBRL(p.valor)} · {p.percentual.toFixed(0)}%
                      </p>
                    </div>
                  );
                }}
              />
              <Bar dataKey="valor" radius={[0, 6, 6, 0]} isAnimationActive={false}>
                {linhas.map((l) => (
                  <Cell key={l.setorId ?? 'sem-setor'} fill="var(--color-accent-soft)" stroke="var(--color-accent)" strokeWidth={1} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
```

Isso substitui a lista de `<li>` inteira. O texto de valor/percentual que antes ficava numa linha própria acima da barra (`{formatBRL(l.total)} · {percentual.toFixed(0)}%`) passa a viver só no tooltip — os NOMES dos setores continuam sempre visíveis (eixo Y), o valor aparece ao passar o mouse/focar. Se isso for uma perda de informação inaceitável (valores só visíveis no hover, não digitáveis por teclado sem foco na barra), registre como achado ao rodar o Step 3 — o `Tooltip` do Recharts não é acessível por teclado por padrão, e este componente antes mostrava todos os valores sempre. **Mitigação mínima obrigatória:** manter uma tabela `sr-only` (mesmo padrão de `CascataDre.tsx`, Tarefa 4) com nome/valor/percentual de cada linha, para leitor de tela e para quem quiser os números sem depender de hover.

Acrescentar a tabela `sr-only` logo abaixo do `<div>` do gráfico:

```tsx
        <table className="sr-only" aria-label="Gasto por setor, valores e percentual do total">
          <thead>
            <tr><th>Setor</th><th>Valor</th><th>% do total</th></tr>
          </thead>
          <tbody>
            {linhas.map((l) => {
              const nome = nomeDoSetor(l.setorId, setoresQuery.data, setoresQuery.isPending);
              const centavos = Math.round(l.total * 100);
              const percentual = totalCent > 0 ? (centavos / totalCent) * 100 : 0;
              return (
                <tr key={l.setorId ?? 'sem-setor'}>
                  <td>{nome}</td>
                  <td>{formatBRL(l.total)}</td>
                  <td>{percentual.toFixed(0)}%</td>
                </tr>
              );
            })}
          </tbody>
        </table>
```

- [ ] **Step 3: Rodar o teste até verde, confirmando o risco do `<Link>`**

```bash
cd app && npx playwright test --project=visual-empresa tests/visual-empresa/gasto-por-setor-grafico.spec.ts
```

Se o teste de clique-ainda-navega falhar (Recharts capturando o evento antes do `<Link>`), **pare** — não force com `stopPropagation` inverso nem outro workaround sem entender a causa; registre o achado no relatório da tarefa para o controlador decidir.

- [ ] **Step 4: Rodar a suíte do Painel e os portões**

```bash
cd app && npx playwright test --project=visual-empresa --grep "painel|Painel|setor|Setor"
cd app && npm run lint && npm run build
```

- [ ] **Step 5: Commit**

```bash
git add app/src/features/empresa/components/paineis/GastoPorSetor.tsx app/tests/visual-empresa/gasto-por-setor-grafico.spec.ts
git commit -m "$(cat <<'EOF'
feat(empresa): grafico "por setor" (1.2) vira BarChart do recharts

As <div> de largura em % (sem legenda, sem tooltip) viram um BarChart
horizontal com tooltip real. Tabela sr-only preserva os valores sempre
disponiveis a leitor de tela (o tooltip do recharts nao e navegavel por
teclado). O card continua um <Link> unico para Lancamentos -- o tooltip
so reage a hover, nao intercepta o clique.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

## Tarefa 6: Pessoas — remove duplicidade, badge negativo, botões com affordance

**Depende da Tarefa 1** (cor/classes exatas de botão vêm de lá, se o documento tiver algo específico para isto — senão, usa o padrão de `ContasPage.tsx` já citado no spec). Independente das Tarefas 3, 4, 5, 7, 8, 9.

**Files:**
- Modify: `app/src/features/empresa/pages/PessoasPage.tsx:238-260` (setor), `:261-283` (cargo), `:284-315` (badge + botões)
- Test: `app/tests/visual-empresa/pessoas-acoes.spec.ts` (novo)

- [ ] **Step 1: Escrever o teste que falha**

Criar `app/tests/visual-empresa/pessoas-acoes.spec.ts` (mesmo molde de sessão falsa + `useMeuVinculo` como dono, para `podeAdministrar` ser `true` — conferir o mock de `membros_do_espaco`/`vinculos` que testes existentes de Pessoas já usam, ex. `hierarquia-autoridade.spec.ts`, e copiar o padrão exato):

```ts
test('setor/cargo aparecem só uma vez (no select), sem texto duplicado acima', async ({ page }) => {
  await page.goto('/empresa/pessoas');
  const linha = page.getByRole('row', { name: /NomeDoMembroMockado/ }); // ajustar ao nome real do fixture
  // Só um elemento mostrando o setor: o <select>. Nenhum <span> de texto solto ao lado.
  await expect(linha.getByRole('combobox', { name: /Trocar setor/ })).toBeVisible();
  await expect(linha.locator('span:has-text("Comercial")')).toHaveCount(0); // ajustar ao setor do fixture
});

test('badge "Desligada" usa a cor negativa, não a neutra', async ({ page }) => {
  await page.goto('/empresa/pessoas');
  const badge = page.getByText('Desligada');
  const cor = await badge.evaluate((el) => getComputedStyle(el).color);
  // A cor negativa do tema claro do Empresa -- conferir o hex exato contra
  // index.css antes de travar o valor aqui.
  expect(cor).not.toBe(''); // placeholder de estrutura -- o valor exato vem do Step 2
});

test('Desligar e Remover têm borda/fundo visíveis em repouso, com rótulo de texto', async ({ page }) => {
  await page.goto('/empresa/pessoas');
  const desligar = page.getByRole('button', { name: /Desligar/ });
  const remover = page.getByRole('button', { name: /Remover/ });
  await expect(desligar).toBeVisible();
  await expect(remover).toBeVisible();
  // Remover precisa de rótulo de TEXTO visível agora, não só aria-label num ícone.
  await expect(remover).toContainText('Remover');
  const bgDesligar = await desligar.evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(bgDesligar).not.toBe('rgba(0, 0, 0, 0)'); // tem fundo/borda, não é texto solto
});
```

⚠️ **Este teste precisa de dados reais de fixture** (nome do membro, setor) que só existem depois de você ler o `beforeEach`/mocks que os testes existentes de `PessoasPage` já usam (`app/tests/visual-empresa/hierarquia-autoridade.spec.ts`, `nav-por-permissao.spec.ts`, ou equivalente) — copie o mock de lá, ajuste os nomes acima (`NomeDoMembroMockado`, `Comercial`) para os valores reais que aquele mock produz. Não invente dados fictícios que não batem com o `beforeEach`.

- [ ] **Step 2: Remover o texto duplicado**

Em `PessoasPage.tsx`, célula de setor (~238-260):

```tsx
        <td className="px-5 py-3 text-text-secondary">
          {podeAdministrar ? (
            <select
              aria-label={`Trocar setor de ${nome}`}
              className={CLASSE_SELECT_LINHA}
              value={vinculo?.setor_id ?? ''}
              disabled={definir.isPending}
              onChange={(e) =>
                void trocar(vinculo?.cargo_id ?? null, e.target.value === '' ? null : (e.target.value as UUID))
              }
            >
              <option value="">Sem setor</option>
              {setoresOutorgaveis.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.nome}
                </option>
              ))}
            </select>
          ) : (
            <span title={tituloDoSetor(vinculo)}>{nomeDoSetor(vinculo, setores)}</span>
          )}
        </td>
```

Mesma estrutura na célula de cargo (~261-283): `<select>` sozinho quando `podeAdministrar`, `<span>` sozinho quando não.

- [ ] **Step 3: Badge negativo**

```tsx
            <Badge variant={ativo ? 'positive' : 'negative'}>{ativo ? 'Ativa' : 'Desligada'}</Badge>
```

- [ ] **Step 4: Botões com affordance real**

Substituir o par Desligar/Remover:

```tsx
                <button
                  type="button"
                  onClick={() => void alternarAtivo(!ativo)}
                  disabled={definirAtivo.isPending}
                  className={cn(
                    'flex items-center gap-1.5 rounded-glass-sm border border-border-glass px-2.5 py-1',
                    'text-xs font-medium text-text-secondary transition-colors duration-[var(--duration-fast)] ease-glass',
                    'hover:bg-surface-hover hover:text-text-primary hover:border-border-glass-strong',
                    'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
                    'disabled:opacity-60',
                  )}
                  title={ativo ? 'Desligar não apaga — os lançamentos permanecem com a autoria de quem lançou.' : undefined}
                >
                  {ativo ? 'Desligar' : 'Religar'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmarRemocao(true)}
                  disabled={remover.isPending}
                  className={cn(
                    'flex items-center gap-1.5 rounded-glass-sm border border-negative/40 bg-negative-soft px-2.5 py-1',
                    'text-xs font-medium text-negative transition-colors duration-[var(--duration-fast)] ease-glass',
                    'hover:bg-negative-soft/80 hover:border-negative',
                    'focus-visible:outline-2 focus-visible:outline-negative focus-visible:outline-offset-2',
                    'disabled:opacity-60',
                  )}
                  title={`Remover ${nome} da empresa`}
                >
                  <UserMinus size={14} aria-hidden />
                  Remover
                </button>
```

(A classe `border-negative/40 bg-negative-soft text-negative` reaproveita o vocabulário que `ExcluirDialog`/`ContasPage` já usam para ação destrutiva — conferir os valores exatos em `ContasPage.tsx` antes de aplicar, adaptando só o que for necessário para caber num botão pequeno de linha de tabela em vez de um botão de diálogo.)

- [ ] **Step 5: Rodar o teste até verde**

```bash
cd app && npx playwright test --project=visual-empresa tests/visual-empresa/pessoas-acoes.spec.ts
```

Ajuste os placeholders do Step 1 (cor exata do badge, nome/setor do fixture) com os valores reais antes de considerar o teste válido — um teste que sempre passa (`expect(cor).not.toBe('')`) não é suficiente; troque pelo hex real de `--negative` do `.tema-empresa` claro depois de conferir `index.css`.

- [ ] **Step 6: Rodar a suíte de Pessoas/Hierarquia e os portões**

```bash
cd app && npx playwright test --project=visual-empresa --grep "pessoa|Pessoa|hierarquia|Hierarquia"
cd app && npm run lint && npm run build
```

- [ ] **Step 7: Commit**

```bash
git add app/src/features/empresa/pages/PessoasPage.tsx app/tests/visual-empresa/pessoas-acoes.spec.ts
git commit -m "$(cat <<'EOF'
fix(empresa): Pessoas -- remove duplicidade de setor/cargo, botoes com affordance

O nome do setor/cargo aparecia 2x (texto solto + select com o mesmo valor
selecionado). Agora o select e a unica exibicao para quem pode administrar.
Badge "Desligada" troca de neutro para negativo. Desligar e Remover viram
botoes de verdade (borda/fundo em repouso, nao so hover), com rotulo de
texto visivel nos dois.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

## Tarefa 7: `CriacaoInline` vira popover

**Depende da Tarefa 1** (elevação/largura exatas do popover). Pré-requisito da Tarefa 8.

**Files:**
- Modify: `app/src/features/empresa/pages/HierarquiaPage.tsx:305-383` (o componente `CriacaoInline`)
- Test: `app/tests/visual-empresa/criacao-inline-popover.spec.ts` (novo)

**Interfaces:**
- Produces (assinatura nova de `CriacaoInline`):
  ```ts
  export function CriacaoInline({
    rotulo,
    artigo,
    aoCriar,
    className,
    renderGatilho,
    camposExtras, // NOVO — Tarefa 8 usa isto para ícone/cor de setor
  }: {
    rotulo: string;
    artigo?: 'o' | 'a';
    aoCriar: (nome: string) => Promise<void>;
    className?: string;
    renderGatilho: (abrir: () => void) => ReactNode;
    /** Campos extras renderizados entre o Input de nome e os botões
     * Salvar/Cancelar — usado por Setor (ícone+cor); ausente para
     * Cargo/Categoria, que continuam só com o nome. */
    camposExtras?: ReactNode;
  }): ReactNode;
  ```

- [ ] **Step 1: Escrever o teste que falha**

Criar `app/tests/visual-empresa/criacao-inline-popover.spec.ts` (sessão falsa, `/empresa/pessoas`, aba Cargo — usar o mesmo `beforeEach` de `pessoas-acoes.spec.ts`/testes existentes de Hierarquia):

```ts
test('o popover de criação abre ancorado no gatilho, com foco no campo de nome', async ({ page }) => {
  await page.goto('/empresa/pessoas');
  await page.getByRole('tab', { name: 'Cargo' }).click();
  const gatilho = page.getByRole('button', { name: /Novo cargo/ });
  await gatilho.click();

  const popover = page.getByRole('dialog', { name: /Novo cargo/ });
  await expect(popover).toBeVisible();
  await expect(page.getByLabel('Nome do cargo')).toBeFocused();
});

test('Esc fecha o popover e devolve o foco ao gatilho', async ({ page }) => {
  await page.goto('/empresa/pessoas');
  await page.getByRole('tab', { name: 'Cargo' }).click();
  const gatilho = page.getByRole('button', { name: /Novo cargo/ });
  await gatilho.click();
  await expect(page.getByRole('dialog', { name: /Novo cargo/ })).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: /Novo cargo/ })).toHaveCount(0);
  await expect(gatilho).toBeFocused();
});

test('clicar fora do popover fecha sem salvar', async ({ page }) => {
  await page.goto('/empresa/pessoas');
  await page.getByRole('tab', { name: 'Cargo' }).click();
  await page.getByRole('button', { name: /Novo cargo/ }).click();
  await page.getByLabel('Nome do cargo').fill('Cargo Que Não Deve Salvar');

  await page.mouse.click(5, 5); // canto da tela, fora do popover
  await expect(page.getByRole('dialog', { name: /Novo cargo/ })).toHaveCount(0);
  await expect(page.getByText('Cargo Que Não Deve Salvar')).toHaveCount(0);
});
```

Rodar: `cd app && npx playwright test --project=visual-empresa tests/visual-empresa/criacao-inline-popover.spec.ts` — esperado: falha (não existe `role="dialog"` hoje, é uma `<div>` inline).

- [ ] **Step 2: Reescrever `CriacaoInline` como popover ancorado**

```tsx
export function CriacaoInline({
  rotulo,
  artigo = 'o',
  aoCriar,
  className,
  renderGatilho,
  camposExtras,
}: {
  rotulo: string;
  artigo?: 'o' | 'a';
  aoCriar: (nome: string) => Promise<void>;
  className?: string;
  renderGatilho: (abrir: () => void) => ReactNode;
  camposExtras?: ReactNode;
}) {
  const [aberto, setAberto] = useState(false);
  const [nome, setNome] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [criando, setCriando] = useState(false);
  const gatilhoRef = useRef<HTMLElement | null>(null);
  const painelRef = useRef<HTMLDivElement | null>(null);
  const primeiroInputRef = useRef<HTMLInputElement | null>(null);

  function fechar() {
    setAberto(false);
    setNome('');
    setErro(null);
    gatilhoRef.current?.focus();
  }

  async function salvarNovo() {
    if (criando) return;
    const limpo = nome.trim();
    if (limpo === '') {
      setErro(`Informe o nome d${artigo} ${rotulo}.`);
      return;
    }
    setCriando(true);
    try {
      await aoCriar(limpo);
      fechar();
    } catch (e) {
      setErro(mensagemDoBanco(e));
    } finally {
      setCriando(false);
    }
  }

  // Foco entra no campo de nome ao abrir (mesmo princípio da Gaveta/paleta:
  // capturado no render, `useEffect` roda de baixo pra cima e um `focus()`
  // ali perderia a corrida contra o primeiro paint do popover).
  useEffect(() => {
    if (aberto) primeiroInputRef.current?.focus();
  }, [aberto]);

  // Esc fecha; clique fora fecha sem salvar — mesmo mecanismo de
  // `AppShellEmpresa.tsx` (Gaveta) e `PaletaComandos.tsx`.
  useEffect(() => {
    if (!aberto) return;
    function aoTeclar(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault();
        fechar();
      }
    }
    function aoClicarFora(e: MouseEvent) {
      if (painelRef.current && !painelRef.current.contains(e.target as Node)) {
        fechar();
      }
    }
    document.addEventListener('keydown', aoTeclar);
    document.addEventListener('mousedown', aoClicarFora);
    return () => {
      document.removeEventListener('keydown', aoTeclar);
      document.removeEventListener('mousedown', aoClicarFora);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `fechar` fecha
    // sobre estado que muda a cada render; recriar o listener a cada render
    // é inócuo aqui (o `useEffect` já reagenda no cleanup), e incluir
    // `fechar` na lista faria o listener trocar toda hora sem necessidade.
  }, [aberto]);

  return (
    <div className="relative inline-block">
      {renderGatilho((abrir) => {
        setAberto(true);
      })}
      {/* O gatilho real (o elemento que `renderGatilho` desenha) precisa
          registrar sua própria ref para o foco voltar corretamente ao
          fechar -- isso é responsabilidade de quem chama `renderGatilho`,
          documentado abaixo em "Nota para os chamadores". */}

      {aberto && (
        <div
          ref={painelRef}
          role="dialog"
          aria-label={`Novo${artigo === 'a' ? 'a' : ''} ${rotulo}`}
          aria-modal="false"
          className={cn(
            'absolute left-0 top-full z-40 mt-2 flex w-72 flex-col gap-3 rounded-glass-sm',
            'border border-border-glass bg-surface-strong p-4 shadow-glass-lg',
            className,
          )}
        >
          <Input
            ref={primeiroInputRef}
            label={`Nome d${artigo} ${rotulo}`}
            value={nome}
            autoComplete="off"
            disabled={criando}
            onChange={(e) => {
              setNome(e.target.value);
              if (erro) setErro(null);
            }}
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return;
              e.preventDefault();
              void salvarNovo();
            }}
            error={erro ?? undefined}
          />
          {camposExtras}
          <div className="flex gap-2">
            <Button type="button" disabled={criando} onClick={() => void salvarNovo()}>
              {criando ? 'Salvando…' : `Salvar ${rotulo}`}
            </Button>
            <Button type="button" variant="ghost" onClick={fechar}>
              Cancelar
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
```

⚠️ **Se o documento da Tarefa 1 tiver fechado largura/sombra/offset diferentes** dos usados acima (`w-72`, `shadow-glass-lg`, `mt-2`), use os dela — os valores aqui são "de partida", herdados do vocabulário já usado em `DrawerDetalhes`/overlays existentes.

⚠️ **Nota para os chamadores de `renderGatilho`** (afeta `ListaCargos`/`AbaSetores`/`CategoriasDoSetor`, que passam a função `abrir` para o elemento que disparam): o `gatilhoRef` interno precisa de uma forma de capturar o elemento real do DOM que foi clicado, para devolver o foco a ele ao fechar. A forma mais simples: `renderGatilho` recebe `(abrir: () => void)` e o próprio `CriacaoInline`, ao renderizar, envolve o retorno de `renderGatilho` verificando se é um elemento único com uma ref anexável — **ou**, mais simples e sem mágica: troque a assinatura de `abrir` para também guardar `document.activeElement` no momento do clique (`gatilhoRef.current = document.activeElement as HTMLElement`), dentro da própria função `abrir` exposta por `CriacaoInline`. Ajuste o `renderGatilho((abrir) => ...)` acima para:

```tsx
      {renderGatilho(() => {
        gatilhoRef.current = document.activeElement as HTMLElement | null;
        setAberto(true);
      })}
```

Isso funciona porque o clique que dispara `abrir()` sempre deixa o elemento clicado como `document.activeElement` no momento da chamada — não precisa de ref explícita nos três lugares que chamam `renderGatilho`.

- [ ] **Step 3: Rodar o teste até verde**

```bash
cd app && npx playwright test --project=visual-empresa tests/visual-empresa/criacao-inline-popover.spec.ts
```

- [ ] **Step 4: Rodar a suíte de Hierarquia/Categorias e os portões**

```bash
cd app && npx playwright test --project=visual-empresa --grep "hierarquia|Hierarquia|categoria|Categoria|setor|Setor"
cd app && npm run lint && npm run build
```

Confira especialmente que `CategoriasDoSetor.tsx`, que já reusa `CriacaoInline` para criar categoria (sem `camposExtras`), continua funcionando sem alteração — a prop é opcional.

- [ ] **Step 5: Commit**

```bash
git add app/src/features/empresa/pages/HierarquiaPage.tsx app/tests/visual-empresa/criacao-inline-popover.spec.ts
git commit -m "$(cat <<'EOF'
feat(empresa): CriacaoInline vira popover ancorado, com foco preso

Compartilhado por Cargo, Setor e Categoria. Sai da caixa inline que
empurrava o layout; vira popover ancorado no gatilho, com foco entrando no
campo de nome ao abrir, Esc/clique-fora fechando sem salvar e devolvendo o
foco ao gatilho. Ganha a prop camposExtras (a Tarefa 8 usa para
icone+cor de setor).

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

## Tarefa 8: Setores — criação em um passo (nome + ícone + cor)

**Depende da Tarefa 7.**

**Files:**
- Modify: `app/src/features/empresa/pages/HierarquiaPage.tsx` (o gatilho de `AbaSetores` que chama `CriacaoInline`)
- Modify: `app/src/features/empresa/components/CategoriasDoSetor.tsx` (extrair o seletor de ícone/cor, se hoje estiver preso ao fluxo de edição, para reusar aqui)
- Test: `app/tests/visual-empresa/setor-criacao-um-passo.spec.ts` (novo)

- [ ] **Step 1: Ler o seletor de ícone/cor existente**

Antes de escrever qualquer código, leia `CategoriasDoSetor.tsx` por completo (já foi lido parcialmente durante o brainstorm — confirme os nomes exatos de `ICONES_CATEGORIA`, o componente `Icone`, e como a cor é escolhida hoje no fluxo de edição pós-criação). Este passo não tem código porque a extração depende do que esse arquivo realmente tem — **não presuma a API, leia primeiro.**

- [ ] **Step 2: Escrever o teste que falha**

Criar `app/tests/visual-empresa/setor-criacao-um-passo.spec.ts`:

```ts
test('criar setor em um passo só: nome, ícone e cor no mesmo popover', async ({ page }) => {
  await page.goto('/empresa/pessoas');
  await page.getByRole('tab', { name: 'Setores' }).click();
  await page.getByRole('button', { name: /Novo setor/ }).click();

  const popover = page.getByRole('dialog', { name: /Novo setor/ });
  await expect(popover).toBeVisible();
  await expect(popover.getByLabel('Nome do setor')).toBeFocused();
  // Campos de personalização já aparecem, com um valor padrão pré-selecionado.
  await expect(popover.getByRole('group', { name: /Ícone/ })).toBeVisible();
  await expect(popover.getByRole('group', { name: /Cor/ })).toBeVisible();

  await popover.getByLabel('Nome do setor').fill('Marketing');
  await popover.getByRole('button', { name: /Salvar setor/ }).click();

  await expect(popover).toHaveCount(0);
  await expect(page.getByText('Marketing')).toBeVisible();
});

test('aceitar o padrão sem mexer em ícone/cor ainda cria o setor', async ({ page }) => {
  await page.goto('/empresa/pessoas');
  await page.getByRole('tab', { name: 'Setores' }).click();
  await page.getByRole('button', { name: /Novo setor/ }).click();
  await page.getByLabel('Nome do setor').fill('Logística');
  await page.getByRole('button', { name: /Salvar setor/ }).click();
  await expect(page.getByText('Logística')).toBeVisible();
});
```

Rodar: `cd app && npx playwright test --project=visual-empresa tests/visual-empresa/setor-criacao-um-passo.spec.ts` — esperado: falha (o popover de Setor hoje não tem campos de ícone/cor).

- [ ] **Step 3: Implementar `camposExtras` para Setor**

Depois de conhecer a API real de `CategoriasDoSetor.tsx` (Step 1), monte um componente `SeletorDeIconeECor` (novo ou extraído de lá) com valores padrão (`ICONES_CATEGORIA[0]` e a primeira cor do conjunto padrão), e passe como `camposExtras` no `CriacaoInline` de Setor:

```tsx
<CriacaoInline
  rotulo="setor"
  aoCriar={async (nomeDigitado) => {
    await criarSetor.mutateAsync({ nome: nomeDigitado, icone: iconeEscolhido, cor: corEscolhida });
  }}
  camposExtras={
    <SeletorDeIconeECor
      icone={iconeEscolhido}
      cor={corEscolhida}
      aoMudarIcone={setIconeEscolhido}
      aoMudarCor={setCorEscolhida}
    />
  }
  renderGatilho={(abrir) => (
    <Button type="button" onClick={abrir}>Novo setor</Button>
  )}
/>
```

O `iconeEscolhido`/`corEscolhida` (com `useState` inicializado nos padrões) precisam viver no componente PAI do `CriacaoInline` (`AbaSetores`), não dentro dele — `CriacaoInline` não sabe nada sobre ícone/cor, só encaixa o que `camposExtras` manda. **Isto é código real a escrever a partir da API que o Step 1 revelar — não existe um "cole aqui" genérico sem saber a assinatura real de `criarSetor`/o formato de cor esperado pelo banco.**

- [ ] **Step 4: Rodar o teste até verde**

```bash
cd app && npx playwright test --project=visual-empresa tests/visual-empresa/setor-criacao-um-passo.spec.ts
```

- [ ] **Step 5: Confirmar que o editor de personalização pós-criação continua funcionando**

```bash
cd app && npx playwright test --project=visual-empresa --grep "categoria|Categoria|setor|Setor"
```

O spec (`2026-08-27-hierarquia-polimento-visual-design.md`, seção 4) é explícito: o editor que abre ao clicar num setor JÁ EXISTENTE não é redesenhado nem removido — só deixa de ser o único caminho para dar ícone/cor a um setor novo. Confirme que ele ainda abre e funciona.

- [ ] **Step 6: Portões**

```bash
cd app && npm run lint && npm run build
```

- [ ] **Step 7: Commit**

```bash
git add app/src/features/empresa/pages/HierarquiaPage.tsx app/src/features/empresa/components/CategoriasDoSetor.tsx app/tests/visual-empresa/setor-criacao-um-passo.spec.ts
git commit -m "$(cat <<'EOF'
feat(empresa): criar setor em um passo so -- nome, icone e cor juntos

Antes: criar (so nome) -> clicar no setor na lista -> so ai personalizar.
Agora o popover de criacao (Tarefa 7) ja pede icone/cor, com padroes
pre-selecionados -- quem quer so criar rapido aceita o padrao e digita
so o nome; quem quer personalizar mexe ali mesmo. O editor pos-criacao
continua existindo para EDITAR setores ja criados.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

## Tarefa 9: Cargo — polimento visual geral da aba

**Depende da Tarefa 1** (direção visual) **e da Tarefa 7** (o popover de criação já precisa estar pronto, já que é parte visível da aba). Independente das Tarefas 3-6, 8.

**Files:**
- Modify: `app/src/features/empresa/pages/HierarquiaPage.tsx` (componente `AbaCargos`/`ListaCargos`)
- Modify: `app/src/features/empresa/components/EditorDeCargo.tsx`, se a direção da Tarefa 1 pedir mudança ali também

**Interfaces:**
- Consumes: a direção visual de `docs/superpowers/plans/2026-08-27-polimento-visual-direcao.md`, seção "Aba Cargo".

- [ ] **Step 1: Ler a direção fechada na Tarefa 1**

Antes de tocar em qualquer classe, leia a seção "Aba Cargo" do documento de direção visual — ela é quem decide se isso é "replicar o padrão de `ContasPage`" (mais provável) ou algo mais específico.

- [ ] **Step 2: Aplicar o padrão visual decidido**

Sem código genérico aqui de propósito — a Tarefa 1 é quem fecha os valores exatos (classes de `GlassCard`, espaçamento, tipografia) que este passo aplica. Se a Tarefa 1 disse "replica `ContasPage`", use as mesmas classes de `GlassCard`/`Eyebrow`/espaçamento que `ContasPage.tsx` já usa (leia o arquivo antes de copiar, os valores exatos estão lá — `flex flex-col gap-4`, `p-6 lg:p-8` no container, etc.).

- [ ] **Step 3: Teste de regressão visual leve**

Não é uma reescrita estrutural (ao contrário das Tarefas 4/5/7) — não precisa de teste novo dedicado. Rode a suíte existente de Hierarquia/Cargo para confirmar que nada de funcional quebrou:

```bash
cd app && npx playwright test --project=visual-empresa --grep "cargo|Cargo|hierarquia|Hierarquia"
```

- [ ] **Step 4: Portões**

```bash
cd app && npm run lint && npm run build
```

- [ ] **Step 5: Commit**

```bash
git add app/src/features/empresa/pages/HierarquiaPage.tsx app/src/features/empresa/components/EditorDeCargo.tsx
git commit -m "$(cat <<'EOF'
style(empresa): polimento visual da aba Cargo

Segue a direcao fechada na Tarefa 1 (frontend-design) -- vocabulario
visual consistente com o resto do Empresa (GlassCard, espacamento).

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

## Tarefa 10: Portão final e registro

Nenhuma linha de produto nova. Mede e escreve o que ficou.

**Files:**
- Modify: `RETOMAR-AQUI.md`
- Modify: `docs/ROADMAP-EMPRESA.md`

- [ ] **Step 1: Portão completo, em série**

```bash
cd app && npm run lint && npm run build && npx playwright test --project=unit && npx playwright test --project=visual-empresa && npx playwright test --project=visual --workers=1
```

Anotar os números reais. Pisos herdados da rodada de navegação retrátil (medidos em 27/08): `unit` ≥ 706, `visual-empresa` ≥ 178, `visual` 217/2/0. Esta rodada acrescenta testes novos em cada uma das 9 tarefas anteriores — nenhum número deve ficar ABAIXO do piso herdado.

- [ ] **Step 2: Conferir os achados registrados durante a implementação**

Revisar os relatórios de cada tarefa por "achados" que ficaram sem resolver — em especial:
- Tarefa 4: os fios tracejados e a animação de entrada da cascata (dívidas deliberadas)
- Tarefa 5: se o `<Link>` do card continuou funcionando com o gráfico dentro
- Tarefa 8: se o formato de cor esperado pelo banco bateu com o que o seletor produziu

Registrar tudo isso em `docs/ROADMAP-EMPRESA.md`, PARTE 6, como dívidas desta rodada.

- [ ] **Step 3: Reescrever `RETOMAR-AQUI.md`**

Ponteiro, não cópia — números do portão, o que ficou como dívida, próximo passo (apresentar ao dono e esperar autorização de merge, mesmo protocolo já usado na rodada anterior).

- [ ] **Step 4: Commit**

```bash
git add RETOMAR-AQUI.md docs/ROADMAP-EMPRESA.md
git commit -m "$(cat <<'EOF'
docs(empresa): fecha a rodada de polimento visual pos nav-retratil

Numeros reais do portao das 9 tarefas de produto, e as dividas que a
rodada abre registradas.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

- [ ] **Step 5: Parar e apresentar ao dono**

Mesmo protocolo da rodada anterior: apresentar os números, esperar autorização antes de qualquer merge/push.

---

## Auto-revisão contra o spec e o brainstorm

| Item do brainstorm | Onde vive |
|---|---|
| Aba Contas — LED WIP | Tarefa 2 |
| Cabeçalhos consolidados | Tarefa 3 |
| Gráfico DRE vazando | Tarefa 4 |
| Gráfico "por setor" simples demais | Tarefa 5 |
| Spec §1 (Pessoas — duplicidade, badge, botões) | Tarefa 6 |
| Spec §2 (Cargo) | Tarefa 9 |
| Spec §3 (`CriacaoInline` → popover) | Tarefa 7 |
| Spec §4 (Setores — um passo só) | Tarefa 8 |
| Direção visual (âmbar, cabeçalho, popover, Cargo) | Tarefa 1, portão antes de 2/3/6/7/9 |

**Consistência de nomes conferida:** `emDesenvolvimento` (T1) é o mesmo campo lido em T3 (LED no `<h1>` da Topbar). `camposExtras` (T7) é a mesma prop consumida em T8. `--color-warning`/`--warning-soft` (T1/T2) são os mesmos tokens em todo o plano.

**Risco nomeado não resolvido por este plano:** a Tarefa 5 assume que o `Tooltip` do Recharts não intercepta cliques dentro de um `<Link>` — o Step 3 daquela tarefa tem instrução explícita de PARAR (não workaround silencioso) se isso se provar falso.
