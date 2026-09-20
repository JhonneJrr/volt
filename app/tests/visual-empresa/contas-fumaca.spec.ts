/**
 * O teste de FUMACA da fase Contas (setor 12, `12.1`-`12.5`): a tela unica do
 * Financeiro monta, com os SEIS blocos do mockup aprovado, e os numeros que ela
 * mostra vieram do BANCO -- nunca de uma soma feita no navegador.
 *
 * 🔴 UM SO, e SEM SIMULAR PONTEIRO (regra do projeto desde 02/09: unit nas
 * puras + UM teste de browser de fumaca por fase). Nada de `.click()`,
 * `.hover()` nem `.dragTo()` aqui: a navegacao e por URL e a afericao e por
 * papel, texto e `data-*`. O fino o dono valida a mao.
 *
 * Ele NAO substitui as provas finas, e de proposito:
 *  - o CARIMBO de horario do bloco 1 tem teste proprio
 *    (`carimbo.spec.ts` + `contas-blocos-1-2-3.spec.ts:97`), porque um teste de
 *    fumaca nao distingue carimbo presente de carimbo ausente;
 *  - a ORDEM dos blocos e o indice de ancoras sao de
 *    `contas-tela-unica.spec.ts:32`;
 *  - o vazamento, a alcada e a dedup sao do banco, nos `migration-0067-*` e
 *    `migration-0068-*`.
 *
 * REGRA DURA: sessao FALSA, nenhuma rede real. `montar` (helpers/contasMock)
 * registra `bloquearRestNaoMockado` PRIMEIRO -- todo `/rest/v1/` sem mock e
 * abortado e cai em `escapou`, que este teste afere vazio no fim. Os `numeric`
 * chegam como STRING, igual ao PostgREST.
 */
import { expect, test } from 'playwright/test';
import { CAIXA, CARTAO, ITAU, montar } from '../helpers/contasMock';

/** Os SEIS blocos do mockup aprovado, na ordem em que ele os empilha. */
const SEIS_BLOCOS = [
  'bloco-posicao',
  'bloco-contas',
  'bloco-titulos',
  'bloco-conciliacao',
  'bloco-extrato',
  'bloco-fluxo',
];

test('12.1-12.5: a tela unica do Financeiro monta com os seis blocos, e os numeros vem do banco', async ({ page }) => {
  const escapou = await montar(page, { contas: [CAIXA, ITAU, CARTAO] });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/empresa/contas');

  //  ANCORA POSITIVA: a casca certa. O `h1` vem da Topbar do AppShellEmpresa,
  // e o rotulo do microprocesso e da propria ContasPage -- sem os dois, tudo
  // abaixo poderia estar medindo uma pagina de erro.
  await expect(page.getByRole('heading', { level: 1, name: 'Contas' })).toBeVisible();
  await expect(page.getByText('12.1–12.5')).toBeVisible();

  //  E o LED de "em desenvolvimento" (apagado na T24) NAO voltou: a aba Contas
  // nasce funcional.
  await expect(page.locator('.led-wip')).toHaveCount(0);

  // Os SEIS blocos aparecem, e sao exatamente estes seis.
  for (const id of SEIS_BLOCOS) {
    await expect(page.locator(`#${id}`), id).toBeVisible();
  }
  const ancoras = await page.locator('[data-ancora-de-bloco]').evaluateAll((els) => els.map((e) => e.id));
  expect(ancoras).toEqual(SEIS_BLOCOS);

  //  E o conteudo de cada um montou: `data-bloco` e o marcador que cada secao
  // de dados carrega (o cadastro e o cartao dividem o bloco 2).
  for (const d of ['posicao', 'contas', 'cartao', 'titulos', 'conciliacao', 'extrato', 'fluxo']) {
    await expect(page.locator(`[data-bloco="${d}"]`), d).toHaveCount(1);
  }

  // ── OS NUMEROS VEM DO BANCO, NAO DE SOMA NO NAVEGADOR ─────────────────────
  //
  //  `transacoes` esta mockada VAZIA em `montar`. Se a tela somasse lancamento
  // no cliente -- o que a spec §6.7 proibe -- cada numero abaixo seria
  // R$ 0,00. Eles so podem ter vindo das RPCs `posicao_de_caixa`,
  // `projecao_de_caixa` e da view `titulos_em_aberto`.
  const porConta = page.getByRole('list', { name: 'Saldo efetivado por conta' });
  await expect(porConta.getByRole('listitem').filter({ hasText: 'Caixa' })).toContainText('R$ 1.200,00');
  await expect(porConta.getByRole('listitem').filter({ hasText: 'Itaú PJ' })).toContainText('R$ 8.000,00');

  //  Bloco 6: as 13 semanas sao as que `projecao_de_caixa` devolveu, uma linha
  // por semana. Contar so `> 0` deixaria passar uma projecao truncada.
  await expect(page.locator('[data-bloco="fluxo"] li[data-semana]')).toHaveCount(13);

  //  Bloco 3: o titulo com baixa parcial aparece pelo SALDO (300) da view, e
  // NAO pelo valor de face (400) -- a diferenca entre ler o livro e somar a
  // transacao.
  const titulos = page.locator('[data-bloco="titulos"]');
  await expect(titulos.getByText('R$ 300,00').first()).toBeVisible();

  // Nenhum pedido escapou da rede mockada.
  expect(escapou).toEqual([]);
});
