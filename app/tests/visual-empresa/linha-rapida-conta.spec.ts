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
 * ainda existir entre as ativas E não for cartão; senão, a primeira ativa
 * que NÃO é cartão (comprar no cartão é lançamento legítimo, mas nunca é o
 * padrão silencioso — nem vindo do histórico, correção da rodada 1).
 * Ruling 4: sem NENHUMA conta ativa, a linha não desenha formulário nenhum —
 * mostra uma mensagem de domínio com link para Contas.
 *
 * Rodada 1 (conserto pós-revisão): achado Crítico -- `contaId` é revalidado
 * toda vez que `contasAtivas` muda, não só no mount (outro membro pode
 * arquivar a conta escolhida ao vivo, via Realtime); achado Importante --
 * cartão nunca é o default, nem vindo do histórico.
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

test('ruling 2 (rodada 1, achado Importante): historico em CARTAO nao vira default -- cai na primeira conta que nao e cartao', async ({
  page,
}) => {
  await prepararEspaco(page);
  await interceptarRest(page, 'contas', [conta('c1', 'Caixa'), conta('cc', 'Cartão Corp', { tipo: 'cartao' })]);
  // A ULTIMA conta que a pessoa usou foi o cartão -- mas o default AO MONTAR
  // nunca pousa em cartão, nem vindo do histórico (revisão da rodada 1: o
  // cartão só e default se a pessoa ESCOLHER de novo nesta sessão).
  await page.addInitScript(
    ({ chave, valor }) => window.localStorage.setItem(chave, valor),
    { chave: CHAVE_ULTIMA_CONTA, valor: 'cc' },
  );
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
  // ANCORA POSITIVA: o cartão continua na lista -- ele não some, só não é o default.
  await expect(seletor.locator('option')).toHaveCount(2);
  await expect(seletor.locator('option', { hasText: 'Cartão Corp' })).toHaveCount(1);
  await expect(seletor).toHaveValue('c1'); // nunca 'cc', mesmo tendo sido a ultima usada

  // A necessidade real (lançar várias compras seguidas no cartão) continua
  // atendida: a pessoa ESCOLHE o cartão e ele fica selecionado dentro da
  // MESMA sessão (`limpar()` preserva `contaId`) -- não precisa do default.
  await seletor.selectOption('cc');
  await linha.getByLabel('Descrição').fill('Compra no cartao');
  await linha.getByLabel('Valor').fill('1000');
  await linha.getByLabel('Categoria').selectOption('cat-d');
  await linha.getByLabel('Valor').press('Enter');

  await expect.poll(() => posts.length).toBe(1);
  expect(posts[0]).toMatchObject({ conta_id: 'cc' });
  await expect(seletor).toHaveValue('cc'); // preservado dentro da sessao (lote)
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

test('rodada 1 (achado Critico): a conta escolhida some ao vivo (outro membro arquiva) -- a linha recalcula o default e avisa, nunca grava na conta sumida', async ({
  page,
}) => {
  await prepararEspaco(page);
  // `contasAtuais` muda DEPOIS do mount -- o handler le a variavel a cada
  // pedido, entao um refetch (disparado pela invalidacao abaixo) ja ve a
  // lista nova. E o MESMO mecanismo do Realtime real (`useRealtimeSync.ts:9`
  // invalida a chave base `['contas']` quando a tabela muda).
  let contasAtuais = [conta('c1', 'Caixa'), conta('c2', 'Itaú PJ')];
  await page.route('**/rest/v1/contas*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(contasAtuais) }),
  );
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
  await expect(seletor).toHaveValue('c1'); // ancora positiva: partiu do default

  // A pessoa escolhe explicitamente 'Itaú PJ' -- é a conta que vai sumir.
  await seletor.selectOption('c2');
  await expect(seletor).toHaveValue('c2');

  // Outro membro arquiva 'Itaú PJ' (ela continua em `contas`, só com
  // `arquivada: true` -- é assim que o Realtime entrega, nunca some da
  // tabela). O teste invalida a MESMA chave base que `useRealtimeSync` invalidaria.
  contasAtuais = [conta('c1', 'Caixa'), conta('c2', 'Itaú PJ', { arquivada: true })];
  await page.evaluate(async () => {
    const { queryClient } = (await import(/* @vite-ignore */ '/src/lib/query-client.ts')) as {
      queryClient: { invalidateQueries: (opts: { queryKey: unknown[] }) => Promise<unknown> };
    };
    await queryClient.invalidateQueries({ queryKey: ['contas'] });
  });

  // ANCORA POSITIVA: o aviso de dominio aparece, citando as duas contas.
  const aviso = linha.getByRole('status');
  await expect(aviso).toBeVisible();
  await expect(aviso).toContainText('Itaú PJ');
  await expect(aviso).toContainText('Caixa');
  await expect(seletor).toHaveValue('c1'); // recalculou o default -- nao ficou preso ao id sumido

  await linha.getByLabel('Descrição').fill('Depois da conta sumir');
  await linha.getByLabel('Valor').fill('100');
  await linha.getByLabel('Categoria').selectOption('cat-d');
  await linha.getByLabel('Valor').press('Enter');

  await expect.poll(() => posts.length).toBe(1);
  expect(posts[0]).toMatchObject({ conta_id: 'c1' }); // nunca 'c2', que sumiu
  await expect(aviso).toHaveCount(0); // o aviso some depois de gravar
});
