import { expect, test } from 'playwright/test';

const PORTA = process.env.VOLT_PORTA_EMPRESA ?? '5184';
const BASE = `http://localhost:${PORTA}`;

test('A pagar lista so saida pendente, e o total confere', async ({ page }) => {
  await page.route('**/rest/v1/transacoes*', async (route) => {
    // Filtro-aware: a suíte de mutação da Task 3 troca `efetivada: false` por
    // `true` em `TitulosPage` e espera a lista vir vazia — um mock que
    // devolve os mesmos dois lançamentos para QUALQUER query string não
    // alcança o filtro (o defeito não vira teste vermelho). Espelha, do lado
    // do mock, o `eq('efetivada', filtro.efetivada)` que `aplicarFiltroTransacoes`
    // (Task 1, `lib/filtroTransacoes.ts`) manda pro Supabase.
    const url = new URL(route.request().url());
    if (url.searchParams.get('efetivada') !== 'eq.false') {
      await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        { id: '1', tipo: 'saida', efetivada: false, valor: 150.5, descricao: 'Fornecedor A', data: '2026-08-30', categoria_id: null, conta_id: 'c1', espaco_id: 'usuario-mock', setor_id: null, origem: 'manual', origem_metadata: null, boleto_url: null, criado_por: null, criado_em: '', atualizado_em: '' },
        { id: '2', tipo: 'saida', efetivada: false, valor: 49.5, descricao: 'Fornecedor B', data: '2026-09-02', categoria_id: null, conta_id: 'c1', espaco_id: 'usuario-mock', setor_id: null, origem: 'manual', origem_metadata: null, boleto_url: null, criado_por: null, criado_em: '', atualizado_em: '' },
      ]),
    });
  });

  await page.goto(`${BASE}/__preview/empresa-pagar`);

  // Ancora positiva ANTES de qualquer toHaveCount(0):
  // sem ela, uma pagina em branco passaria no teste.
  await expect(page.getByText('Fornecedor A')).toBeVisible();
  await expect(page.getByText('Fornecedor B')).toBeVisible();
  await expect(page.getByTestId('total-a-pagar')).toHaveText('R$ 200,00');
});
