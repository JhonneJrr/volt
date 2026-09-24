/**
 * Fase B, Task 8 — os três estados da DRE (carregando, vazio, erro) e a
 * confirmação de que a cascata antiga (`CascataDre`) não sobrevive em lugar
 * nenhum da tela.
 *
 * ⚠️ De propósito, o `beforeEach` NÃO estuba `transacoes` com dados: o
 * catch-all `**\/rest/v1/**` → `[]` já deixa o mês ativo "sem lançamento"
 * (o estado 2). É esse padrão que faz o teste 2 (vazio) e o teste 4
 * (cascata sumiu) funcionarem sem `page.route` próprio — os dois DEPENDEM
 * do padrão "resolvido, mas vazio": os medidores (`dre-faixa-medidores`)
 * gateiam só em `isPending`/`isError` (nunca em "tem lançamento"), então
 * continuam visíveis mesmo com a lista vazia -- só o Demonstrativo/Matriz
 * viram o cartão "Nenhum lançamento".
 */
import { expect, test } from 'playwright/test';
import { interceptarPerfilAcesso, interceptarRest } from '../visual/helpers/mock-rest';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';
import { mockarVinculoDoDono } from '../helpers/vinculoDoDono';

const USUARIO_MOCK = 'usuario-dre-estados';

// Datado, não o relógio real -- ver o comentário de topo em
// `dre-por-setor.spec.ts` (mesmo mal, mesmo remédio).
const MOMENTO_DOS_MOCKS = new Date('2026-08-15T12:00:00');

test.beforeEach(async ({ page }) => {
  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await page.clock.setFixedTime(MOMENTO_DOS_MOCKS);
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [{ id: 'empresa-dre-estados', nome: 'Empresa DRE', pessoal: false }]);
  //  Fase Hierarquia (Task 9): `/empresa/dre` passou a exigir `ver_dre_analises`
  //  pela rota (`RotaPorModulo`). Sem este mock, `espaco_membros`/`cargos` caem
  //  no catch-all acima (`[]`), o vinculo resolve fail-closed e a tela inteira
  //  redireciona pro Painel -- nada a ver com o que estes testes afirmam. Dono
  //  ve tudo (`podeVerModulo` curto-circuita em `dono`).
  await mockarVinculoDoDono(page, USUARIO_MOCK);
  await injetarSessaoFake(page, USUARIO_MOCK);
  await page.setViewportSize({ width: 1280, height: 900 });
});

test('carregando: o esqueleto reserva a altura, o conteudo nao pula', async ({ page }) => {
  // Segura a resposta para o estado pendente ficar observavel.
  await page.route('**/rest/v1/transacoes*', async (rota) => {
    await new Promise((r) => setTimeout(r, 1500));
    await rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
  });
  await page.goto('/empresa/dre');
  // Escopado pelo nome acessível ("Carregando a DRE…", o `sr-only` de
  // `EsqueletoDaDre`): achado ao rodar este teste ANTES de implementar o
  // esqueleto -- `getByRole('status')` sem escopo já passava, porque
  // `ProtectedRoute.tsx` tem o PRÓPRIO `role="status"` ("Verificando sua
  // conta…", `min-h-dvh`) durante a checagem de sessão, antes da DrePage
  // montar. Sem o nome, o teste provava o spinner de login, não o conserto
  // desta tarefa -- exatamente o "verde falso" que a suíte deste projeto já
  // pegou antes.
  const esqueleto = page.getByRole('status', { name: /carregando a dre/i });
  await expect(esqueleto).toBeVisible();
  const caixa = await esqueleto.boundingBox();
  expect(caixa!.height).toBeGreaterThan(200); // reserva de verdade, nao um traco de 24px
});

test('vazio: diz o que fazer, e nao mostra tabela de zeros', async ({ page }) => {
  await page.goto('/empresa/dre');
  await expect(page.getByText(/nenhum lançamento em/i)).toBeVisible();
  // Escopado em `dre-vazio`: a nav lateral (`NavEmpresa`) também tem um
  // link "Lançamentos" sempre visível -- achado ao rodar este teste (o
  // locator sem escopo dava "strict mode violation: 2 elements"). Escopar
  // no cartão de vazio prova a MESMA coisa que o teste original pedia (o
  // CTA de saída deste estado existe e é um link) sem depender de a nav
  // nunca ganhar uma segunda ocorrência de "lançamentos".
  const vazio = page.getByTestId('dre-vazio');
  await expect(vazio.getByRole('link', { name: /lançamentos/i })).toBeVisible();
  // Ancora negativa COM ancora positiva acima: o zero nao e afirmado.
  await expect(page.getByTestId('dre-demonstrativo')).toHaveCount(0);
});

test('erro: oferece tentar de novo, sem mandar recarregar a pagina', async ({ page }) => {
  await page.route('**/rest/v1/transacoes*', (rota) => rota.fulfill({ status: 500, body: '{}' }));
  await page.goto('/empresa/dre');
  const alerta = page.getByRole('alert');
  await expect(alerta).toContainText(/não consegui carregar/i);
  await expect(page.getByRole('button', { name: /tentar de novo/i })).toBeVisible();
  await expect(alerta).not.toContainText(/recarregue a página/i);
});

test('a cascata nao existe mais em lugar nenhum da tela', async ({ page }) => {
  await page.goto('/empresa/dre');
  // Ancora positiva primeiro: a tela nova carregou.
  await expect(page.getByTestId('dre-faixa-medidores')).toBeVisible();
  await expect(page.locator('svg[aria-label*="Cascata da DRE"]')).toHaveCount(0);
});
