/**
 * A porta de empresa, exercitada de verdade — Task 9a, itens 3 e 4.
 *
 * Só é possível existir porque este projeto (`visual-empresa`, ver
 * `app/playwright.config.ts`) sobe o servidor de dev com `VITE_MODO=empresa`
 * — sem isso `useModo()` sempre resolve 'pessoal' em `localhost`
 * (`empresa-shell.spec.ts:132-134`), e nenhum dos dois itens abaixo consegue
 * deixar um teste vermelho (auditoria 2026-08-19, Grupo 4).
 *
 * REGRA DURA DO PROJETO: nenhum teste cria usuário real — toda sessão aqui é
 * FALSA (injetada em `localStorage`) ou o `signInWithPassword` é interceptado
 * por `page.route`, nunca repassado à rede.
 */
import { expect, test } from 'playwright/test';
import { interceptarPerfilAcesso, interceptarRest } from '../visual/helpers/mock-rest';
import { injetarSessaoFake, sessaoFake } from '../visual/helpers/sessao-fake';

test.beforeEach(async ({ page }) => {
  // Rede de contenção: qualquer REST não específica devolve vazio, local —
  // registrada PRIMEIRO (LIFO: quem registra depois vence).
  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
});

// ── Item 3: login leva à raiz do MODO, não a `/gastos` fixo ────────────────

test('login bem-sucedido leva ao painel de empresa quando a conta é de trabalho', async ({ page }) => {
  const uid = 'admin-empresa-login';
  const { session, user } = sessaoFake(uid);

  // `signInWithPassword` bate em POST .../auth/v1/token?grant_type=password —
  // devolve o Session bruto (o mesmo formato de `sessaoFake().session`).
  await page.route('**/auth/v1/token*', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(session) }),
  );
  // `getAuthenticatorAssuranceLevel` (gate de MFA) chama `getUser`, que bate
  // em GET .../auth/v1/user — sem fator nenhum, o AAL fica em 'aal1' e o
  // gate libera direto (mesmo padrão de `empresa-shell.spec.ts`).
  await page.route('**/auth/v1/user*', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(user) }),
  );
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [{ id: 'empresa-login-1', nome: 'Empresa Login', pessoal: false }]);

  await page.goto('/login');
  await page.getByLabel('E-mail').fill('admin@empresa-teste.com.br');
  await page.getByLabel('Senha').fill('SenhaForteDemais123!');
  await page.getByRole('button', { name: 'Entrar' }).click();

  await expect(page).toHaveURL(/\/empresa$/);
  await expect(page.getByRole('main').getByRole('heading', { name: 'Painel' })).toBeVisible();
});

test('quem já está logado e visita /login é mandado para o painel de empresa, não para /gastos', async ({
  page,
}) => {
  await injetarSessaoFake(page, 'admin-ja-logado');
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });

  await page.goto('/login');

  await expect(page).toHaveURL(/\/empresa$/);
});

test('rota-índice (/) leva ao painel de empresa para uma conta de trabalho', async ({ page }) => {
  await injetarSessaoFake(page, 'admin-indice');
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [{ id: 'empresa-indice-1', nome: 'Empresa Índice', pessoal: false }]);

  await page.goto('/');

  await expect(page).toHaveURL(/\/empresa$/);
  await expect(page.getByRole('main').getByRole('heading', { name: 'Painel' })).toBeVisible();
});

test('catch-all (rota desconhecida) leva ao painel de empresa para uma conta de trabalho', async ({ page }) => {
  await injetarSessaoFake(page, 'admin-catchall');
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [{ id: 'empresa-catchall-1', nome: 'Empresa Catchall', pessoal: false }]);

  await page.goto('/esta-rota-nao-existe');

  await expect(page).toHaveURL(/\/empresa$/);
});

// ── Item 4: /empresa/* responde de verdade na porta de empresa ─────────────

test('/empresa/pessoas responde (não redireciona) quando VITE_MODO=empresa', async ({ page }) => {
  await injetarSessaoFake(page, 'admin-empresa-pessoas');
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [{ id: 'empresa-pessoas-1', nome: 'Empresa Pessoas', pessoal: false }]);
  await interceptarRest(page, 'rpc/membros_do_espaco', []);
  // Task 10: `/empresa/pessoas` é gated por `gerir_pessoas` (nav + rota) —
  // sem este mock a guarda redirecionaria ao Painel antes da tela responder.
  await interceptarRest(page, 'rpc/espacos_onde_posso', ['empresa-pessoas-1']);

  await page.goto('/empresa/pessoas');

  await expect(page).toHaveURL(/\/empresa\/pessoas$/);
  // Âncora `[data-hierarquia]` (a raiz da página), não o título "Pessoas" da
  // tabela: desde o redesign de 29/08 a Hierarquia abre na GRADE por padrão, e
  // a tabela de Pessoas só existe na visão de abas. O que este teste prova é
  // que a ROTA responde na porta de empresa — a raiz da tela é a âncora certa
  // para isso, e ela não depende de qual visão está escolhida.
  await expect(page.locator('[data-hierarquia]')).toBeVisible();
});

// Task 18: a rota deixou de apontar para `EstadoEmConstrucao` (posto pela
// Task 12) e passou a renderizar a `ConsultorPage` de verdade — a mesma tela
// do app pessoal, já ciente de espaço. Este teste prova só a FIAÇÃO da rota
// (o placeholder sumiu, a tela real aparece); a prova de que a chamada à
// Edge Function leva o `espaco_id` do espaço ativo mora em
// `consultor-empresa.spec.ts`, que captura o CORPO da requisição.
test('/empresa/consultor mostra a tela real do Consultor, não o estado em construção', async ({ page }) => {
  await injetarSessaoFake(page, 'admin-empresa-consultor');
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [{ id: 'empresa-consultor-1', nome: 'Empresa Consultor', pessoal: false }]);
  // Fase Hierarquia (22/09): `/empresa/consultor` passou a exigir o vínculo
  // (`RotaPorModulo modulo="consultor"`, `router.tsx`) — sem este mock o
  // catch-all `[]` de `page.route('**/rest/v1/**', ...)` do `beforeEach`
  // resolve `vinculo = null` (fail-closed) e a guarda redireciona ao Painel
  // antes da tela montar. Mesmo padrão de `nav-por-permissao.spec.ts`
  // (Task 8): vínculo de DONO, que passa por cima de todo módulo.
  await interceptarRest(page, 'espaco_membros', [
    { usuario_id: 'admin-empresa-consultor', papel: 'dono', cargo_id: null, setor_id: null, ativo: true },
  ]);

  await page.goto('/empresa/consultor');

  await expect(page).toHaveURL(/\/empresa\/consultor$/);
  // Escopado no `<header>` da PRÓPRIA `ConsultorPage` (não é um dos 8 <h1>
  // que a Tarefa 3 removeu -- ela é compartilhada com o app Pessoal e fica
  // fora do escopo desta rodada). Dentro da casca de empresa ela renderiza
  // um <h2> -- o único <h1> da tela é o da Topbar (correção do título
  // duplicado, ROADMAP dívida 27/32).
  await expect(page.locator('header').getByRole('heading', { level: 2, name: 'Consultor' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'Seu consultor financeiro' })).toBeVisible();
  await expect(page.getByText('Em construção')).toHaveCount(0);
  await expect(page.getByText('Mapa de processos · 1.5 · 2.5')).toHaveCount(0);
});

// ── T9b, rodada de correção: a FIAÇÃO da Recepção (achado T-I1) ────────────
//
// Os 25 testes de `recepcao.spec.ts` visitam só `/__preview/empresa-login` e
// `/__preview/empresa-cadastro`, que montam os componentes DIRETO (ver
// `router.tsx`) — sem passar pelo `LoginPorModo`. O Goal declarado da T9b
// ("abrir `volt-empresa.vercel.app` mostra uma recepção de empresa") ficava
// inteiramente fora da rede: medido na revisão, trocar `<LoginPorModo />` de
// volta por `<LoginPage />` deixava a suíte INTEIRA verde, porque o único
// teste que visitava `/login` aqui (o primeiro deste arquivo) pede
// E-mail/Senha/"Entrar" — e o login pessoal satisfaz os três.

test('/login na porta de empresa mostra a Recepção, não o login pessoal', async ({ page }) => {
  await page.goto('/login');

  await expect(page.locator('[data-recepcao]')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible();
  // A âncora que MATA o revert da fiação: o login pessoal tem o tablist
  // "Entrar × Criar conta" (`LoginPage.tsx`), a Recepção não tem nenhum.
  // Sem esta linha o teste passaria com `<LoginPage />` no lugar.
  await expect(page.getByRole('tablist')).toHaveCount(0);
});

test('o link "Cadastrar minha empresa" leva a /cadastro-empresa, que também é da Recepção', async ({
  page,
}) => {
  await page.goto('/login');
  await page.getByRole('link', { name: 'Cadastrar minha empresa' }).click();

  await expect(page).toHaveURL(/\/cadastro-empresa$/);
  await expect(page.locator('[data-recepcao]')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'A empresa' })).toBeVisible();
});

// ── T9b, rodada de correção: a mensagem de PORTA ERRADA (achado C1) ────────
//
// O Crítico da revisão. `PortaErrada` (`ProtectedRoute.tsx`) navega para
// `/login` com a explicação em `location.state` e dispara o `signOut`. O
// `LoginPage` pessoal lê esse state, renderiza, e abre exceção na guarda de
// sessão (senão a sessão ainda em cache manda a pessoa de volta ANTES de a
// mensagem aparecer). A `LoginEmpresaPage` nasceu sem as duas metades — e as
// 5 asserções que existiam dessa mensagem estavam TODAS no projeto `visual`,
// ou seja, na porta pessoal. Esta é a contrapartida que faltava.

test('conta pessoal expulsa da porta de empresa LÊ o porquê, em vez de voltar a um formulário mudo', async ({
  page,
}) => {
  await injetarSessaoFake(page, 'pessoal-na-porta-errada');
  await interceptarPerfilAcesso(page, { tipoConta: 'pessoal' });
  // O `signOut` disparado por `PortaErrada` não pode ir para a rede real — e o
  // atraso é DELIBERADO, não enfeite: `useSair` só limpa o cache do React
  // Query no `onSuccess`, então enquanto o logout não volta a sessão continua
  // (momentaneamente) preenchida. É exatamente a janela em que a guarda de
  // sessão desta tela mandaria a pessoa de volta para `/empresa` — o ricochete
  // do C1. Com a resposta instantânea a janela fecha antes de a tela montar, e
  // a mutação "tirar `&& !mensagemPorta`" sobrevive: medido.
  await page.route('**/auth/v1/logout*', async (rota) => {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    return rota.fulfill({ status: 204, body: '' });
  });

  await page.goto('/empresa');

  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('alert')).toContainText(/Esta conta é pessoal/i);
  // E a tela é mesmo a Recepção — não o login pessoal servido por engano.
  await expect(page.locator('[data-recepcao]')).toBeVisible();
});

// ── T9b, rodada de correção: o beco sem saída do admin master (B-I2b) ──────
//
// As DUAS populações que caem em "sem empresa" precisam de teste, senão a
// distinção evapora na próxima refatoração: quem tem zero espaços ganha saída,
// quem tem espaço pessoal na lista continua sem botão de propósito (a empresa
// dele existe, com o CNPJ já tomado — abrir outra não devolve acesso a nada).

test('conta de trabalho com ZERO espaços vê a saída para terminar o cadastro da empresa', async ({
  page,
}) => {
  await injetarSessaoFake(page, 'admin-sem-empresa-nenhuma');
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', []);

  await page.goto('/empresa');

  await expect(page.getByText('Falta criar sua empresa')).toBeVisible();
  const botao = page.getByRole('button', { name: 'Continuar o cadastro' });
  await expect(botao).toBeVisible();

  // O botão LEVA a algum lugar — sem esta parte, um rótulo bonito preso a um
  // `onClick` vazio passaria igual.
  await botao.click();
  await expect(page).toHaveURL(/\/onboarding\?caminho=criar-empresa$/);
});

test('conta de trabalho COM espaço pessoal, mas sem empresa, continua SEM botão', async ({ page }) => {
  const uid = 'admin-removido-da-empresa';
  await injetarSessaoFake(page, uid);
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [{ id: uid, nome: 'Pessoal', pessoal: true }]);

  await page.goto('/empresa');

  await expect(page.getByText('Sem empresa vinculada')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Continuar o cadastro' })).toHaveCount(0);
});
