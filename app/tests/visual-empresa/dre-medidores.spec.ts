/**
 * Fase B, Task 2 — a faixa de topo da DRE (microprocesso `2.3`): quatro
 * medidores sempre da EMPRESA INTEIRA, mais a série de seis meses.
 */
import { expect, test } from 'playwright/test';
import { interceptarPerfilAcesso, interceptarRest } from '../visual/helpers/mock-rest';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';
import { mockarVinculoDoDono } from '../helpers/vinculoDoDono';

const EMPRESA_ID = 'empresa-dre-medidores';
const USUARIO_MOCK = 'usuario-dre-medidores';

// Datado, não o relógio real -- ver o comentário de topo em
// `dre-por-setor.spec.ts` (mesmo mal, mesmo remédio).
const MOMENTO_DOS_MOCKS = new Date('2026-08-15T12:00:00');

test.beforeEach(async ({ page }) => {
  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await page.clock.setFixedTime(MOMENTO_DOS_MOCKS);
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [{ id: EMPRESA_ID, nome: 'Empresa DRE', pessoal: false }]);
  await interceptarRest(page, 'transacoes', [
    { id: 't1', tipo: 'entrada', valor: 178020, categoria_id: null, setor_id: null, conta_id: 'c1', data: '2026-08-10', efetivada: true, criado_em: new Date().toISOString() },
    { id: 't2', tipo: 'saida', valor: 135840, categoria_id: null, setor_id: null, conta_id: 'c1', data: '2026-08-11', efetivada: true, criado_em: new Date().toISOString() },
  ]);
  //  Fase Hierarquia (Task 9): `/empresa/dre` passou a exigir `ver_dre_analises`
  //  pela rota (`RotaPorModulo`). Sem este mock, `espaco_membros`/`cargos` caem
  //  no catch-all acima (`[]`), o vinculo resolve fail-closed e a tela inteira
  //  redireciona pro Painel -- nada a ver com o que estes testes afirmam. Dono
  //  ve tudo (`podeVerModulo` curto-circuita em `dono`).
  await mockarVinculoDoDono(page, USUARIO_MOCK);
  await injetarSessaoFake(page, USUARIO_MOCK);
  await page.setViewportSize({ width: 1280, height: 800 });
});

test('os quatro medidores mostram resultado, margem, receita e despesas', async ({ page }) => {
  await page.goto('/empresa/dre');
  await expect(page.getByTestId('dre-medidor-resultado')).toHaveText(/42\.180/);
  await expect(page.getByTestId('dre-medidor-margem')).toHaveText(/23,7%/);
  await expect(page.getByTestId('dre-medidor-receita')).toHaveText(/178\.020/);
  await expect(page.getByTestId('dre-medidor-despesas')).toHaveText(/135\.840/);
});

test('o topo diz por escrito que e a empresa inteira, nao o setor filtrado', async ({ page }) => {
  await page.goto('/empresa/dre');
  await expect(page.getByTestId('dre-faixa-medidores')).toContainText(/empresa inteira/i);
  // Ajustes pós-teste (02/09): "do mês", não "do período" — o dono leu
  // "período" como a janela 3/6/12 da série, que governa só o gráfico.
  await expect(page.getByTestId('dre-faixa-medidores')).toContainText(/Resultado do mês/i);
});

// Ajustes pós-teste (02/09), item C: quando o resultado troca de sinal entre
// os dois meses (caso real da base: -R$ 1.150 em julho → +R$ 324.202 em
// agosto), o selo do medidor Resultado vira TEXTO. Um "+28.195%" ali não é
// informação, é susto. Receita/despesa continuam em %.
test('resultado que inverte o sinal mostra "saiu do vermelho" no lugar do percentual (ajustes pós-teste)', async ({
  page,
}) => {
  await page.route('**/rest/v1/transacoes*', async (route) => {
    const url = new URL(route.request().url());
    const datas = url.searchParams.getAll('data');
    // Mês anterior (julho): prejuízo de 1.150. Mês ativo (agosto): lucro de 324.202.
    const ehJulho = datas.includes('gte.2026-07-01') && datas.includes('lte.2026-07-31');
    const itens = ehJulho
      ? [
          { id: 'j1', tipo: 'entrada', valor: 100, categoria_id: null, setor_id: null, conta_id: 'c1', data: '2026-07-10', efetivada: true, criado_em: '' },
          { id: 'j2', tipo: 'saida', valor: 1250, categoria_id: null, setor_id: null, conta_id: 'c1', data: '2026-07-11', efetivada: true, criado_em: '' },
        ]
      : [
          { id: 'a1', tipo: 'entrada', valor: 330000, categoria_id: null, setor_id: null, conta_id: 'c1', data: '2026-08-10', efetivada: true, criado_em: '' },
          { id: 'a2', tipo: 'saida', valor: 5798, categoria_id: null, setor_id: null, conta_id: 'c1', data: '2026-08-11', efetivada: true, criado_em: '' },
        ];
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(itens) });
  });
  await page.goto('/empresa/dre');

  const medidor = page.getByTestId('dre-medidor-resultado');
  await expect(medidor).toHaveText(/324\.202/); // âncora positiva: o mês ativo apurou
  const cartao = page.getByTestId('dre-faixa-medidores').locator('.cartao-terminal').first();
  await expect(cartao).toContainText(/VS\. JULHO/);
  await expect(cartao).toContainText(/-R\$\s*1\.150,00/);
  const selo = cartao.getByTestId('dre-selo-variacao');
  await expect(selo).toHaveText(/saiu do vermelho/i);
  await expect(selo).not.toContainText('%');

  // Receita continua em percentual: 100 → 330.000 é crescimento, com "%".
  const receita = page.getByTestId('dre-faixa-medidores').locator('.cartao-terminal').nth(2);
  await expect(receita).toContainText(/330\.000/);
  await expect(receita.getByTestId('dre-selo-variacao')).toContainText('%');

  // A linha Resultado do Demonstrativo usa o MESMO texto.
  await expect(page.getByTestId('dre-linha-resultado').getByTestId('dre-selo-variacao')).toHaveText(/saiu do vermelho/i);
});

test('a serie de seis meses desenha seis rotulos de mes e a linha do zero', async ({ page }) => {
  await page.goto('/empresa/dre');
  const serie = page.getByTestId('dre-serie-resultado');
  await expect(serie).toBeVisible();
  // Ancora positiva antes de qualquer contagem: a peca existe e nomeia o que mostra.
  await expect(serie).toHaveAttribute('aria-label', /últimos 6 meses/i);
  await expect(serie.getByTestId('dre-serie-mes')).toHaveCount(6);
  await expect(serie.getByTestId('dre-serie-zero')).toBeVisible();
});

test('a serie tem tabela sr-only com os valores mes a mes', async ({ page }) => {
  await page.goto('/empresa/dre');
  const tabela = page.getByRole('table', { name: /resultado mensal/i });
  await expect(tabela.locator('tbody tr')).toHaveCount(6);
});

// Achado residual da revisão final da Fase B: `itensAnteriores` já ganhou
// `isPending`/`isError` (`comparacaoIndisponivel`), mas `itensDaSerie` só
// tinha `refetch` -- uma falha ISOLADA nela (as outras duas OK) caía em
// `serieMensal([], ...)` e desenhava os seis meses em R$ 0,00 como se fosse
// apuração real. Mesmo padrão de roteamento de `empresa-vistas.spec.ts`
// ("enquanto a janela de 6 meses carrega"): a query da série é a única com
// `data=gte.2025-09-01` (mês ativo, agosto/2026, menos 11 -- Fase C Task 1
// passou a buscar SEMPRE 12 meses e fatiar no cliente; ver `inicioDaSerie`
// em `DrePage.tsx`), as outras duas (mês ativo, mês anterior) respondem com
// o corpo do `interceptarRest` do `beforeEach`.
test('serie de seis meses: falha isolada mostra indisponibilidade, nunca R$ 0 fingido', async ({ page }) => {
  await page.route('**/rest/v1/transacoes*', async (route) => {
    const url = new URL(route.request().url());
    const ehSerie = url.searchParams.getAll('data').includes('gte.2025-09-01');
    if (ehSerie) {
      await route.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"erro simulado no teste"}' });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        { id: 't1', tipo: 'entrada', valor: 178020, categoria_id: null, setor_id: null, conta_id: 'c1', data: '2026-08-10', efetivada: true, criado_em: new Date().toISOString() },
        { id: 't2', tipo: 'saida', valor: 135840, categoria_id: null, setor_id: null, conta_id: 'c1', data: '2026-08-11', efetivada: true, criado_em: new Date().toISOString() },
      ]),
    });
  });
  await page.goto('/empresa/dre');

  // As outras duas consultas resolveram com dado real: prova que só a série
  // está indisponível, não a tela inteira em erro.
  await expect(page.getByTestId('dre-medidor-receita')).toHaveText(/178\.020/);

  const serie = page.getByTestId('dre-serie-resultado');
  await expect(serie).toBeVisible();
  await expect(serie).toHaveAttribute('aria-label', /indisponível/i);
  // Texto NEUTRO, não "não consegui carregar": `indisponivel` é
  // `isPending || isError` sem distinguir os dois -- ver o comentário em
  // `SerieDeResultado.tsx`. Este teste força `isError` (500), mas o texto
  // visível não pode afirmar falha, porque no caso comum (só `isPending`,
  // a janela é 6x maior que as outras duas consultas) nada falhou de fato.
  await expect(serie).toContainText(/indisponível no momento/i);

  // Ancora negativa COM ancora positiva acima: nenhum "R$ 0" fabricado, nem
  // rotulo de mes que sozinho sugeriria um grafico real.
  await expect(serie).not.toContainText(/R\$\s*0/);
  await expect(serie.getByTestId('dre-serie-mes')).toHaveCount(0);
});
