/**
 * A tela de cargo em MATRIZ B (spec 2026-09-24-tela-de-cargo-folha, §5.4):
 * uma linha por módulo de `MODULOS`; cada linha começa só com o "Ver", e as
 * ações NASCEM na própria linha quando ele liga. A regra de coerência continua
 * em `fecharCoerencia`/`desmarcarModulo` (`lib/permissoes.ts`), nunca aqui.
 *
 * O teste antigo "marcar a ação marca o Ver sozinho" SAIU: com o "Ver"
 * desligado a ação não é renderizada, então o caminho de ida da cascata não
 * existe mais pela tela (continua provado em `permissoes-modulos.spec.ts`).
 *
 * Duas regras medidas herdadas da versão anterior deste arquivo:
 * 1. Marque clicando no TEXTO do rótulo -- `.check()` no `<input sr-only>` é
 *    interceptado pelo `<span>` decorativo.
 * 2. Escope toda consulta ao painel (`getByRole('dialog', { name: 'Cargo' })`):
 *    a grade continua montada por baixo.
 */
import { expect, test } from 'playwright/test';
import type { Locator, Page, Route } from 'playwright/test';
import { MODULOS } from '../../src/lib/permissoes';
import { interceptarPerfilAcesso, interceptarRest } from '../visual/helpers/mock-rest';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';

const UID = 'usuario-matriz-cargo';
const EMPRESA_ID = 'empresa-matriz-cargo';
const CARGO_ID = 'cargo-matriz';
const CARGO = { id: CARGO_ID, espaco_id: EMPRESA_ID, nome: 'Faturista', nivel: 3, escopo: 'setor', protegido: false, permissoes: ['lancar'] };

async function prepararRede(page: Page) {
  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [{ id: EMPRESA_ID, nome: 'Empresa Matriz', pessoal: false }]);
  await interceptarRest(page, 'espaco_membros', [
    { espaco_id: EMPRESA_ID, usuario_id: UID, papel: 'dono', cargo_id: null, setor_id: null, ativo: true, criado_em: '2026-01-01T00:00:00Z' },
  ]);
  await interceptarRest(page, 'cargos', [CARGO]);
  await page.route('**/rest/v1/rpc/espacos_onde_posso*', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([EMPRESA_ID]) }),
  );
  await page.route('**/rest/v1/rpc/membros_do_espaco*', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await injetarSessaoFake(page, UID);
}

async function abrirPainelDoCargo(page: Page): Promise<Locator> {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await prepararRede(page);
  await page.goto('/empresa/pessoas');
  await page.getByRole('button', { name: 'Faturista' }).click();
  const painel = page.getByRole('dialog', { name: 'Cargo' });
  await expect(painel).toBeVisible();
  return painel;
}

async function alternar(painel: Locator, rotulo: string) {
  await painel.getByText(rotulo, { exact: true }).click();
}

function modulo(painel: Locator, rotulo: string): Locator {
  return painel.getByRole('group', { name: rotulo, exact: true });
}

test('a matriz tem UM grupo por módulo, dentro de "O que ela pode fazer", e nada além deles', async ({ page }) => {
  const painel = await abrirPainelDoCargo(page);
  const matriz = painel.getByRole('group', { name: 'O que ela pode fazer' });
  for (const m of MODULOS) {
    await expect(matriz.getByRole('group', { name: m.rotulo, exact: true }), m.id).toBeVisible();
  }
  await expect(matriz.locator('[data-modulo]')).toHaveCount(MODULOS.length);
  await expect(painel.getByRole('table')).toHaveCount(0);
  await expect(painel.getByText('Gestão e equipe')).toHaveCount(0);
});

test('ligar o "Ver" faz as ações nascerem NA LINHA; desligar recolhe', async ({ page }) => {
  const painel = await abrirPainelDoCargo(page);
  const faturamento = modulo(painel, 'Faturamento');
  await expect(faturamento.getByRole('checkbox', { name: 'Ver faturas' })).not.toBeChecked();
  await expect(faturamento.getByRole('checkbox', { name: 'Emitir faturas' })).toHaveCount(0);
  await expect(faturamento.getByText('2 ações aparecem ao marcar "Ver faturas"')).toBeVisible();

  await alternar(painel, 'Ver faturas');
  await expect(faturamento).toHaveAttribute('data-ligado', 'true');
  await expect(faturamento.getByRole('checkbox', { name: 'Emitir faturas' })).toBeVisible();
  await expect(faturamento.getByRole('checkbox', { name: 'Anular faturas e emitir notas de crédito' })).toBeVisible();
  await expect(faturamento.getByText('2 ações aparecem ao marcar "Ver faturas"')).toHaveCount(0);

  await alternar(painel, 'Ver faturas');
  await expect(faturamento).toHaveAttribute('data-ligado', 'false');
  await expect(faturamento.getByRole('checkbox', { name: 'Emitir faturas' })).toHaveCount(0);

  // Achado da revisão da Task 4 (rodada 1): `toHaveCount(0)` só prova que a
  // ação SUMIU DO DESENHO -- não que ela foi desmarcada por baixo. Ligar o
  // "Ver" de novo tem de trazer as duas ações de volta DESMARCADAS (nenhuma
  // das duas foi marcada nesta prova, então a reaparição desmarcada é o piso
  // que qualquer implementação tem de cumprir).
  await alternar(painel, 'Ver faturas');
  await expect(faturamento.getByRole('checkbox', { name: 'Emitir faturas' })).not.toBeChecked();
  await expect(faturamento.getByRole('checkbox', { name: 'Anular faturas e emitir notas de crédito' })).not.toBeChecked();
});

test('mão única: tirar ações mantém o "Ver" (módulo só de leitura); tirar o "Ver" leva as ações', async ({ page }) => {
  const painel = await abrirPainelDoCargo(page);
  const faturamento = modulo(painel, 'Faturamento');
  const ver = faturamento.getByRole('checkbox', { name: 'Ver faturas' });
  const emitir = faturamento.getByRole('checkbox', { name: 'Emitir faturas' });
  const anular = faturamento.getByRole('checkbox', { name: 'Anular faturas e emitir notas de crédito' });

  await alternar(painel, 'Ver faturas');
  await alternar(painel, 'Emitir faturas');
  await alternar(painel, 'Anular faturas e emitir notas de crédito');
  await expect(emitir).toBeChecked();
  await expect(anular).toBeChecked();

  await alternar(painel, 'Emitir faturas');
  await alternar(painel, 'Anular faturas e emitir notas de crédito');
  await expect(ver, 'desmarcar a última ação não pode desligar o Ver').toBeChecked();

  await alternar(painel, 'Emitir faturas');
  await alternar(painel, 'Ver faturas');
  await expect(ver).not.toBeChecked();
  await expect(emitir).toHaveCount(0);
  await expect(faturamento.getByText('As ações deste módulo foram desmarcadas junto.')).toBeVisible();

  // Achado da revisão da Task 4 (rodada 1): `toHaveCount(0)` só prova que
  // `emitir` sumiu do desenho -- não que desligar o "Ver" de fato a
  // desmarcou por baixo (`desmarcarModulo`). Ligar o "Ver" de novo tem de
  // trazer `emitir` DESMARCADA -- ela estava marcada bem antes deste
  // `alternar(painel, 'Ver faturas')`.
  await alternar(painel, 'Ver faturas');
  await expect(emitir, 'ligar o Ver de novo não pode trazer a ação de volta marcada').not.toBeChecked();
});

test('Lançamentos é o chão: sem caixa "Ver", carrega o escopo e as cinco ações', async ({ page }) => {
  const painel = await abrirPainelDoCargo(page);
  const base = modulo(painel, 'Lançamentos');
  await expect(base.getByText('Todo cargo vê este módulo')).toBeVisible();
  await expect(base.getByRole('checkbox')).toHaveCount(5);
  await expect(base.getByRole('radiogroup', { name: 'O que ela vê' }).getByRole('radio')).toHaveCount(3);
  await expect(base.getByRole('radio', { name: 'Vê só os lançamentos do setor dela', exact: true })).toBeChecked();
  await expect(painel.getByRole('checkbox', { name: 'Ver Lançamentos' })).toHaveCount(0);
});

test('B5 -- os tres radios de escopo compartilham o `name`, dentro do radiogroup', async ({ page }) => {
  const painel = await abrirPainelDoCargo(page);
  const radios = painel.getByRole('radiogroup', { name: 'O que ela vê' }).getByRole('radio');
  const nomes = await radios.evaluateAll((els) => els.map((el) => (el as HTMLInputElement).name));
  expect(new Set(nomes).size, `radios com name divergente: ${nomes.join(', ')}`).toBe(1);
  expect(nomes[0], 'o name nao pode ficar vazio').not.toBe('');

  // Com o `name` compartilhado o radiogroup passa a ser NATIVO: a seta
  // move a seleção sozinha, sem handler nenhum daqui.
  await radios.first().focus();
  await page.keyboard.press('ArrowDown');
  await expect(radios.nth(1)).toBeChecked();
});

test('a exceção do Equipe: categorias à vista com o "Ver" desligado; "cargos" só aparece ao ligar', async ({ page }) => {
  const painel = await abrirPainelDoCargo(page);
  const equipe = modulo(painel, 'Equipe');
  const verEquipe = equipe.getByRole('checkbox', { name: 'Gerir pessoas e cargos' });
  const categorias = equipe.getByRole('checkbox', { name: 'Criar e apagar categorias do setor' });
  const cargos = equipe.getByRole('checkbox', { name: 'Criar e apagar cargos abaixo do dela' });

  await expect(verEquipe).not.toBeChecked();
  await expect(categorias).toBeVisible();
  await expect(cargos).toHaveCount(0);
  await expect(equipe.getByText('1 ação aparece ao marcar "Gerir pessoas e cargos"')).toBeVisible();

  // `gerir_categorias` marca SEM arrastar o "Ver" (`ACOES_SEM_VER`).
  await alternar(painel, 'Criar e apagar categorias do setor');
  await expect(categorias).toBeChecked();
  await expect(verEquipe).not.toBeChecked();

  // Ligar o "Ver" revela `gerir_cargos`; desligar leva `gerir_cargos` e MANTÉM categorias.
  await alternar(painel, 'Gerir pessoas e cargos');
  await alternar(painel, 'Criar e apagar cargos abaixo do dela');
  await expect(cargos).toBeChecked();
  await alternar(painel, 'Gerir pessoas e cargos');
  await expect(cargos).toHaveCount(0);
  await expect(categorias).toBeChecked();

  // Achado da revisão da Task 4 (rodada 1): `toHaveCount(0)` só prova que
  // `cargos` sumiu do desenho -- não que desligar o "Ver" de fato a
  // desmarcou por baixo. Ligar o "Ver" de novo tem de trazer `cargos`
  // DESMARCADA (ela estava marcada antes deste toggle) e MANTER `categorias`
  // marcada -- a exceção nunca sai, ligado ou desligado.
  await alternar(painel, 'Gerir pessoas e cargos');
  await expect(cargos, 'ligar o Ver de novo não pode trazer gerir_cargos de volta marcado').not.toBeChecked();
  await expect(categorias, 'a exceção nunca sai, ligado ou desligado').toBeChecked();
});

test('módulo sem ação, ligado, diz que não há mais nada a marcar', async ({ page }) => {
  const painel = await abrirPainelDoCargo(page);
  const orcamento = modulo(painel, 'Orçamento');
  await expect(orcamento.getByText('Nada mais a marcar neste módulo')).toHaveCount(0);
  await alternar(painel, 'Ver orçamento');
  await expect(orcamento.getByText('Nada mais a marcar neste módulo')).toBeVisible();
});

test('os dois avisos ficam colados na ação deles', async ({ page }) => {
  const painel = await abrirPainelDoCargo(page);
  await expect(
    modulo(painel, 'Lançamentos').getByText(/qualquer pessoa logada consegue anexar nota hoje/),
  ).toBeVisible();

  const faturamento = modulo(painel, 'Faturamento');
  const aviso = 'Para faturar cobranças de contrato, o cargo também precisa de Ver contratos.';
  await expect(faturamento.getByText(aviso)).toHaveCount(0);
  await alternar(painel, 'Ver faturas');
  await expect(faturamento.getByText(aviso)).toBeVisible();
});

test('a revelação só anima quando a pessoa liga -- abrir o painel não anima nada', async ({ page }) => {
  const painel = await abrirPainelDoCargo(page);
  await expect(painel.locator('[data-acao-revelada]')).toHaveCount(0);
  await alternar(painel, 'Ver faturas');
  await expect(modulo(painel, 'Faturamento').locator('[data-acao-revelada]')).toHaveCount(2);
});

test('salvar grava o conjunto coerente: o "Ver" e a ação, na ordem do enum', async ({ page }) => {
  const painel = await abrirPainelDoCargo(page);
  let corpo: Record<string, unknown> | null = null;
  await page.route('**/rest/v1/cargos*', async (rota: Route) => {
    if (rota.request().method() !== 'PATCH') return rota.fallback();
    corpo = rota.request().postDataJSON();
    await rota.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ...CARGO, permissoes: ['lancar', 'faturar', 'ver_faturamento'] }),
    });
  });

  await alternar(painel, 'Ver faturas');
  await alternar(painel, 'Emitir faturas');
  await painel.getByRole('button', { name: 'Salvar alterações' }).click();
  await expect.poll(() => corpo).not.toBeNull();
  expect((corpo as unknown as { permissoes: string[] }).permissoes).toEqual(['lancar', 'faturar', 'ver_faturamento']);
});
