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
