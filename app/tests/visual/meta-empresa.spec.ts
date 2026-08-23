/**
 * Metas por centro de custo e responsável (Task 11, migration 0038,
 * microprocesso `1.2` — definição de metas e budget, ver
 * `docs/MAPA-DE-PROCESSOS.md`). Gêmea de `orcamento-centro.spec.ts` (Task 9),
 * mesma forma: aqui a metade PESSOAL, provando que `AddMetaDialog` continua
 * se comportando exatamente como antes desta task no espaço pessoal — sem
 * seletor de centro de custo nem de responsável, e sem as CHAVES `setor_id`/
 * `responsavel_id` no corpo do POST (a migration 0038 está commitada mas
 * NÃO aplicada em produção; mandar a chave, mesmo `null`, faria o PostgREST
 * responder PGRST204 — mesmo achado CRÍTICO da Task 9 para `orcamentos`).
 *
 * A metade EMPRESA (os dois campos aparecem e viajam até o insert) usa a
 * MESMA `MetasPage` — ela não tem aba própria no Volt Empresa, é a tela de
 * `/metas` do app pessoal vista com o espaço ativo trocado para a empresa
 * (`EspacosCard`, Ajustes). Por isso os testes de empresa também moram aqui,
 * em `visual/` (porta 5183), na rota nova `/__preview/metas-empresa`
 * (`ehPessoal: false`) — não em `visual-empresa/`, que é só para telas que só
 * existem na porta de empresa (`AppShellEmpresa`).
 */
import { expect, test } from 'playwright/test';
import { interceptarRest } from './helpers/mock-rest';

const SETOR_COMERCIAL = { id: 'setor-comercial', nome: 'Comercial' };

const MEMBRO_ANA = {
  usuario_id: 'usuario-ana',
  nome: 'Ana Souza',
  avatar_url: null,
  papel: 'funcionario',
  setor_nome: 'Comercial',
  cargo_nome: 'Analista',
  escopo: 'setor',
  ativo: true,
};

async function prepararMetasVazio(page: import('playwright/test').Page) {
  await interceptarRest(page, 'metas', []);
  await interceptarRest(page, 'aportes', []);
  await page.goto('/__preview/metas');
}

test('No espaço pessoal, o formulário de meta não mostra centro de custo nem responsável', async ({ page }) => {
  await prepararMetasVazio(page);
  await page.getByRole('button', { name: 'Crie sua primeira meta' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible(); // âncora positiva

  // Sem setor no espaço pessoal — os campos não deveriam existir no DOM, não
  // só estar escondidos (mesma razão do caso 1 da nota da 0031, e do teste
  // gêmeo em `orcamento-centro.spec.ts`).
  await expect(dialog.getByLabel('Centro de custo')).toHaveCount(0);
  await expect(dialog.getByText('Centro de custo')).toHaveCount(0);
  await expect(dialog.getByLabel('Responsável')).toHaveCount(0);
  await expect(dialog.getByText('Responsável')).toHaveCount(0);
});

// Prova por mutação: se `NovaMetaInput.setor_id`/`responsavel_id` virarem
// campos sempre presentes no `onSalvar` (em vez de condicionais aos props
// `setoresDisponiveis`/`membrosDisponiveis`), o POST passaria a mandar as
// chaves mesmo aqui, e esta asserção fica vermelha.
test('No espaço pessoal, o POST de criar meta NÃO manda as chaves setor_id/responsavel_id — prova por mutação', async ({
  page,
}) => {
  let corpoEnviado: unknown = null;
  await interceptarRest(page, 'aportes', []);
  await page.route('**/rest/v1/metas*', async (route) => {
    if (route.request().method() === 'POST') {
      corpoEnviado = route.request().postDataJSON();
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({ id: 'nova-meta', ...(corpoEnviado as Record<string, unknown>) }),
      });
      return;
    }
    await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
  });

  await page.goto('/__preview/metas');
  await page.getByRole('button', { name: 'Crie sua primeira meta' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();

  await dialog.getByLabel('Nome da meta').fill('Reserva de viagem');
  await dialog.getByLabel('Valor-alvo').fill('500000'); // máscara de centavos: R$ 5.000,00
  await dialog.getByRole('button', { name: 'Criar meta' }).click();

  await expect.poll(() => corpoEnviado).not.toBeNull();
  const corpo = corpoEnviado as Record<string, unknown>;
  expect('setor_id' in corpo).toBe(false);
  expect('responsavel_id' in corpo).toBe(false);
});

// Prova por mutação (Step 3 do brief, microprocesso 1.2): se o formulário
// parar de incluir `setor_id`/`responsavel_id` no payload de criação, ou se a
// cadeia (`AddMetaDialog` → `useMetasData.criarMeta` → `services/metas.ts` →
// insert) perder o campo em algum ponto, esta asserção fica vermelha.
test('No espaço de empresa, o POST de criar meta manda setor_id e responsavel_id escolhidos (1.2)', async ({
  page,
}) => {
  let corpoEnviado: unknown = null;
  await interceptarRest(page, 'aportes', []);
  await interceptarRest(page, 'setores', [SETOR_COMERCIAL]);
  await interceptarRest(page, 'rpc/membros_do_espaco', [MEMBRO_ANA]);
  await page.route('**/rest/v1/metas*', async (route) => {
    if (route.request().method() === 'POST') {
      corpoEnviado = route.request().postDataJSON();
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({ id: 'nova-meta', ...(corpoEnviado as Record<string, unknown>) }),
      });
      return;
    }
    await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
  });

  await page.goto('/__preview/metas-empresa');
  await page.getByRole('button', { name: 'Crie sua primeira meta' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();

  await dialog.getByLabel('Nome da meta').fill('Expansão comercial');
  await dialog.getByLabel('Valor-alvo').fill('1000000'); // R$ 10.000,00
  await dialog.getByLabel('Centro de custo').selectOption(SETOR_COMERCIAL.id);
  await dialog.getByLabel('Responsável').selectOption(MEMBRO_ANA.usuario_id);
  await dialog.getByRole('button', { name: 'Criar meta' }).click();

  await expect.poll(() => corpoEnviado).not.toBeNull();
  expect(corpoEnviado).toMatchObject({
    nome: 'Expansão comercial',
    valor_alvo: 10000,
    setor_id: SETOR_COMERCIAL.id,
    responsavel_id: MEMBRO_ANA.usuario_id,
  });
});

test('No espaço de empresa, sem escolher centro ou responsável, o POST manda os dois nulos', async ({ page }) => {
  let corpoEnviado: unknown = null;
  await interceptarRest(page, 'aportes', []);
  await interceptarRest(page, 'setores', [SETOR_COMERCIAL]);
  await interceptarRest(page, 'rpc/membros_do_espaco', [MEMBRO_ANA]);
  await page.route('**/rest/v1/metas*', async (route) => {
    if (route.request().method() === 'POST') {
      corpoEnviado = route.request().postDataJSON();
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({ id: 'nova-meta', ...(corpoEnviado as Record<string, unknown>) }),
      });
      return;
    }
    await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
  });

  await page.goto('/__preview/metas-empresa');
  await page.getByRole('button', { name: 'Crie sua primeira meta' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();

  // Os dois seletores já nascem na opção vazia ("sem definido") — o dono não
  // decidiu o rótulo para o nulo (dívida 18), este teste só prova o VALOR.
  await expect(dialog.getByLabel('Centro de custo')).toHaveValue('');
  await expect(dialog.getByLabel('Responsável')).toHaveValue('');

  await dialog.getByLabel('Nome da meta').fill('Meta sem centro');
  await dialog.getByLabel('Valor-alvo').fill('100000'); // R$ 1.000,00
  await dialog.getByRole('button', { name: 'Criar meta' }).click();

  await expect.poll(() => corpoEnviado).not.toBeNull();
  const corpo = corpoEnviado as Record<string, unknown>;
  expect(corpo.setor_id).toBeNull();
  expect(corpo.responsavel_id).toBeNull();
});
