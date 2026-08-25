/**
 * `MenuAvatar` (`features/empresa/components/MenuAvatar.tsx`) — foco do
 * teclado no hover vs. na ativação (clique/Enter/Espaço).
 *
 * Achado Important #5 da revisão final da Fase Empresa 3: o menu abre em
 * `onMouseEnter`, e um `useEffect` focava incondicionalmente o primeiro item
 * ("Sair") toda vez que `aberto` virava `true` — mesmo quando a abertura veio
 * do MOUSE, não do teclado. Como o avatar fica no topo de TODA tela de
 * empresa, simplesmente passar o cursor por cima roubava o foco de qualquer
 * campo que o usuário estivesse usando em outro lugar da tela.
 *
 * A correção guarda o MOTIVO da abertura mais recente (hover vs. ativação) e
 * só foca o primeiro item quando não foi hover. Este arquivo prova as duas
 * metades: (a) hover abre o menu sem mover o foco; (b) clique (que também
 * cobre Enter/Espaço — botão nativo dispara `click` nos dois) abre E foca o
 * primeiro item da lista.
 *
 * REGRA DURA DO PROJETO: sessão FALSA em `localStorage`, nenhuma rede real —
 * `auth/v1` e `rest/v1` respondidos localmente.
 *
 * ── Task 9 (Onda C) ──────────────────────────────────────────────────────────
 * Os dois testes acima continuam com a MESMA disciplina hover-vs-clique
 * (nem o `beforeEach` compartilhado mudou), mas agora afirmam foco em
 * "Perfil" em vez de "Sair" — fix de ronda de revisão: "Perfil" entrou ANTES
 * de "Sair" na lista visível (brief da Task 9), e o `primeiroItemRef` que o
 * clique/Enter/Espaço foca mira o PRIMEIRO item renderizado (índice 0), não
 * mais um rótulo fixo. Como "Perfil" agora é o primeiro item, é ele quem
 * recebe o foco de ativação — o item mais seguro, não o mais destrutivo.
 * Os novos testes abaixo cobrem o bloco de contexto (setor·cargo / "dona da
 * empresa") e o item "Perfil" que a Task 9 acrescenta, cada um com o próprio
 * mock de `espaco_membros`/`setores`/`cargos`/RPC `membros_do_espaco` — o
 * `beforeEach` já cobre o resto (sessão, `perfis` de acesso, `espacos`).
 */
import { expect, test } from 'playwright/test';
import type { Page } from 'playwright/test';
import { interceptarPerfilAcesso, interceptarRest } from '../visual/helpers/mock-rest';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';

test.beforeEach(async ({ page }) => {
  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [{ id: 'empresa-menu-avatar', nome: 'Empresa Menu Avatar', pessoal: false }]);
  await injetarSessaoFake(page, 'usuario-teste');
});

test('hover abre o menu do avatar SEM mover o foco do teclado', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/empresa/painel');

  const mesAnterior = page.getByRole('button', { name: 'Mês anterior' });
  await mesAnterior.focus();
  await expect(mesAnterior).toBeFocused();

  const avatar = page.getByRole('button', { name: 'Menu da conta' });
  await avatar.hover();

  // O menu abriu (hover é a via de abertura por mouse)...
  await expect(page.getByRole('menuitem', { name: 'Perfil' })).toBeVisible();
  // ...mas o foco continua exatamente onde estava antes do hover.
  await expect(mesAnterior).toBeFocused();
});

test('clique no avatar abre o menu E foca "Perfil"', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/empresa/painel');

  const avatar = page.getByRole('button', { name: 'Menu da conta' });
  await avatar.click();

  const perfil = page.getByRole('menuitem', { name: 'Perfil' });
  await expect(perfil).toBeVisible();
  await expect(perfil).toBeFocused();
});

// ── Task 9: bloco de contexto (setor·cargo / "dona da empresa") + Perfil ────

/** Membro comum, com setor/cargo — usado pelos testes que não são o dono. */
async function mockarVinculoDeMembro(page: Page): Promise<void> {
  await interceptarRest(page, 'espaco_membros', [
    { usuario_id: 'usuario-teste', papel: 'lancador', cargo_id: 'cargo-1', setor_id: 'setor-1', ativo: true },
  ]);
  await interceptarRest(page, 'setores', [{ id: 'setor-1', nome: 'Financeiro' }]);
  await interceptarRest(page, 'cargos', [{ id: 'cargo-1', nome: 'Analista', escopo: 'proprios', permissoes: [] }]);
  await page.route('**/rest/v1/rpc/membros_do_espaco*', (rota) =>
    rota.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        {
          usuario_id: 'usuario-teste',
          nome: 'Maria Teste',
          avatar_url: null,
          papel: 'lancador',
          setor_nome: 'Financeiro',
          cargo_nome: 'Analista',
          escopo: 'proprios',
          ativo: true,
        },
      ]),
    }),
  );
}

/** O dono — sem cargo/setor (0029/0032: passa por cima de toda hierarquia). */
async function mockarVinculoDeDono(page: Page): Promise<void> {
  await interceptarRest(page, 'espaco_membros', [
    { usuario_id: 'usuario-teste', papel: 'dono', cargo_id: null, setor_id: null, ativo: true },
  ]);
  await interceptarRest(page, 'setores', []);
  await interceptarRest(page, 'cargos', []);
  await page.route('**/rest/v1/rpc/membros_do_espaco*', (rota) =>
    rota.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        {
          usuario_id: 'usuario-teste',
          nome: 'Dona Teste',
          avatar_url: null,
          papel: 'dono',
          setor_nome: null,
          cargo_nome: null,
          escopo: null,
          ativo: true,
        },
      ]),
    }),
  );
}

test('hover no avatar mostra o bloco de contexto (setor · cargo) SEM mover o foco', async ({ page }) => {
  await mockarVinculoDeMembro(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/empresa/painel');

  const mesAnterior = page.getByRole('button', { name: 'Mês anterior' });
  await mesAnterior.focus();

  const avatar = page.getByRole('button', { name: 'Menu da conta' });
  await avatar.hover();

  await expect(page.getByRole('menu', { name: 'Menu da conta' }).getByText('Financeiro · Analista')).toBeVisible();
  await expect(mesAnterior).toBeFocused();
});

test('vínculo de dono mostra "dona da empresa" no bloco de contexto, sem setor/cargo', async ({ page }) => {
  await mockarVinculoDeDono(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/empresa/painel');

  const avatar = page.getByRole('button', { name: 'Menu da conta' });
  await avatar.hover();

  await expect(page.getByRole('menu', { name: 'Menu da conta' }).getByText('dona da empresa')).toBeVisible();
});

// Achado #4 da revisão final: `useMeuVinculo` não distinguia "erro" de
// "genuinamente sem setor/cargo" -- se UMA das três queries (`espaco_membros`/
// `setores`/`cargos`) falhasse, o hook devolvia um vínculo montado com o que
// resolveu, e `MenuAvatar` renderizaria "— · —" como se fosse um fato real
// (funcionário sem setor), quando na verdade a busca quebrou. Fixed: a query
// de `cargos` falhando faz `useMeuVinculo` devolver `vinculo: null` (mesma
// disciplina de "ainda carregando") -- o bloco de contexto some inteiro, em
// vez de mentir com um "— · —" fabricado.
test('cargos falhando: o bloco de contexto do avatar some (nunca um "— · —" fabricado)', async ({ page }) => {
  await interceptarRest(page, 'espaco_membros', [
    { usuario_id: 'usuario-teste', papel: 'lancador', cargo_id: 'cargo-1', setor_id: 'setor-1', ativo: true },
  ]);
  await interceptarRest(page, 'setores', [{ id: 'setor-1', nome: 'Financeiro' }]);
  await page.route('**/rest/v1/cargos*', (rota) =>
    rota.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: 'erro' }) }),
  );
  await page.route('**/rest/v1/rpc/membros_do_espaco*', (rota) =>
    rota.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        {
          usuario_id: 'usuario-teste',
          nome: 'Maria Teste',
          avatar_url: null,
          papel: 'lancador',
          setor_nome: 'Financeiro',
          cargo_nome: 'Analista',
          escopo: 'proprios',
          ativo: true,
        },
      ]),
    }),
  );

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/empresa/painel');

  await page.getByRole('button', { name: 'Menu da conta' }).click();

  // O menu abre normalmente (Perfil/Sair continuam funcionando)...
  await expect(page.getByRole('menuitem', { name: 'Perfil' })).toBeVisible();
  // ...mas o bloco de contexto (setor · cargo) não existe -- nem com o
  // nome real, nem com um "— · —" fabricado no lugar do que falhou.
  const menu = page.getByRole('menu', { name: 'Menu da conta' });
  await expect(menu.locator('[role="presentation"]')).toHaveCount(0);
  await expect(menu.getByText('— · —')).toHaveCount(0);
});

test('item "Perfil" abre o diálogo, sem acionar "Sair"', async ({ page }) => {
  await mockarVinculoDeMembro(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/empresa/painel');

  await page.getByRole('button', { name: 'Menu da conta' }).click();
  await page.getByRole('menuitem', { name: 'Perfil' }).click();

  await expect(page.getByRole('dialog', { name: 'Perfil' })).toBeVisible();
  // Sair não foi acionado: continuamos na casca de empresa, com sessão de pé.
  await expect(page).toHaveURL(/\/empresa/);
});

test('Esc fecha o diálogo de Perfil', async ({ page }) => {
  await mockarVinculoDeMembro(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/empresa/painel');

  await page.getByRole('button', { name: 'Menu da conta' }).click();
  await page.getByRole('menuitem', { name: 'Perfil' }).click();
  await expect(page.getByRole('dialog', { name: 'Perfil' })).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Perfil' })).toBeHidden();
});

test('salvar um nome mudado no Perfil dispara PATCH em perfis com o corpo {nome} e nada mais', async ({ page }) => {
  await mockarVinculoDeMembro(page);
  const patches: Record<string, unknown>[] = [];
  await page.route('**/rest/v1/perfis*', (rota) => {
    if (rota.request().method() === 'PATCH') {
      patches.push(JSON.parse(rota.request().postData() ?? '{}') as Record<string, unknown>);
      return rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
    }
    return rota.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ tipo_conta: 'trabalho', senha_provisoria: false }),
    });
  });

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/empresa/painel');

  await page.getByRole('button', { name: 'Menu da conta' }).click();
  await page.getByRole('menuitem', { name: 'Perfil' }).click();

  const campoNome = page.getByLabel('Nome', { exact: true });
  await expect(campoNome).toHaveValue('Maria Teste');
  await campoNome.fill('Maria Nova');

  await page.getByRole('button', { name: 'Salvar' }).click();

  await expect.poll(() => patches.length).toBeGreaterThan(0);
  expect(patches[0]).toEqual({ nome: 'Maria Nova' });
});
