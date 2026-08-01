import { test, expect } from 'playwright/test';
import { temOverflowHorizontal } from './helpers/mock-rest';
import {
  PORTA_INVESTIR,
  ativosMock,
  cotacoesMock,
  prepararCarteira,
  prepararInvestir,
} from './helpers/investir';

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

/** A barra depois do plano B: cinco abas, na ordem, sem "Investir". */
const ABAS = ['Gastos', 'Carteira', 'Metas', 'Análises', 'Consultor'];

test('nenhum item da barra sai da tela a 320, 390 e 1024 — e são CINCO abas', async ({ page }) => {
  // O PORTÃO da Fase 7b, agora medindo de verdade nos 320px.
  //
  // O spec (premissa 3) amarrou a 6ª aba a este teste: "sem overflow horizontal
  // a 320px; se estourar, o plano B é uma seção dentro de Carteira — decisão
  // tomada pelo TESTE, não por opinião". A primeira versão deste arquivo tinha
  // um `if (largura < 360) continue;` que DESLIGAVA a medição exatamente nos
  // 320px — o teste ficava verde justamente onde o layout estourava. Foi
  // removido, e a remoção foi PROVADA POR MUTAÇÃO em 2026-08-01: repondo a 6ª
  // aba em `NAV_ITEMS`, a medição abaixo reprova a 320px com
  // "item 5: termina fora da tela — recebido 348.28125, esperado <= 320.5"
  // (28,3px fora; sobram ~32px tocáveis dos 44 exigidos). Tirando a aba de novo,
  // volta a passar.
  //
  // Duas coisas importam na ORDEM das asserções:
  //   1. A MEDIÇÃO vem antes da contagem. Se a contagem viesse primeiro, repor a
  //      6ª aba faria o teste falhar em "esperava 5, achou 6" — e nunca provaria
  //      que a régua enxerga o vazamento.
  //   2. `temOverflowHorizontal` (scrollWidth do documento) fica por último e
  //      NÃO é o portão: a barra é `position: fixed`, e elemento fixo não entra
  //      no overflow rolável do Chrome. Esse critério é cego para a barra —
  //      exatamente o defeito que deixou o problema passar.
  //
  // UM carregamento só, e as outras larguras por redimensionamento: os pontos de
  // quebra são CSS (a barra vira sidebar em `lg`), então recarregar não mediria
  // nada a mais — e três reloads a mais neste arquivo pressionam o servidor de
  // dev que os outros arquivos do projeto usam em paralelo.
  await prepararInvestir(page, 320);

  for (const largura of [320, 390, 1024]) {
    await page.setViewportSize({ width: largura, height: 780 });

    const nav = page.locator('nav[aria-label="Navegação principal"]:visible');
    await expect(nav, `largura ${largura}`).toHaveCount(1);
    const itens = nav.getByRole('link');
    // Âncora positiva mínima antes de medir: numa barra vazia, "nenhum item
    // fora da tela" seria verdade à toa.
    await expect(itens.first(), `largura ${largura}`).toBeVisible();

    const caixas = await itens.evaluateAll((els) =>
      els.map((el) => {
        const r = el.getBoundingClientRect();
        return { esquerda: r.left, direita: r.right };
      }),
    );
    expect(caixas.length, `largura ${largura}: a barra não tem item nenhum`).toBeGreaterThan(0);

    for (const [i, caixa] of caixas.entries()) {
      const onde = `largura ${largura}, item ${i} (${ABAS[i] ?? '?'})`;
      expect(caixa.esquerda, `${onde}: começa fora da tela`).toBeGreaterThanOrEqual(-0.5);
      expect(caixa.direita, `${onde}: termina fora da tela`).toBeLessThanOrEqual(largura + 0.5);
      // Não basta o item existir: a parte DENTRO da tela é o alvo que o dedo
      // acerta. Um item meio para fora encolhe o alvo abaixo dos 44px do piso
      // de toque — foi o que aconteceu com o 6º item a 320px.
      const visivel = Math.min(caixa.direita, largura) - Math.max(caixa.esquerda, 0);
      expect(visivel, `${onde}: alvo tocável visível (px)`).toBeGreaterThanOrEqual(44);
    }

    // Só agora o contrato do plano B: cinco abas, na ordem, e "Investir" fora.
    await expect(itens, `largura ${largura}`).toHaveText(ABAS);
    await expect(nav.getByRole('link', { name: 'Investir' }), `largura ${largura}`).toHaveCount(0);

    expect(await temOverflowHorizontal(page), `largura ${largura}`).toBe(false);
  }
});

test('a rota /investir continua existindo, fora da barra', async ({ page }) => {
  // O plano B tirou a ABA, não a tela. Este teste é a âncora contra "resolver" o
  // portão apagando a feature: a página `/investir` continua montando inteira.
  await prepararInvestir(page, 390);
  await expect(page.getByRole('heading', { name: 'Investir' })).toBeVisible();
  await expect(page.locator('[data-ativo]')).toHaveCount(ativosMock.length);
});

test('a Carteira leva aos investimentos: card com o total, e alcançável por teclado', async ({
  page,
}) => {
  await prepararCarteira(page, 390);

  // O nome acessível é o contrato do plano B: sendo a ÚNICA porta para
  // `/investir`, o link tem de ser encontrável pelo nome, não pela aparência.
  const card = page.getByRole('link', { name: /^Investimentos:/ });
  await expect(card).toBeVisible();
  // Link de VERDADE (`<a href>`), não um div com onClick: abre em nova aba,
  // aparece na lista de links do leitor de tela e responde ao Enter.
  await expect(card).toHaveAttribute('href', PORTA_INVESTIR);

  await expect(card).toContainText('Investimentos');
  await expect(card).toContainText(/3\s*ativos na carteira/);
  await expect(card).toContainText('Valor atual');
  await expect(card).toContainText('R$ 9.536,83');
  // Rótulo ESCRITO junto da cor — a mesma regra da tela cheia.
  await expect(card).toContainText('Lucro');
  await expect(card).toContainText('R$ 578,19');
  // HGLG11 ficou sem cotação: o card nomeia quem faltou e diz que é parcial.
  await expect(card).toContainText('HGLG11');
  await expect(card).toContainText('parcial');

  // TECLADO: alcançável só com Tab, a partir do topo da página.
  let focado = false;
  for (let i = 0; i < 40 && !focado; i += 1) {
    await page.keyboard.press('Tab');
    focado = await card.evaluate((el) => el === document.activeElement);
  }
  expect(focado, 'o card não foi alcançado por Tab').toBe(true);

  // Foco VISÍVEL: `:focus-visible` tem de pintar contorno de verdade.
  const contorno = await card.evaluate((el) => {
    const s = getComputedStyle(el);
    return { largura: Number.parseFloat(s.outlineWidth), estilo: s.outlineStyle };
  });
  expect(contorno.estilo).not.toBe('none');
  expect(contorno.largura).toBeGreaterThanOrEqual(2);

  // E ativa com Enter. Sem sessão o `ProtectedRoute` desvia para /login — o que
  // importa é ter SAÍDO da carteira por comando de teclado.
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/(investir|login)/);
});

test('sem ativos, o card da Carteira convida em vez de mostrar zeros', async ({ page }) => {
  await prepararCarteira(page, 320, { ativos: [] });

  const card = page.getByRole('link', { name: /^Investimentos:/ });
  await expect(card).toBeVisible();
  await expect(card).toContainText('Acompanhe seus investimentos');
  // Nada de painel de zeros: sem posição não há valor nem percentual.
  await expect(card).not.toContainText('R$');
  await expect(card).not.toContainText('%');

  // E o card novo não estoura a tela estreita (o portão do plano B vale para
  // ele também — é ele que ocupa o lugar da aba que saiu).
  expect(await temOverflowHorizontal(page)).toBe(false);
});

test('sem cotação nenhuma, o card mostra o INVESTIDO e diz a razão por escrito', async ({
  page,
}) => {
  await prepararCarteira(page, 390, { cotacoes: null });

  const card = page.getByRole('link', { name: /^Investimentos:/ });
  await expect(card).toContainText('Investido');
  await expect(card).toContainText('R$ 8.958,64');
  await expect(card).toContainText('Cotação indisponível');
  // Sem preço de mercado NÃO se anuncia resultado: "no zero a zero" ou "+0,0%"
  // aqui seria um fato de mercado inventado.
  await expect(card).not.toContainText('%');
  await expect(card).not.toContainText('Lucro');
  await expect(card).not.toContainText('Prejuízo');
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
