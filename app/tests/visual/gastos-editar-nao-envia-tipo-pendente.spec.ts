import { expect, test, type Page } from 'playwright/test';
import { prepararGastos } from './helpers/gastos';

/**
 * Ordem do dono (24/08, spec Empresa 3 §6.3): editar um lançamento no Volt
 * Empresa passou a permitir trocar `tipo`/`efetivada` (ver
 * `tests/visual-empresa/eixo-saida-entrada.spec.ts`, "editar tipo e pendente
 * de um lançamento existente…"). `AddGastoDialog`/`useGastosData` são
 * COMPARTILHADOS com o app pessoal — esta suíte é o portão isolado que prova
 * que a `GastosPage` (que nunca passa `permitirEscolherTipo`/`permitirPendente`)
 * continua exatamente como antes: o PATCH de uma edição nunca carrega `tipo`
 * nem `efetivada`, mesmo agora que o corpo do payload sabe repassar os dois
 * quando o formulário os habilita.
 */

/**
 * Registra o mock do PATCH de edição (`rest/v1/transacoes`) e devolve um
 * getter para o corpo capturado. Requisições que NÃO são PATCH caem em
 * `route.fallback()` — quem responde é o mock de LISTAGEM que `prepararGastos`
 * já registrou antes. Registrado DEPOIS de `prepararGastos`, então corre
 * primeiro (LIFO) — mesmo padrão de `nota-fiscal.spec.ts:interceptarInsercaoTransacao`.
 */
async function interceptarEdicaoTransacao(page: Page): Promise<() => unknown> {
  let corpo: unknown = null;
  await page.route('**/rest/v1/transacoes*', async (route) => {
    if (route.request().method() !== 'PATCH') {
      await route.fallback();
      return;
    }
    corpo = route.request().postDataJSON();
    await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
  });
  return () => corpo;
}

test('editar um gasto pessoal sem tocar em tipo/pendente não manda esses campos no PATCH (reverte Tasks 15/17, ordem do dono 24/08)', async ({
  page,
}) => {
  await prepararGastos(page, 390);
  const obterCorpoPatch = await interceptarEdicaoTransacao(page);

  await expect(page.getByText('Aluguel')).toBeVisible(); // âncora positiva

  await page.getByRole('button', { name: /Editar gasto Aluguel/ }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();

  // A `GastosPage` nunca passa `permitirEscolherTipo`/`permitirPendente` —
  // nem o seletor "+ Entrada / − Saída" nem o checkbox de pendência existem
  // aqui, em edição ou em criação. Continua exatamente como antes desta task.
  await expect(dialog.getByRole('button', { name: '+ Entrada' })).toHaveCount(0);
  await expect(dialog.getByRole('checkbox')).toHaveCount(0);

  await dialog.getByLabel(/descri/i).fill('Aluguel de julho, reajustado');
  await dialog.getByRole('button', { name: 'Salvar alterações' }).click();

  await expect.poll(() => obterCorpoPatch()).not.toBeNull();
  const corpo = obterCorpoPatch() as Record<string, unknown>;
  expect(corpo).toMatchObject({ descricao: 'Aluguel de julho, reajustado' });
  expect('tipo' in corpo).toBe(false);
  expect('efetivada' in corpo).toBe(false);
});
