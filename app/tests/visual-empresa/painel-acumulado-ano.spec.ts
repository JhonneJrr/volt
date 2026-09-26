/**
 * Ajustes pós-teste em produção (02/09/2026), item D — o bloco "Acumulado em
 * {ano}" no hero do Painel (`12.5`): 1º de janeiro do ano ativo até o fim do
 * mês ativo, abaixo de "Saídas do mês". Pedido do dono: o hero só falava do
 * mês, e a pergunta que ele faz ao abrir é "como está o ano?".
 *
 * Rede filtro-aware (mesmo instrumento de `recorte-visivel.spec.ts`): um mock
 * que devolvesse a mesma lista a qualquer query não provaria que o bloco
 * pede o ANO (jan→ago), e não só o mês ativo.
 */
import { expect, test } from 'playwright/test';
import { bloquearRestNaoMockado, interceptarTitulosEmAberto } from '../visual/helpers/mock-rest';
import { mockarVinculoDoDono } from '../helpers/vinculoDoDono';

const MOMENTO_DO_MOCK = new Date('2026-08-15T12:00:00');

function transacao(p: { id: string; tipo: 'entrada' | 'saida'; valor: number; data: string }) {
  return {
    id: p.id,
    tipo: p.tipo,
    efetivada: true,
    valor: p.valor,
    descricao: `Lançamento ${p.id}`,
    data: p.data,
    categoria_id: null,
    conta_id: 'c1',
    espaco_id: 'usuario-mock',
    setor_id: null,
    origem: 'manual',
    origem_metadata: null,
    boleto_url: null,
    criado_por: null,
    criado_em: '2026-08-01T08:00:00Z',
    atualizado_em: '',
  };
}

// Três meses do ano: janeiro (fora da janela de 6 meses do RioFluxo, que
// começa em março) + abril + agosto (o mês ativo). Só o acumulado do ano
// enxerga janeiro.
const TRANSACOES = [
  transacao({ id: 't-jan-entrada', tipo: 'entrada', valor: 10000, data: '2026-01-10' }),
  transacao({ id: 't-jan-saida', tipo: 'saida', valor: 4000, data: '2026-01-20' }),
  transacao({ id: 't-abr-saida', tipo: 'saida', valor: 3000, data: '2026-04-05' }),
  transacao({ id: 't-ago-entrada', tipo: 'entrada', valor: 2000, data: '2026-08-05' }),
  transacao({ id: 't-ago-saida', tipo: 'saida', valor: 500, data: '2026-08-06' }),
  // Dezembro do ano anterior NÃO entra: prova que a janela começa em 1º de janeiro.
  transacao({ id: 't-dez-2025', tipo: 'entrada', valor: 99999, data: '2025-12-30' }),
];

async function mockarRede(page: import('playwright/test').Page) {
  //  T16 rodada 1 (I-2): nada vai à rede real -- o que ficar sem mock aborta.
  await bloquearRestNaoMockado(page);
  //  T16: a Agenda e a projeção leem a view -- os pendentes do dataset, sem baixa.
  await interceptarTitulosEmAberto(
    page,
    TRANSACOES.filter((t) => !t.efetivada).map((t) => ({
      id: t.id, tipo: t.tipo as 'entrada' | 'saida', data: t.data, valor: t.valor,
    })),
  );
  await page.route('**/rest/v1/transacoes*', async (route) => {
    const url = new URL(route.request().url());
    const tipo = url.searchParams.get('tipo');
    const efetivada = url.searchParams.get('efetivada');
    let filtrados = TRANSACOES;
    if (tipo) filtrados = filtrados.filter((t) => `eq.${t.tipo}` === tipo);
    if (efetivada) filtrados = filtrados.filter((t) => `eq.${t.efetivada}` === efetivada);
    for (const d of url.searchParams.getAll('data')) {
      if (d.startsWith('gte.')) filtrados = filtrados.filter((t) => t.data >= d.slice(4));
      if (d.startsWith('lte.')) filtrados = filtrados.filter((t) => t.data <= d.slice(4));
    }
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(filtrados) });
  });
  for (const rota of ['categorias', 'setores', 'metas', 'aportes', 'orcamentos']) {
    await page.route(`**/rest/v1/${rota}*`, (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
    );
  }
  //  Fase Hierarquia (Task 10, D2): "Acumulado em {ano}" mora atrás de
  // `ver_dre_analises` (`AcumuladoDoAno`, componente próprio) -- sem um
  // vinculo que resolva, `useMeuVinculo` fica fail-closed (`espaco_membros`
  // vazio != vinculo do dono) e o bloco nunca monta. Dono ve tudo.
  await mockarVinculoDoDono(page);
}

test('o hero mostra o acumulado do ano (jan→mês ativo), somando meses fora da janela do gráfico e não o ano anterior', async ({
  page,
}) => {
  await page.clock.setFixedTime(MOMENTO_DO_MOCK);
  await mockarRede(page);

  await page.goto('/__preview/empresa');
  await expect(page.locator('[data-painel]')).toBeVisible();

  // Âncora positiva: o mês ativo (agosto) apurou 2000 − 500 = 1500.
  await expect(page.getByTestId('painel-saldo-mes')).toHaveText('R$ 1.500,00');

  const bloco = page.getByTestId('painel-acumulado-ano');
  await expect(bloco).toBeVisible();
  await expect(bloco).toContainText('Acumulado em 2026');
  await expect(bloco).toContainText('jan–ago');
  // 12000 entradas − 7500 saídas = 4500 (janeiro + abril + agosto; dezembro/2025 fora).
  await expect(bloco.getByTestId('painel-acumulado-ano-saldo')).toHaveText('R$ 4.500,00');
  await expect(bloco).toContainText('entradas R$ 12.000,00');
  await expect(bloco).toContainText('saídas R$ 7.500,00');
  await expect(bloco).not.toContainText('99.999');
});

test('acumulado do ano com a consulta em erro mostra "—", nunca R$ 0,00 fabricado', async ({ page }) => {
  await page.clock.setFixedTime(MOMENTO_DO_MOCK);
  await mockarRede(page);
  // Só a consulta do ANO falha (é a única com `data=gte.2026-01-01`); o mês
  // ativo continua resolvendo, o que prova que o gate é do bloco, não da tela.
  await page.route('**/rest/v1/transacoes*', async (route) => {
    const url = new URL(route.request().url());
    if (url.searchParams.getAll('data').includes('gte.2026-01-01')) {
      await route.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"erro simulado"}' });
      return;
    }
    await route.fallback();
  });

  await page.goto('/__preview/empresa');
  await expect(page.locator('[data-painel]')).toBeVisible();
  await expect(page.getByTestId('painel-saldo-mes')).toHaveText('R$ 1.500,00');

  const bloco = page.getByTestId('painel-acumulado-ano');
  await expect(bloco).toBeVisible();
  await expect(bloco.getByTestId('painel-acumulado-ano-saldo')).toHaveText('—');
  await expect(bloco).not.toContainText('R$ 0,00');
});
