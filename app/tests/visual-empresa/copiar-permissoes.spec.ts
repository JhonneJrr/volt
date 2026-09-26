/**
 * "Copiar permissões de outro cargo" (spec 2026-09-24-tela-de-cargo-folha
 * §5.3 e §6.2; divergências D-P1 e D-P3 do plano): uma lista que abre na
 * própria barra da matriz; escolher um cargo traz escopo e permissões para a
 * tela, SEM salvar e sem mexer em nome e grau.
 */
import { expect, test } from 'playwright/test';
import type { Locator, Page, Route } from 'playwright/test';
import type { Escopo, Permissao } from '../../src/lib/permissoes';
import { interceptarPerfilAcesso, interceptarRest } from '../visual/helpers/mock-rest';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';

const UID = 'usuario-copiar';
const EMPRESA_ID = 'empresa-copiar';
const FATURISTA = { id: 'cargo-faturista-cp', nome: 'Faturista', nivel: 3, escopo: 'setor' as Escopo, permissoes: ['lancar'] as Permissao[] };
const DIRETORA = {
  id: 'cargo-diretora-cp',
  nome: 'Diretora',
  nivel: 2,
  escopo: 'tudo' as Escopo,
  permissoes: ['lancar', 'gerir_contratos', 'faturar', 'ver_contratos', 'ver_faturamento'] as Permissao[],
};
/** O cargo de um DELEGADO que NÃO alcança a Diretora (ela tem verbos que ele não tem). */
const GERENTE = {
  id: 'cargo-gerente-cp',
  nome: 'Gerente',
  nivel: 2,
  escopo: 'setor' as Escopo,
  permissoes: ['lancar', 'gerir_pessoas', 'gerir_cargos', 'ver_contratos'] as Permissao[],
};

async function prepararRede(page: Page, como: 'dono' | 'delegado') {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [{ id: EMPRESA_ID, nome: 'Empresa Copiar', pessoal: false }]);
  await interceptarRest(page, 'espaco_membros', [
    como === 'dono'
      ? { usuario_id: UID, papel: 'dono', cargo_id: null, setor_id: null, ativo: true }
      : { usuario_id: UID, papel: 'membro', cargo_id: GERENTE.id, setor_id: null, ativo: true },
  ]);
  await interceptarRest(page, 'cargos', [FATURISTA, DIRETORA, GERENTE]);
  await page.route('**/rest/v1/rpc/espacos_onde_posso*', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([EMPRESA_ID]) }),
  );
  await interceptarRest(page, 'rpc/membros_do_espaco', [
    { usuario_id: UID, nome: 'Pessoa Teste', avatar_url: null, papel: como === 'dono' ? 'dono' : 'membro' },
  ]);
  await injetarSessaoFake(page, UID);
}

async function abrirGrade(page: Page) {
  await page.goto('/empresa/pessoas');
  await page.getByRole('button', { name: 'Grade' }).click();
}

async function abrirCargo(page: Page, nome: string): Promise<Locator> {
  await abrirGrade(page);
  await page.getByRole('button', { name: new RegExp(`Cargo ${nome},`) }).click();
  const painel = page.getByRole('dialog', { name: 'Cargo' });
  await expect(painel).toBeVisible();
  return painel;
}

test('copiar traz escopo e permissões da origem para a tela, sem salvar e sem mexer em nome e grau', async ({ page }) => {
  await prepararRede(page, 'dono');
  let escreveu = false;
  let leituras = 0;
  await page.route('**/rest/v1/cargos*', (rota: Route) => {
    if (rota.request().method() !== 'GET') escreveu = true;
    else leituras += 1;
    return rota.fallback();
  });
  const painel = await abrirCargo(page, 'Faturista');

  // B2 -- marca um "Ver" que a ORIGEM (Diretora) não tem, para provar que
  // copiar SUBSTITUI e não SOMA.
  await painel.getByText('Ver orçamento', { exact: true }).click();
  await expect(painel.getByRole('checkbox', { name: 'Ver orçamento' }), 'marcado antes de copiar').toBeChecked();

  await painel.getByRole('button', { name: 'Copiar permissões de outro cargo' }).click();
  const lista = painel.getByRole('list', { name: 'Cargos para copiar' });
  await expect(lista.getByRole('button', { name: /^Diretora/ })).toBeVisible();
  await expect(lista.getByRole('button', { name: /^Faturista/ }), 'a lista não oferece o próprio cargo').toHaveCount(0);

  await lista.getByRole('button', { name: /^Diretora/ }).click();
  await expect(painel.getByRole('checkbox', { name: 'Ver contratos' })).toBeChecked();
  await expect(painel.getByRole('checkbox', { name: 'Criar e aprovar contratos' })).toBeChecked();
  await expect(painel.getByRole('checkbox', { name: 'Ver faturas' })).toBeChecked();
  await expect(painel.getByRole('checkbox', { name: 'Emitir faturas' })).toBeChecked();
  await expect(painel.getByRole('radio', { name: 'Vê os lançamentos de toda a empresa' })).toBeChecked();
  await expect(
    painel.getByRole('checkbox', { name: 'Ver orçamento' }),
    'B2 -- copiar SUBSTITUI: o Ver que a origem não tinha some',
  ).not.toBeChecked();
  await expect(painel.getByRole('textbox', { name: 'Nome do cargo' })).toHaveValue('Faturista');
  await expect(painel.getByRole('spinbutton', { name: 'Grau' })).toHaveValue('3');
  await expect(painel.locator('[data-aviso-da-copia]')).toContainText('Permissões de "Diretora" copiadas — ainda não gravadas.');
  await expect(lista).toHaveCount(0);
  // B3 -- ancora positiva: o interceptador contou GET de verdade antes de
  // afirmar que nenhuma ESCRITA aconteceu.
  expect(leituras, 'ancora positiva: o interceptador viu ao menos um GET de cargos').toBeGreaterThanOrEqual(1);
  expect(escreveu, 'copiar não pode gravar nada').toBe(false);
});

test('A2 -- o aviso da cópia some quando o Salvar dá certo (não sobra "ainda não gravadas")', async ({ page }) => {
  await prepararRede(page, 'dono');
  const painel = await abrirCargo(page, 'Faturista');
  let corpo: Record<string, unknown> | null = null;
  await page.route('**/rest/v1/cargos*', async (rota: Route) => {
    if (rota.request().method() !== 'PATCH') return rota.fallback();
    corpo = rota.request().postDataJSON();
    await rota.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ...FATURISTA, escopo: DIRETORA.escopo, permissoes: DIRETORA.permissoes }),
    });
  });

  await painel.getByRole('button', { name: 'Copiar permissões de outro cargo' }).click();
  await painel.getByRole('list', { name: 'Cargos para copiar' }).getByRole('button', { name: /^Diretora/ }).click();
  await expect(painel.locator('[data-aviso-da-copia]'), 'ancora positiva: aviso visivel antes de salvar').toContainText(
    'ainda não gravadas',
  );
  await painel.getByRole('button', { name: 'Salvar alterações' }).click();
  await expect.poll(() => corpo).not.toBeNull();
  await expect(painel.locator('[data-aviso-da-copia]')).toHaveText('');
});

test('A2 -- copiar e marcar outra caixa qualquer limpa o aviso', async ({ page }) => {
  await prepararRede(page, 'dono');
  const painel = await abrirCargo(page, 'Faturista');
  await painel.getByRole('button', { name: 'Copiar permissões de outro cargo' }).click();
  await painel.getByRole('list', { name: 'Cargos para copiar' }).getByRole('button', { name: /^Diretora/ }).click();
  await expect(painel.locator('[data-aviso-da-copia]'), 'ancora positiva: aviso visivel apos copiar').toContainText(
    'ainda não gravadas',
  );
  await painel.getByText('Anexar nota fiscal', { exact: true }).click();
  await expect(painel.locator('[data-aviso-da-copia]')).toHaveText('');
});

test('salvar depois de copiar grava o que foi copiado', async ({ page }) => {
  await prepararRede(page, 'dono');
  const painel = await abrirCargo(page, 'Faturista');
  let corpo: Record<string, unknown> | null = null;
  await page.route('**/rest/v1/cargos*', async (rota: Route) => {
    if (rota.request().method() !== 'PATCH') return rota.fallback();
    corpo = rota.request().postDataJSON();
    await rota.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ...FATURISTA, escopo: DIRETORA.escopo, permissoes: DIRETORA.permissoes }),
    });
  });

  await painel.getByRole('button', { name: 'Copiar permissões de outro cargo' }).click();
  await painel.getByRole('list', { name: 'Cargos para copiar' }).getByRole('button', { name: /^Diretora/ }).click();
  await painel.getByRole('button', { name: 'Salvar alterações' }).click();
  await expect.poll(() => corpo).not.toBeNull();
  const recebido = corpo as unknown as { nome: string; nivel: number; escopo: string; permissoes: string[] };
  expect(recebido.nome).toBe('Faturista');
  expect(recebido.nivel).toBe(3);
  expect(recebido.escopo).toBe('tudo');
  expect(recebido.permissoes).toEqual(['lancar', 'gerir_contratos', 'faturar', 'ver_contratos', 'ver_faturamento']);
});

test('Criar cargo: copiar de um cargo existente preenche a matriz do cargo novo', async ({ page }) => {
  await prepararRede(page, 'dono');
  let corpo: Record<string, unknown> | null = null;
  await page.route('**/rest/v1/cargos*', async (rota: Route) => {
    if (rota.request().method() !== 'POST') return rota.fallback();
    corpo = rota.request().postDataJSON();
    await rota.fulfill({
      status: 201,
      contentType: 'application/json',
      body: JSON.stringify({ id: 'cargo-novo-cp', nome: 'Analista', nivel: 3, escopo: 'tudo', permissoes: DIRETORA.permissoes }),
    });
  });
  await abrirGrade(page);
  await page.getByRole('button', { name: 'Cargo novo neste grau, Grau 3' }).click();
  const dialogo = page.getByRole('dialog', { name: 'Criar cargo' });
  await expect(dialogo).toBeVisible();

  await dialogo.getByLabel('Nome do cargo').fill('Analista');
  await dialogo.getByRole('button', { name: 'Copiar permissões de outro cargo' }).click();
  await dialogo.getByRole('list', { name: 'Cargos para copiar' }).getByRole('button', { name: /^Diretora/ }).click();
  await expect(dialogo, 'escolher na lista não pode fechar o diálogo de criação').toBeVisible();
  await dialogo.getByRole('button', { name: 'Criar cargo no grau 3' }).click();

  await expect.poll(() => corpo).not.toBeNull();
  const recebido = corpo as unknown as { escopo: string; permissoes: string[] };
  expect(recebido.escopo).toBe('tudo');
  expect(recebido.permissoes).toEqual(['lancar', 'gerir_contratos', 'faturar', 'ver_contratos', 'ver_faturamento']);
});

test('Esc com a lista aberta fecha SÓ a lista -- na folha e no diálogo Criar cargo', async ({ page }) => {
  await prepararRede(page, 'dono');
  const painel = await abrirCargo(page, 'Faturista');
  const alternador = painel.getByRole('button', { name: 'Copiar permissões de outro cargo' });
  await alternador.click();
  const lista = painel.getByRole('list', { name: 'Cargos para copiar' });
  await lista.getByRole('button', { name: /^Diretora/ }).focus();
  await page.keyboard.press('Escape');
  await expect(lista).toHaveCount(0);
  await expect(painel, 'o Esc da lista fechou a folha inteira').toBeVisible();
  await expect(alternador).toBeFocused();

  // Com a lista FECHADA, o Esc volta a ser da folha.
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);

  // No diálogo de criação: o nome digitado sobrevive ao Esc da lista.
  await page.getByRole('button', { name: 'Cargo novo neste grau, Grau 3' }).click();
  const dialogo = page.getByRole('dialog', { name: 'Criar cargo' });
  await dialogo.getByLabel('Nome do cargo').fill('Analista');
  await dialogo.getByRole('button', { name: 'Copiar permissões de outro cargo' }).click();
  await dialogo.getByRole('list', { name: 'Cargos para copiar' }).getByRole('button', { name: /^Diretora/ }).focus();
  await page.keyboard.press('Escape');
  await expect(dialogo.getByRole('list', { name: 'Cargos para copiar' })).toHaveCount(0);
  await expect(dialogo, 'o Esc da lista fechou o diálogo de criação').toBeVisible();
  await expect(dialogo.getByLabel('Nome do cargo')).toHaveValue('Analista');
});

test('A3 -- Esc sem foco no botao (Safari/Firefox macOS) fecha SÓ a lista, na folha', async ({ page }) => {
  await prepararRede(page, 'dono');
  const painel = await abrirCargo(page, 'Faturista');
  const alternador = painel.getByRole('button', { name: 'Copiar permissões de outro cargo' });
  await alternador.click();
  const lista = painel.getByRole('list', { name: 'Cargos para copiar' });
  await expect(lista).toBeVisible();
  // Simula o clique de mouse no macOS Safari/Firefox: nada fica focado.
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press('Escape');
  await expect(lista).toHaveCount(0);
  await expect(painel, 'ancora positiva: a folha continua aberta').toBeVisible();
});

test('A3 -- Esc sem foco no botao (Safari/Firefox macOS) fecha SÓ a lista, no diálogo Criar cargo', async ({ page }) => {
  await prepararRede(page, 'dono');
  await abrirGrade(page);
  await page.getByRole('button', { name: 'Cargo novo neste grau, Grau 3' }).click();
  const dialogo = page.getByRole('dialog', { name: 'Criar cargo' });
  await dialogo.getByLabel('Nome do cargo').fill('Analista');
  await dialogo.getByRole('button', { name: 'Copiar permissões de outro cargo' }).click();
  const lista = dialogo.getByRole('list', { name: 'Cargos para copiar' });
  await expect(lista).toBeVisible();
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press('Escape');
  await expect(lista).toHaveCount(0);
  await expect(dialogo, 'ancora positiva: o diálogo de criação continua aberto').toBeVisible();
  await expect(dialogo.getByLabel('Nome do cargo'), 'ancora positiva: o nome digitado sobreviveu').toHaveValue(
    'Analista',
  );
});

test('delegado: a lista só traz cargos que ele enxerga -- nunca um maior que o dele', async ({ page }) => {
  await prepararRede(page, 'delegado');
  const painel = await abrirCargo(page, 'Faturista');
  await painel.getByRole('button', { name: 'Copiar permissões de outro cargo' }).click();
  const lista = painel.getByRole('list', { name: 'Cargos para copiar' });
  await expect(lista.getByRole('button', { name: /^Gerente/ })).toBeVisible();
  await expect(lista.getByRole('button', { name: /^Diretora/ })).toHaveCount(0);
});
