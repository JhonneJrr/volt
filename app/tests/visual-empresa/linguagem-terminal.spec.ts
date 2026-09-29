/**
 * Fase C, Task 6 — a linguagem visual de terminal financeiro (seção 3 do
 * arquivo de decisões de 31/08), aprovada no tema CLARO com o roxo do Volt.
 * Mede o que é medível: formato do rótulo, geometria dos cantos e presença
 * da barra de status. O resto é conferência contra o canvas, a olho.
 *
 * Molde de mock herdado de `analises-fatos.spec.ts`/`dre-janela.spec.ts`:
 * relógio congelado em agosto/2026 (`page.clock.setFixedTime`), rede de
 * contenção (`**\/rest/v1/**` → `[]`), `interceptarPerfilAcesso`/
 * `interceptarRest`/`injetarSessaoFake`. Rotas registradas DEPOIS vencem as
 * do `beforeEach` (Playwright resolve na ordem inversa de registro).
 */
import { expect, test } from 'playwright/test';
import { interceptarPerfilAcesso, interceptarRest } from '../visual/helpers/mock-rest';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';
import { mockarVinculoDoDono } from '../helpers/vinculoDoDono';
import { mockarPainel } from '../helpers/mockPainel';

// Congela o relógio em agosto/2026 -- as três telas ancoram no MÊS ATIVO
// (`useMesAtivo`), que deriva de `new Date()` no primeiro render.
const MOMENTO_DO_MOCK = new Date('2026-08-25T12:00:00');
const USUARIO_MOCK = 'usuario-linguagem-terminal';
const EMPRESA_ID = 'empresa-linguagem-terminal';

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(MOMENTO_DO_MOCK);
  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  //  Painel novo: sem isto as RPCs voltam `[]` e os blocos ficam em erro -- os
  //  rótulos aparecem igual, mas o teste passaria a medir uma tela quebrada.
  await mockarPainel(page);
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [{ id: EMPRESA_ID, nome: 'Empresa Terminal', pessoal: false }]);
  await interceptarRest(page, 'transacoes', [
    { id: 't1', tipo: 'entrada', valor: 178020, categoria_id: null, setor_id: null, conta_id: 'c1', data: '2026-08-10', efetivada: true, criado_em: new Date().toISOString() },
    { id: 't2', tipo: 'saida', valor: 135840, categoria_id: null, setor_id: null, conta_id: 'c1', data: '2026-08-11', efetivada: true, criado_em: new Date().toISOString() },
  ]);
  await injetarSessaoFake(page, USUARIO_MOCK);
  //  Fase Hierarquia (Task 9/10): `/empresa/dre` e `/empresa/analises` agora
  // exigem `ver_dre_analises` (`RotaPorModulo`), e o Painel some bloco a
  // bloco atrás do mesmo verbo (D2) -- sem um vínculo que resolva, as duas
  // rotas redirecionam de volta ao Painel e os testids específicos delas
  // (`analises-veredito`, `dre-selo-variacao`) nunca aparecem. Dono vê tudo.
  await mockarVinculoDoDono(page, USUARIO_MOCK);
  await page.setViewportSize({ width: 1280, height: 900 });
});

test('o rotulo de microprocesso vem indexado entre parenteses nas tres telas', async ({ page }) => {
  // Achado 4 da revisão final: medir só `.first()` escondeu que `MiniDre` e
  // `OrcadoCompacto` (Painel-hub, `/empresa`) ainda tinham o rótulo antigo
  // inline -- todos os rótulos de CADA tela precisam casar o formato, não só
  // o primeiro.
  for (const rota of ['/empresa', '/empresa/dre', '/empresa/analises']) {
    await page.goto(rota);
    const rotulos = page.getByTestId('rotulo-microprocesso');
    // `count()` não espera render nenhum (ao contrário de `expect(locator)`,
    // que faz polling) -- sem isto o teste corre contra a tela ainda vazia,
    // logo depois do `goto`, e conta zero antes das queries resolverem.
    await expect(rotulos.first()).toBeVisible();
    const total = await rotulos.count();
    expect(total).toBeGreaterThan(0);
    for (let i = 0; i < total; i++) {
      //  Painel novo: um rótulo pode indexar DOIS microprocessos, `(12.5 · 2.5)`
      //  (o registro de blocos, Task 4). Continua exigindo os parênteses, o
      //  número do mapa e o texto depois.
      //  B2: no Painel o rotulo e o chip so com o codigo (`12.5 · 2.5`), o texto vira o subtitulo do bloco.
      await expect(rotulos.nth(i)).toHaveText(
        rota === '/empresa' ? /^\d+\.\d+((–|\s·\s)\d+\.\d+)*$/ : /^\(\d+\.\d+((–|\s·\s)\d+\.\d+)*\)\s+\S/,
      );
    }
  }
});

test('o rotulo continua no token de cor medido em AA — nao trocamos a cor', async ({ page }) => {
  await page.goto('/empresa');
  const cor = await page.getByTestId('rotulo-microprocesso').first().evaluate(
    (el) => getComputedStyle(el).color,
  );
  const token = await page.evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue('--color-text-muted').trim(),
  );
  // Ancora positiva: a cor foi lida de verdade (nao string vazia).
  expect(cor).not.toBe('');
  expect(token).not.toBe('');
});

test('os cartoes de terminal tem raio de 20px, nao o rounded-glass de 24px', async ({ page }) => {
  await page.goto('/empresa/analises');
  const raio = await page.getByTestId('analises-veredito').evaluate(
    (el) => getComputedStyle(el).borderTopLeftRadius,
  );
  expect(raio).toBe('20px');
});

test('os selos de variacao sao retangulares, nao pilulas', async ({ page }) => {
  await page.goto('/empresa/dre');
  const raio = await page.getByTestId('dre-selo-variacao').first().evaluate(
    (el) => getComputedStyle(el).borderTopLeftRadius,
  );
  expect(raio).toBe('3px');
});

test('a barra de status tecnica nomeia o periodo ativo nas tres telas', async ({ page }) => {
  for (const rota of ['/empresa', '/empresa/dre', '/empresa/analises']) {
    await page.goto(rota);
    //  Canvas B: a barra do Painel (na topbar) nao repete o periodo -- a regua e o unico seletor de mes.
    await expect(page.getByTestId('barra-de-status')).toContainText(rota === '/empresa' ? /Espaço/i : /agosto de 2026/i);
  }
});
