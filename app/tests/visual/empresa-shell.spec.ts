import { expect, test } from 'playwright/test';
import { VINCULO_QUE_VE_TUDO, itensParaNav } from '../../src/features/empresa/itensDeNavegacao';

// `/__preview/empresa` monta a casca com `gerir_pessoas` — o mesmo predicado
// que `itensParaNav(true, VINCULO_QUE_VE_TUDO)` recebe (a rota `semSessao` usa
// `VINCULO_QUE_VE_TUDO`, ver `AppShellEmpresa.tsx`). Derivar daqui em vez de
// cravar o número: a fase Contas funde Pendências em Contas e o número cai de
// 14 para 13, e um número cravado transforma isso em "teste vermelho que
// ninguém entende" (T20, rede da absorção, ponto d).
// A contagem sozinha é vácua — a âncora NOMEADA abaixo é quem prova QUEM são.
const ESPERADOS = itensParaNav(true, VINCULO_QUE_VE_TUDO).length;

// ── A bifurcação do botão "Menu" (Tarefa 6) ─────────────────────────────────
// `/__preview/empresa` é `semSessao`, e nesse ramo `AppShellEmpresa` renderiza
// só `<Outlet />` — `TopbarEmpresa` NÃO monta (ela só entra no ramo "app
// funcionando", que exige sessão + `perfis` + espaço de empresa de verdade).
// Se o botão "Abrir navegação" vivesse só dentro de `TopbarEmpresa.tsx`, este
// arquivo (que roda contra `/__preview/*`, sem sessão — regra dura do
// projeto) nunca acharia botão nenhum.
//
// Escolha: o botão vive na PRÓPRIA CASCA (`AppShellEmpresa.tsx`, ao lado do
// `<main>`), renderizado sempre que a navegação está visível (`!semNavegacao`)
// e a topbar NÃO está montada — ou seja, cobre exatamente o vão que a topbar
// deixa (o ramo `semSessao` de preview, e o breve instante de
// `carregandoEspacos`). Quando a topbar MONTA (ramo "app funcionando"), é ELA
// quem renderiza o botão (`aoAbrirNavegacao` — Step 4 do brief), e a casca não
// duplica: as duas nunca aparecem ao mesmo tempo, então
// `getByRole('button', { name: 'Abrir navegação' })` sempre acha exatamente
// um elemento, em qualquer ramo. Este arquivo continua em `tests/visual/`
// (sem sessão) — não precisou migrar para `visual-empresa/`.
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

test('os catorze itens da navegação estão visíveis ao mesmo tempo', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/__preview/empresa');

  const itens = page.locator('[data-nav-empresa] a');
  await expect(itens).toHaveCount(ESPERADOS);
  await expect(page.getByRole('link', { name: 'Faturamento' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Contas' })).toBeVisible();
  for (let i = 0; i < ESPERADOS; i += 1) {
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

// Dívida 30, critério 6 do spec (achado da própria Tarefa 7): o teste acima só
// mede o `<main>` com a Gaveta FECHADA. A garantia arquitetural existe — a
// Gaveta é `fixed`/sobreposta, fora do fluxo (§4.3) — mas nada media o
// `<main>` com o painel ABERTO. Prova direta: abrir a Gaveta não deve encolher
// a área de conteúdo, porque ela nunca reparte espaço com ela.
test('a Gaveta ABERTA não reparte a largura do <main> — ela é sobreposta, fora do fluxo', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 900 });
  await page.goto('/__preview/empresa');

  const conteudo = page.locator('main');
  const larguraFechada = (await conteudo.boundingBox())!.width;

  await page.getByRole('button', { name: 'Abrir navegação' }).click();
  await expect(page.locator('[data-nav-empresa]')).toBeInViewport();

  const larguraAberta = (await conteudo.boundingBox())!.width;
  expect(larguraAberta, 'o <main> encolheu quando a Gaveta abriu').toBe(larguraFechada);
  expect(larguraAberta).toBeGreaterThanOrEqual(790);
});

// A Fase 7b já foi mordida por um cheque cego aqui: o overflow do documento não
// via a bottom nav (que é `fixed`), e um item de 32px de alvo tocável passava
// verde. Por isso medimos ITEM A ITEM, nos dois viewports (coluna ≥1024px e a
// Gaveta ABERTA <1024px) — não basta o `min-h-11` estar escrito na classe.
//
// ── Entrega da Tarefa 6 (2026-08-26) ────────────────────────────────────────
// Completa a pendência que a Tarefa 5 deixou explícita acima: a 800px a
// Gaveta nasce fechada/fora da tela (`-translate-x-full`) — sem abrir, os 9
// links não têm caixa visível para medir; `boundingBox().height` continuava
// passando verde por SORTE de medida (o tamanho do elemento não muda com o
// `translateX`), não por provar alcançabilidade. Agora o teste ABRE a Gaveta
// pelo botão "Abrir navegação" antes de medir a 800px.
test('cada item de navegação tem pelo menos 44px de altura, na coluna ≥1024px e na Gaveta aberta <1024px', async ({ page }) => {
  for (const largura of [1280, 800] as const) {
    await page.setViewportSize({ width: largura, height: 800 });
    await page.goto('/__preview/empresa');

    // A 800px a Gaveta nasce fechada/fora da tela — sem abrir, os 11 links
    // não têm caixa visível para medir (spec §5.3).
    if (largura === 800) {
      await page.getByRole('button', { name: 'Abrir navegação' }).click();
      await expect(page.locator('[data-nav-empresa]')).toBeInViewport();
    }

    const itens = page.locator('[data-nav-empresa] a');
    const total = await itens.count();
    expect(total).toBe(ESPERADOS);
    await expect(page.getByRole('link', { name: 'Contratos' })).toBeVisible();
    for (let i = 0; i < total; i += 1) {
      const caixa = await itens.nth(i).boundingBox();
      expect(caixa).not.toBeNull();
      expect(caixa!.height, `${largura}px, item ${i}`).toBeGreaterThanOrEqual(44);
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
