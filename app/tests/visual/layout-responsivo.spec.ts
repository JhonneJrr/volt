import { test, expect } from 'playwright/test';
import { importarMock, interceptarRest, temOverflowHorizontal } from './helpers/mock-rest';

test.describe('overflow horizontal na faixa da sidebar (Tarefa 2)', () => {
  for (const largura of [1024, 1280]) {
    test(`gastos não estoura a ${largura}px`, async ({ page }) => {
      await page.goto('/__preview/gastos');
      const mock = await importarMock<{
        categoriasMock: unknown[];
        contasMock: unknown[];
        orcamentosMock: unknown[];
        transacoesMock: unknown[];
      }>(page, '/src/features/gastos/mock.ts');
      await interceptarRest(page, 'categorias', mock.categoriasMock);
      await interceptarRest(page, 'contas', mock.contasMock);
      await interceptarRest(page, 'orcamentos', mock.orcamentosMock);
      await interceptarRest(page, 'transacoes', mock.transacoesMock);
      await page.setViewportSize({ width: largura, height: 800 });
      await page.reload({ waitUntil: 'networkidle' });
      // Asserção positiva de renderização: sem isso, uma página em branco
      // (app travado, ex.: exceção síncrona por env ausente) também "passa"
      // no cheque de overflow — "sem scroll horizontal" é verdade também no
      // vazio.
      await expect(page.getByRole('heading', { name: 'Gastos' })).toBeVisible();
      expect(await temOverflowHorizontal(page)).toBe(false);
    });
  }
});

test.describe('tabela sr-only não estufa o scroll em telas estreitas (Tarefa 3)', () => {
  test('carteira não estoura a 320px', async ({ page }) => {
    await page.goto('/__preview/carteira');
    const mock = await importarMock<{
      categoriasMock: unknown[];
      contasMock: unknown[];
      transacoesMock: unknown[];
    }>(page, '/src/features/carteira/mock.ts');
    await interceptarRest(page, 'categorias', mock.categoriasMock);
    await interceptarRest(page, 'contas', mock.contasMock);
    await interceptarRest(page, 'transacoes', mock.transacoesMock);
    await page.setViewportSize({ width: 320, height: 700 });
    await page.reload({ waitUntil: 'networkidle' });
    // Asserção positiva de renderização: idem ao teste de Gastos acima.
    await expect(page.getByRole('heading', { name: 'Carteira' })).toBeVisible();
    expect(await temOverflowHorizontal(page)).toBe(false);
  });
});

test.describe('FAB não sobrepõe conteúdo em repouso (Tarefa 4)', () => {
  test('metas: FAB começa escondido e aparece só ao rolar', async ({ page }) => {
    await page.goto('/__preview/metas');
    const mock = await importarMock<{ metasMock: unknown[]; aportesMock: unknown[] }>(
      page,
      '/src/features/metas/mock.ts',
    );
    await interceptarRest(page, 'metas', mock.metasMock);
    await interceptarRest(page, 'aportes', mock.aportesMock);
    await page.setViewportSize({ width: 320, height: 700 });
    await page.reload({ waitUntil: 'networkidle' });

    // Asserção positiva de renderização, por consistência com os testes de
    // overflow acima (aqui já há a asserção de atributo do FAB abaixo, mas
    // essa não garante que a página em si renderizou de verdade).
    await expect(page.getByRole('heading', { name: 'Metas' })).toBeVisible();

    // Seletor por atributo, não por role: `getByRole` exclui elementos
    // `aria-hidden="true"` da árvore de acessibilidade, então não acharia o FAB
    // no estado escondido para checar o próprio atributo. `aria-label` é único
    // pro FAB — o botão do cabeçalho usa texto visível, não aria-label.
    const fab = page.locator('button[aria-label="Nova meta"]');
    await expect(fab).toHaveAttribute('aria-hidden', 'true');

    await page.mouse.wheel(0, 400);
    await page.waitForTimeout(200);
    await expect(fab).toHaveAttribute('aria-hidden', 'false');
  });
});
