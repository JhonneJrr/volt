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
 * só foca "Sair" quando não foi hover. Este arquivo prova as duas metades:
 * (a) hover abre o menu sem mover o foco; (b) clique (que também cobre
 * Enter/Espaço — botão nativo dispara `click` nos dois) abre E foca "Sair".
 *
 * REGRA DURA DO PROJETO: sessão FALSA em `localStorage`, nenhuma rede real —
 * `auth/v1` e `rest/v1` respondidos localmente.
 */
import { expect, test } from 'playwright/test';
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
  await expect(page.getByRole('menuitem', { name: 'Sair' })).toBeVisible();
  // ...mas o foco continua exatamente onde estava antes do hover.
  await expect(mesAnterior).toBeFocused();
});

test('clique no avatar abre o menu E foca "Sair"', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/empresa/painel');

  const avatar = page.getByRole('button', { name: 'Menu da conta' });
  await avatar.click();

  const sair = page.getByRole('menuitem', { name: 'Sair' });
  await expect(sair).toBeVisible();
  await expect(sair).toBeFocused();
});
