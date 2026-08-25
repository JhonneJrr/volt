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
 *
 * Rodada de correção 1 (revisão): Important 1 (carregando/erro não podem
 * virar "sem centro definido"), Minor 3 (caminho de edição sem cobertura),
 * Minor 6 (membro inativo no seletor de responsável), Minor 7 (rótulo
 * "Empresa inteira" proibido) e Minor 8 (helper de captura de POST) —
 * marcados nos testes correspondentes abaixo.
 */
import { expect, test } from 'playwright/test';
import type { Page } from 'playwright/test';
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

// Minor 6: um membro DESLIGADO — não deve aparecer como opção de responsável.
const MEMBRO_BRUNO_DESLIGADO = {
  usuario_id: 'usuario-bruno',
  nome: 'Bruno Lima',
  avatar_url: null,
  papel: 'funcionario',
  setor_nome: 'Comercial',
  cargo_nome: 'Analista',
  escopo: 'setor',
  ativo: false,
};

async function prepararMetasVazio(page: Page) {
  await interceptarRest(page, 'metas', []);
  await interceptarRest(page, 'aportes', []);
  await page.goto('/__preview/metas');
}

// Minor 8: helper único para os testes que capturam o corpo do POST de
// criação — elimina a duplicação de ~14 linhas de `page.route` que a revisão
// apontou nos três testes de criação abaixo.
async function capturarPostDeMeta(page: Page): Promise<() => unknown> {
  let corpo: unknown = null;
  await page.route('**/rest/v1/metas*', async (route) => {
    if (route.request().method() === 'POST') {
      corpo = route.request().postDataJSON();
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({ id: 'nova-meta', ...(corpo as Record<string, unknown>) }),
      });
      return;
    }
    await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
  });
  return () => corpo;
}

// Irmã de `capturarPostDeMeta`, para o caminho de EDIÇÃO (Minor 3): serve a
// lista (GET) com a meta existente e captura o corpo do PATCH.
async function capturarPatchDeMeta(page: Page, metaExistente: Record<string, unknown>): Promise<() => unknown> {
  let corpo: unknown = null;
  await page.route('**/rest/v1/metas*', async (route) => {
    const metodo = route.request().method();
    if (metodo === 'PATCH') {
      corpo = route.request().postDataJSON();
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([{ ...metaExistente, ...(corpo as Record<string, unknown>) }]),
      });
      return;
    }
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([metaExistente]) });
  });
  return () => corpo;
}

function metaMock(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id: 'meta-existente',
    espaco_id: 'usuario-mock',
    criado_em: '2026-08-01T09:00:00.000Z',
    atualizado_em: '2026-08-01T09:00:00.000Z',
    nome: 'Expansão comercial',
    valor_alvo: 10000,
    prazo: null,
    icone: 'target',
    cor: '#6d5efc',
    status: 'ativa',
    status_manual: null,
    setor_id: SETOR_COMERCIAL.id,
    responsavel_id: MEMBRO_ANA.usuario_id,
    ...overrides,
  };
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
  await interceptarRest(page, 'aportes', []);
  const corpoEnviado = await capturarPostDeMeta(page);

  await page.goto('/__preview/metas');
  await page.getByRole('button', { name: 'Crie sua primeira meta' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();

  await dialog.getByLabel('Nome da meta').fill('Reserva de viagem');
  await dialog.getByLabel('Valor-alvo').fill('500000'); // máscara de centavos: R$ 5.000,00
  await dialog.getByRole('button', { name: 'Criar meta' }).click();

  await expect.poll(corpoEnviado).not.toBeNull();
  const corpo = corpoEnviado() as Record<string, unknown>;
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
  await interceptarRest(page, 'aportes', []);
  await interceptarRest(page, 'setores', [SETOR_COMERCIAL]);
  await interceptarRest(page, 'rpc/membros_do_espaco', [MEMBRO_ANA]);
  const corpoEnviado = await capturarPostDeMeta(page);

  await page.goto('/__preview/metas-empresa');
  await page.getByRole('button', { name: 'Crie sua primeira meta' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();

  await dialog.getByLabel('Nome da meta').fill('Expansão comercial');
  await dialog.getByLabel('Valor-alvo').fill('1000000'); // R$ 10.000,00
  await dialog.getByLabel('Centro de custo').selectOption(SETOR_COMERCIAL.id);
  await dialog.getByLabel('Responsável').selectOption(MEMBRO_ANA.usuario_id);
  await dialog.getByRole('button', { name: 'Criar meta' }).click();

  await expect.poll(corpoEnviado).not.toBeNull();
  expect(corpoEnviado()).toMatchObject({
    nome: 'Expansão comercial',
    valor_alvo: 10000,
    setor_id: SETOR_COMERCIAL.id,
    responsavel_id: MEMBRO_ANA.usuario_id,
  });
});

test('No espaço de empresa, sem escolher centro ou responsável, o POST manda os dois nulos', async ({ page }) => {
  await interceptarRest(page, 'aportes', []);
  await interceptarRest(page, 'setores', [SETOR_COMERCIAL]);
  await interceptarRest(page, 'rpc/membros_do_espaco', [MEMBRO_ANA]);
  const corpoEnviado = await capturarPostDeMeta(page);

  await page.goto('/__preview/metas-empresa');
  await page.getByRole('button', { name: 'Crie sua primeira meta' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();

  // Os dois seletores já nascem na opção vazia ("sem definido") — o dono não
  // decidiu o rótulo para o nulo (dívida 18), este teste só prova o VALOR.
  await expect(dialog.getByLabel('Centro de custo')).toHaveValue('');
  await expect(dialog.getByLabel('Responsável')).toHaveValue('');

  // Minor 7: o rótulo proibido pela dívida 18 não pode aparecer nesta tela —
  // trava a regressão do rótulo para quem vier depois sem ler a dívida. A
  // Task 19 unificou `AddOrcamentoDialog`/`OrcadoXRealizado` para o MESMO
  // termo que este dialog já usava ("Sem centro definido", via
  // `nomeDoCentro` em `lib/agregacao.ts`), então esta asserção continua
  // travando o rótulo antigo, não virou vácuo.
  await expect(dialog.getByText('Empresa inteira')).toHaveCount(0);

  await dialog.getByLabel('Nome da meta').fill('Meta sem centro');
  await dialog.getByLabel('Valor-alvo').fill('100000'); // R$ 1.000,00
  await dialog.getByRole('button', { name: 'Criar meta' }).click();

  await expect.poll(corpoEnviado).not.toBeNull();
  const corpo = corpoEnviado() as Record<string, unknown>;
  expect(corpo.setor_id).toBeNull();
  expect(corpo.responsavel_id).toBeNull();
});

// Minor 6: membro desligado (`ativo: false`) não pode ser oferecido como
// responsável — a Task 8 da fase anterior entregou Desligar/Religar, então
// isso acontece de verdade.
test('No espaço de empresa, o seletor de responsável NÃO lista membros desligados (Minor 6)', async ({ page }) => {
  await interceptarRest(page, 'metas', []);
  await interceptarRest(page, 'aportes', []);
  await interceptarRest(page, 'setores', [SETOR_COMERCIAL]);
  await interceptarRest(page, 'rpc/membros_do_espaco', [MEMBRO_ANA, MEMBRO_BRUNO_DESLIGADO]);

  await page.goto('/__preview/metas-empresa');
  await page.getByRole('button', { name: 'Crie sua primeira meta' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();

  // Âncora positiva: o membro ativo está lá.
  await expect(dialog.getByLabel('Responsável').getByRole('option', { name: MEMBRO_ANA.nome })).toHaveCount(1);
  // O desligado não.
  await expect(dialog.getByLabel('Responsável').getByRole('option', { name: MEMBRO_BRUNO_DESLIGADO.nome })).toHaveCount(0);
});

// Important 1 (o pior caso, descrito na revisão): editar uma meta que TEM
// centro/responsável, mas a consulta de setores falhou. Antes da correção,
// `setoresDisponiveis` chegava `[]` e o campo mentia "Sem centro definido" —
// ou, com o `<select>` antigo, ficava em branco. Agora o campo de edição é
// texto estático e precisa dizer que não conseguiu carregar, não inventar
// "sem centro".
test('Editando uma meta com centro, se a consulta de setores falhar o campo NÃO finge "Sem centro definido" (Important 1)', async ({
  page,
}) => {
  const meta = metaMock();
  await interceptarRest(page, 'metas', [meta]);
  await interceptarRest(page, 'aportes', []);
  await interceptarRest(page, 'rpc/membros_do_espaco', [MEMBRO_ANA]);
  await page.route('**/rest/v1/setores*', (route) =>
    route.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"erro simulado no teste"}' }),
  );

  await page.goto('/__preview/metas-empresa');
  await page.getByRole('button', { name: `Ver detalhes da meta ${meta.nome}` }).click();
  await page.getByRole('button', { name: 'Editar meta' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();

  // Âncora positiva ANTES da negativa: o campo reagiu ao erro (mensagem
  // visível), não ficou em branco nem "carregando" pra sempre.
  await expect(dialog.getByText('Não foi possível carregar')).toBeVisible();
  await expect(dialog.getByText('Sem centro definido')).toHaveCount(0);
});

// Minor 3: o caminho de EDIÇÃO não tinha cobertura nenhuma — os spreads
// condicionais de `useMetasData.editarMeta` (gêmeos dos de `criarMeta`) e o
// pré-preenchimento de `AddMetaDialog` nunca eram exercitados. Também
// demonstra a correção do Important 1 no caso feliz: o campo mostra o NOME
// do centro/responsável, não fica em branco.
//
// Decisão do dono em 23/08 (Task 16): o responsável voltou a ser `<select>`
// na edição (o centro de custo continua texto estático). Por isso a prova do
// responsável mudou de "texto visível" para "valor selecionado" — um
// `<option>` de um `<select>` fechado não é `visible` para o Playwright.
test('Editando uma meta com centro e responsável, o campo mostra os nomes e o PATCH preserva os valores (Minor 3)', async ({
  page,
}) => {
  const meta = metaMock();
  await interceptarRest(page, 'aportes', []);
  await interceptarRest(page, 'setores', [SETOR_COMERCIAL]);
  await interceptarRest(page, 'rpc/membros_do_espaco', [MEMBRO_ANA]);
  const corpoEnviado = await capturarPatchDeMeta(page, meta);

  await page.goto('/__preview/metas-empresa');
  await page.getByRole('button', { name: `Ver detalhes da meta ${meta.nome}` }).click();
  await page.getByRole('button', { name: 'Editar meta' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();

  // Centro de custo: texto estático (não mexido nesta task) — mostra o NOME
  // real, nunca em branco (era o pior caso do Important 1).
  await expect(dialog.getByText(SETOR_COMERCIAL.nome)).toBeVisible();
  // Responsável: `<select>` pré-selecionado no membro atual.
  await expect(dialog.getByLabel('Responsável')).toHaveValue(MEMBRO_ANA.usuario_id);

  await dialog.getByRole('button', { name: 'Salvar alterações' }).click();

  await expect.poll(corpoEnviado).not.toBeNull();
  // Prova por mutação: se `editarMeta` (useMetasData.ts) perder o spread
  // condicional de `setor_id`/`responsavel_id`, as chaves somem do PATCH e
  // esta asserção fica vermelha.
  expect(corpoEnviado()).toMatchObject({
    setor_id: SETOR_COMERCIAL.id,
    responsavel_id: MEMBRO_ANA.usuario_id,
  });
});

// Task 16 (decisão do dono, 23/08): o responsável volta a ser editável na
// edição. O caso de uso É o membro desligado — a fase anterior entregou
// Desligar/Religar, então uma meta antiga aponta para alguém fora da lista de
// ativos. Prova por mutação: se a `<option>` extra do valor atual sumir, ou
// se o filtro `ativo` no `<select>` sumir (voltando a oferecer o desligado
// como escolha), esta asserção fica vermelha.
test('Editando uma meta cujo responsável foi desligado, o nome dele aparece, não é oferecido como escolha, e trocar por um ativo grava no PATCH', async ({
  page,
}) => {
  const meta = metaMock({ responsavel_id: MEMBRO_BRUNO_DESLIGADO.usuario_id });
  await interceptarRest(page, 'aportes', []);
  await interceptarRest(page, 'setores', [SETOR_COMERCIAL]);
  await interceptarRest(page, 'rpc/membros_do_espaco', [MEMBRO_ANA, MEMBRO_BRUNO_DESLIGADO]);
  const corpoEnviado = await capturarPatchDeMeta(page, meta);

  await page.goto('/__preview/metas-empresa');
  await page.getByRole('button', { name: `Ver detalhes da meta ${meta.nome}` }).click();
  await page.getByRole('button', { name: 'Editar meta' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();

  const seletorResponsavel = dialog.getByLabel('Responsável');

  // O nome do desligado aparece como VALOR atual (não em branco — seria o
  // `selectedIndex = -1` que a rodada 1 consertou).
  await expect(seletorResponsavel).toHaveValue(MEMBRO_BRUNO_DESLIGADO.usuario_id);
  await expect(seletorResponsavel.locator('option', { hasText: MEMBRO_BRUNO_DESLIGADO.nome })).toBeDisabled();

  // Ele não é oferecido como opção de ESCOLHA — só o ativo está habilitado.
  await expect(seletorResponsavel.getByRole('option', { name: MEMBRO_ANA.nome })).toBeEnabled();

  // Trocar por um ativo grava no PATCH.
  await seletorResponsavel.selectOption(MEMBRO_ANA.usuario_id);
  await dialog.getByRole('button', { name: 'Salvar alterações' }).click();

  await expect.poll(corpoEnviado).not.toBeNull();
  expect(corpoEnviado()).toMatchObject({ responsavel_id: MEMBRO_ANA.usuario_id });
});

// Irmã do teste acima: a consulta de membros FALHA (não é o membro que foi
// desligado — é a rede). O campo não pode ficar em branco nem perder o
// vínculo real. Prova por mutação: se o `value` do `<option>` de
// carregamento/erro voltar a ser fixo em `""` (em vez de acompanhar o
// `responsavelId` atual), o `<select>` cai em `selectedIndex = -1` e esta
// asserção de `toHaveValue` fica vermelha.
test('Editando uma meta com responsável, se a consulta de membros falhar o campo não fica em branco nem perde o valor', async ({
  page,
}) => {
  const meta = metaMock();
  await interceptarRest(page, 'metas', [meta]);
  await interceptarRest(page, 'aportes', []);
  await interceptarRest(page, 'setores', [SETOR_COMERCIAL]);
  await page.route('**/rest/v1/rpc/membros_do_espaco*', (route) =>
    route.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"erro simulado no teste"}' }),
  );

  await page.goto('/__preview/metas-empresa');
  await page.getByRole('button', { name: `Ver detalhes da meta ${meta.nome}` }).click();
  await page.getByRole('button', { name: 'Editar meta' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();

  const seletorResponsavel = dialog.getByLabel('Responsável');

  // Âncora positiva ANTES da negativa: o campo reagiu ao erro com texto
  // explícito, desabilitado. A `<option>` de um `<select>` fechado não é
  // `visible` para o Playwright (mesma razão do teste Minor 3 acima) — a
  // prova correta é o texto da opção selecionada.
  await expect(seletorResponsavel.locator('option:checked')).toHaveText('Não foi possível carregar os responsáveis');
  await expect(seletorResponsavel).toBeDisabled();
  // O vínculo de verdade não se perdeu: o valor continua o id do responsável
  // da meta, não `""`.
  await expect(seletorResponsavel).toHaveValue(MEMBRO_ANA.usuario_id);
});
