/**
 * Contrapartida em modo PESSOAL dos itens 3 e 4 da Task 9a — roda no projeto
 * `visual` (sem `VITE_MODO`, `useModo()` sempre resolve 'pessoal' em
 * `localhost`). Prova que a fiação nova não muda o comportamento de quem
 * sempre usou o Volt pessoal: raiz continua `/gastos`, e agora `/empresa/*`
 * — que antes respondia em QUALQUER modo (o próprio defeito do item 4) —
 * redireciona para fora.
 */
import { expect, test } from 'playwright/test';
import { interceptarPerfilAcesso } from './helpers/mock-rest';
import { injetarSessaoFake } from './helpers/sessao-fake';

test.beforeEach(async ({ page }) => {
  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
});

test('quem já está logado (conta pessoal) e visita /login continua indo para /gastos', async ({ page }) => {
  await injetarSessaoFake(page, 'pessoal-ja-logado');
  await interceptarPerfilAcesso(page, { tipoConta: 'pessoal' });

  await page.goto('/login');

  await expect(page).toHaveURL(/\/gastos$/);
});

test('rota-índice (/) continua levando a /gastos para uma conta pessoal', async ({ page }) => {
  await injetarSessaoFake(page, 'pessoal-indice');
  await interceptarPerfilAcesso(page, { tipoConta: 'pessoal' });

  await page.goto('/');

  await expect(page).toHaveURL(/\/gastos$/);
});

// ── Item 4, lado pessoal: /empresa/* não fica de pé fora da porta de empresa ──

test('/empresa/pessoas redireciona para /gastos no modo pessoal (localhost, sem VITE_MODO)', async ({
  page,
}) => {
  await injetarSessaoFake(page, 'pessoal-tentando-empresa');
  await interceptarPerfilAcesso(page, { tipoConta: 'pessoal' });

  await page.goto('/empresa/pessoas');

  await expect(page).toHaveURL(/\/gastos$/);
  await expect(page.getByRole('heading', { name: 'Pessoas' })).toHaveCount(0);
});

test('/empresa (painel) também redireciona no modo pessoal', async ({ page }) => {
  await injetarSessaoFake(page, 'pessoal-tentando-painel');
  await interceptarPerfilAcesso(page, { tipoConta: 'pessoal' });

  await page.goto('/empresa');

  await expect(page).toHaveURL(/\/gastos$/);
});

// ── T9b, rodada de correção: /cadastro-empresa também é só da porta de empresa ──
//
// Achado B-I2a da revisão: a rota nasceu irmã de `/login`, sem filtro de modo.
// Servida em `gastoss-pi.vercel.app` ela criava conta `tipo_conta: 'trabalho'`
// a partir da porta PESSOAL — e a marca de handoff (`volt.onboarding`) nascia
// presa à origem errada, que a porta de empresa nunca lê. Ao contrário de
// `/login`, esta rota não tem contrapartida pessoal nenhuma: aqui não há o que
// trocar, só o que barrar.

test('/cadastro-empresa redireciona no modo pessoal — a Recepção não é servida pela porta pessoal', async ({
  page,
}) => {
  await page.goto('/cadastro-empresa');

  await expect(page).toHaveURL(/\/login$/);
  // Âncora negativa com o mesmo seletor que a porta de empresa usa como
  // positivo (`porta-empresa.spec.ts`): o cartão da Recepção não montou.
  await expect(page.locator('[data-recepcao]')).toHaveCount(0);
});

/**
 * ⚠️ ESTE NÃO É O TESTE QUE PROVA O FILTRO, e a distinção está aqui para
 * ninguém a perder depois: `CadastroEmpresaPage:170` tem guarda de SESSÃO
 * própria (`if (!carregandoSessao && sessao) return <Navigate …>`), então uma
 * conta logada sai desta rota mesmo SEM `SoNaPortaDeEmpresa`. Medido: com o
 * filtro removido, este teste continua verde e só o de cima fica vermelho.
 *
 * Ele fica porque a propriedade ponta a ponta vale por si — quem está logado
 * na porta pessoal não vê a Recepção, por qualquer um dos dois mecanismos —,
 * mas quem contar com ele para proteger o filtro vai contar errado.
 */
test('/cadastro-empresa, já logado na porta pessoal, cai na raiz pessoal', async ({ page }) => {
  await injetarSessaoFake(page, 'pessoal-tentando-cadastro-empresa');
  await interceptarPerfilAcesso(page, { tipoConta: 'pessoal' });

  await page.goto('/cadastro-empresa');

  await expect(page).toHaveURL(/\/gastos$/);
  await expect(page.locator('[data-recepcao]')).toHaveCount(0);
});
