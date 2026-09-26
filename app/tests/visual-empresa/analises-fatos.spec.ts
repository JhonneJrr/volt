/**
 * Fase C, Task 3 — o painel de fatos da Análises (microprocessos `1.5`, `2.4`,
 * `2.6`, `12.1–12.3`, `2.5`): a tela deixa de mostrar números e passa a
 * organizá-los para serem explicados. Determinístico, custo zero, sempre
 * visível — a tela serve mesmo com a IA fora do ar (spec D3).
 *
 * Molde de mock herdado de `analises-empresa.spec.ts` (apagado nesta task):
 * relógio congelado com `page.clock.setFixedTime`, rede de contenção
 * (`**\/rest/v1/**` → `[]`), `interceptarPerfilAcesso`/`interceptarRest`/
 * `injetarSessaoFake`. Cada teste sobrepõe só as rotas de que precisa —
 * rotas registradas DEPOIS vencem as do `beforeEach` (Playwright resolve na
 * ordem inversa de registro).
 */
import { expect, test } from 'playwright/test';
import { formatBRL } from '../../src/lib/format';
import { interceptarPerfilAcesso, interceptarRest, interceptarTitulosEmAberto } from '../visual/helpers/mock-rest';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';
import { mockarVinculoDoDono } from '../helpers/vinculoDoDono';

// Congela o relógio em agosto/2026 -- o mês ativo (memória de 6 meses, "mês
// anterior" = julho) não pode depender do relógio real.
const MOMENTO_DO_MOCK = new Date('2026-08-25T12:00:00');
const USUARIO_MOCK = 'usuario-analises-fatos';
const EMPRESA_ID = 'empresa-analises-fatos';

async function prepararRede(page: import('playwright/test').Page): Promise<void> {
  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [{ id: EMPRESA_ID, nome: 'Empresa Análises', pessoal: false }]);
  //  Fase Hierarquia (22/09): `/empresa/analises` passou a exigir `ver_dre_analises`
  //  pela rota (`RotaPorModulo`) e o item "Análises" da nav pede o mesmo verbo
  //  (`itensParaNav`). Sem este mock, `espaco_membros`/`cargos` caem no
  //  catch-all acima (`[]`), o vinculo resolve fail-closed e a tela (e o link
  //  da nav) somem -- nada a ver com o que estes testes afirmam. Dono ve tudo
  //  (`podeVerModulo` curto-circuita em `dono`).
  await mockarVinculoDoDono(page, USUARIO_MOCK);
  await injetarSessaoFake(page, USUARIO_MOCK);
}

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(MOMENTO_DO_MOCK);
  await prepararRede(page);
  await page.setViewportSize({ width: 1280, height: 900 });
});

test('a tela ancora no MES ATIVO, nao no relogio real', async ({ page }) => {
  // O defeito D1.1: navegar para julho em Lancamentos e abrir a Analises
  // devolvia agosto, sem aviso.
  await page.goto('/empresa/lancamentos');
  await page.getByRole('button', { name: /mês anterior/i }).click();
  await page.getByRole('link', { name: 'Análises' }).click();
  await expect(page).toHaveURL(/\/empresa\/analises$/);
  await expect(page.getByTestId('analises-veredito')).toContainText(/julho de 2026/i);
});

test('os cinco blocos de fato aparecem, cada um com o codigo de microprocesso', async ({ page }) => {
  await page.goto('/empresa/analises');
  const painel = page.getByTestId('analises-painel-fatos');
  await expect(painel).toBeVisible();
  await expect(painel.getByTestId('analises-bloco')).toHaveCount(5);
  await expect(painel).toContainText('1.5');
  await expect(painel).toContainText('2.4');
  await expect(painel).toContainText('2.6');
  await expect(painel).toContainText('2.5');
});

test('o veredito mostra resultado, margem e a variacao contra o mes anterior', async ({ page }) => {
  await interceptarRest(page, 'transacoes', [
    { id: 't1', tipo: 'entrada', valor: 178020, categoria_id: null, setor_id: null, conta_id: 'c1', data: '2026-08-10', efetivada: true, criado_em: new Date().toISOString() },
    { id: 't2', tipo: 'saida', valor: 135840, categoria_id: null, setor_id: null, conta_id: 'c1', data: '2026-08-11', efetivada: true, criado_em: new Date().toISOString() },
  ]);
  await page.goto('/empresa/analises');
  const veredito = page.getByTestId('analises-veredito');
  await expect(veredito).toContainText(/42\.180/);
  await expect(veredito).toContainText(/23,7%/);
  await expect(veredito).toContainText(/julho/i);
});

test('receita e despesa aparecem no painel — todo numero do prompt tem onde ser conferido', async ({ page }) => {
  // Achado 2 (IMPORTANTE) da revisao final: `numerosVisiveis` manda receita e
  // despesa (do veredito e de cada setor) para o prompt da IA, mas o painel
  // nunca os PINTAVA -- a IA podia citar um numero que ninguem via onde
  // conferir, quebrando a garantia D5 na direcao que mais importa.
  await interceptarRest(page, 'transacoes', [
    { id: 't1', tipo: 'entrada', valor: 178020, categoria_id: null, setor_id: 'setor-comercial', conta_id: 'c1', data: '2026-08-10', efetivada: true, criado_em: new Date().toISOString() },
    { id: 't2', tipo: 'saida', valor: 135840, categoria_id: null, setor_id: 'setor-comercial', conta_id: 'c1', data: '2026-08-11', efetivada: true, criado_em: new Date().toISOString() },
  ]);
  await interceptarRest(page, 'setores', [{ id: 'setor-comercial', nome: 'Comercial' }]);

  await page.goto('/empresa/analises');
  const veredito = page.getByTestId('analises-veredito');
  await expect(veredito.getByTestId('analises-veredito-receita')).toContainText('178.020');
  await expect(veredito.getByTestId('analises-veredito-despesa')).toContainText('135.840');

  const porSetor = page.getByTestId('analises-por-setor');
  await expect(porSetor).toContainText('178.020');
  await expect(porSetor).toContainText('135.840');
});

test('o orcado x realizado usa a conta do Orcamento, casando setor E categoria', async ({ page }) => {
  // Mock: orcamento de 1.000 no centro Comercial/categoria X, uma saida de
  // 800 nesse centro e uma de 999 em OUTRO centro na mesma categoria.
  await interceptarRest(page, 'orcamentos', [
    { id: 'orc1', setor_id: 'setor-comercial', categoria_id: 'cat-x', limite: 1000, mes_referencia: '2026-08' },
  ]);
  await interceptarRest(page, 'transacoes', [
    { id: 't1', tipo: 'saida', valor: 800, categoria_id: 'cat-x', setor_id: 'setor-comercial', conta_id: 'c1', data: '2026-08-05', efetivada: true, criado_em: new Date().toISOString() },
    { id: 't2', tipo: 'saida', valor: 999, categoria_id: 'cat-x', setor_id: 'setor-outro', conta_id: 'c1', data: '2026-08-06', efetivada: true, criado_em: new Date().toISOString() },
  ]);
  await page.goto('/empresa/analises');
  const bloco = page.getByTestId('analises-orcado');
  await expect(bloco).toContainText(/800/);
  await expect(bloco).not.toContainText(/1\.799/); // a soma bruta que a tela velha fazia
});

test('orcado x realizado soma so o MES ATIVO -- nao todos os orcamentos cadastrados', async ({ page }) => {
  // Achado 1 (CRITICO) da revisao final: `useOrcamentos()` sem `mesReferencia`
  // devolve TODAS as linhas do espaco, de qualquer mes. `interceptarRest` (o
  // mock padrao) ignora a query string e sempre devolve o array inteiro, entao
  // este teste registra a PROPRIA rota, filtrando por `mes_referencia` como o
  // PostgREST faria de verdade -- e a razao de existir: sem o filtro no CODIGO
  // (`useOrcamentos({ mesReferencia })`), a soma capturaria julho E agosto.
  await page.route('**/rest/v1/orcamentos*', (rota) => {
    const url = new URL(rota.request().url());
    const filtroMes = url.searchParams.get('mes_referencia'); // ex.: "eq.2026-08"
    const todos = [
      { id: 'orc-jul', setor_id: 'setor-comercial', categoria_id: 'cat-x', limite: 1000, mes_referencia: '2026-07' },
      { id: 'orc-ago', setor_id: 'setor-comercial', categoria_id: 'cat-x', limite: 500, mes_referencia: '2026-08' },
    ];
    const dados = filtroMes ? todos.filter((o) => filtroMes === `eq.${o.mes_referencia}`) : todos;
    return rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(dados) });
  });
  await interceptarRest(page, 'transacoes', [
    { id: 't1', tipo: 'saida', valor: 300, categoria_id: 'cat-x', setor_id: 'setor-comercial', conta_id: 'c1', data: '2026-08-05', efetivada: true, criado_em: new Date().toISOString() },
  ]);

  await page.goto('/empresa/analises');
  const bloco = page.getByTestId('analises-orcado');
  // Ancora positiva: o orcado de AGOSTO (500) aparece.
  await expect(bloco).toContainText(/500/);
  // Ancora negativa: a soma bruta de julho+agosto (1.500) e o defeito antigo.
  await expect(bloco).not.toContainText(/1\.500/);
});

test('a serie mensal e a de lib/agregacao — seis pontos, o ultimo e o mes ativo', async ({ page }) => {
  await page.goto('/empresa/analises');
  const memoria = page.getByTestId('analises-memoria');
  await expect(memoria.getByTestId('analises-memoria-ponto')).toHaveCount(6);
  await expect(memoria.getByTestId('analises-memoria-ponto').last()).toContainText(/ago/i);
});

test('falha de rede diz que falhou — nunca pinta zero como se fosse apuracao', async ({ page }) => {
  await page.route('**/rest/v1/transacoes*', (rota) => rota.fulfill({ status: 500, body: '{}' }));
  await page.goto('/empresa/analises');
  const alerta = page.getByRole('alert');
  await expect(alerta).toBeVisible();
  // Ancora positiva acima; so entao o negativo.
  await expect(page.getByTestId('analises-veredito')).toHaveCount(0);
});

// T16 (0067): os sinais de caixa das Analises leem o SALDO da view
// `titulos_em_aberto`. Titulo a receber de R$ 1.000 que ja recebeu R$ 300,
// vencido em julho (antes do mes ativo): a receber R$ 700, faixa R$ 700.
test('T16: aging e a receber mostram o SALDO -- R$ 1.000 com R$ 300 recebidos aparece como R$ 700', async ({ page }) => {
  await interceptarTitulosEmAberto(page, [
    { id: 't-parcial', tipo: 'entrada', data: '2026-07-20', valor: 1000, saldo: 700, descricao: 'Cliente parcial' },
  ]);
  await page.goto('/empresa/analises');
  const caixa = page.getByTestId('analises-caixa');
  //  ANCORA POSITIVA: o titulo chegou e caiu numa faixa.
  await expect(caixa).toContainText('1 título');
  await expect(caixa).toContainText(`A receber: ${formatBRL(700)}`);
  //  Relogio em 25/08: o titulo de 20/07 venceu ha 36 dias.
  await expect(caixa.getByRole('listitem')).toHaveText([/Vencido há até 60 dias/]);
  await expect(caixa.getByRole('listitem').first()).toContainText(formatBRL(700));
  //  ...e o valor de face nao aparece em lugar nenhum do bloco.
  await expect(caixa).not.toContainText(formatBRL(1000));
});

test('T16: falha em titulos_em_aberto diz que falhou -- nunca pinta a receber zerado', async ({ page }) => {
  await page.route('**/rest/v1/titulos_em_aberto*', (rota) => rota.fulfill({ status: 500, body: '{}' }));
  await page.goto('/empresa/analises');
  const alerta = page.getByRole('alert');
  await expect(alerta).toBeVisible();
  await expect(alerta).toContainText('Não consegui carregar os fatos do período');
  // Ancora positiva acima; so entao o negativo.
  await expect(page.getByTestId('analises-caixa')).toHaveCount(0);
});

test('quem tem escopo recortado ve a explicacao do recorte, nao um vazio mudo', async ({ page }) => {
  // Reaproveite o mock de vinculo `escopo: 'proprios'` do spec antigo -- eu =
  // analista do Comercial. Transacoes seguem no catch-all `[]` do
  // `beforeEach`: o RECORTE genuinamente vazio (nao falha de rede) e o que
  // este teste cobre.
  //  Fase Hierarquia (22/09): `ver_dre_analises` acrescentado ao cargo -- sem
  //  ele a guarda de rota redireciona pro Painel antes do recorte por escopo
  //  entrar em jogo. Nem `escopo: 'proprios'` nem o papel (`lancador`) mudam:
  //  e exatamente o que este teste prova.
  await page.route('**/rest/v1/setores*', (rota) =>
    rota.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([{ id: 'setor-comercial', nome: 'Comercial' }]),
    }),
  );
  await page.route('**/rest/v1/cargos*', (rota) =>
    rota.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        { id: 'cargo-analista', nome: 'Analista', escopo: 'proprios', permissoes: ['lancar', 'ver_dre_analises'] },
      ]),
    }),
  );
  await page.route('**/rest/v1/espaco_membros*', (rota) =>
    rota.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        {
          usuario_id: USUARIO_MOCK,
          papel: 'lancador',
          cargo_id: 'cargo-analista',
          setor_id: 'setor-comercial',
          ativo: true,
        },
      ]),
    }),
  );

  await page.goto('/empresa/analises');
  await expect(page.getByText(/no seu setor|dos seus lançamentos/i)).toBeVisible();
});
