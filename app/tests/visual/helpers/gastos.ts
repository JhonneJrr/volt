import { expect, type Page } from 'playwright/test';
import { importarMock, interceptarRest } from './mock-rest';

/**
 * Os mocks da aba Gastos são de julho/2026 (mês fixo no arquivo). Congelamos o
 * relógio do navegador para que `orcamentosDoMes` continue casando com eles
 * depois que a data real passar — senão o teste apodrece sozinho.
 */
const MOMENTO_DOS_MOCKS = new Date('2026-07-15T12:00:00');

/**
 * Abre a aba Gastos com a rede interceptada, no tamanho pedido.
 *
 * Fica aqui, e não dentro de um `.spec.ts`, porque dois arquivos de teste
 * precisam dela com contextos de browser diferentes (`fluxo-visual` com mouse,
 * `leque-toque` com `hasTouch`), e um spec não pode importar de outro sem que o
 * runner colete os testes duas vezes.
 */
export async function prepararGastos(
  page: Page,
  largura: number,
  tema: 'claro' | 'escuro' = 'claro',
): Promise<void> {
  // O tema é escolhido ANTES do primeiro paint: `index.html` tem um script
  // anti-flash que lê a chave "theme" do localStorage, a mesma do ThemeToggle.
  // Sem fixar aqui, o resultado dependeria do tema do SO da máquina que roda —
  // e a Tarefa 13 mede contraste nos DOIS temas.
  await page.addInitScript((valor) => {
    window.localStorage.setItem('theme', valor);
  }, tema === 'escuro' ? 'dark' : 'light');
  await page.clock.setFixedTime(MOMENTO_DOS_MOCKS);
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
  await page.setViewportSize({ width: largura, height: 780 });
  await page.reload({ waitUntil: 'networkidle' });
  // Asserção positiva de renderização: sem isso, uma página em branco também
  // "passa" no cheque de overflow. O heading é o título do Reservatório — o
  // match por `name` do Playwright é case-insensitive, então "GASTOS" casa.
  await expect(page.getByRole('heading', { name: 'Gastos' })).toBeVisible();
}
