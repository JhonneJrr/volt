// O vínculo de QUEM OLHA a tela, para os testes de browser das telas que
// oferecem edição de lançamento (Pendências, Lançamentos).
//
// Desde os ajustes pós-teste de 02/09, `ListaDeLancamentos` só OFERECE
// "Conferir"/edição inline/clipe de anexo para quem `podeEditarTransacao`
// libera — e isso lê `useMeuVinculo()` (`espaco_membros` + `cargos` +
// `setores`). Fail-closed: vínculo não resolvido esconde a ação. Sem estes
// mocks, todo teste que clica "Conferir" ou edita uma célula veria a tela
// sem controle nenhum.
//
// Registre DEPOIS de qualquer catch-all `**/rest/v1/**` do arquivo: o
// Playwright prioriza a rota registrada por último.
// (Comentário de linha, não JSDoc: o glob contém "*/", que fecharia um bloco
// /** */ cedo demais — mesma nota de `tests/visual/helpers/mock-rest.ts`.)
import type { Page } from 'playwright/test';

export const USUARIO_MOCK = 'usuario-mock';

/**
 * `usuarioId`: o id de quem olha — `usuario-mock` nas rotas `/__preview/*`
 * (o `ContextoEspacoAtivo` fixo do `router.tsx`), `usuario-teste` quando o
 * teste entra por `injetarSessaoFake` (o `uid` da sessão falsa).
 */
export async function mockarVinculoDoDono(page: Page, usuarioId: string = USUARIO_MOCK) {
  await page.route('**/rest/v1/espaco_membros*', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([{ usuario_id: usuarioId, papel: 'dono', cargo_id: null, setor_id: null, ativo: true }]),
    }),
  );
  await page.route('**/rest/v1/cargos*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
}
