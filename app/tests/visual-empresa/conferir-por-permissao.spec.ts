/**
 * Ajustes pós-teste em produção (02/09/2026), item B — a lista só OFERECE
 * "Conferir" para quem a policy `transacoes_update` (0032) deixaria passar.
 *
 * Causa raiz medida em produção: funcionário com escopo `setor` VÊ o
 * lançamento do colega, clica "Conferir", o UPDATE afeta 0 linhas e a tela
 * mostrava "Cannot coerce the result to a single JSON object". Agora a ação
 * some da linha que ele não pode alterar (`podeEditarTransacao`, o espelho
 * de exibição da policy) — e, se ainda assim o servidor recusar, a mensagem
 * é em português (`mensagemDoBanco`, unit em `onboarding.spec.ts`).
 *
 * Mesmo mock de vínculo de `recorte-visivel.spec.ts`; mesma rede filtro-aware
 * de `pendencias.spec.ts`.
 */
import { expect, test } from 'playwright/test';

const MOMENTO_DOS_MOCKS = new Date('2026-08-15T12:00:00');
const EU = 'usuario-mock';
const COLEGA = 'usuario-colega';
const SETOR = { id: 'setor-comercial', nome: 'Comercial' };

function pendente(id: string, descricao: string, criadoPor: string) {
  return {
    id,
    tipo: 'saida',
    efetivada: false,
    valor: 50,
    descricao,
    data: '2026-08-10',
    categoria_id: null,
    conta_id: 'c1',
    espaco_id: EU,
    setor_id: SETOR.id,
    origem: 'manual',
    origem_metadata: null,
    boleto_url: null,
    criado_por: criadoPor,
    criado_em: '',
    atualizado_em: '',
  };
}

const MINHA = pendente('minha', 'Lançamento meu', EU);
const DO_COLEGA = pendente('do-colega', 'Lançamento do colega', COLEGA);

async function mockarRede(
  page: import('playwright/test').Page,
  vinculo: { papel: 'dono' | 'lancador'; cargoId: string | null },
) {
  await page.route('**/rest/v1/transacoes*', async (route) => {
    const url = new URL(route.request().url());
    const tipo = url.searchParams.get('tipo');
    const itens = [MINHA, DO_COLEGA].filter((t) => tipo === null || `eq.${t.tipo}` === tipo);
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(itens) });
  });
  for (const rota of ['categorias', 'contas']) {
    await page.route(`**/rest/v1/${rota}*`, (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
    );
  }
  await page.route('**/rest/v1/setores*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([SETOR]) }),
  );
  await page.route('**/rest/v1/cargos*', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        { id: 'cargo-vendedor', nome: 'Vendedor', escopo: 'setor', permissoes: ['lancar', 'editar_proprio'] },
      ]),
    }),
  );
  await page.route('**/rest/v1/espaco_membros*', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        { usuario_id: EU, papel: vinculo.papel, cargo_id: vinculo.cargoId, setor_id: SETOR.id, ativo: true },
      ]),
    }),
  );
}

test('funcionário com editar_proprio (sem editar_alheio) vê "Conferir" SÓ no lançamento que ele mesmo fez (item B)', async ({
  page,
}) => {
  await page.clock.setFixedTime(MOMENTO_DOS_MOCKS);
  await mockarRede(page, { papel: 'lancador', cargoId: 'cargo-vendedor' });

  await page.goto('/__preview/empresa-pendencias?aba=conferir');
  await expect(page.locator('[data-pendencias]')).toBeVisible();

  const minha = page.getByRole('listitem').filter({ hasText: MINHA.descricao });
  const doColega = page.getByRole('listitem').filter({ hasText: DO_COLEGA.descricao });

  // Âncora positiva: as DUAS linhas estão na tela (o escopo `setor` deixa ver
  // o lançamento do colega) — só a ação difere.
  await expect(minha).toBeVisible();
  await expect(doColega).toBeVisible();
  await expect(minha.getByRole('button', { name: 'Conferir' })).toBeVisible();
  await expect(doColega.getByRole('button', { name: 'Conferir' })).toHaveCount(0);
  // A edição inline segue a mesma regra: a linha do colega não tem célula editável.
  await expect(minha.getByRole('button', { name: `Descrição de ${MINHA.descricao}` })).toBeVisible();
  await expect(doColega.getByRole('button', { name: `Descrição de ${DO_COLEGA.descricao}` })).toHaveCount(0);
});

test('dono vê "Conferir" em todas as linhas, com ou sem cargo (item B)', async ({ page }) => {
  await page.clock.setFixedTime(MOMENTO_DOS_MOCKS);
  await mockarRede(page, { papel: 'dono', cargoId: null });

  await page.goto('/__preview/empresa-pendencias?aba=conferir');
  await expect(page.locator('[data-pendencias]')).toBeVisible();

  const minha = page.getByRole('listitem').filter({ hasText: MINHA.descricao });
  const doColega = page.getByRole('listitem').filter({ hasText: DO_COLEGA.descricao });
  await expect(minha.getByRole('button', { name: 'Conferir' })).toBeVisible();
  await expect(doColega.getByRole('button', { name: 'Conferir' })).toBeVisible();
});
