/**
 * Setor e Cargo na criação de conta de funcionário (Task 5, Fase Empresa 2B).
 *
 * O que estes testes provam, e é MECANISMO, não texto: os dois campos existem
 * alimentados pelo cadastro do espaço, o que o admin escolhe chega ao corpo do
 * `POST /criar-funcionario` em `snake_case`, quem PULA os dois manda `null`
 * (spec D7 — todo passo da entrevista é pulável), e o "+ Novo" cria de verdade
 * na tabela `setores` em vez de só abrir um campo bonito.
 */
import { expect, test } from 'playwright/test';
import type { Page } from 'playwright/test';

const ID_SETOR = '11111111-1111-4111-8111-111111111111';
const ID_CARGO = '22222222-2222-4222-8222-222222222222';
const ID_SETOR_NOVO = '44444444-4444-4444-8444-444444444444';
const ID_CARGO_NOVO = '55555555-5555-4555-8555-555555555555';

test.beforeEach(async ({ page }) => {
  await page.route('**/auth/v1/**', (rota) => rota.fulfill({ status: 200, body: '{}' }));
  // CATCH-ALL PRIMEIRO. Sem ele, chamadas não previstas (`rpc/membros_do_espaco`,
  // por exemplo) saem para a REDE — e `app/.env.local` aponta para o Supabase de
  // PRODUÇÃO. Não viola a regra dura (é leitura sem sessão, 401), mas é tráfego
  // do CI para produção e fonte de flake. As rotas específicas vêm depois e
  // ganham precedência por serem registradas mais tarde.
  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await page.route('**/rest/v1/setores*', (rota) =>
    rota.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([{ id: ID_SETOR, nome: 'Comercial' }]),
    }),
  );
  await page.route('**/rest/v1/cargos*', (rota) =>
    rota.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        { id: ID_CARGO, nome: 'Analista', escopo: 'setor', permissoes: ['lancar'] },
      ]),
    }),
  );
});

async function abrirDialogo(page: Page) {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/__preview/empresa-pessoas');
  await page.getByRole('button', { name: /criar conta de funcion/i }).click();
}

async function preencherPessoa(page: Page) {
  await page.getByLabel('Nome completo').fill('Carla Souza');
  await page.getByLabel('E-mail').fill('carla@acme.local');
  await page.getByLabel('CPF').fill('11144477735');
  await page.getByLabel('Nascimento').fill('1990-05-10');
}

/** Captura o corpo do POST à Edge Function e responde como ela responde. */
async function interceptarCriacao(page: Page): Promise<() => Record<string, unknown> | null> {
  let corpo: Record<string, unknown> | null = null;
  await page.route('**/functions/v1/criar-funcionario', async (rota) => {
    corpo = JSON.parse(rota.request().postData() ?? '{}') as Record<string, unknown>;
    // snake_case: é o que `funcionarios.ts:51-54` LÊ. Um mock em camelCase faz
    // o service cair no fallback e o teste NUNCA fica verde.
    await rota.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        usuario_id: '33333333-3333-4333-8333-333333333333',
        senha_provisoria: 'Abc12345xyz!',
      }),
    });
  });
  return () => corpo;
}

test('o formulario oferece Setor e Cargo com os valores do espaco', async ({ page }) => {
  await abrirDialogo(page);

  await expect(page.getByLabel('Setor')).toBeVisible();
  await expect(page.getByLabel('Cargo')).toBeVisible();
  await expect(page.getByRole('option', { name: 'Comercial' })).toBeAttached();
  await expect(page.getByRole('option', { name: 'Analista' })).toBeAttached();
});

test('o corpo enviado leva setor_id e cargo_id', async ({ page }) => {
  const corpo = await interceptarCriacao(page);

  await abrirDialogo(page);
  await preencherPessoa(page);
  await page.getByLabel('Setor').selectOption({ label: 'Comercial' });
  await page.getByLabel('Cargo').selectOption({ label: 'Analista' });
  await page.getByRole('button', { name: 'Criar conta' }).click();

  await expect(page.getByText(/Conta de Carla criada/i)).toBeVisible();
  expect(corpo()).toMatchObject({ setor_id: ID_SETOR, cargo_id: ID_CARGO });
});

/**
 * O par NEGATIVO do teste acima, pelo MESMO caminho (o corpo capturado): pular
 * os dois campos manda `null`, não string vazia nem o campo ausente. É a
 * promessa D7 ("todo passo da entrevista é pulável") amarrada ao mecanismo —
 * `cargo_id` nulo é o menor privilégio, a pessoa entra sem poder nada.
 */
test('quem PULA setor e cargo manda null nos dois — nao string vazia', async ({ page }) => {
  const corpo = await interceptarCriacao(page);

  await abrirDialogo(page);
  await preencherPessoa(page);
  await page.getByRole('button', { name: 'Criar conta' }).click();

  await expect(page.getByText(/Conta de Carla criada/i)).toBeVisible();
  expect(corpo()).toMatchObject({ setor_id: null, cargo_id: null });
});

test('o "+ Novo" cria o setor de verdade e ja o deixa escolhido', async ({ page }) => {
  const setores = [{ id: ID_SETOR, nome: 'Comercial' }];
  let corpoCriacao: Record<string, unknown> | null = null;

  // Sobrescreve a rota do beforeEach (a última registrada ganha): o GET passa a
  // enxergar o que o POST criou, como o banco de verdade enxergaria.
  await page.route('**/rest/v1/setores*', async (rota) => {
    if (rota.request().method() === 'POST') {
      corpoCriacao = JSON.parse(rota.request().postData() ?? '{}') as Record<string, unknown>;
      const novo = { id: ID_SETOR_NOVO, nome: 'Financeiro' };
      setores.push(novo);
      // `.single()` pede um OBJETO (Accept: vnd.pgrst.object+json), não array.
      await rota.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify(novo) });
      return;
    }
    await rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(setores) });
  });

  await abrirDialogo(page);
  await page.getByRole('button', { name: /novo setor/i }).click();
  await page.getByLabel('Nome do setor').fill('Financeiro');
  await page.getByRole('button', { name: 'Salvar setor' }).click();

  // Foi à tabela `setores` com o nome digitado — sem isto, o botão seria só um
  // campo de texto que some.
  await expect(page.getByRole('option', { name: 'Financeiro' })).toBeAttached();
  expect(corpoCriacao).toMatchObject({ nome: 'Financeiro' });
  // E o recém-criado já vem escolhido: quem acabou de criar não precisa procurar.
  await expect(page.getByLabel('Setor')).toHaveValue(ID_SETOR_NOVO);
});

/**
 * Item 2 da onda de correção (achado da revisão): o cargo criado inline não
 * pode nascer sem poder nada. Antes desta correção o diálogo mandava
 * `permissoes: []` explícito — MAIS restritivo que o default do banco
 * (`escopo: 'proprios'`, `permissoes: {lancar,anexar_nota,editar_proprio}`,
 * migration 0030:80-87) e um beco sem saída para quem só quer lançar o
 * próprio gasto. O que este teste prova é MECANISMO: o corpo do `POST
 * /rest/v1/cargos` manda `nome`/`espaco_id` e NÃO manda `escopo` nem
 * `permissoes` — é o banco quem decide o valor, não o cliente.
 */
test('o "+ Novo cargo" manda nome/espaco_id e NAO manda escopo nem permissoes — o banco aplica o default', async ({
  page,
}) => {
  const cargosExistentes = [
    { id: ID_CARGO, nome: 'Analista', escopo: 'setor', permissoes: ['lancar'] },
  ];
  let corpoCriacao: Record<string, unknown> | null = null;

  // Sobrescreve a rota do beforeEach (a última registrada ganha): o GET passa
  // a enxergar o que o POST criou, como o banco de verdade enxergaria.
  await page.route('**/rest/v1/cargos*', async (rota) => {
    if (rota.request().method() === 'POST') {
      corpoCriacao = JSON.parse(rota.request().postData() ?? '{}') as Record<string, unknown>;
      // A resposta simula o BANCO aplicando o default — não é o cliente quem
      // decide esses valores, mas a resposta precisa de algo válido para o
      // `<select>` conseguir exibir a opção recém-criada.
      const novo = {
        id: ID_CARGO_NOVO,
        nome: 'Estagiário',
        escopo: 'proprios',
        permissoes: ['lancar', 'anexar_nota', 'editar_proprio'],
      };
      cargosExistentes.push(novo);
      await rota.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify(novo) });
      return;
    }
    await rota.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(cargosExistentes),
    });
  });

  await abrirDialogo(page);
  await page.getByRole('button', { name: /novo cargo/i }).click();
  await page.getByLabel('Nome do cargo').fill('Estagiário');
  await page.getByRole('button', { name: 'Salvar cargo' }).click();

  // Foi à tabela `cargos` de verdade e o recém-criado já vem escolhido.
  await expect(page.getByRole('option', { name: 'Estagiário' })).toBeAttached();
  await expect(page.getByLabel('Cargo')).toHaveValue(ID_CARGO_NOVO);

  expect(corpoCriacao).not.toBeNull();
  expect(corpoCriacao).toMatchObject({ nome: 'Estagiário' });
  expect(corpoCriacao).toHaveProperty('espaco_id');
  // Prova por mutação (regra 1.8 do projeto): reintroduzir `permissoes: []`
  // no `.insert()` de `lib/services/hierarquia.ts` deixa este teste vermelho.
  expect(corpoCriacao, 'o corpo não deveria mandar escopo — o banco decide').not.toHaveProperty(
    'escopo',
  );
  expect(
    corpoCriacao,
    'o corpo não deveria mandar permissoes — o banco decide (e "[]" seria MAIS restritivo que o default)',
  ).not.toHaveProperty('permissoes');
});
