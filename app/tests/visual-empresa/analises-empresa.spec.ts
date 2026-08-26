/**
 * A aba Análises (Task 16, microprocessos `2.4`/`2.5`/`2.6` — ver
 * `docs/MAPA-DE-PROCESSOS.md`): a ÚNICA tela do Volt Empresa que não é
 * fotografia de um mês — mostra uma JANELA (3/6/12 meses) de tendência.
 *
 * Consome `useAnalisesEmpresa` (Task 15). Navega por rota REAL (`/empresa`,
 * `RequerModoEmpresa`), mesmo padrão de `empresa-shell-item-ativo.spec.ts` e
 * `nav-por-permissao.spec.ts`: sessão FALSA em `localStorage`, nenhuma rede
 * real (`auth/v1`/`rest/v1` respondidos localmente).
 */
import { expect, test } from 'playwright/test';
import { interceptarPerfilAcesso, interceptarRest } from '../visual/helpers/mock-rest';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';

// Congela o relógio: a janela padrão (6 meses) e o teste da janela de 12
// meses dependem do MÊS CORRENTE não apodrecer o teste com o tempo real.
const MOMENTO_DO_MOCK = new Date('2026-08-25T12:00:00');
const USUARIO_MOCK = 'usuario-analises';
const EMPRESA_ID = 'empresa-analises';

async function prepararRede(page: import('playwright/test').Page): Promise<void> {
  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [{ id: EMPRESA_ID, nome: 'Empresa Análises', pessoal: false }]);
  await injetarSessaoFake(page, USUARIO_MOCK);
}

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(MOMENTO_DO_MOCK);
  await prepararRede(page);
});

test('a aba Analises existe, abre, e a janela padrao e 6 meses', async ({ page }) => {
  await page.goto('/empresa');
  await page.getByRole('link', { name: 'Análises' }).click();
  await expect(page).toHaveURL(/\/empresa\/analises$/);
  await expect(page.getByRole('button', { name: '6 meses', pressed: true })).toBeVisible();
});

test('trocar a janela repete as transacoes com o periodo novo', async ({ page }) => {
  const urls: string[] = [];
  await page.route('**/rest/v1/transacoes*', async (rota) => {
    urls.push(rota.request().url());
    return rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
  });
  await page.goto('/empresa/analises');
  await page.getByRole('button', { name: '12 meses' }).click();
  await expect.poll(() => urls.some((u) => u.includes('2025-'))).toBe(true);
});

test('NENHUM indicador de pessoa fisica aparece', async ({ page }) => {
  await page.goto('/empresa/analises');
  await expect(page.getByText(/taxa de poupança|patrimônio|investimento/i)).toHaveCount(0);
});

test('analista de escopo proprios ve o vazio que EXPLICA o recorte, nao um vazio mudo', async ({ page }) => {
  // Eu = analista do Comercial, escopo 'proprios' -- o RLS já recortou as
  // transações (devolve `[]` aqui, mas na vida real seriam só as próprias).
  await page.route('**/rest/v1/setores*', (rota) =>
    rota.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([{ id: 'setor-comercial', nome: 'Comercial' }]),
    }),
  );
  await page.route('**/rest/v1/cargos*', (rota) =>
    rota.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        { id: 'cargo-analista', nome: 'Analista', escopo: 'proprios', permissoes: ['lancar'] },
      ]),
    }),
  );
  await page.route('**/rest/v1/espaco_membros*', (rota) =>
    rota.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        {
          usuario_id: USUARIO_MOCK,
          papel: 'lancador',
          cargo_id: 'cargo-analista',
          setor_id: 'setor-comercial',
          ativo: true,
        },
      ]),
    }),
  );

  await page.goto('/empresa/analises');
  await expect(page.getByText(/Comercial/)).toBeVisible();
  await expect(page.getByText(/você vê apenas|seu setor/i)).toBeVisible();
});

test('falha de rede em transacoes mostra erro em CADA bloco -- nunca zero/vazio fabricado (achado Important da revisão)', async ({
  page,
}) => {
  // `useAnalisesEmpresa` compõe QUATRO queries (transações/orçamentos/
  // setores/categorias) numa única flag `erro` -- falhar UMA já derruba a
  // flag para os quatro blocos. Antes desta correção, só existia um banner
  // global no topo: os quatro blocos abaixo continuavam desenhando dado
  // zerado/vazio como se fosse fato real (FluxoMensal com a janela toda
  // zerada, StatTiles em "R$ 0,00", donuts em "Nenhum gasto no período").
  await page.route('**/rest/v1/transacoes*', (rota) =>
    rota.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"erro"}' }),
  );

  await page.goto('/empresa/analises');

  const alertas = page.getByRole('alert');
  await expect(alertas).toHaveCount(4);

  // O gráfico de fluxo mensal NÃO deve aparecer -- nem com a série toda
  // zerada: em erro, o bloco 1 mostra só o alerta.
  await expect(page.getByText('Entradas')).toHaveCount(0);
  await expect(page.getByText('Saídas')).toHaveCount(0);

  // Os StatTiles de orçado/realizado NÃO devem aparecer com "R$ 0,00"
  // fabricado -- o bloco 2 mostra só o alerta.
  await expect(page.getByText('Orçado em 6 meses')).toHaveCount(0);
  await expect(page.getByText('Realizado em 6 meses')).toHaveCount(0);

  // Os dois donuts NÃO devem mostrar "Nenhum gasto no período" (o vazio
  // GENUÍNO do componente) como se fosse fato -- é falha de rede, não
  // ausência de gasto.
  await expect(page.getByText('Nenhum gasto no período')).toHaveCount(0);
});
