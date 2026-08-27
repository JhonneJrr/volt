import { expect, test } from 'playwright/test';

test.beforeEach(async ({ page }) => {
  // Nenhuma chamada real ao Supabase: a rede morre aqui (regra dura do projeto).
  await page.route('**/auth/v1/**', (rota) => rota.fulfill({ status: 200, body: '{}' }));
  await page.route('**/rest/v1/**', (rota) => rota.fulfill({ status: 200, body: '[]' }));
});

test('a barra lateral cabe em 1280px sem overflow horizontal', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/__preview/empresa');

  const larguras = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    cliente: document.documentElement.clientWidth,
  }));
  expect(larguras.scroll).toBeLessThanOrEqual(larguras.cliente);
});

test('os nove itens da navegação estão visíveis ao mesmo tempo', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/__preview/empresa');

  const itens = page.locator('[data-nav-empresa] a');
  // 9 desde a Task 16 (Análises) — eram 8 desde a Task 8 (Contas), 7 desde a
  // Task 4 (A pagar/A receber/Conferência viraram um item só, "Pendências")
  // — antes eram 9 (por outro motivo).
  await expect(itens).toHaveCount(9);
  for (let i = 0; i < 9; i += 1) {
    await expect(itens.nth(i)).toBeVisible();
  }
});

// Reescrito pela Tarefa 5 (2026-08-26) — spec
// `docs/superpowers/specs/2026-08-26-nav-retratil-e-cabecalhos-design.md`
// §5.4: "o teste da faixa horizontal contradiz o desenho novo". A barra
// deixou de virar uma faixa de TOPO abaixo de 900px — virou a Gaveta
// (sobreposta, `absolute` + `translateX`, spec §4.3). O que este teste
// sempre protegeu — a navegação não come a área de conteúdo no celular —
// continua valendo, e mais forte: a Gaveta agora fica FORA DA TELA por
// padrão, então o `<main>` nem reparte a largura com ela.
//
// A Tarefa 6 estende este arquivo: `gavetaAberta` ainda é sempre `false`
// nesta rodada (não há botão "Menu" na topbar nem `Esc` para fechar — spec
// §5.4 pede os dois, mas são o CORPO da Gaveta, que é dela). Quando a
// Tarefa 6 fiar o botão, este teste ganha a metade que falta: abrir a
// Gaveta, medir a largura sobreposta (~288px) e provar que `Esc` fecha e
// devolve o foco.
//
// ── Entrega para a Tarefa 6 (pendente, registrada aqui de propósito) ────────
// O spec §5.3 também exige que o teste abaixo ("cada item de navegação tem
// pelo menos 44px de altura") ABRA a Gaveta antes de medir os itens no ramo
// de 800px — hoje ele mede alvos que ninguém consegue tocar (a Gaveta está
// fora da tela, sem botão "Menu" ainda; o teste só sobrevive porque
// `boundingBox()` mede o tamanho do elemento, que não muda com o
// `translateX`, e não a posição/alcançabilidade). A Tarefa 6 precisa: (a)
// clicar o botão "Menu" da topbar para abrir a Gaveta antes de medir os
// itens a 800px; e (b) atualizar esse teste (título e comentário) para
// deixar de descrever uma "faixa horizontal" que não existe mais.
test('abaixo de 1024px a Gaveta fica fora da tela por padrão, e o conteúdo ocupa a largura toda', async ({
  page,
}) => {
  await page.setViewportSize({ width: 800, height: 900 });
  await page.goto('/__preview/empresa');

  const lateral = page.locator('[data-nav-empresa]');
  const caixa = await lateral.boundingBox();
  // `-translate-x-full` desloca a Gaveta (288px) inteiramente para fora da
  // borda esquerda — a aresta direita dela (`x + width`) não passa de 0.
  expect(caixa!.x + caixa!.width).toBeLessThanOrEqual(0);

  // A barra não participa mais do fluxo (`absolute`) abaixo de `lg:`, então
  // o `<main>` ocupa a largura inteira — nada "come" a área de conteúdo.
  const conteudo = page.locator('main');
  const caixaConteudo = await conteudo.boundingBox();
  expect(caixaConteudo!.width).toBeGreaterThanOrEqual(790);
});

// A Fase 7b já foi mordida por um cheque cego aqui: o overflow do documento não
// via a bottom nav (que é `fixed`), e um item de 32px de alvo tocável passava
// verde. Por isso medimos ITEM A ITEM, nos dois viewports (coluna ≥1024px e a
// Gaveta <1024px) — não basta o `min-h-11` estar escrito na classe.
//
// ⚠️ Estado real desde a Tarefa 5 (2026-08-26): abaixo de 1024px a barra
// deixou de ser uma "faixa horizontal" — é a Gaveta, fora da tela por padrão
// (ver o teste acima). Este teste mede o TAMANHO de cada `<a>`
// (`boundingBox().height`), que não muda com o `translateX` da Gaveta
// fechada — por isso ele continua válido mesmo sem a Gaveta estar aberta.
// Mas isso é sorte de medida, não prova de alcançabilidade: a Tarefa 6 tem
// de abrir a Gaveta pelo botão "Menu" antes de medir a 800px (spec §5.3) —
// ver a nota de entrega no teste anterior.
test('cada item de navegação tem pelo menos 44px de altura, na coluna ≥1024px e no ramo <1024px (Gaveta fechada)', async ({ page }) => {
  for (const largura of [1280, 800] as const) {
    await page.setViewportSize({ width: largura, height: 800 });
    await page.goto('/__preview/empresa');

    const itens = page.locator('[data-nav-empresa] a');
    const total = await itens.count();
    expect(total).toBe(9); // 9 desde a Task 16 (Análises) — 8 desde a Task 8 (Contas) — 7 desde a Task 4 (Pendências absorveu 3 itens).
    for (let i = 0; i < total; i += 1) {
      const caixa = await itens.nth(i).boundingBox();
      expect(caixa).not.toBeNull();
      expect(caixa!.height).toBeGreaterThanOrEqual(44);
    }
  }
});

// ── Item ativo: movido para tests/visual-empresa/ (Task 9a) ────────────────
//
// Até aqui, `/empresa/*` respondia em QUALQUER modo — inclusive fora da porta
// de empresa (o próprio defeito que a T9a, item 4, fechou: `paths.ts`
// prometia "só alcançáveis pela porta de empresa" e o router não checava
// nada). Os dois testes de "item ativo" precisavam de uma rota PROTEGIDA de
// verdade (`/empresa/pagar`), e agora essa rota exige `VITE_MODO=empresa` —
// que só o projeto `visual-empresa` liga. Ver
// `tests/visual-empresa/empresa-shell-item-ativo.spec.ts`.
//
// O contraponto — a mesma navegação em modo PESSOAL redireciona para
// `/gastos` — está provado em `tests/visual/raiz-modo-pessoal.spec.ts`.
