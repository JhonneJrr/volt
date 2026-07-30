import type { Page } from 'playwright/test';

/** Faz a página importar um módulo `mock.ts` do próprio servidor de dev (Vite serve TS transformado). */
export async function importarMock<T>(page: Page, caminhoAbsoluto: string): Promise<T> {
  return page.evaluate(async (mod) => {
    const m = await import(/* @vite-ignore */ mod);
    return m as unknown;
  }, caminhoAbsoluto) as Promise<T>;
}

// Intercepta `**/rest/v1/<tabela>*` (PostgREST) devolvendo `dados` como o corpo JSON.
// (comentário de linha, não JSDoc: o glob contém "*/", que fecharia um bloco /** */ cedo demais.)
export async function interceptarRest(page: Page, tabela: string, dados: unknown[]): Promise<void> {
  await page.route(`**/rest/v1/${tabela}*`, (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(dados) }),
  );
}

/** scrollWidth do documento excede a largura da janela em mais de 1px? */
export async function temOverflowHorizontal(page: Page): Promise<boolean> {
  return page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
}
