import { expect, type Page } from 'playwright/test';
import { importarMock, interceptarRest } from './mock-rest';

const USUARIO = 'usuario-mock';
const AGORA = '2026-08-01T12:00:00.000Z';

function linha(
  id: string,
  ticker: string,
  nome: string,
  classe: 'acao' | 'fii' | 'cripto',
  quantidade: number,
  preco_medio: number,
) {
  return {
    id,
    usuario_id: USUARIO,
    criado_em: AGORA,
    atualizado_em: AGORA,
    ticker,
    nome,
    classe,
    quantidade,
    preco_medio,
  };
}

/**
 * Carteira do teste. Os números são escolhidos para que TODA soma feche em
 * centavos exatos, e a conta esperada está escrita aqui para o dia em que o
 * mock mudar e a asserção passar a acusar o teste, não o código:
 *
 *   PETR4    100        × 38,50 →  3.850,00 investido · cotado 43,42 →  4.342,00
 *   HGLG11    30        × 160,00 → 4.800,00 investido · SEM COTAÇÃO  →  4.800,00
 *   bitcoin    0,00123456 × 250.000,00 → 308,64 · cotado 319.817 → 394,83
 *   ────────────────────────────────────────────────────────────────────────
 *   investido 8.958,64   atual 9.536,83   resultado +578,19 (+6,5%)
 */
export const ativosMock = [
  linha('ativo-petr4', 'PETR4', 'Petrobras PN', 'acao', 100, 38.5),
  linha('ativo-hglg11', 'HGLG11', 'CSHG Logística', 'fii', 30, 160),
  // Quantidade fracionária de propósito: prova que a tela NÃO arredonda
  // quantidade (só dinheiro é inteiro em centavos).
  linha('ativo-bitcoin', 'bitcoin', 'Bitcoin', 'cripto', 0.00123456, 250000),
];

/**
 * Resposta da Edge Function `cotacoes` com UMA falha: HGLG11 não veio. Isso não
 * é erro da requisição — é o caminho que a tela precisa saber narrar por escrito.
 */
export const cotacoesMock = {
  precos: {
    PETR4: { preco: 43.42, variacao_pct: 1.2 },
    bitcoin: { preco: 319817, variacao_pct: -0.8 },
  },
  falhas: ['HGLG11'],
};

export type OpcoesInvestir = {
  ativos?: unknown[];
  /** Corpo devolvido pela function. `null` = a function responde 502. */
  cotacoes?: unknown | null;
};

/**
 * Abre a aba Investir com a rede interceptada, no tamanho pedido.
 *
 * Mesmo desenho de `prepararGastos`: tema fixado antes do primeiro paint (o
 * script anti-flash do `index.html` lê `localStorage.theme`), rotas de REST e da
 * Edge Function servidas por `route.fulfill`, e uma asserção POSITIVA de
 * renderização no fim — sem ela, uma página em branco também "passaria" no
 * cheque de overflow.
 */
export async function prepararInvestir(
  page: Page,
  largura: number,
  opcoes: OpcoesInvestir = {},
): Promise<void> {
  const { ativos = ativosMock, cotacoes = cotacoesMock } = opcoes;

  await page.addInitScript(() => {
    window.localStorage.setItem('theme', 'light');
  });
  await page.goto('/__preview/investir');
  await interceptarRest(page, 'ativos', ativos as unknown[]);
  await page.route('**/functions/v1/cotacoes', (route) =>
    cotacoes === null
      ? route.fulfill({
          status: 502,
          contentType: 'application/json',
          body: JSON.stringify({ erro: 'Não consegui buscar as cotações agora.' }),
        })
      : route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(cotacoes),
        }),
  );
  await page.setViewportSize({ width: largura, height: 780 });
  await page.reload({ waitUntil: 'networkidle' });
  await expect(page.getByRole('heading', { name: 'Investir' })).toBeVisible();
}

/** Rota do card de investimentos dentro da Carteira (plano B da Fase 7b). */
export const PORTA_INVESTIR = '/investir';

/**
 * Abre a aba CARTEIRA com a mesma rede interceptada da Investir MAIS os mocks
 * de contas/categorias/transações que a tela precisa.
 *
 * Existe porque, no plano B, a Carteira passou a ser o ÚNICO caminho para
 * `/investir`: o card entra na tela de outra feature e por isso precisa das
 * duas redes de mock ao mesmo tempo.
 */
export async function prepararCarteira(
  page: Page,
  largura: number,
  opcoes: OpcoesInvestir = {},
): Promise<void> {
  const { ativos = ativosMock, cotacoes = cotacoesMock } = opcoes;

  await page.addInitScript(() => {
    window.localStorage.setItem('theme', 'light');
  });
  await page.goto('/__preview/carteira');
  const mock = await importarMock<{
    categoriasMock: unknown[];
    contasMock: unknown[];
    transacoesMock: unknown[];
  }>(page, '/src/features/carteira/mock.ts');
  await interceptarRest(page, 'categorias', mock.categoriasMock);
  await interceptarRest(page, 'contas', mock.contasMock);
  await interceptarRest(page, 'transacoes', mock.transacoesMock);
  await interceptarRest(page, 'ativos', ativos as unknown[]);
  await page.route('**/functions/v1/cotacoes', (route) =>
    cotacoes === null
      ? route.fulfill({
          status: 502,
          contentType: 'application/json',
          body: JSON.stringify({ erro: 'Não consegui buscar as cotações agora.' }),
        })
      : route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(cotacoes),
        }),
  );
  await page.setViewportSize({ width: largura, height: 780 });
  await page.reload({ waitUntil: 'networkidle' });
  await expect(page.getByRole('heading', { name: 'Carteira' })).toBeVisible();
}
