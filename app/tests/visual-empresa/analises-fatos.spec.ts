/**
 * Fase C, Task 3 — o painel de fatos da Análises (microprocessos `1.5`, `2.4`,
 * `2.6`, `12.1–12.3`, `2.5`): a tela deixa de mostrar números e passa a
 * organizá-los para serem explicados. Determinístico, custo zero, sempre
 * visível — a tela serve mesmo com a IA fora do ar (spec D3).
 *
 * Molde de mock herdado de `analises-empresa.spec.ts` (apagado nesta task):
 * relógio congelado com `page.clock.setFixedTime`, rede de contenção
 * (`**\/rest/v1/**` → `[]`), `interceptarPerfilAcesso`/`interceptarRest`/
 * `injetarSessaoFake`. Cada teste sobrepõe só as rotas de que precisa —
 * rotas registradas DEPOIS vencem as do `beforeEach` (Playwright resolve na
 * ordem inversa de registro).
 */
import { expect, test } from 'playwright/test';
import { interceptarPerfilAcesso, interceptarRest } from '../visual/helpers/mock-rest';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';

// Congela o relógio em agosto/2026 -- o mês ativo (memória de 6 meses, "mês
// anterior" = julho) não pode depender do relógio real.
const MOMENTO_DO_MOCK = new Date('2026-08-25T12:00:00');
const USUARIO_MOCK = 'usuario-analises-fatos';
const EMPRESA_ID = 'empresa-analises-fatos';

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
  await page.setViewportSize({ width: 1280, height: 900 });
});

test('a tela ancora no MES ATIVO, nao no relogio real', async ({ page }) => {
  // O defeito D1.1: navegar para julho em Lancamentos e abrir a Analises
  // devolvia agosto, sem aviso.
  await page.goto('/empresa/lancamentos');
  await page.getByRole('button', { name: /mês anterior/i }).click();
  await page.getByRole('link', { name: 'Análises' }).click();
  await expect(page).toHaveURL(/\/empresa\/analises$/);
  await expect(page.getByTestId('analises-veredito')).toContainText(/julho de 2026/i);
});

test('os cinco blocos de fato aparecem, cada um com o codigo de microprocesso', async ({ page }) => {
  await page.goto('/empresa/analises');
  const painel = page.getByTestId('analises-painel-fatos');
  await expect(painel).toBeVisible();
  await expect(painel.getByTestId('analises-bloco')).toHaveCount(5);
  await expect(painel).toContainText('1.5');
  await expect(painel).toContainText('2.4');
  await expect(painel).toContainText('2.6');
  await expect(painel).toContainText('2.5');
});

test('o veredito mostra resultado, margem e a variacao contra o mes anterior', async ({ page }) => {
  await interceptarRest(page, 'transacoes', [
    { id: 't1', tipo: 'entrada', valor: 178020, categoria_id: null, setor_id: null, conta_id: 'c1', data: '2026-08-10', efetivada: true, criado_em: new Date().toISOString() },
    { id: 't2', tipo: 'saida', valor: 135840, categoria_id: null, setor_id: null, conta_id: 'c1', data: '2026-08-11', efetivada: true, criado_em: new Date().toISOString() },
  ]);
  await page.goto('/empresa/analises');
  const veredito = page.getByTestId('analises-veredito');
  await expect(veredito).toContainText(/42\.180/);
  await expect(veredito).toContainText(/23,7%/);
  await expect(veredito).toContainText(/julho/i);
});

test('o orcado x realizado usa a conta do Orcamento, casando setor E categoria', async ({ page }) => {
  // Mock: orcamento de 1.000 no centro Comercial/categoria X, uma saida de
  // 800 nesse centro e uma de 999 em OUTRO centro na mesma categoria.
  await interceptarRest(page, 'orcamentos', [
    { id: 'orc1', setor_id: 'setor-comercial', categoria_id: 'cat-x', limite: 1000, mes_referencia: '2026-08' },
  ]);
  await interceptarRest(page, 'transacoes', [
    { id: 't1', tipo: 'saida', valor: 800, categoria_id: 'cat-x', setor_id: 'setor-comercial', conta_id: 'c1', data: '2026-08-05', efetivada: true, criado_em: new Date().toISOString() },
    { id: 't2', tipo: 'saida', valor: 999, categoria_id: 'cat-x', setor_id: 'setor-outro', conta_id: 'c1', data: '2026-08-06', efetivada: true, criado_em: new Date().toISOString() },
  ]);
  await page.goto('/empresa/analises');
  const bloco = page.getByTestId('analises-orcado');
  await expect(bloco).toContainText(/800/);
  await expect(bloco).not.toContainText(/1\.799/); // a soma bruta que a tela velha fazia
});

test('a serie mensal e a de lib/agregacao — seis pontos, o ultimo e o mes ativo', async ({ page }) => {
  await page.goto('/empresa/analises');
  const memoria = page.getByTestId('analises-memoria');
  await expect(memoria.getByTestId('analises-memoria-ponto')).toHaveCount(6);
  await expect(memoria.getByTestId('analises-memoria-ponto').last()).toContainText(/ago/i);
});

test('falha de rede diz que falhou — nunca pinta zero como se fosse apuracao', async ({ page }) => {
  await page.route('**/rest/v1/transacoes*', (rota) => rota.fulfill({ status: 500, body: '{}' }));
  await page.goto('/empresa/analises');
  const alerta = page.getByRole('alert');
  await expect(alerta).toBeVisible();
  // Ancora positiva acima; so entao o negativo.
  await expect(page.getByTestId('analises-veredito')).toHaveCount(0);
});

test('quem tem escopo recortado ve a explicacao do recorte, nao um vazio mudo', async ({ page }) => {
  // Reaproveite o mock de vinculo `escopo: 'proprios'` do spec antigo -- eu =
  // analista do Comercial. Transacoes seguem no catch-all `[]` do
  // `beforeEach`: o RECORTE genuinamente vazio (nao falha de rede) e o que
  // este teste cobre.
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
  await expect(page.getByText(/no seu setor|dos seus lançamentos/i)).toBeVisible();
});
