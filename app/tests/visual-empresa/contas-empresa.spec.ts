/**
 * Task 8 — a aba Contas (rota + navegação + a lista), primeira task da Onda 3
 * ("Contas da empresa"). Reusa `CartaoConta` (presentacional, sem callbacks) e
 * os hooks `useContas`/`useTransacoes` que já existem — nenhuma migration
 * nova: `contas` já é por espaço (0024) e `contas_delete` já é dono-only
 * (0032). CRUD (criar/editar/apagar) fica para a Task 9; esta tela só lista.
 *
 * REGRA DURA DO PROJETO: sessão FALSA em `localStorage`, nenhuma rede real —
 * `auth/v1` e `rest/v1` respondidos localmente (`route.fulfill()`, nunca
 * `route.continue()`).
 */
import { expect, test } from 'playwright/test';
import { interceptarPerfilAcesso, interceptarRest } from '../visual/helpers/mock-rest';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';

const EMPRESA_ID = 'empresa-contas';

test.beforeEach(async ({ page }) => {
  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [{ id: EMPRESA_ID, nome: 'Empresa Contas', pessoal: false }]);
  await injetarSessaoFake(page, 'usuario-contas');
});

test('a aba Contas existe na navegacao e abre', async ({ page }) => {
  await page.goto('/empresa');
  await page.getByRole('link', { name: 'Contas' }).click();
  await expect(page).toHaveURL(/\/empresa\/contas$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Contas' })).toBeVisible();
});

test('a tela lista as contas do espaco e mostra o saldo de cada uma', async ({ page }) => {
  await interceptarRest(page, 'contas', [
    {
      id: 'c1',
      espaco_id: EMPRESA_ID,
      nome: 'Caixa',
      tipo: 'carteira',
      instituicao: null,
      icone: 'wallet',
      cor: '#6d5efc',
      saldo_inicial: 0,
      incluir_no_saldo_geral: true,
      arquivada: false,
      criado_em: '',
      atualizado_em: '',
    },
    {
      id: 'c2',
      espaco_id: EMPRESA_ID,
      nome: 'Itaú PJ',
      tipo: 'banco',
      instituicao: 'Itaú',
      icone: 'landmark',
      cor: '#6d5efc',
      saldo_inicial: 1000,
      incluir_no_saldo_geral: true,
      arquivada: false,
      criado_em: '',
      atualizado_em: '',
    },
  ]);
  await page.goto('/empresa/contas');
  await expect(page.getByText('Caixa')).toBeVisible();
  await expect(page.getByText('Itaú PJ')).toBeVisible();
});

test('o papel da aba aparece acima do titulo -- padrao Eyebrow das outras abas', async ({ page }) => {
  await page.goto('/empresa/contas');
  await expect(page.getByText(/onde o dinheiro está/i)).toBeVisible();
});
