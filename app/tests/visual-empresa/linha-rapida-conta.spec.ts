/**
 * A linha rápida grava na conta ESCOLHIDA (fase Contas, T24).
 *
 * Até 16/09 ela mandava `contas[0]?.id` em silêncio
 * (`LinhaRapidaLancamento.tsx:105`), e o motivo do LED de "em desenvolvimento"
 * da aba Contas era exatamente esse: empresas com mais de uma conta viam as
 * outras paradas no saldo inicial para sempre.
 *
 * Ruling 2 (brief da T24, controlador): o padrão de mercado não é "a primeira
 * da lista" — é a ÚLTIMA conta que a pessoa usou nesta linha, lembrada por
 * espaço em `localStorage` (`volt.ultimaContaLinhaRapida.<espacoId>`), se
 * ainda existir entre as ativas; senão, a primeira ativa que NÃO é cartão
 * (comprar no cartão é lançamento legítimo, mas nunca é o padrão silencioso).
 * Ruling 4: sem NENHUMA conta ativa, a linha não desenha formulário nenhum —
 * mostra uma mensagem de domínio com link para Contas.
 *
 * REGRA DURA: sessao FALSA, nenhuma rede real, `**\/auth/v1/signup` intocado.
 */
import { expect, test } from 'playwright/test';
import { interceptarPerfilAcesso, interceptarRest } from '../visual/helpers/mock-rest';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';

const EMPRESA = 'empresa-linha-rapida';
const CHAVE_ULTIMA_CONTA = `volt.ultimaContaLinhaRapida.${EMPRESA}`;

const conta = (id: string, nome: string, extra: Partial<Record<string, unknown>> = {}) => ({
  id,
  espaco_id: EMPRESA,
  nome,
  tipo: 'banco',
  instituicao: null,
  icone: 'landmark',
  cor: '#6d5efc',
  saldo_inicial: 0,
  incluir_no_saldo_geral: true,
  arquivada: false,
  criado_em: '',
  atualizado_em: '',
  ...extra,
});

const CATEGORIA = {
  id: 'cat-d',
  nome: 'Aluguel',
  icone: 'house',
  cor: '#6d5efc',
  tipo: 'despesa',
  arquivada: false,
  espaco_id: EMPRESA,
  criado_em: '',
  atualizado_em: '',
};

/** Arranjo comum: sessão de trabalho, UM espaço de empresa, categoria de despesa. */
async function prepararEspaco(page: import('playwright/test').Page, usuarioId = 'usuario-lr') {
  await page.route('**/rest/v1/**', (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [{ id: EMPRESA, nome: 'Empresa LR', pessoal: false }]);
  await interceptarRest(page, 'categorias', [CATEGORIA]);
  await injetarSessaoFake(page, usuarioId);
}

test('13.1: a linha rapida grava na conta ESCOLHIDA, nao na primeira da lista', async ({ page }) => {
  await prepararEspaco(page);
  await interceptarRest(page, 'contas', [conta('c1', 'Caixa'), conta('c2', 'Itaú PJ')]);
  const posts: Record<string, unknown>[] = [];
  await page.route('**/rest/v1/transacoes*', async (route) => {
    if (route.request().method() === 'POST') {
      posts.push(route.request().postDataJSON());
      await route.fulfill({ status: 201, contentType: 'application/json', body: '[]' });
      return;
    }
    await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
  });

  await page.goto('/empresa/lancamentos');
  const linha = page.locator('[data-linha-rapida-lancamento]');
  await expect(linha).toBeVisible();

  // ANCORA POSITIVA: o seletor existe e oferece as DUAS contas.
  const seletor = linha.getByLabel('Conta');
  await expect(seletor.locator('option')).toHaveCount(2);

  await seletor.selectOption('c2'); // a SEGUNDA conta
  await linha.getByLabel('Descrição').fill('Aluguel de setembro');
  await linha.getByLabel('Valor').fill('30000');
  await linha.getByLabel('Categoria').selectOption('cat-d');
  await linha.getByLabel('Valor').press('Enter');

  await expect.poll(() => posts.length).toBe(1);
  // 🔴 A prova: `c2`, nao `c1`. Sem o seletor, isto seria `c1` e o teste
  // passaria verde mentindo se a assercao fosse `toBeTruthy()`.
  expect(posts[0]).toMatchObject({ conta_id: 'c2', descricao: 'Aluguel de setembro' });
});

test('13.1: com UMA conta so, o seletor nasce preenchido e nao estorva', async ({ page }) => {
  await prepararEspaco(page);
  await interceptarRest(page, 'contas', [conta('c1', 'Caixa')]);
  await page.route('**/rest/v1/transacoes*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );

  await page.goto('/empresa/lancamentos');
  const seletor = page.locator('[data-linha-rapida-lancamento]').getByLabel('Conta');
  await expect(seletor.locator('option')).toHaveCount(1); // ancora positiva
  await expect(seletor).toHaveValue('c1');
});

test('ruling 2: sem historico, o padrao pula o CARTAO mesmo sendo a primeira conta da lista', async ({ page }) => {
  await prepararEspaco(page);
  // Cartão vem PRIMEIRO na lista de propósito — é o caso que a regra antiga
  // (`contas[0]`) acertaria por acidente e a nova precisa acertar por regra.
  await interceptarRest(page, 'contas', [
    conta('cc', 'Cartão Corp', { tipo: 'cartao' }),
    conta('c1', 'Caixa'),
  ]);
  const posts: Record<string, unknown>[] = [];
  await page.route('**/rest/v1/transacoes*', async (route) => {
    if (route.request().method() === 'POST') {
      posts.push(route.request().postDataJSON());
      await route.fulfill({ status: 201, contentType: 'application/json', body: '[]' });
      return;
    }
    await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
  });

  await page.goto('/empresa/lancamentos');
  const linha = page.locator('[data-linha-rapida-lancamento]');
  const seletor = linha.getByLabel('Conta');
  // ANCORA POSITIVA: o cartão aparece como opção -- ele não some do seletor,
  // só não é o padrão.
  await expect(seletor.locator('option')).toHaveCount(2);
  await expect(seletor).toHaveValue('c1'); // nunca 'cc', mesmo sendo a primeira

  await linha.getByLabel('Descrição').fill('Compra no cartão, sem trocar a conta');
  await linha.getByLabel('Valor').fill('1000');
  await linha.getByLabel('Categoria').selectOption('cat-d');
  await linha.getByLabel('Valor').press('Enter');

  await expect.poll(() => posts.length).toBe(1);
  expect(posts[0]).toMatchObject({ conta_id: 'c1' });
});

test('ruling 2: com historico salvo, o padrao e a ULTIMA conta usada -- mesmo se for cartao', async ({ page }) => {
  await prepararEspaco(page);
  await interceptarRest(page, 'contas', [conta('c1', 'Caixa'), conta('cc', 'Cartão Corp', { tipo: 'cartao' })]);
  // A pessoa já escolheu o cartão antes -- isso é preferência explícita, não
  // o "silêncio" que a regra do cartão-nunca-padrão existe para evitar.
  await page.addInitScript(
    ({ chave, valor }) => window.localStorage.setItem(chave, valor),
    { chave: CHAVE_ULTIMA_CONTA, valor: 'cc' },
  );

  await page.goto('/empresa/lancamentos');
  const seletor = page.locator('[data-linha-rapida-lancamento]').getByLabel('Conta');
  await expect(seletor.locator('option')).toHaveCount(2); // ancora positiva
  await expect(seletor).toHaveValue('cc');
});

test('ruling 2: conta arquivada some do seletor e nao e reaproveitada do historico', async ({ page }) => {
  await prepararEspaco(page);
  // `c1` era a última usada, mas foi arquivada desde então.
  await interceptarRest(page, 'contas', [
    conta('c1', 'Conta antiga', { arquivada: true }),
    conta('c2', 'Conta nova'),
  ]);
  await page.addInitScript(
    ({ chave, valor }) => window.localStorage.setItem(chave, valor),
    { chave: CHAVE_ULTIMA_CONTA, valor: 'c1' },
  );

  await page.goto('/empresa/lancamentos');
  const linha = page.locator('[data-linha-rapida-lancamento]');
  const seletor = linha.getByLabel('Conta');
  // ANCORA POSITIVA: a conta ativa aparece.
  await expect(seletor.locator('option')).toHaveCount(1);
  await expect(seletor.locator('option', { hasText: 'Conta antiga' })).toHaveCount(0); // arquivada não aparece
  await expect(seletor).toHaveValue('c2'); // cai para a ativa, não trava no id arquivado
});

test('ruling 4: sem NENHUMA conta ativa, a linha nao desenha formulario -- mostra mensagem com link para Contas', async ({
  page,
}) => {
  await prepararEspaco(page);
  await interceptarRest(page, 'contas', [conta('c1', 'Arquivada', { arquivada: true })]);

  await page.goto('/empresa/lancamentos');
  const linha = page.locator('[data-linha-rapida-lancamento]');
  await expect(linha).toBeVisible();

  // ANCORA POSITIVA: a mensagem de domínio e o link de resolução aparecem.
  const link = linha.getByRole('link', { name: 'Contas' });
  await expect(link).toBeVisible();
  await expect(link).toHaveAttribute('href', '/empresa/contas');

  // Sem onde gravar, o formulário simplesmente não existe -- nunca um
  // `conta_id` indefinido saindo por Enter num campo que não devia estar lá.
  await expect(linha.getByLabel('Descrição')).toHaveCount(0);
  await expect(linha.getByLabel('Conta')).toHaveCount(0);
});

test('gravar um lancamento memoriza a conta escolhida para o PROXIMO, por espaco', async ({ page }) => {
  await prepararEspaco(page);
  await interceptarRest(page, 'contas', [conta('c1', 'Caixa'), conta('c2', 'Itaú PJ')]);
  await page.route('**/rest/v1/transacoes*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );

  await page.goto('/empresa/lancamentos');
  const linha = page.locator('[data-linha-rapida-lancamento]');
  const seletor = linha.getByLabel('Conta');
  await expect(seletor).toHaveValue('c1'); // ancora positiva: partiu do default sem historico

  await seletor.selectOption('c2');
  await linha.getByLabel('Descrição').fill('Troca de conta memorizada');
  await linha.getByLabel('Valor').fill('500');
  await linha.getByLabel('Categoria').selectOption('cat-d');
  await linha.getByLabel('Valor').press('Enter');

  await expect
    .poll(() => page.evaluate((chave) => window.localStorage.getItem(chave), CHAVE_ULTIMA_CONTA))
    .toBe('c2');
});
