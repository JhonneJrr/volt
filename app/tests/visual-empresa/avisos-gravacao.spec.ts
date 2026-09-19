/**
 * Família A ponta a ponta — spec §3.3/§5.2 (provas 1, 2, 3): a gravação passa
 * por `criarHooksCrud({ avisos })` e o aviso aparece sem que a tela saiba.
 * Contas usa o mesmo cenário de `contas-empresa.spec.ts`; a linha rápida, o
 * de `checkbox-pendente.spec.ts`.
 */
import { expect, test } from 'playwright/test';
import { interceptarPerfilAcesso, interceptarRest } from '../visual/helpers/mock-rest';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';

const EMPRESA_ID = 'empresa-avisos';
const USUARIO_MOCK = 'usuario-avisos';

const CONTA_ITAU = {
  id: 'c2', espaco_id: EMPRESA_ID, nome: 'Itaú PJ', tipo: 'banco', instituicao: 'Itaú', icone: 'landmark',
  cor: '#6d5efc', saldo_inicial: 1000, incluir_no_saldo_geral: true, arquivada: false, criado_em: '', atualizado_em: '',
};

/**
 * A FICHA da conta no cadastro (bloco "Contas e cartão"). T23: o `CartaoConta`
 * com `aria-label` "<nome>: saldo …" saiu da tela de Contas (o saldo somado no
 * navegador — ruling R1); a conta se acha pelo cabeçalho da ficha.
 */
function fichaDa(page: import('playwright/test').Page, nome: string) {
  return page.locator('[data-bloco="contas"]').getByRole('heading', { level: 3, name: nome, exact: true });
}

test.describe('Contas (dialog fecha antes do resultado)', () => {
  test.beforeEach(async ({ page }) => {
    await page.route('**/rest/v1/**', (rota) =>
      rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
    );
    await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
    await interceptarRest(page, 'espacos', [{ id: EMPRESA_ID, nome: 'Empresa Avisos', pessoal: false }]);
    await interceptarRest(page, 'espaco_membros', [
      { usuario_id: USUARIO_MOCK, papel: 'dono', cargo_id: null, setor_id: null, ativo: true },
    ]);
    await injetarSessaoFake(page, USUARIO_MOCK);
  });

  test('criar conta com 201 mostra "Conta criada" em role=status', async ({ page }) => {
    await page.route('**/rest/v1/contas*', (rota) => {
      if (rota.request().method() === 'POST') {
        return rota.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify([{ ...CONTA_ITAU, id: 'c-nova', nome: 'Bradesco PJ' }]) });
      }
      return rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([CONTA_ITAU]) });
    });
    await page.goto('/empresa/contas');
    await expect(fichaDa(page, 'Itaú PJ')).toBeVisible();
    await page.getByRole('button', { name: /nova conta/i }).click();
    await page.getByRole('textbox', { name: /nome/i }).fill('Bradesco PJ');
    await page.getByRole('button', { name: /criar conta/i }).click();

    const aviso = page.locator('[data-avisos] [role="status"]');
    await expect(aviso).toContainText('Conta criada');
    await expect(page.locator('[data-avisos] [role="alert"]')).toHaveCount(0);
  });

  test('criar conta com 403 (RLS): a linha otimista some E o erro vira toast role=alert', async ({ page }) => {
    await page.route('**/rest/v1/contas*', (rota) => {
      if (rota.request().method() === 'POST') {
        return rota.fulfill({
          status: 403,
          contentType: 'application/json',
          body: JSON.stringify({ code: '42501', message: 'new row violates row-level security policy for table "contas"' }),
        });
      }
      return rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([CONTA_ITAU]) });
    });
    await page.goto('/empresa/contas');
    await expect(fichaDa(page, 'Itaú PJ')).toBeVisible(); // âncora: 1 conta
    await page.getByRole('button', { name: /nova conta/i }).click();
    await page.getByRole('textbox', { name: /nome/i }).fill('Bradesco PJ');
    await page.getByRole('button', { name: /criar conta/i }).click();

    const aviso = page.locator('[data-avisos] [role="alert"]');
    await expect(aviso).toContainText('row-level security'); // mensagemDoBanco devolve a mensagem crua
    // Rollback: a otimista "Bradesco PJ" não ficou; a que já existia continua.
    await expect(fichaDa(page, 'Itaú PJ')).toBeVisible();
    await expect(fichaDa(page, 'Bradesco PJ')).toHaveCount(0);
    await expect(page.locator('[data-avisos] [role="status"]')).toHaveCount(0);
  });
});

test.describe('Linha rápida de lançamento', () => {
  const CATEGORIA = {
    id: 'cat-aluguel', nome: 'Aluguel', icone: 'home', cor: '#6d5efc', tipo: 'despesa', arquivada: false,
    espaco_id: 'usuario-mock', criado_em: '', atualizado_em: '',
  };
  const CONTA = {
    id: 'c1', nome: 'Banco Empresa', tipo: 'banco', instituicao: null, cor: null, icone: null, saldo_inicial: 0,
    incluir_no_saldo_geral: true, arquivada: false, espaco_id: 'usuario-mock', criado_em: '', atualizado_em: '',
  };

  test('Enter na linha rapida com 201 mostra "Lançamento salvo"', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-08-15T12:00:00'));
    await page.route('**/rest/v1/**', (rota) =>
      rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
    );
    await interceptarRest(page, 'categorias', [CATEGORIA]);
    await interceptarRest(page, 'contas', [CONTA]);
    await page.route('**/rest/v1/transacoes*', (rota) => {
      if (rota.request().method() === 'POST') {
        return rota.fulfill({ status: 201, contentType: 'application/json', body: '[]' });
      }
      return rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
    });

    await page.goto('/__preview/empresa-lancamentos');
    await expect(page.locator('[data-lancamentos]')).toBeVisible();
    const linha = page.locator('[data-linha-rapida-lancamento]');
    await linha.getByLabel('Valor').fill('30000');
    await linha.getByLabel('Descrição').fill('Aluguel de setembro');
    await linha.getByLabel('Categoria').selectOption(CATEGORIA.id);
    await linha.getByLabel('Valor').press('Enter');

    await expect(page.locator('[data-avisos] [role="status"]')).toContainText('Lançamento salvo');
    await expect(page.locator('[data-avisos] [role="alert"]')).toHaveCount(0);
  });
});
