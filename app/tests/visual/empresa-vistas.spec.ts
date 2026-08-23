import { expect, test } from 'playwright/test';
import { medirAlvosTocaveis } from './helpers/piso';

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

test('A receber lista so entrada pendente, e o total confere', async ({ page }) => {
  await page.route('**/rest/v1/transacoes*', async (route) => {
    // Filtro-aware nas DUAS dimensões que distinguem esta aba da "A pagar":
    // `efetivada=eq.false` (pendente) e `tipo=eq.entrada` (achado da revisão
    // da Task 3 — sem checar `tipo` aqui, a prova por mutação do `tipo` não
    // alcançaria este teste, mesma lógica de `aplicarFiltroTransacoes`,
    // `lib/filtroTransacoes.ts`).
    const url = new URL(route.request().url());
    const efetivadaOk = url.searchParams.get('efetivada') === 'eq.false';
    const tipoOk = url.searchParams.get('tipo') === 'eq.entrada';
    if (!efetivadaOk || !tipoOk) {
      await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        { id: '3', tipo: 'entrada', efetivada: false, valor: 275.9, descricao: 'Cliente A', data: '2026-09-03', categoria_id: null, conta_id: 'c1', espaco_id: 'usuario-mock', setor_id: null, origem: 'manual', origem_metadata: null, boleto_url: null, criado_por: null, criado_em: '', atualizado_em: '' },
        { id: '4', tipo: 'entrada', efetivada: false, valor: 124.15, descricao: 'Cliente B', data: '2026-09-08', categoria_id: null, conta_id: 'c1', espaco_id: 'usuario-mock', setor_id: null, origem: 'manual', origem_metadata: null, boleto_url: null, criado_por: null, criado_em: '', atualizado_em: '' },
      ]),
    });
  });

  await page.goto(`${BASE}/__preview/empresa-receber`);

  // Ancora positiva ANTES de qualquer toHaveCount(0):
  // sem ela, uma pagina em branco passaria no teste.
  await expect(page.getByText('Cliente A')).toBeVisible();
  await expect(page.getByText('Cliente B')).toBeVisible();
  await expect(page.getByTestId('total-a-receber')).toHaveText('R$ 400,05');
});

// Conferência (12.4 conciliação bancária, reduzida a "marcar manual" — sem
// extrato importado, ver o docblock de ConferenciaPage.tsx). Este teste prova
// a MUTAÇÃO, não a tela: captura o PATCH e assere corpo E url, porque um
// mock que devolvesse as mesmas linhas ignorando query params passaria mesmo
// com o lançamento errado marcado (lição da prova por mutação da Task 3).
test('conferir um lancamento manda efetivada=true para a linha certa (12.4)', async ({ page }) => {
  const patches: Array<{ url: string; corpo: unknown }> = [];

  await page.route('**/rest/v1/transacoes*', async (route) => {
    if (route.request().method() === 'PATCH') {
      patches.push({ url: route.request().url(), corpo: JSON.parse(route.request().postData() ?? '{}') });
      await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        { id: 'alvo-1', tipo: 'saida', efetivada: false, valor: 10, descricao: 'Boleto luz', data: '2026-08-25', categoria_id: null, conta_id: 'c1', espaco_id: 'usuario-mock', setor_id: null, origem: 'manual', origem_metadata: null, boleto_url: null, criado_por: null, criado_em: '', atualizado_em: '' },
      ]),
    });
  });

  await page.goto(`${BASE}/__preview/empresa-conferencia`);
  await expect(page.getByText('Boleto luz')).toBeVisible(); // ancora positiva

  // Piso de 44px: "Conferir" e o UNICO controle interativo desta tela — a
  // feature inteira e clicar nele. Mesmo instrumento de hierarquia.spec.ts
  // (helpers/piso.ts): mede a CAIXA renderizada, nao a classe do JSX (o
  // `cn()` deste projeto nao usa tailwind-merge).
  const alvos = await medirAlvosTocaveis(page, '[data-conferencia]');
  const semCaixa = alvos.filter((a) => !a.temCaixa);
  expect(semCaixa.map((a) => `${a.tag} "${a.nome}"`), 'alvo no DOM sem caixa tocável').toEqual([]);
  for (const a of alvos) {
    expect(a.alturaTocavel, `"${a.nome}": altura`).toBeGreaterThanOrEqual(44);
  }

  await page.getByRole('button', { name: 'Conferir' }).click();

  await expect.poll(() => patches.length).toBe(1);
  expect(patches[0]?.corpo).toMatchObject({ efetivada: true });
  expect(patches[0]?.url).toContain('alvo-1'); // a linha CERTA, nao qualquer uma
});
