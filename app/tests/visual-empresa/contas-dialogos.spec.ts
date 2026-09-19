/**
 * Os dialogos da tela de Contas (fase Contas, T22): baixa completa (`12.1`/
 * `12.3`) e transferencia entre contas (`12.5`). O de pagamento de fatura
 * mora em `contas-blocos-4-5-6.spec.ts`, junto do bloco do cartao.
 *
 * Estado na URL (`?baixa=<id>`, `?transferencia=1`): o teste abre o dialogo
 * pelo deep link, sem simular ponteiro. Relogio fixo: hoje do espaco = 16/09.
 */
import { expect, test } from 'playwright/test';
import type { Page } from 'playwright/test';
import { mockarVinculo, montar } from '../helpers/contasMock';

async function registrar(page: Page, rpc: string, corpo: unknown) {
  const chamadas: Record<string, unknown>[] = [];
  await page.route(`**/rest/v1/rpc/${rpc}*`, async (r) => {
    chamadas.push(r.request().postDataJSON());
    await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(corpo) });
  });
  return chamadas;
}

const BAIXA_OK = { baixa_id: 'b1', saldo_restante: '0.00', efetivada: true };
const TRANSF_OK = { transferencia_id: 't1', saida_id: 's1', entrada_id: 'e1' };

// ── DialogoDeBaixa ───────────────────────────────────────────────────────────

test('12.1: o dialogo de baixa sugere o SALDO (300), nunca o face (400)', async ({ page }) => {
  await montar(page);
  await page.goto('/empresa/contas?aba=pagar&baixa=p1');
  const dialogo = page.getByRole('dialog', { name: 'Dar baixa' });
  await expect(dialogo).toContainText('Aluguel'); // ancora
  await expect(dialogo.locator('[data-saldo-do-titulo]')).toHaveText('R$ 300,00');
  await expect(dialogo.getByLabel('Valor (R$)')).toHaveValue('300,00');
  await expect(dialogo.getByLabel('Conta')).toHaveValue('c1');
  // A data padrao e o hoje DO ESPACO, e o teto tambem.
  await expect(dialogo.getByLabel('Data da baixa')).toHaveValue('2026-09-16');
  await expect(dialogo.getByLabel('Data da baixa')).toHaveAttribute('max', '2026-09-16');
});

test('12.1: a baixa completa manda juros, multa e desconto -- e o desconto ABATE', async ({ page }) => {
  await montar(page);
  const chamadas = await registrar(page, 'baixar_titulo', BAIXA_OK);
  await page.goto('/empresa/contas?aba=pagar&baixa=p1');

  const dialogo = page.getByRole('dialog', { name: 'Dar baixa' });
  await expect(dialogo).toContainText('Aluguel'); // ancora
  await dialogo.getByLabel('Valor (R$)').fill('250,00');
  await dialogo.getByLabel('Desconto (R$)').fill('50,00');
  await dialogo.getByLabel('Juros (R$)').fill('10,00');
  // Desconto abate (300 - 250 - 50 = 0); juros nao abate, mas anda na conta (260).
  await expect(dialogo.locator('[data-saldo-depois]')).toHaveText('R$ 0,00');
  await expect(dialogo.locator('[data-anda-na-conta]')).toContainText('R$ 260,00');
  await dialogo.getByRole('button', { name: 'Registrar baixa' }).press('Enter');

  await expect.poll(() => chamadas.length).toBe(1);
  expect(chamadas[0]).toMatchObject({
    p_transacao: 'p1', p_valor: 250, p_desconto: 50, p_juros: 10, p_multa: 0,
    p_data: '2026-09-16', p_conta: 'c1', p_origem: 'manual', p_fitid: null,
  });
  // Sucesso fecha e limpa a URL.
  await expect(dialogo).toHaveCount(0);
  await expect(page).not.toHaveURL(/baixa=/);
});

test('12.1: data DEPOIS de hoje e recusada na tela -- baixa e dinheiro que ja andou', async ({ page }) => {
  await montar(page);
  const chamadas = await registrar(page, 'baixar_titulo', BAIXA_OK);
  await page.goto('/empresa/contas?aba=pagar&baixa=p1');
  const dialogo = page.getByRole('dialog', { name: 'Dar baixa' });
  await dialogo.getByLabel('Data da baixa').fill('2026-09-17');
  await dialogo.getByRole('button', { name: 'Registrar baixa' }).press('Enter');
  // ANCORA POSITIVA: a objecao aparece, com palavras...
  await expect(dialogo.getByRole('alert')).toContainText('não pode ser depois de hoje (16/09)');
  // ...e so por isso o vazio abaixo significa alguma coisa.
  expect(chamadas).toEqual([]);
});

test('12.1: valor mais desconto acima do saldo e recusado na tela', async ({ page }) => {
  await montar(page);
  const chamadas = await registrar(page, 'baixar_titulo', BAIXA_OK);
  await page.goto('/empresa/contas?aba=pagar&baixa=p1');
  const dialogo = page.getByRole('dialog', { name: 'Dar baixa' });
  await dialogo.getByLabel('Desconto (R$)').fill('10,00');
  await dialogo.getByRole('button', { name: 'Registrar baixa' }).press('Enter');
  await expect(dialogo.getByRole('alert')).toContainText('passa do saldo do título (R$ 300,00)');
  expect(chamadas).toEqual([]);
});

test('12.1: Esc fecha o dialogo de baixa e tira o parametro da URL', async ({ page }) => {
  await montar(page);
  await page.goto('/empresa/contas?aba=pagar&baixa=p1');
  const dialogo = page.getByRole('dialog', { name: 'Dar baixa' });
  await expect(dialogo).toBeVisible(); // ancora
  await expect(dialogo).toHaveAttribute('aria-modal', 'true');
  // O foco abre DENTRO do dialogo (no valor), nao no botao de fechar.
  await expect(dialogo.getByLabel('Valor (R$)')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialogo).toHaveCount(0);
  await expect(page).toHaveURL(/aba=pagar/);
  await expect(page).not.toHaveURL(/baixa=/);
});

test('12.1: sem o verbo baixar_titulo, o deep link NAO abre o dialogo', async ({ page }) => {
  await montar(page);
  await mockarVinculo(page, { papel: 'financeiro', permissoes: ['lancar', 'editar_alheio'], escopo: 'tudo', setorId: null });
  await page.goto('/empresa/contas?aba=pagar&baixa=p1');
  // ANCORA POSITIVA: a tela montou, com o titulo na lista do bloco 2.
  await expect(page.locator('[data-bloco="titulos"] li[data-id="p1"]')).toBeVisible();
  await expect(page.getByRole('dialog', { name: 'Dar baixa' })).toHaveCount(0);
});

// ── DialogoDeTransferencia ──────────────────────────────────────────────────

test('12.5: "Transferir entre contas" do bloco 1 abre o dialogo (R6)', async ({ page }) => {
  await montar(page);
  await page.goto('/empresa/contas');
  await page.locator('[data-bloco="posicao"]').getByRole('button', { name: 'Transferir entre contas' }).press('Enter');
  await expect(page.getByRole('dialog', { name: 'Transferir entre contas' })).toBeVisible();
  await expect(page).toHaveURL(/transferencia=1/);
});

test('12.5: sem o verbo lancar, o bloco 1 NAO oferece transferir', async ({ page }) => {
  await montar(page);
  await mockarVinculo(page, { papel: 'financeiro', permissoes: ['baixar_titulo', 'conciliar_banco'], escopo: 'tudo', setorId: null });
  await page.goto('/empresa/contas?transferencia=1');
  const bloco = page.locator('[data-bloco="posicao"]');
  await expect(bloco.locator('[data-valor]').first()).toHaveText('R$ 9.200,00'); // ancora
  await expect(bloco.getByRole('button', { name: 'Transferir entre contas' })).toHaveCount(0);
  await expect(page.getByRole('dialog', { name: 'Transferir entre contas' })).toHaveCount(0);
});

test('12.5: a transferencia manda as DUAS pernas numa RPC so', async ({ page }) => {
  await montar(page);
  const chamadas = await registrar(page, 'transferir_entre_contas', TRANSF_OK);
  await page.goto('/empresa/contas?transferencia=1');

  const dialogo = page.getByRole('dialog', { name: 'Transferir entre contas' });
  await expect(dialogo).toBeVisible(); // ancora
  await dialogo.getByLabel('Sai de').selectOption('c1');
  await dialogo.getByLabel('Entra em').selectOption('c2');
  await dialogo.getByLabel('Valor (R$)').fill('400,00');
  await expect(dialogo.locator('[data-previa-transferencia]')).toContainText('de Caixa e entra R$ 400,00 em Itaú PJ');
  await dialogo.getByRole('button', { name: 'Registrar as duas pernas' }).press('Enter');

  await expect.poll(() => chamadas.length).toBe(1);
  expect(chamadas[0]).toMatchObject({ p_origem: 'c1', p_destino: 'c2', p_valor: 400, p_data: '2026-09-16' });
  await expect(dialogo).toHaveCount(0);
});

test('12.5: origem igual a destino e RECUSADO na tela, antes de sair da maquina', async ({ page }) => {
  await montar(page);
  let bateu = false;
  await page.route('**/rest/v1/rpc/transferir_entre_contas*', async (r) => {
    bateu = true;
    await r.abort();
  });
  await page.goto('/empresa/contas?transferencia=1');
  const dialogo = page.getByRole('dialog', { name: 'Transferir entre contas' });
  await dialogo.getByLabel('Sai de').selectOption('c1');
  await dialogo.getByLabel('Entra em').selectOption('c1');
  await dialogo.getByLabel('Valor (R$)').fill('400,00');
  await dialogo.getByRole('button', { name: 'Registrar as duas pernas' }).press('Enter');
  // ANCORA POSITIVA: a objecao aparece, com palavras...
  await expect(dialogo.getByRole('alert')).toContainText(/mesma conta/i);
  // ...e so por isso o `false` abaixo significa alguma coisa.
  expect(bateu).toBe(false);
});
