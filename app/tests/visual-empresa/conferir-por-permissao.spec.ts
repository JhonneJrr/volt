/**
 * Ajustes pós-teste em produção (02/09/2026), item B — a lista só OFERECE
 * "Conferir" para quem a policy `transacoes_update` (0032) deixaria passar.
 *
 * Causa raiz medida em produção: funcionário com escopo `setor` VÊ o
 * lançamento do colega, clica "Conferir", o UPDATE afeta 0 linhas e a tela
 * mostrava "Cannot coerce the result to a single JSON object". Agora a ação
 * some da linha que ele não pode alterar (`podeEditarTransacao`, o espelho
 * de exibição da policy) — e, se ainda assim o servidor recusar, a mensagem
 * é em português (`mensagemDoBanco`, unit em `onboarding.spec.ts`).
 *
 * Mesmo mock de vínculo de `recorte-visivel.spec.ts`; mesma rede filtro-aware
 * de `pendencias.spec.ts`.
 *
 * T23 (fase Contas, 16/09): Pendências virou o bloco 2 de `ContasPage`, e a
 * regra de "só oferecer o que o banco deixaria passar" continua valendo lá —
 * mas o "Conferir" deixou de ser UPDATE em `transacoes` (policy
 * `transacoes_update`, autoria) e virou BAIXA pela RPC `baixar_titulo` (spec
 * §6.3), cuja porta é o verbo `baixar_titulo` no setor do título
 * (`podeBaixarTitulo`, espelho de `posso_no_setor`). Autoria não é alçada de
 * baixa. Por isso o teste do funcionário passou a separar os dois gestos:
 *  - o "Conferir" (baixa) segue o VERBO: sem `baixar_titulo`, nenhuma linha o
 *    oferece, nem a dele; com o verbo no setor, as duas oferecem;
 *  - a EDIÇÃO do lançamento pelo autor (`editar_proprio`) é provada em
 *    Lançamentos E, desde a 0069 (item 72), no próprio bloco de títulos: a view
 *    `titulos_em_aberto` passou a projetar `criado_por`, e `TitulosPorFaixa` o
 *    entrega a `podeEditarTransacao` em vez de forçar nulo. Antes disso o
 *    bloco 2 era fail-closed para quem só tem `editar_proprio` (T21/T23).
 */
import { expect, test } from 'playwright/test';
import {
  bloquearRestNaoMockado,
  interceptarRest,
  interceptarTitulosEmAberto,
  interceptarTitulosPorFaixa,
} from '../visual/helpers/mock-rest';
import type { TituloEmAbertoDoMock } from '../visual/helpers/mock-rest';

const MOMENTO_DOS_MOCKS = new Date('2026-08-15T12:00:00');
const EU = 'usuario-mock';
const COLEGA = 'usuario-colega';
const SETOR = { id: 'setor-comercial', nome: 'Comercial' };

function pendente(id: string, descricao: string, criadoPor: string) {
  return {
    id,
    tipo: 'saida',
    efetivada: false,
    valor: 50,
    descricao,
    data: '2026-08-10',
    categoria_id: null,
    conta_id: 'c1',
    espaco_id: EU,
    setor_id: SETOR.id,
    origem: 'manual',
    origem_metadata: null,
    boleto_url: null,
    criado_por: criadoPor,
    criado_em: '',
    atualizado_em: '',
  };
}

const MINHA = pendente('minha', 'Lançamento meu', EU);
const DO_COLEGA = pendente('do-colega', 'Lançamento do colega', COLEGA);

const TITULOS: TituloEmAbertoDoMock[] = [MINHA, DO_COLEGA].map((t) => ({
  id: t.id,
  tipo: 'saida',
  data: t.data,
  valor: t.valor,
  descricao: t.descricao,
  setor_id: t.setor_id,
  conta_id: t.conta_id,
  //  A view projeta o autor desde a 0069: o gate de edição do bloco lê daqui.
  criado_por: t.criado_por,
}));

async function mockarRede(
  page: import('playwright/test').Page,
  vinculo: { papel: 'dono' | 'lancador'; cargoId: string | null; permissoes?: string[] },
) {
  //  T23: a tela única de Contas monta seis blocos -- rede de contenção
  //  PRIMEIRO (menor prioridade), nada sem mock vai à produção.
  await bloquearRestNaoMockado(page);
  await interceptarRest(page, 'conciliacoes', []);
  //  O fuso do calendario padrao do espaco (`calendarios_expediente.fuso`, a
  //  coluna que `hoje_no_espaco` le). Entrou com a revisao final do branch da
  //  fase Contas (I2): o bloco 2 e a agenda de vencimentos classificam as
  //  linhas pelo HOJE DO ESPACO, como o bloco 1 e o extrato -- sem este mock a
  //  leitura falha e o bloco fica no estado de ERRO (fail-closed), sem linha
  //  nenhuma. `.maybeSingle()` pede OBJETO, nao array.
  await page.route('**/rest/v1/calendarios_expediente*', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ fuso: 'America/Sao_Paulo' }),
    }),
  );
  await interceptarTitulosEmAberto(page, TITULOS);
  await interceptarTitulosPorFaixa(page, TITULOS, '2026-08-15');
  await page.route('**/rest/v1/transacoes*', async (route) => {
    const url = new URL(route.request().url());
    const tipo = url.searchParams.get('tipo');
    const itens = [MINHA, DO_COLEGA].filter((t) => tipo === null || `eq.${t.tipo}` === tipo);
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(itens) });
  });
  for (const rota of ['categorias', 'contas']) {
    await page.route(`**/rest/v1/${rota}*`, (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
    );
  }
  await page.route('**/rest/v1/setores*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([SETOR]) }),
  );
  await page.route('**/rest/v1/cargos*', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        {
          id: 'cargo-vendedor',
          nome: 'Vendedor',
          escopo: 'setor',
          permissoes: vinculo.permissoes ?? ['lancar', 'editar_proprio'],
        },
      ]),
    }),
  );
  await page.route('**/rest/v1/espaco_membros*', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        { usuario_id: EU, papel: vinculo.papel, cargo_id: vinculo.cargoId, setor_id: SETOR.id, ativo: true },
      ]),
    }),
  );
}

test('funcionário SEM baixar_titulo não vê "Conferir" em linha nenhuma — nem na que ele mesmo fez (item B, alçada de baixa desde a T23)', async ({
  page,
}) => {
  await page.clock.setFixedTime(MOMENTO_DOS_MOCKS);
  await mockarRede(page, { papel: 'lancador', cargoId: 'cargo-vendedor' });

  await page.goto('/__preview/empresa-contas?aba=conferir');
  await expect(page.locator('[data-pendencias]')).toBeVisible();

  const painel = page.locator('#painel-conferir');
  const minha = painel.getByRole('listitem').filter({ hasText: MINHA.descricao });
  const doColega = painel.getByRole('listitem').filter({ hasText: DO_COLEGA.descricao });

  // Âncora positiva: as DUAS linhas estão na tela (o escopo `setor` deixa ver
  // o lançamento do colega) — só a ação difere.
  await expect(minha).toBeVisible();
  await expect(doColega).toBeVisible();
  await expect(minha.getByRole('button', { name: 'Conferir' })).toHaveCount(0);
  await expect(doColega.getByRole('button', { name: 'Conferir' })).toHaveCount(0);
});

test('funcionário COM baixar_titulo no setor vê "Conferir" nas duas linhas do setor, a dele e a do colega (item B)', async ({
  page,
}) => {
  await page.clock.setFixedTime(MOMENTO_DOS_MOCKS);
  await mockarRede(page, {
    papel: 'lancador',
    cargoId: 'cargo-vendedor',
    permissoes: ['lancar', 'editar_proprio', 'baixar_titulo'],
  });

  await page.goto('/__preview/empresa-contas?aba=conferir');
  await expect(page.locator('[data-pendencias]')).toBeVisible();

  const painel = page.locator('#painel-conferir');
  const minha = painel.getByRole('listitem').filter({ hasText: MINHA.descricao });
  const doColega = painel.getByRole('listitem').filter({ hasText: DO_COLEGA.descricao });
  await expect(minha.getByRole('button', { name: 'Conferir' })).toBeVisible();
  await expect(doColega.getByRole('button', { name: 'Conferir' })).toBeVisible();
});

test('funcionário com editar_proprio edita SÓ o lançamento que ele mesmo fez (item B) — em Lançamentos', async ({
  page,
}) => {
  await page.clock.setFixedTime(MOMENTO_DOS_MOCKS);
  await mockarRede(page, { papel: 'lancador', cargoId: 'cargo-vendedor' });
  //  Lançamentos lê também orçamentos/metas/aportes (`useGastosData`): vazios.
  for (const tabela of ['orcamentos', 'metas', 'aportes']) await interceptarRest(page, tabela, []);

  await page.goto('/__preview/empresa-lancamentos');
  await expect(page.locator('[data-lancamentos]')).toBeVisible();

  const minha = page.getByRole('listitem').filter({ hasText: MINHA.descricao });
  const doColega = page.getByRole('listitem').filter({ hasText: DO_COLEGA.descricao });
  // Âncora positiva: as duas linhas na tela.
  await expect(minha).toBeVisible();
  await expect(doColega).toBeVisible();
  // A edição inline segue a autoria: a linha do colega não tem célula editável.
  await expect(minha.getByRole('button', { name: `Descrição de ${MINHA.descricao}` })).toBeVisible();
  await expect(doColega.getByRole('button', { name: `Descrição de ${DO_COLEGA.descricao}` })).toHaveCount(0);
});

test('dono vê "Conferir" em todas as linhas, com ou sem cargo (item B)', async ({ page }) => {
  await page.clock.setFixedTime(MOMENTO_DOS_MOCKS);
  await mockarRede(page, { papel: 'dono', cargoId: null });

  await page.goto('/__preview/empresa-contas?aba=conferir');
  await expect(page.locator('[data-pendencias]')).toBeVisible();

  const painel = page.locator('#painel-conferir');
  const minha = painel.getByRole('listitem').filter({ hasText: MINHA.descricao });
  const doColega = painel.getByRole('listitem').filter({ hasText: DO_COLEGA.descricao });
  await expect(minha.getByRole('button', { name: 'Conferir' })).toBeVisible();
  await expect(doColega.getByRole('button', { name: 'Conferir' })).toBeVisible();
});

//  ITEM 72 (0069) -- a edição da própria linha DENTRO do bloco de títulos.
//  As duas linhas são visíveis para o funcionário (escopo `setor`); o que
//  separa uma da outra é SÓ o `criado_por` que a view agora traz.
test('bloco de títulos: quem só tem editar_proprio edita a linha que ele mesmo lançou e NÃO a do colega (item 72)', async ({
  page,
}) => {
  await page.clock.setFixedTime(MOMENTO_DOS_MOCKS);
  await mockarRede(page, { papel: 'lancador', cargoId: 'cargo-vendedor' });

  await page.goto('/__preview/empresa-contas?aba=conferir');
  await expect(page.locator('[data-pendencias]')).toBeVisible();

  const painel = page.locator('#painel-conferir');
  const minha = painel.getByRole('listitem').filter({ hasText: MINHA.descricao });
  const doColega = painel.getByRole('listitem').filter({ hasText: DO_COLEGA.descricao });
  // Âncora positiva: as duas linhas estão na tela.
  await expect(minha).toBeVisible();
  await expect(doColega).toBeVisible();
  // A da autoria dele oferece a célula; a do colega, não.
  await expect(minha.getByRole('button', { name: `Descrição de ${MINHA.descricao}` })).toBeVisible();
  await expect(doColega.getByRole('button', { name: `Descrição de ${DO_COLEGA.descricao}` })).toHaveCount(0);
});

test('bloco de títulos: o dono edita as duas linhas, a dele e a do colega (item 72)', async ({ page }) => {
  await page.clock.setFixedTime(MOMENTO_DOS_MOCKS);
  await mockarRede(page, { papel: 'dono', cargoId: null });

  await page.goto('/__preview/empresa-contas?aba=conferir');
  await expect(page.locator('[data-pendencias]')).toBeVisible();

  const painel = page.locator('#painel-conferir');
  const minha = painel.getByRole('listitem').filter({ hasText: MINHA.descricao });
  const doColega = painel.getByRole('listitem').filter({ hasText: DO_COLEGA.descricao });
  await expect(minha).toBeVisible();
  await expect(doColega).toBeVisible();
  await expect(minha.getByRole('button', { name: `Descrição de ${MINHA.descricao}` })).toBeVisible();
  await expect(doColega.getByRole('button', { name: `Descrição de ${DO_COLEGA.descricao}` })).toBeVisible();
});
