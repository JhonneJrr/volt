/**
 * O Consultor, ligado ao Volt Empresa — Task 18.
 *
 * A migration 0024 fez a Edge Function `consultor-ia` EXIGIR `espaco_id` no
 * corpo (400 sem ele) e filtrar as seis tabelas re-chaveadas por ele — sem
 * isso o consultor somaria o caixa da empresa ao bolso pessoal. `useConsultor`
 * já lê `useEspacoAtivo()` e manda `espacoId` no corpo (`useConsultor.ts:244`,
 * via `conversarComConsultor` em `lib/services/consultor.ts`) — este teste
 * prova que o valor que SAI NA REDE, para o espaço de EMPRESA, é o certo.
 *
 * A tela renderizando não é essa prova: esta fase teve 21 testes verdes
 * enquanto um campo vazava para o wire porque nenhum deles capturava o CORPO
 * da requisição (ver `progress.md`, achado da Task 17). Por isso este arquivo
 * intercepta `**\/functions/v1/consultor-ia` e lê `postDataJSON()` — não olha
 * a tela para tirar essa conclusão.
 */
import { expect, test } from 'playwright/test';
import { interceptarPerfilAcesso, interceptarRest } from '../visual/helpers/mock-rest';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';

const UID = 'funcionario-consultor-corpo';
const EMPRESA_ID = 'empresa-consultor-corpo-1';

test.beforeEach(async ({ page }) => {
  // Rede de contenção: qualquer REST não específica devolve vazio, local —
  // registrada PRIMEIRO (LIFO: quem registra depois vence). Mesmo padrão de
  // `porta-empresa.spec.ts`.
  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
});

test('enviar uma mensagem no Consultor de empresa manda o espaco_id do ESPAÇO ATIVO no corpo da chamada à Edge Function', async ({
  page,
}) => {
  await injetarSessaoFake(page, UID);
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  // UM único espaço de empresa (sem espaço pessoal) — o caso comum de conta de
  // trabalho (0026) — para `AppShellEmpresa` corrigir `espacoId` para ele
  // (ver o efeito em `AppShellEmpresa.tsx`, medido por `espaco-ativo-admin.spec.ts`).
  await interceptarRest(page, 'espacos', [{ id: EMPRESA_ID, nome: 'Empresa Consultor Corpo', pessoal: false }]);
  // Fase Hierarquia (22/09): `/empresa/consultor` passou a exigir o vínculo
  // (`RotaPorModulo modulo="consultor"`, `router.tsx`) — sem este mock o
  // catch-all `[]` de `page.route('**/rest/v1/**', ...)` resolve `vinculo =
  // null` (fail-closed) e a guarda redireciona ao Painel antes da tela
  // montar. Mesmo padrão de `nav-por-permissao.spec.ts` (Task 8): vínculo de
  // DONO, que passa por cima de todo módulo.
  await interceptarRest(page, 'espaco_membros', [
    { usuario_id: UID, papel: 'dono', cargo_id: null, setor_id: null, ativo: true },
  ]);

  let corpo: Record<string, unknown> | null = null;
  await page.route('**/functions/v1/consultor-ia', async (rota) => {
    corpo = rota.request().postDataJSON() as Record<string, unknown>;
    await rota.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ reply: 'Certo!', acoes: [] }),
    });
  });

  await page.goto('/empresa/consultor');
  // Escopado no <header> da própria ConsultorPage -- dentro da casca de
  // empresa (`naCascaDeEmpresa`) ela renderiza um <h2>, já que o <h1> da
  // tela é o da Topbar (correção do título duplicado, ROADMAP dívida 27/32).
  await expect(page.locator('header').getByRole('heading', { level: 2, name: 'Consultor' })).toBeVisible();

  const campo = page.getByRole('textbox', { name: /mensagem para o consultor/i });
  await campo.fill('Como estão os gastos deste mês?');
  await page.getByRole('button', { name: 'Enviar mensagem' }).click();

  await expect.poll(() => corpo, 'a Edge Function deveria ter sido chamada').not.toBeNull();
  const chamada = corpo as Record<string, unknown>;
  // A positiva: é o espaço de EMPRESA.
  expect(chamada.espaco_id).toBe(EMPRESA_ID);
  // A negativa importa tanto quanto a positiva — é exatamente o defeito que a
  // migration 0024 fechou: sem a correção de `AppShellEmpresa`, `espacoId`
  // ficaria no default "pessoal" do provider (`espacoAtivo.tsx`), que é o UID
  // da sessão, não um espaço de verdade.
  expect(chamada.espaco_id).not.toBe(UID);
  expect(chamada.espaco_id).not.toBeNull();
  expect(chamada.messages).toEqual([{ role: 'user', content: 'Como estão os gastos deste mês?' }]);
});
