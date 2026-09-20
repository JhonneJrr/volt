/**
 * Hierarquia recolhida — nav por permissão (Task 10, achado A3 da auditoria).
 *
 * Até esta task, o item "Hierarquia" da nav (`AppShellEmpresa.tsx`) e a rota
 * `/empresa/pessoas` (`router.tsx`) eram INCONDICIONAIS: todo membro ativo via
 * o link e chegava à tela, mesmo sem nada útil para fazer lá (um funcionário
 * comum, sem `gerir_pessoas`, só enxerga a própria linha na tabela — a spec
 * §3g manda esconder a aba inteira para quem não é dono nem tem o verbo).
 *
 * Quem decide "posso gerir pessoas neste espaço?" é o BANCO
 * (`espacos_onde_posso('gerir_pessoas')`, migration 0032) — nunca o cliente. A
 * função é embrulhada em `lib/services/vinculo.ts` (`espacosOndeGerencio`) e
 * lida por UM hook compartilhado (`useEspacosOndeGerencio`,
 * `lib/hooks/useEspacoGestao.ts`), consumido tanto pela nav quanto pela
 * guarda de rota `RotaHierarquia` — a MESMA consulta, nunca duas que podem
 * divergir.
 *
 * REGRA DURA DO PROJETO: sessão FALSA em `localStorage`, nenhuma rede real.
 */
import { expect, test } from 'playwright/test';
import { itensParaNav } from '../../src/features/empresa/itensDeNavegacao';
import { interceptarPerfilAcesso, interceptarRest } from '../visual/helpers/mock-rest';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';

// As duas contagens DERIVADAS de `itensParaNav` (T23 da fase Contas), nunca
// cravadas: a absorcao de Pendencias pela tela unica de Contas (16/09) tirou um
// item da barra e todo numero escrito a mao aqui virou falso no mesmo dia.
// Derivar e o conserto que sobrevive a proxima absorcao -- e o que este arquivo
// prova continua sendo a DIFERENCA de um item entre ter e nao ter o verbo, com
// as ancoras positivas de rotulo logo abaixo de cada contagem.
const ITENS_SEM_HIERARQUIA = itensParaNav(false).length;
const ITENS_COM_HIERARQUIA = itensParaNav(true).length;

const UID = 'usuario-nav-permissao';
const EMPRESA_ID = 'empresa-nav-permissao';

async function prepararRede(
  page: import('playwright/test').Page,
  opcoes: { podeGerirPessoas: boolean },
): Promise<{ chamouMembros: boolean }> {
  const registro = { chamouMembros: false };

  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [{ id: EMPRESA_ID, nome: 'Empresa Nav Permissão', pessoal: false }]);

  // A RPC que esta task passa a chamar do lado do cliente pela primeira vez —
  // o coração do teste. `[]` simula "não sou dono nem tenho o verbo"; devolver
  // o próprio espaço simula o contrário (o ramo `papel = 'dono'` da 0032
  // curto-circuita para dono, mas do lado do CLIENTE isso é opaco: só a
  // resposta da RPC importa).
  await page.route('**/rest/v1/rpc/espacos_onde_posso*', (rota) =>
    rota.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(opcoes.podeGerirPessoas ? [EMPRESA_ID] : []),
    }),
  );

  // A âncora da asserção "a tela nunca chegou a montar": `HierarquiaPage`
  // (via `PessoasPage`) chama `membros_do_espaco` para listar quem tem acesso
  // — se a guarda de rota barrou ANTES do componente montar, esta RPC nunca
  // deveria disparar.
  await page.route('**/rest/v1/rpc/membros_do_espaco*', (rota) => {
    registro.chamouMembros = true;
    return rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
  });

  await injetarSessaoFake(page, UID);
  return registro;
}

test(`RPC devolve [] (sem gerir_pessoas): nav SEM Hierarquia — ${ITENS_SEM_HIERARQUIA} itens, não ${ITENS_COM_HIERARQUIA}`, async ({
  page,
}) => {
  await prepararRede(page, { podeGerirPessoas: false });

  await page.goto('/empresa');
  await expect(page.getByRole('main').getByText('Painel')).toBeVisible();

  await expect(page.locator('[data-nav-empresa] a')).toHaveCount(ITENS_SEM_HIERARQUIA);
  await expect(page.getByRole('link', { name: 'Contratos' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Faturamento' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Hierarquia' })).toHaveCount(0);
});

test('RPC devolve [] (sem gerir_pessoas): deep link em /empresa/pessoas redireciona ao Painel SEM disparar as queries da Hierarquia', async ({
  page,
}) => {
  const rede = await prepararRede(page, { podeGerirPessoas: false });

  await page.goto('/empresa/pessoas');

  // Redirecionou — a URL prova, não só o conteúdo (uma tela em branco no
  // caminho certo passaria pela asserção de conteúdo sem provar o redirect).
  await expect(page).toHaveURL(/\/empresa$/);
  await expect(page.getByRole('main').getByText('Painel')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Hierarquia' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Pessoas' })).toHaveCount(0);

  // A prova que a URL sozinha não dá: `HierarquiaPage` NUNCA montou — a
  // guarda decidiu ANTES do componente, não escondeu depois de ele já ter
  // disparado a própria rede.
  expect(rede.chamouMembros, 'a guarda deixou a tela montar e disparar rede antes de redirecionar').toBe(false);
});

test(`RPC devolve o espaço (dono OU gerir_pessoas): nav COM Hierarquia — ${ITENS_COM_HIERARQUIA} itens, e a tela abre`, async ({
  page,
}) => {
  await prepararRede(page, { podeGerirPessoas: true });

  await page.goto('/empresa/pessoas');

  await expect(page).toHaveURL(/\/empresa\/pessoas$/);
  await expect(page.locator('[data-nav-empresa] a')).toHaveCount(ITENS_COM_HIERARQUIA);
  await expect(page.getByRole('link', { name: 'Contratos' })).toBeVisible();
  // Âncora POSITIVA (§10.2 T8): sem ela, a contagem passaria com qualquer
  // último item -- não necessariamente "Faturamento".
  await expect(page.getByRole('link', { name: 'Faturamento' })).toBeVisible();
  // Âncora POSITIVA da fase Suporte: sem ela a contagem passaria com qualquer
  // último item.
  await expect(page.getByRole('link', { name: 'Suporte' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Hierarquia' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Hierarquia' })).toBeVisible();
});
