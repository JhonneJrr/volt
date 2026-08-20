/**
 * Canário do servidor de 5184 (Task 9a, achado M5 da revisão).
 *
 * `webServer` usa `reuseExistingServer: !process.env.CI` — se algo já estiver
 * respondendo em `localhost:5184` (de outra sessão, outro projeto, um `npm run
 * dev` esquecido rodando) o Playwright REUSA sem checar se aquele servidor
 * subiu com `VITE_MODO=empresa`. Um servidor velho ali reproduziria em
 * silêncio o EXATO bug que esta task caçou: `VITE_MODO` não chega ao cliente,
 * toda conta 'trabalho' é expulsa da porta pessoal, e os testes falhariam de
 * um jeito confuso (mensagem de porta errada) em vez de apontar direto para a
 * causa.
 *
 * `beforeAll` (não um teste comum) de propósito: é a checagem de ambiente
 * desta suíte, não uma alegação de produto — roda uma vez, antes de qualquer
 * teste do arquivo, e falha ALTO E CEDO com um nome que já diz o problema.
 *
 * ⚠️ NÃO use `importarMock` (helper de `visual/helpers/mock-rest.ts`) aqui:
 * ele devolve o módulo inteiro para o Node via `page.evaluate`, e Playwright
 * NÃO consegue serializar valores de FUNÇÃO through essa fronteira — as
 * chaves sobrevivem (`Object.keys` acha `modoAtual`), mas o valor vira
 * `undefined` do lado do Node. `importarMock` só funciona para os `mock.ts`
 * que exportam DADO (arrays JSON-serializáveis) — nunca para módulos que
 * exportam função, como `lib/modo.ts`. A chamada de `modoAtual()` precisa
 * acontecer DENTRO do `page.evaluate`, devolvendo só a STRING do resultado.
 */
import { expect, test } from 'playwright/test';

async function modoNoCliente(page: import('playwright/test').Page): Promise<string> {
  return page.evaluate(async () => {
    const m = (await import(/* @vite-ignore */ '/src/lib/modo.ts')) as { modoAtual: () => string };
    return m.modoAtual();
  });
}

test.beforeAll(async ({ browser }) => {
  const page = await browser.newPage();
  await page.goto('/login');
  const modo = await modoNoCliente(page);
  await page.close();

  expect(
    modo,
    'o servidor em localhost:5184 respondeu sem VITE_MODO=empresa — provavelmente um processo ' +
      'velho foi REUSADO (reuseExistingServer). Mate o processo na porta 5184 e rode de novo.',
  ).toBe('empresa');
});

test('canário: VITE_MODO chegou ao cliente como "empresa"', async ({ page }) => {
  await page.goto('/login');
  expect(await modoNoCliente(page)).toBe('empresa');
});
