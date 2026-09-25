/**
 * O piso de UI da tela de cargo nova (spec 2026-09-24-tela-de-cargo-folha
 * §6.3): alvo de 44px em tudo que se toca, e nenhum estouro horizontal nos
 * três lugares -- folha no celular e diálogo de 512px com o resumo mais longo.
 */
import { expect, test } from 'playwright/test';
import type { Page } from 'playwright/test';
import { PERMISSOES } from '../../src/lib/permissoes';
import type { Escopo, Permissao } from '../../src/lib/permissoes';
import { interceptarPerfilAcesso, interceptarRest } from '../visual/helpers/mock-rest';
import { medirAlvosTocaveis } from '../visual/helpers/piso';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';

const UID = 'usuario-piso-cargo';
const EMPRESA_ID = 'empresa-piso-cargo';
const FATURISTA = { id: 'cargo-faturista-pc2', nome: 'Faturista', nivel: 3, escopo: 'setor' as Escopo, permissoes: ['lancar'] as Permissao[] };
/** O cargo com TODOS os verbos: copiá-lo produz o resumo mais longo possível. */
const TOTAL = { id: 'cargo-total-pc2', nome: 'Total', nivel: 2, escopo: 'tudo' as Escopo, permissoes: [...PERMISSOES] };

async function prepararRede(page: Page) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [{ id: EMPRESA_ID, nome: 'Empresa Piso', pessoal: false }]);
  await interceptarRest(page, 'espaco_membros', [
    { usuario_id: UID, papel: 'dono', cargo_id: null, setor_id: null, ativo: true },
  ]);
  await interceptarRest(page, 'cargos', [FATURISTA, TOTAL]);
  await page.route('**/rest/v1/rpc/espacos_onde_posso*', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([EMPRESA_ID]) }),
  );
  await interceptarRest(page, 'rpc/membros_do_espaco', [
    { usuario_id: UID, nome: 'Dona Teste', avatar_url: null, papel: 'dono' },
  ]);
  await injetarSessaoFake(page, UID);
}

async function abrirGrade(page: Page) {
  await page.goto('/empresa/pessoas');
  await page.getByRole('button', { name: 'Grade' }).click();
}

test('na folha, com a lista de cópia aberta e todos os módulos ligados, todo alvo tem 44px', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await prepararRede(page);
  await abrirGrade(page);
  await page.getByRole('button', { name: /Cargo Faturista,/ }).click();
  const folha = page.getByRole('dialog', { name: 'Cargo' });
  await folha.getByText('Ver todos os módulos', { exact: true }).click();
  await folha.getByRole('button', { name: 'Copiar permissões de outro cargo' }).click();
  await expect(folha.getByRole('list', { name: 'Cargos para copiar' })).toBeVisible();

  // B1 (onda final): `.filter((a) => a.temCaixa)` sozinho jogava fora
  // exatamente o que `medirAlvosTocaveis` (regra 4 de `helpers/piso.ts`)
  // devolve para pegar um controle colapsado -- afirma vazio ANTES de medir,
  // como `primeira-pessoa.spec.ts:71-77`.
  const todosOsAlvos = await medirAlvosTocaveis(page, '[role="dialog"][aria-modal="true"]');
  expect(
    todosOsAlvos.filter((a) => !a.temCaixa).map((a) => `${a.tag} "${a.nome}"`),
    'alvo no DOM sem caixa tocável',
  ).toEqual([]);
  const alvos = todosOsAlvos.filter((a) => a.temCaixa);
  expect(alvos.length, 'nenhum alvo medido').toBeGreaterThan(20);
  for (const a of alvos) {
    expect(a.alturaTocavel, `"${a.nome}": altura`).toBeGreaterThanOrEqual(44);
  }
  for (const a of alvos.filter((x) => x.tag === 'input' && x.nome !== 'Nome do cargo' && x.nome !== 'Grau')) {
    expect(a.larguraTocavel, `"${a.nome}": largura`).toBeGreaterThanOrEqual(44);
  }
});

test('no celular (390px) a folha não estoura na horizontal e o Salvar fica à vista', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await prepararRede(page);
  await abrirGrade(page);
  await page.getByRole('button', { name: /Cargo Faturista,/ }).click();
  const folha = page.getByRole('dialog', { name: 'Cargo' });
  await folha.getByText('Ver todos os módulos', { exact: true }).click();

  const estouro = await page
    .locator('[data-miolo-da-folha]')
    .evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(estouro, 'o miolo da folha rola na horizontal').toBeLessThanOrEqual(1);
  const salvar = await folha.getByRole('button', { name: 'Salvar alterações' }).boundingBox();
  expect(salvar).not.toBeNull();
  expect((salvar?.y ?? 0) + (salvar?.height ?? 0)).toBeLessThanOrEqual(844);
});

test('Criar cargo (512px) com o resumo mais longo possível: nada estoura na horizontal', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await prepararRede(page);
  await abrirGrade(page);
  await page.getByRole('button', { name: 'Cargo novo neste grau, Grau 3' }).click();
  const dialogo = page.getByRole('dialog', { name: 'Criar cargo' });
  await dialogo.getByRole('button', { name: 'Copiar permissões de outro cargo' }).click();
  await dialogo.getByRole('list', { name: 'Cargos para copiar' }).getByRole('button', { name: /^Total/ }).click();

  const matriz = dialogo.locator('[data-matriz-do-cargo]');
  await expect(matriz.locator('[data-frase-do-resumo]')).toContainText('Pode ');
  const estouro = await matriz.evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(estouro, 'a matriz estoura o diálogo de 512px').toBeLessThanOrEqual(1);
});
