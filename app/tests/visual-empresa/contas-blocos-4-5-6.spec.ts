/**
 * Blocos 4, 5 e 6 da tela unica de Contas (fase Contas, T22): conciliacao
 * bancaria (`12.4`), fluxo de caixa de 13 semanas (`12.5`) e cartao de credito
 * com fatura (`12.5`).
 *
 * Rede mockada em `tests/helpers/contasMock.ts` (`bloquearRestNaoMockado`
 * primeiro, `numeric` em string). Relogio fixo: hoje do espaco = 16/09/2026.
 * Nenhum `expect` negativo sem ancora positiva antes dele.
 */
import { expect, test } from 'playwright/test';
import type { Page } from 'playwright/test';
import { CAIXA, CARTAO, EMPRESA, ITAU, mockarVinculo, montar } from '../helpers/contasMock';

const OFX = (linhas: string) =>
  `OFXHEADER:100\nDATA:OFXSGML\nVERSION:102\nENCODING:USASCII\nCHARSET:1252\n\n<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKTRANLIST>${linhas}</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;
const ALUGUEL = '<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20260910<TRNAMT>-300.00<FITID>FIT-001<MEMO>Aluguel</STMTTRN>';
const VENDA = '<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20260912<TRNAMT>500.00<FITID>FIT-002<MEMO>Venda de setembro</STMTTRN>';

async function importar(page: Page, nome: string, conteudo: string, mimeType = 'application/x-ofx') {
  const painel = page.locator('[data-bloco="conciliacao"]');
  // `setInputFiles` NAO simula ponteiro -- e a API de arquivo do Playwright.
  await painel.getByLabel('Arquivo do extrato (OFX ou CSV)').setInputFiles({
    name: nome, mimeType, buffer: Buffer.from(conteudo, 'utf8'),
  });
  return painel;
}

async function registrarBaixas(page: Page, resposta?: { status: number; body: unknown }) {
  const baixas: Record<string, unknown>[] = [];
  await page.route('**/rest/v1/rpc/baixar_titulo*', async (r) => {
    baixas.push(r.request().postDataJSON());
    await r.fulfill({
      status: resposta?.status ?? 200,
      contentType: 'application/json',
      body: JSON.stringify(resposta?.body ?? { baixa_id: 'b1', saldo_restante: '0.00', efetivada: true }),
    });
  });
  return baixas;
}

// ── Bloco 4: conciliacao ─────────────────────────────────────────────────────

test('12.4: importar um OFX gera SUGESTAO -- a baixa so sai com a confirmacao, uma por linha', async ({ page }) => {
  const escapou = await montar(page);
  const baixas = await registrarBaixas(page);
  await page.goto('/empresa/contas');

  const painel = await importar(page, 'extrato.ofx', OFX(ALUGUEL));
  const sugestao = painel.locator('[data-sugestao="FIT-001"]');
  // ANCORA POSITIVA: a linha do arquivo virou sugestao, casada pelo SALDO (300) do titulo.
  await expect(sugestao).toContainText('Aluguel');
  await expect(sugestao).toContainText('FIT-001');
  await expect(sugestao).toHaveAttribute('data-confianca', 'exata');
  const confirmar = sugestao.getByRole('button', { name: /Confirmar baixa/ });
  await expect(confirmar).toBeVisible();
  //  M8 da revisao final: o PLACAR era um gancho orfao (`data-placar` sem
  //  nenhum teste). Ele conta a MESMA importacao: 1 linha no arquivo, 1 com
  //  titulo sugerido, 0 ja conciliadas, 0 sem par.
  const placar = painel.locator('[data-placar]');
  await expect(placar).toContainText('Com título sugerido');
  await expect(placar.getByRole('term').filter({ hasText: 'Com título sugerido' }).locator('xpath=following-sibling::dd[1]')).toHaveText('1');
  await expect(placar.getByRole('term').filter({ hasText: 'Já conciliadas' }).locator('xpath=following-sibling::dd[1]')).toHaveText('0');
  await expect(placar.getByRole('term').filter({ hasText: 'Sem par' }).locator('xpath=following-sibling::dd[1]')).toHaveText('0');
  await expect(placar.getByRole('term').filter({ hasText: 'No arquivo' }).locator('xpath=following-sibling::dd[1]')).toHaveText('1');
  // 🔴 Importar NAO baixou nada (spec §7): a lista de chamadas esta vazia com a sugestao na tela.
  expect(baixas).toEqual([]);

  await confirmar.press('Enter');
  await expect.poll(() => baixas.length).toBe(1);
  expect(baixas[0]).toMatchObject({
    p_transacao: 'p1', p_valor: 300, p_data: '2026-09-10', p_conta: 'c1', p_origem: 'ofx', p_fitid: 'FIT-001',
  });
  // Confirmada, a linha sai das sugestoes e vira "ja conciliada".
  await expect(painel.locator('[data-ja-conciliada="FIT-001"]')).toBeVisible();
  await expect(painel.locator('[data-sugestao]')).toHaveCount(0);
  expect(baixas).toHaveLength(1);
  expect(escapou).toEqual([]);
});

test('12.4: FITID ja baixado nesta conta NAO e sugerido de novo -- aparece como ja conciliada', async ({ page }) => {
  await montar(page, { fitidsJaBaixados: ['FIT-001'] });
  const baixas = await registrarBaixas(page);
  await page.goto('/empresa/contas');

  const painel = await importar(page, 'extrato.ofx', OFX(ALUGUEL + VENDA));
  // ANCORA POSITIVA: a linha NOVA virou sugestao.
  await expect(painel.locator('[data-sugestao="FIT-002"]')).toContainText('Venda de setembro');
  // ...e a ja baixada esta a parte, sem botao de confirmar.
  const ja = painel.locator('[data-ja-conciliada="FIT-001"]');
  await expect(ja).toContainText('Já conciliada');
  await expect(painel.locator('[data-sugestao]')).toHaveCount(1);
  await expect(painel.locator('[data-sugestao="FIT-001"]')).toHaveCount(0);
  expect(baixas).toEqual([]);
});

test('12.4: se o banco ainda devolver 23505 do FITID, a frase traduzida aparece e a linha vira ja conciliada', async ({ page }) => {
  await montar(page);
  const baixas = await registrarBaixas(page, {
    status: 409,
    body: { code: '23505', message: 'duplicate key value violates unique constraint "uq_titulo_baixas_fitid"', details: null, hint: null },
  });
  await page.goto('/empresa/contas');

  const painel = await importar(page, 'extrato.ofx', OFX(ALUGUEL));
  await painel.locator('[data-sugestao="FIT-001"]').getByRole('button', { name: /Confirmar baixa/ }).press('Enter');
  await expect.poll(() => baixas.length).toBe(1);
  const ja = painel.locator('[data-ja-conciliada="FIT-001"]');
  await expect(ja).toContainText('Este lançamento do extrato já foi conciliado antes.');
  // Ancora acima; e nada de codigo cru na tela.
  await expect(painel).not.toContainText('23505');
  await expect(painel.locator('[data-sugestao]')).toHaveCount(0);
});

test('12.4: o CSV diz, na tela, que a garantia de deduplicacao e MAIS FRACA', async ({ page }) => {
  await montar(page);
  await page.goto('/empresa/contas');
  const painel = await importar(page, 'extrato.csv', 'data;descricao;valor\n2026-09-10;Aluguel;-300,00\n', 'text/csv');
  await expect(painel.locator('[data-sugestao]')).toHaveCount(1); // ancora positiva
  await expect(painel.locator('[data-sugestao]').first()).toContainText('Aluguel');
  // CSV nao tem FITID: a identidade e sintetica e a tela NAO finge que e igual.
  await expect(painel.locator('[data-aviso-csv]')).toContainText(/mais fraca/i);
  await expect(painel.locator('[data-aviso-csv]')).toHaveAttribute('role', 'status');
});

test('12.4: um OFX NAO mostra o aviso do CSV (ancora: a sugestao do OFX montou)', async ({ page }) => {
  await montar(page);
  await page.goto('/empresa/contas');
  const painel = await importar(page, 'extrato.ofx', OFX(ALUGUEL));
  await expect(painel.locator('[data-sugestao="FIT-001"]')).toBeVisible();
  await expect(painel.locator('[data-aviso-csv]')).toHaveCount(0);
});

test('12.4: a amarracao mostra a DIFERENCA entre o saldo do banco e o do livro', async ({ page }) => {
  await montar(page, { saldoDoLivro: '9200.00' });
  await page.goto('/empresa/contas');
  const painel = page.locator('[data-bloco="conciliacao"]');
  // Ancora positiva: o saldo do livro (saldo_efetivado_da_conta, do banco) esta na tela...
  await expect(painel.locator('[data-saldo-livro]')).toHaveText('R$ 9.200,00');
  await painel.getByLabel('Saldo do extrato (R$)').fill('9.000,00');
  await painel.getByLabel('Saldo do extrato (R$)').press('Enter');
  // ...e a diferenca e o que falta fechar.
  const faixa = painel.locator('[data-amarracao]');
  await expect(faixa).toHaveAttribute('role', 'status');
  await expect(faixa).toContainText('Falta fechar R$ 200,00');
});

test('12.4: FECHAR a conciliacao pede confirmacao que diz que NAO TEM DESFAZER', async ({ page }) => {
  await montar(page, {
    conciliacoes: [{
      id: 'k1', espaco_id: EMPRESA, conta_id: 'c1', data_referencia: '2026-09-15', saldo_do_banco: '9000.00',
      saldo_do_sistema: '9200.00', fechada_em: null, fechada_por: null, criado_em: '',
    }],
  });
  const fechamentos: unknown[] = [];
  await page.route('**/rest/v1/rpc/fechar_conciliacao*', async (r) => {
    fechamentos.push(r.request().postDataJSON());
    await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ diferenca: '-200.00', fechada_em: '2026-09-16T10:42:00Z' }) });
  });
  await page.goto('/empresa/contas');
  const painel = page.locator('[data-bloco="conciliacao"]');
  await expect(painel.locator('[data-conciliacao-aberta]')).toContainText(/diferença de -R\$\s200,00/);

  await painel.getByRole('button', { name: 'Fechar conciliação' }).press('Enter');
  const confirmacao = page.getByRole('dialog', { name: 'Fechar a conciliação?' });
  // ANCORA POSITIVA: a confirmacao abriu, com o texto de dominio.
  await expect(confirmacao).toContainText('não tem desfazer');
  await expect(confirmacao).toContainText('até 15/09');
  // 🔴 Abrir a confirmacao NAO fechou nada.
  expect(fechamentos).toEqual([]);

  await confirmacao.getByRole('button', { name: 'Fechar e travar' }).press('Enter');
  await expect.poll(() => fechamentos.length).toBe(1);
  expect(fechamentos[0]).toEqual({ p_conciliacao: 'k1' });
});

for (const caso of [
  { nome: 'o dono importa (ancora)', v: { papel: 'dono', permissoes: [], escopo: 'tudo', setorId: null }, ve: true },
  //  Fase Hierarquia (Task 9): `ver_contas` entra em todo cargo mockado daqui
  // SO para `/empresa/contas` montar -- o verbo que cada caso afirma ausente
  // (`conciliar_banco`) continua ausente onde tem de estar.
  { nome: 'conciliar_banco com escopo tudo importa', v: { papel: 'financeiro', permissoes: ['ver_contas', 'conciliar_banco'], escopo: 'tudo', setorId: null }, ve: true },
  { nome: 'conciliar_banco com escopo SETOR nao importa', v: { papel: 'financeiro', permissoes: ['ver_contas', 'conciliar_banco'], escopo: 'setor', setorId: 's1' }, ve: false },
  { nome: 'baixar_titulo sem conciliar_banco nao importa', v: { papel: 'financeiro', permissoes: ['ver_contas', 'baixar_titulo'], escopo: 'tudo', setorId: null }, ve: false },
]) {
  test(`12.4: ${caso.nome}`, async ({ page }) => {
    await montar(page);
    await mockarVinculo(page, caso.v);
    await page.goto('/empresa/contas');
    const painel = page.locator('[data-bloco="conciliacao"]');
    // ANCORA POSITIVA: o bloco montou com o numero do banco.
    await expect(painel.locator('[data-saldo-livro]')).toHaveText('R$ 9.200,00');
    const arquivo = painel.getByLabel('Arquivo do extrato (OFX ou CSV)');
    if (caso.ve) {
      await expect(arquivo).toBeVisible();
    } else {
      await expect(painel.locator('[data-sem-permissao-conciliar]')).toBeVisible();
      await expect(arquivo).toHaveCount(0);
    }
  });
}

// ── Bloco 5: fluxo de caixa ──────────────────────────────────────────────────

test('12.5: o fluxo projeta 13 semanas e NOMEIA a semana em que o caixa fica negativo', async ({ page }) => {
  const escapou = await montar(page);
  await page.goto('/empresa/contas');
  const bloco = page.locator('[data-bloco="fluxo"]');
  await expect(bloco).toBeVisible();
  // ANCORA POSITIVA: treze semanas, nem doze nem catorze.
  await expect(bloco.locator('[data-semana]')).toHaveCount(13);
  await expect(bloco.locator('[data-semana][data-negativa]')).toHaveCount(4);
  await expect(bloco.getByRole('img')).toHaveAttribute('aria-label', /13 semanas/);
  // O ponto que importa em PALAVRAS: a 10a semana (16/11) e a primeira negativa.
  const leitura = bloco.getByRole('status');
  await expect(leitura).toContainText(/fica negativo na semana de 16\/11/i);
  await expect(leitura).toHaveAttribute('data-virada', '2026-11-16');
  expect(escapou).toEqual([]);
});

test('12.5: o fluxo que falha mostra ERRO, nunca R$ 0,00', async ({ page }) => {
  await montar(page);
  await page.route('**/rest/v1/rpc/projecao_de_caixa*', (r) =>
    r.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"falhou"}' }),
  );
  await page.goto('/empresa/contas');
  const bloco = page.locator('[data-bloco="fluxo"]');
  await expect(bloco.getByRole('alert')).toContainText('Não consegui projetar'); // ancora
  await expect(bloco.locator('[data-semana]')).toHaveCount(0);
  await expect(bloco).not.toContainText('R$ 0,00');
});

//  🔴 Achado 3 (revisão externa do Codex): nenhuma semana negativa, mas a 3a
// (28/09) zera o acumulado. `primeiraNegativa` fica null e o texto antigo
// dizia "positivo o tempo todo" -- mentira de dominio (zero nao e positivo).
test('12.5: nenhuma semana negativa, mas uma ZERADA -- o texto NAO diz "positivo"', async ({ page }) => {
  await montar(page);
  const zerada = Array.from({ length: 13 }, (_, i) => {
    const inicio = new Date(Date.UTC(2026, 8, 14 + i * 7)).toISOString().slice(0, 10);
    // 1000 -> 500 -> 0 -> 500 -> 1000 -> ... : a 3a semana (i===2) zera, nunca fica negativa.
    const saldo = i === 0 ? 1000 : i === 1 ? 500 : i === 2 ? 0 : 500 + (i - 3) * 500;
    return { semana_inicio: inicio, entradas: '500.00', saidas: '500.00', saldo_acumulado: saldo.toFixed(2) };
  });
  await page.route('**/rest/v1/rpc/projecao_de_caixa*', (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(zerada) }),
  );
  await page.goto('/empresa/contas');
  const bloco = page.locator('[data-bloco="fluxo"]');
  await expect(bloco.locator('[data-semana]')).toHaveCount(13); // ancora: a projecao carregou
  await expect(bloco.locator('[data-semana][data-negativa]')).toHaveCount(0);
  const leitura = bloco.getByRole('status');
  await expect(leitura).toContainText(/zera na semana de 28\/09/i);
  await expect(leitura).not.toContainText(/positivo/i);
  await expect(bloco.getByRole('img')).toHaveAttribute('aria-label', /zera na semana de 28\/09/i);
});

// ── Bloco 6: cartao ──────────────────────────────────────────────────────────

const FATURA = {
  id: 'f1', espaco_id: EMPRESA, conta_id: 'cc', fechamento: '2026-09-20', vencimento: '2026-09-28',
  total: '1234.56', paga_em: null, transferencia_id: null, criado_em: '',
};

test('12.5: SEM fatura emitida, o ciclo aberto vem de ciclo_do_cartao (banco), e nao ha o que pagar', async ({ page }) => {
  await montar(page, { contas: [CAIXA, ITAU, CARTAO] });
  const ciclos: Array<{ p_dia: number; p_referencia: string }> = [];
  page.on('request', (req) => {
    if (req.url().includes('/rpc/ciclo_do_cartao')) ciclos.push(req.postDataJSON());
  });
  await page.goto('/empresa/contas');
  const bloco = page.locator('[data-bloco="cartao"]');
  await expect(bloco).toContainText('Cartão Empresa'); // ancora
  await expect(bloco).toContainText('Fecha 20/09');
  await expect(bloco).toContainText('Vence 28/09');
  await expect(bloco).toContainText('Nenhuma fatura em aberto');
  // As datas vieram da RPC, perguntadas com o HOJE DO ESPACO (16/09).
  expect(ciclos).toContainEqual({ p_dia: 20, p_referencia: '2026-09-16' });
  await expect(bloco.getByRole('button', { name: 'Gerar fatura' })).toBeVisible();
  await expect(bloco.getByRole('button', { name: /Pagar fatura/ })).toHaveCount(0);
});

test('12.3: COM fatura em aberto, o cartao mostra a FATURA (nunca "saldo"), fechamento e vencimento', async ({ page }) => {
  await montar(page, { contas: [CAIXA, ITAU, CARTAO], faturas: [FATURA] });
  await page.goto('/empresa/contas');
  const bloco = page.locator('[data-bloco="cartao"]');
  await expect(bloco).toContainText('Fatura a pagar');
  await expect(bloco.locator('[data-valor]')).toHaveText('R$ 1.234,56');
  await expect(bloco).toContainText('Fecha 20/09');
  await expect(bloco).toContainText('Vence 28/09');
  await expect(bloco.getByRole('button', { name: /Pagar fatura/ })).toBeVisible();
  // O carimbo acompanha o numero.
  await expect(bloco.locator('time[data-carimbo]')).toHaveCount(1);
});

test('12.5: "Pagar fatura" abre o dialogo PROPRIO e chama pagar_fatura_de_cartao -- nunca a transferencia crua', async ({ page }) => {
  await montar(page, { contas: [CAIXA, ITAU, CARTAO], faturas: [FATURA] });
  const pagamentos: Record<string, unknown>[] = [];
  const transferencias: Record<string, unknown>[] = [];
  await page.route('**/rest/v1/rpc/pagar_fatura_de_cartao*', async (r) => {
    pagamentos.push(r.request().postDataJSON());
    await r.fulfill({ status: 200, contentType: 'application/json',
      body: JSON.stringify({ transferencia_id: 't1', saida_id: 's1', entrada_id: 'e1' }) });
  });
  await page.route('**/rest/v1/rpc/transferir_entre_contas*', async (r) => {
    transferencias.push(r.request().postDataJSON());
    await r.fulfill({ status: 200, contentType: 'application/json',
      body: JSON.stringify({ transferencia_id: 't9', saida_id: 's9', entrada_id: 'e9' }) });
  });
  await page.goto('/empresa/contas');
  await page.locator('[data-bloco="cartao"]').getByRole('button', { name: /Pagar fatura/ }).press('Enter');
  await expect(page).toHaveURL(/pagarFatura=f1/);

  const dialogo = page.getByRole('dialog', { name: 'Pagar fatura' });
  await expect(dialogo.locator('[data-total-da-fatura]')).toHaveText('R$ 1.234,56'); // ancora
  // Cartao nao paga cartao: so as contas de caixa sao origem.
  await expect(dialogo.getByLabel('Sai de').locator('option[value="cc"]')).toHaveCount(0);
  await dialogo.getByLabel('Sai de').selectOption('c1');
  await dialogo.getByRole('button', { name: 'Pagar fatura' }).press('Enter');

  await expect.poll(() => pagamentos.length).toBe(1);
  expect(pagamentos[0]).toEqual({ p_fatura: 'f1', p_conta_origem: 'c1', p_data: '2026-09-16' });
  //  🔴 A TRANSFERENCIA CRUA NAO FOI CHAMADA, e o valor NAO e parametro.
  expect(transferencias).toEqual([]);
  expect(pagamentos[0]).not.toHaveProperty('p_valor');
  // Sucesso fecha o dialogo e limpa a URL.
  await expect(dialogo).toHaveCount(0);
  await expect(page).not.toHaveURL(/pagarFatura/);
});

test('12.5: sem o verbo lancar, o cartao mostra a fatura mas NAO oferece pagar nem gerar', async ({ page }) => {
  await montar(page, { contas: [CAIXA, ITAU, CARTAO], faturas: [FATURA] });
  //  Fase Hierarquia (Task 9): `/empresa/contas` exige `ver_contas` pela rota.
  //  O verbo entra no cargo mockado SO para a tela montar -- o verbo que este
  //  teste afirma ausente continua ausente.
  await mockarVinculo(page, { papel: 'financeiro', permissoes: ['ver_contas', 'baixar_titulo', 'conciliar_banco'], escopo: 'tudo', setorId: null });
  await page.goto('/empresa/contas?pagarFatura=f1');
  const bloco = page.locator('[data-bloco="cartao"]');
  await expect(bloco.locator('[data-valor]')).toHaveText('R$ 1.234,56'); // ancora
  await expect(bloco.getByRole('button', { name: /Pagar fatura|Gerar fatura/ })).toHaveCount(0);
  // Nem pelo deep link o dialogo abre.
  await expect(page.getByRole('dialog', { name: 'Pagar fatura' })).toHaveCount(0);
});

// ── Piso: alvo de 44px e nada de rolagem horizontal no celular ──────────────

test('12.4/12.5: em 360px os blocos 4-6 nao rolam na horizontal e os alvos medem 44px', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await montar(page, { contas: [CAIXA, ITAU, CARTAO], faturas: [FATURA] });
  await page.goto('/empresa/contas');
  const painel = await importar(page, 'extrato.ofx', OFX(ALUGUEL));
  // ANCORA POSITIVA: os tres blocos montaram com conteudo.
  await expect(painel.locator('[data-sugestao="FIT-001"]')).toBeVisible();
  await expect(page.locator('[data-bloco="fluxo"] [data-semana]')).toHaveCount(13);
  await expect(page.locator('[data-bloco="cartao"] [data-valor]')).toHaveText('R$ 1.234,56');

  const alvos = [
    painel.getByRole('button', { name: 'Amarrar' }),
    painel.getByRole('button', { name: /Confirmar baixa/ }),
    painel.getByLabel('Arquivo do extrato (OFX ou CSV)'),
    page.locator('[data-bloco="cartao"]').getByRole('button', { name: /Pagar fatura/ }),
  ];
  for (const alvo of alvos) {
    const caixa = await alvo.boundingBox();
    expect(caixa?.height ?? 0).toBeGreaterThanOrEqual(44);
  }
  //  Medido POR BLOCO, nao pelo documento: em 360px o documento ja rola por
  //  causa da barra do shell (a pilula de acoes da topbar, fora destes blocos --
  //  preexistente, registrado no relatorio da T22). Nenhum dos tres blocos passa
  //  da janela nem transborda por dentro.
  for (const bloco of ['conciliacao', 'fluxo', 'cartao']) {
    const medida = await page.locator(`[data-bloco="${bloco}"]`).evaluate((el) => ({
      direita: el.getBoundingClientRect().right,
      transborda: el.scrollWidth - el.clientWidth,
    }));
    expect(medida.direita, `${bloco} cabe na janela`).toBeLessThanOrEqual(361);
    expect(medida.transborda, `${bloco} nao transborda`).toBeLessThanOrEqual(1);
  }
});

// ── Rodada 1 ────────────────────────────────────────────────────────────────

async function registrarGeracoes(page: Page) {
  const geracoes: Array<{ p_conta: string; p_referencia: string }> = [];
  await page.route('**/rest/v1/rpc/gerar_fatura_de_cartao*', async (r) => {
    geracoes.push(r.request().postDataJSON());
    await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify('f-nova') });
  });
  return geracoes;
}

test('C1: dia 10 com fechamento dia 20 -- NAO ha Gerar do ciclo em curso; o Gerar e do ciclo que FECHOU (20/08)', async ({ page }) => {
  await montar(page, { contas: [CAIXA, ITAU, CARTAO], agora: new Date('2026-09-10T15:00:00.000Z') });
  const geracoes = await registrarGeracoes(page);
  await page.goto('/empresa/contas');
  const bloco = page.locator('[data-bloco="cartao"]');
  // ANCORA POSITIVA: o ciclo aberto veio do banco (fecha 20/09) e o Gerar existe...
  await expect(bloco).toContainText('Fecha 20/09');
  const gerar = bloco.locator('[data-gerar-fatura]');
  await expect(gerar).toHaveCount(1);
  // ...mas e o do ciclo FECHADO, nunca o que esta correndo.
  await expect(gerar).toHaveAttribute('data-gerar-fatura', '2026-08-20');
  await expect(gerar).toHaveText('Gerar fatura que fechou em 20/08');
  await expect(bloco.locator('[data-gerar-fatura="2026-09-20"]')).toHaveCount(0);
  await gerar.press('Enter');
  await expect.poll(() => geracoes.length).toBe(1);
  // 🔴 A referencia e o ULTIMO FECHAMENTO, nunca hoje (10/09).
  expect(geracoes[0]).toEqual({ p_conta: 'cc', p_referencia: '2026-08-20' });
});

test('C1: dia 21 aparece o Gerar do ciclo que fechou em 20/09, e ele manda 20/09', async ({ page }) => {
  await montar(page, { contas: [CAIXA, ITAU, CARTAO], agora: new Date('2026-09-21T15:00:00.000Z') });
  const geracoes = await registrarGeracoes(page);
  await page.goto('/empresa/contas');
  const bloco = page.locator('[data-bloco="cartao"]');
  await expect(bloco).toContainText('Fecha 20/10'); // ancora: o ciclo aberto andou
  await bloco.getByRole('button', { name: 'Gerar fatura que fechou em 20/09' }).press('Enter');
  await expect.poll(() => geracoes.length).toBe(1);
  expect(geracoes[0]).toEqual({ p_conta: 'cc', p_referencia: '2026-09-20' });
});

test('C1: dia 21 com a fatura do ciclo 20/09 ainda NAO paga -- o botao e Recalcular, para o mesmo ciclo', async ({ page }) => {
  await montar(page, {
    contas: [CAIXA, ITAU, CARTAO],
    agora: new Date('2026-09-21T15:00:00.000Z'),
    faturas: [FATURA],
  });
  await page.goto('/empresa/contas');
  const bloco = page.locator('[data-bloco="cartao"]');
  await expect(bloco.locator('[data-valor]')).toHaveText('R$ 1.234,56'); // ancora
  await expect(bloco.locator('[data-gerar-fatura]')).toHaveText('Recalcular fatura que fechou em 20/09');
});

test('C1: fatura do ciclo ja PAGA -- nem Gerar nem aviso de fatura a pagar', async ({ page }) => {
  await montar(page, {
    contas: [CAIXA, ITAU, CARTAO],
    agora: new Date('2026-09-21T15:00:00.000Z'),
    faturas: [{ ...FATURA, paga_em: '2026-09-21T12:00:00Z', transferencia_id: 't1' }],
  });
  const geracoes = await registrarGeracoes(page);
  await page.goto('/empresa/contas');
  const bloco = page.locator('[data-bloco="cartao"]');
  // ANCORA POSITIVA: o bloco montou, com o ciclo aberto do banco e "nada em aberto".
  await expect(bloco).toContainText('Fecha 20/10');
  await expect(bloco).toContainText('Nenhuma fatura em aberto');
  await expect(bloco.locator('[data-gerar-fatura]')).toHaveCount(0);
  await expect(bloco).not.toContainText('Fatura a pagar');
  await expect(bloco).not.toContainText('Vencida');
  expect(geracoes).toEqual([]);
});

test('I2: linha do extrato dentro de conciliacao FECHADA nao vira baixa -- o motivo aparece', async ({ page }) => {
  await montar(page, {
    conciliacoes: [{
      id: 'k0', espaco_id: EMPRESA, conta_id: 'c1', data_referencia: '2026-09-12', saldo_do_banco: '9000.00',
      saldo_do_sistema: '9000.00', fechada_em: '2026-09-13T10:00:00Z', fechada_por: null, criado_em: '',
    }],
  });
  const baixas = await registrarBaixas(page);
  await page.goto('/empresa/contas');
  const painel = await importar(page, 'extrato.ofx', OFX(ALUGUEL));
  const sugestao = painel.locator('[data-sugestao="FIT-001"]');
  // ANCORA POSITIVA: a sugestao existe e diz por que nao pode.
  await expect(sugestao.locator('[data-periodo-fechado]')).toContainText('fechada até 12/09');
  await expect(sugestao.getByRole('button', { name: /Confirmar baixa/ })).toHaveCount(0);
  expect(baixas).toEqual([]);
});

test('I3: titulo de CARTAO nao e candidato na conciliacao do banco', async ({ page }) => {
  await montar(page, {
    contas: [CAIXA, ITAU, CARTAO],
    titulos: [{ id: 'p3', tipo: 'saida', data: '2026-09-10', descricao: 'Compra no cartão', valor: 300, conta_id: 'cc' }],
  });
  await page.goto('/empresa/contas');
  const painel = await importar(page, 'extrato.ofx', OFX(ALUGUEL));
  const sugestao = painel.locator('[data-sugestao="FIT-001"]');
  // ANCORA POSITIVA: a linha virou sugestao -- sem par, porque o unico titulo de 300 e do cartao.
  await expect(sugestao).toHaveAttribute('data-confianca', 'nenhuma');
  await expect(sugestao).toContainText('Sem título em aberto com este valor');
  await expect(sugestao).not.toContainText('Compra no cartão');
  await expect(sugestao.getByRole('button', { name: /Confirmar baixa/ })).toHaveCount(0);
});

test('rodada 2: fatura de um dia de fechamento ANTIGO que cobre parte do ciclo novo bloqueia o Gerar e diz por que', async ({ page }) => {
  // O cartao fecha dia 20 hoje, mas ja existe fatura que fechou em 15/09 (dia antigo).
  await montar(page, {
    contas: [CAIXA, ITAU, CARTAO],
    agora: new Date('2026-09-21T15:00:00.000Z'),
    faturas: [{ ...FATURA, id: 'f-velha', fechamento: '2026-09-15', vencimento: '2026-09-25',
      paga_em: '2026-09-20T12:00:00Z', transferencia_id: 't0' }],
  });
  const geracoes = await registrarGeracoes(page);
  await page.goto('/empresa/contas');
  const bloco = page.locator('[data-bloco="cartao"]');
  // ANCORA POSITIVA: o motivo aparece, nomeando os dois fechamentos.
  await expect(bloco.locator('[data-ciclo-sobreposto]')).toContainText('fechou em 15/09');
  await expect(bloco.locator('[data-ciclo-sobreposto]')).toContainText('fechou em 20/09');
  await expect(bloco.locator('[data-gerar-fatura]')).toHaveCount(0);
  expect(geracoes).toEqual([]);
});

test('rodada 3: duplo clique em CONFIRMAR BAIXA da sugestao gera UMA baixa', async ({ page }) => {
  await montar(page);
  const baixas: unknown[] = [];
  await page.route('**/rest/v1/rpc/baixar_titulo*', async (r) => {
    baixas.push(r.request().postDataJSON());
    await new Promise((ok) => setTimeout(ok, 400));
    await r.fulfill({ status: 200, contentType: 'application/json',
      body: JSON.stringify({ baixa_id: 'b1', saldo_restante: '0.00', efetivada: true }) });
  });
  await page.goto('/empresa/contas');
  const painel = await importar(page, 'extrato.ofx', OFX(ALUGUEL));
  const confirmar = painel.locator('[data-sugestao="FIT-001"]').getByRole('button', { name: /Confirmar baixa/ });
  await expect(confirmar).toBeEnabled();
  await confirmar.press('Enter');
  await confirmar.press('Enter');
  await expect.poll(() => baixas.length).toBe(1); // ANCORA POSITIVA
  await expect(painel.locator('[data-ja-conciliada="FIT-001"]')).toBeVisible();
  await page.waitForTimeout(500);
  expect(baixas).toHaveLength(1);
});
