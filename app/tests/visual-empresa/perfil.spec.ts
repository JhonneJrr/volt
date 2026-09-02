/**
 * Fase Perfil (02/09/2026) — a página `/empresa/perfil` num browser real.
 * Spec: `docs/superpowers/specs/2026-09-02-perfil-design.md` §6.
 *
 * UM teste só, por ordem do dono ("corta os testes, foca em ganhar tempo"):
 * funcionária com dois verbos (âncoras positivas + a negativa do verbo que
 * ela NÃO tem), empresa/CNPJ/desde, troca de senha (fraca barra sem rede;
 * válida chega ao `updateUser` e o toast aparece), PATCH do nome — e, no
 * fim, a dona ("Pode tudo", sem lista de verbos). Iniciais na topbar já são
 * provadas em `menu-avatar-foco.spec.ts`.
 *
 * REGRA DURA: sessão FALSA em `localStorage`, nenhuma rede real.
 */
import { expect, test } from 'playwright/test';
import type { Page } from 'playwright/test';
import { interceptarPerfilAcesso, interceptarRest } from '../visual/helpers/mock-rest';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';

const EMPRESA = {
  id: 'empresa-perfil',
  nome: 'Torres Consultoria',
  pessoal: false,
  cnpj: '11222333000181',
  razao_social: 'Torres Consultoria Ltda',
};

async function prepararRede(page: Page) {
  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho', nome: 'Maria Teste' });
  await interceptarRest(page, 'espacos', [EMPRESA]);
  await injetarSessaoFake(page, 'usuario-teste');
}

function rpcMembros(nome: string, papel: 'dono' | 'lancador') {
  return [
    {
      usuario_id: 'usuario-teste',
      nome,
      avatar_url: null,
      papel,
      setor_nome: papel === 'dono' ? null : 'Comercial',
      cargo_nome: papel === 'dono' ? null : 'Vendedor',
      escopo: papel === 'dono' ? null : 'setor',
      ativo: true,
    },
  ];
}

async function mockarFuncionaria(page: Page) {
  await interceptarRest(page, 'espaco_membros', [
    {
      usuario_id: 'usuario-teste',
      papel: 'lancador',
      cargo_id: 'cargo-1',
      setor_id: 'setor-1',
      ativo: true,
      criado_em: '2026-08-10T12:00:00Z',
    },
  ]);
  await interceptarRest(page, 'setores', [{ id: 'setor-1', nome: 'Comercial' }]);
  await interceptarRest(page, 'cargos', [
    { id: 'cargo-1', nome: 'Vendedor', escopo: 'setor', permissoes: ['lancar', 'editar_proprio'], nivel: 3 },
  ]);
  await interceptarRest(page, 'rpc/membros_do_espaco', rpcMembros('Maria Teste', 'lancador'));
}

async function mockarDona(page: Page) {
  await interceptarRest(page, 'espaco_membros', [
    { usuario_id: 'usuario-teste', papel: 'dono', cargo_id: null, setor_id: null, ativo: true, criado_em: '2026-01-05T12:00:00Z' },
  ]);
  await interceptarRest(page, 'setores', []);
  await interceptarRest(page, 'cargos', []);
  await interceptarRest(page, 'rpc/membros_do_espaco', rpcMembros('Dona Teste', 'dono'));
}

test('perfil: funcionaria ve empresa/setor/cargo/desde e SO os verbos que tem; troca senha; salva nome; dona "pode tudo"', async ({
  page,
}) => {
  await prepararRede(page);
  await mockarFuncionaria(page);

  // Auditoria da rede de escrita: PUT em auth/v1/user (senha) e PATCH em perfis (nome).
  const puts: Record<string, unknown>[] = [];
  const patches: Record<string, unknown>[] = [];
  await page.route('**/auth/v1/user', (rota) => {
    if (rota.request().method() === 'PUT') {
      puts.push(rota.request().postDataJSON() as Record<string, unknown>);
      return rota.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ id: 'usuario-teste', email: 'teste@exemplo.com' }),
      });
    }
    return rota.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'usuario-teste',
        email: 'teste@exemplo.com',
        aud: 'authenticated',
        role: 'authenticated',
        app_metadata: {},
        user_metadata: {},
        identities: [],
        factors: [],
      }),
    });
  });
  await page.route('**/rest/v1/perfis*', (rota) => {
    if (rota.request().method() === 'PATCH') {
      patches.push(JSON.parse(rota.request().postData() ?? '{}') as Record<string, unknown>);
      return rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
    }
    return rota.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ tipo_conta: 'trabalho', senha_provisoria: false, nome: 'Maria Teste' }),
    });
  });

  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/empresa/perfil');
  await expect(page.getByRole('heading', { name: 'Perfil' })).toBeVisible();

  // ── Identidade ──
  await expect(page.getByTestId('perfil-nome-exibido')).toHaveText('Maria Teste');
  await expect(page.locator('[data-perfil]').getByTestId('avatar-iniciais')).toHaveText('MT');
  await expect(page.getByText('teste@exemplo.com')).toBeVisible();

  // ── Onde você está ──
  const onde = page.getByTestId('perfil-onde');
  await expect(onde).toContainText('Torres Consultoria');
  await expect(onde).toContainText('11.222.333/0001-81');
  await expect(onde).toContainText('Comercial');
  await expect(onde).toContainText('Vendedor');
  await expect(onde).toContainText('ago. de 2026');
  await expect(onde).toContainText('Vê só os lançamentos do setor dela');
  const verbos = page.getByTestId('perfil-verbos');
  await expect(verbos).toContainText('Lançar despesa e receita');
  await expect(verbos).toContainText('Editar o que ela lançou');
  await expect(verbos).not.toContainText('Editar o lançamento dos outros');

  // ── Senha: fraca barra SEM rede ──
  await page.getByRole('button', { name: 'Trocar senha' }).click();
  await page.getByLabel('Nova senha').fill('curta1');
  await page.getByRole('button', { name: 'Trocar senha' }).click();
  await expect(page.getByText(/M[ií]nimo 6 caracteres/)).toBeVisible();
  expect(puts).toHaveLength(0);

  // ── Senha válida chega ao updateUser; toast; formulário recolhe ──
  await page.getByLabel('Nova senha').fill('SenhaForte123');
  await page.getByRole('button', { name: 'Trocar senha' }).click();
  await expect.poll(() => puts.length).toBe(1);
  expect(puts[0]).toMatchObject({ password: 'SenhaForte123' });
  await expect(page.getByRole('status').filter({ hasText: 'Senha trocada' })).toBeVisible();
  await expect(page.getByLabel('Nova senha')).toHaveCount(0);

  // ── Nome: PATCH em perfis com {nome} e nada mais ──
  const campoNome = page.getByLabel('Nome', { exact: true });
  await expect(campoNome).toHaveValue('Maria Teste');
  await campoNome.fill('Maria Nova');
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect.poll(() => patches.length).toBe(1);
  expect(patches[0]).toEqual({ nome: 'Maria Nova' });
  await expect(page.getByRole('status').filter({ hasText: 'Nome salvo' })).toBeVisible();

  // ── Dona: "Pode tudo", sem lista de verbos (âncora positiva + negativa) ──
  await mockarDona(page);
  await page.reload();
  await expect(page.getByTestId('perfil-nome-exibido')).toHaveText('Dona Teste');
  const ondeDona = page.getByTestId('perfil-onde');
  await expect(ondeDona).toContainText('Dona da empresa');
  await expect(ondeDona).toContainText('Vê os lançamentos de toda a empresa');
  await expect(ondeDona).toContainText('Pode tudo');
  await expect(page.getByTestId('perfil-verbos')).toHaveCount(0);
});
