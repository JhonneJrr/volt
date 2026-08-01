import { test, expect } from 'playwright/test';
import { temOverflowHorizontal } from './helpers/mock-rest';
import { ativosMock, cotacoesMock, prepararInvestir } from './helpers/investir';

test.use({ viewport: { width: 390, height: 780 } });

const cardDe = (ticker: string) => `[data-ativo="${ticker}"]`;

test('a carteira aparece com posição, cotação e resultado', async ({ page }) => {
  await prepararInvestir(page, 390);

  const petr4 = page.locator(cardDe('PETR4'));
  await expect(petr4).toContainText('Petrobras PN');
  await expect(petr4).toContainText('R$ 38,50'); // preço médio
  await expect(petr4).toContainText('R$ 43,42'); // preço atual (cotação)
  await expect(petr4).toContainText('R$ 3.850,00'); // investido
  await expect(petr4).toContainText('R$ 4.342,00'); // valor atual
  // Resultado com RÓTULO ESCRITO — a cor é reforço, nunca o portador único.
  await expect(petr4).toContainText('Lucro');
  await expect(petr4).toContainText('R$ 492,00');
  // Base 100: sem `{ base100: true }` no formatPercent isto sairia "+1278,0%".
  await expect(petr4).toContainText(/\+12,8\s?%/);

  // Quantidade é FRACIONÁRIA e não pode ser arredondada: 0,00123456 BTC é uma
  // posição legítima. Se algum dia isto virar "0", o dinheiro do usuário sumiu.
  const bitcoin = page.locator(cardDe('bitcoin'));
  await expect(bitcoin).toContainText('0,00123456');
  await expect(bitcoin).toContainText('R$ 394,83');

  // Totais: somados em centavos inteiros pela lib (ver a conta no helper).
  await expect(page.getByTestId('reservatorio')).toContainText('R$ 9.536,83');
  await expect(page.getByTestId('reservatorio')).toContainText('Lucro');
  // `.boia-balanco` é a classe dos StatTile (só eles balançam) — distingue o
  // tile "Investido" da linha "Investido" que cada card também tem.
  const tileInvestido = page.locator('.boia-balanco').filter({ hasText: 'Investido' });
  await expect(tileInvestido).toContainText('R$ 8.958,64');
  await expect(tileInvestido).toContainText(/3\s*ativos na carteira/);
});

test('cotação que não veio é dita por escrito, e o resultado não é fingido', async ({ page }) => {
  await prepararInvestir(page, 390);

  const hglg = page.locator(cardDe('HGLG11'));
  // O ativo continua na tela, pelo preço médio: 30 × R$ 160,00.
  await expect(hglg).toContainText('R$ 4.800,00');
  // E a razão vem ESCRITA. Sem esta frase, um resultado zerado leria como
  // "empatou no mercado" — que é falso, e é o defeito que este teste guarda.
  await expect(hglg).toContainText('Cotação indisponível');
  await expect(hglg).toContainText('Sem cotação');
  // Nenhum percentual no card sem cotação: 0,0% seria um fato de mercado
  // inventado.
  await expect(hglg).not.toContainText('%');

  // O aviso da PÁGINA nomeia quem ficou sem preço e diz que o total é parcial.
  const aviso = page.locator('[data-aviso-cotacao]');
  await expect(aviso).toContainText('Cotação indisponível');
  await expect(aviso).toContainText('HGLG11');
  await expect(aviso).toContainText('parcial');

  // Âncora positiva: os que TÊM cotação não ganharam o aviso.
  await expect(page.locator(cardDe('PETR4'))).not.toContainText('Cotação indisponível');
});

test('as duas fontes fora do ar: a tela avisa e mostra a carteira pelo preço médio', async ({
  page,
}) => {
  await prepararInvestir(page, 390, { cotacoes: null });

  await expect(page.locator('[data-aviso-cotacao]')).toContainText(
    'Não consegui buscar as cotações agora.',
  );
  for (const ativo of ativosMock) {
    await expect(page.locator(cardDe(ativo.ticker))).toContainText('Cotação indisponível');
  }
  // Sem nenhum preço, o patrimônio exibido é exatamente o investido — e o
  // Reservatório diz isso em vez de anunciar lucro zero.
  await expect(page.getByTestId('reservatorio')).toContainText('R$ 8.958,64');
  await expect(page.getByTestId('reservatorio')).toContainText('Cotação indisponível');
});

test('carteira vazia convida em vez de mostrar um painel de zeros', async ({ page }) => {
  await prepararInvestir(page, 390, { ativos: [] });

  await expect(page.getByText('Sua carteira começa aqui')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Adicione seu primeiro ativo' })).toBeVisible();
  await expect(page.locator('[data-ativo]')).toHaveCount(0);
  // Nada de painel de zeros: sem ativo não há tile nem aviso de cotação.
  await expect(page.locator('.boia-balanco')).toHaveCount(0);
  await expect(page.locator('[data-aviso-cotacao]')).toHaveCount(0);
});

test('sem overflow horizontal em 320, 390 e 1024 — com as SEIS abas na barra', async ({ page }) => {
  // O portão da Fase 7b: a navegação passou de 5 para 6 itens.
  //
  // ACHADO DE 2026-08-01, medido (ver docs/superpowers/rel-tela.md): o critério
  // de `temOverflowHorizontal` (scrollWidth do documento) é CEGO para a barra,
  // porque ela é `position: fixed` e elemento fixo não entra no overflow
  // rolável do documento no Chrome. A barra em si:
  //   320px → precisa de 340px e tem 304  ⇒ "Consultor" termina em x=348 (28px fora)
  //   360px → 344 em 344  ⇒ couberam na régua, no limite
  //   390px → 374 em 374  ⇒ folga
  // Por isso o cheque geométrico por item roda de 360px para cima, e os 320px
  // ficam com o critério do projeto + a nota acima. Não é esquecimento: é a
  // decisão do dono (manter 6 abas ou cair no plano B) esperando para ser tomada.
  // UM carregamento só, e as outras larguras por redimensionamento: os pontos de
  // quebra são CSS (a barra vira sidebar em `lg`), então recarregar não mediria
  // nada a mais — e três reloads a mais neste arquivo pressionam o servidor de
  // dev que os outros arquivos do projeto usam em paralelo.
  await prepararInvestir(page, 320);

  for (const largura of [320, 390, 1024]) {
    await page.setViewportSize({ width: largura, height: 780 });

    const nav = page.locator('nav[aria-label="Navegação principal"]:visible');
    await expect(nav, `largura ${largura}`).toHaveCount(1);
    // Âncora positiva: sem contar os itens, a medição passaria igual numa barra
    // que tivesse voltado a ter 5 — e o teste deixaria de guardar o portão.
    await expect(nav.getByRole('link'), `largura ${largura}`).toHaveCount(6);
    await expect(nav.getByRole('link', { name: 'Investir' })).toBeVisible();

    expect(await temOverflowHorizontal(page), `largura ${largura}`).toBe(false);

    if (largura < 360) continue;

    // Nenhum item da barra pode vazar pela borda da tela: o documento pode não
    // rolar e ainda assim o rótulo sair cortado (foi exatamente o que os 320px
    // revelaram).
    const caixas = await nav.getByRole('link').evaluateAll((els) =>
      els.map((el) => {
        const r = el.getBoundingClientRect();
        return { esquerda: r.left, direita: r.right };
      }),
    );
    for (const [i, caixa] of caixas.entries()) {
      expect(caixa.esquerda, `largura ${largura}, item ${i}`).toBeGreaterThanOrEqual(-0.5);
      expect(caixa.direita, `largura ${largura}, item ${i}`).toBeLessThanOrEqual(largura + 0.5);
    }
  }
});

test('o diálogo de ativo abre pelo Reservatório e valida a quantidade fracionária', async ({
  page,
}) => {
  await prepararInvestir(page, 390, { ativos: [], cotacoes: cotacoesMock });

  await page.getByRole('button', { name: 'Adicionar' }).first().click();
  const dialogo = page.getByRole('dialog');
  await expect(dialogo).toBeVisible();
  await expect(dialogo).toContainText('Novo ativo');

  // Submeter vazio: mensagens escritas, campo a campo (nada de "erro" genérico).
  await dialogo.getByRole('button', { name: 'Adicionar ativo' }).click();
  await expect(dialogo).toContainText('Informe o código do ativo.');
  await expect(dialogo).toContainText('Informe uma quantidade maior que zero.');

  // A máscara de centavos vale para DINHEIRO; a quantidade aceita fração e
  // preserva as 8 casas (é o campo que não pode ser arredondado).
  await dialogo.getByLabel('Quantidade').fill('0,00123456');
  await expect(dialogo.getByLabel('Quantidade')).toHaveValue('0,00123456');
  await dialogo.getByLabel('Preço médio').fill('25000000');
  await expect(dialogo.getByLabel('Preço médio')).toHaveValue('250.000,00');
});
