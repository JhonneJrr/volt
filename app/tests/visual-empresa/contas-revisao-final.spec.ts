/**
 * OS CONSERTOS DA REVISAO FINAL DO BRANCH da fase Contas, na tela.
 *
 * C1 — a edicao inline do VALOR DE FACE gravava `transacoes.valor` direto, fora
 *      da porta de escrita e sem guarda nenhuma. Nao ha rede no banco: os
 *      gatilhos da 0067 moram em `titulo_baixas`, nao em `transacoes`.
 * I2 — o aging do bloco 2 decidia a faixa de cada linha com o hoje de SAO PAULO
 *      fixo, enquanto os totais vinham da RPC, que usa `hoje_no_espaco`.
 * I3 — a guarda de periodo fechado lia CACHE VELHO (`ensureQueryData`), e
 *      `conciliacoes` esta fora do Realtime com `refetchOnWindowFocus: false`.
 * M2 — titulo em conta ARQUIVADA: a guarda so recebia as contas nao arquivadas.
 * M6 — o extrato CONGELAVA o instante na montagem, e na virada do dia seguia
 *      cortando em ontem enquanto o bloco 1 (apurado no banco a cada pedido) ja
 *      era de hoje: divergencia falsa entre os dois.
 * A3 — (revisao externa) trocar entrada/saida de titulo COM baixa nao tinha
 *      trava: o banco deriva o sinal de TODAS as baixas do `tipo` atual do
 *      titulo, entao a troca invertia dinheiro que ja andou, ate em periodo
 *      conciliado. Mesma ruling do face: com baixa, nao troca.
 *
 * Mesma rede mockada dos outros specs da fase (`helpers/contasMock`): sessao
 * falsa, `bloquearRestNaoMockado` primeiro, `numeric` como string.
 */
import { expect, test } from 'playwright/test';
import type { Page } from 'playwright/test';
import { CAIXA, EMPRESA, ITAU, USUARIO, montar } from '../helpers/contasMock';

/** Captura os PATCH em `transacoes` (a gravacao do face) e responde UM objeto,
 *  como o `.select().single()` do servico espera. */
async function registrarPatchDeTransacao(page: Page) {
  const patches: Record<string, unknown>[] = [];
  await page.route('**/rest/v1/transacoes*', async (r) => {
    if (r.request().method() !== 'PATCH') {
      await r.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
      return;
    }
    patches.push(r.request().postDataJSON() as Record<string, unknown>);
    await r.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'p2', espaco_id: EMPRESA, conta_id: 'c1', categoria_id: null, valor: '620.00', tipo: 'entrada',
        descricao: 'Venda de setembro', data: '2026-09-12', origem: 'manual', origem_metadata: null,
        boleto_url: null, efetivada: false, criado_por: USUARIO, setor_id: null, transferencia_id: null,
        fornecedor_id: null, criado_em: '', atualizado_em: '',
      }),
    });
  });
  return patches;
}

/** Conta a RPC `baixar_titulo` e responde sucesso. */
async function registrarBaixa(page: Page) {
  const chamadas: Record<string, unknown>[] = [];
  await page.route('**/rest/v1/rpc/baixar_titulo*', async (r) => {
    chamadas.push(r.request().postDataJSON() as Record<string, unknown>);
    await r.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ baixa_id: 'b1', saldo_restante: '0.00', efetivada: true }),
    });
  });
  return chamadas;
}

/** Uma conciliacao FECHADA da conta, ate `ate`. */
function fechada(conta: string, ate: string) {
  return {
    id: `k-${conta}`, espaco_id: EMPRESA, conta_id: conta, data_referencia: ate,
    saldo_do_banco: '9000.00', saldo_do_sistema: '9000.00',
    fechada_em: '2026-09-16T09:00:00Z', fechada_por: null, criado_em: '',
  };
}

// ── C1: o valor de FACE ─────────────────────────────────────────────────────

/**
 * `p1` tem baixa parcial (face 400, saldo 300) e `p2` nao tem baixa nenhuma
 * (face 500 = saldo 500) — e o que separa os dois casos numa tela so
 * (`?aba=conferir` lista os dois).
 */
test('C1: o face de titulo SEM baixa e editavel e grava pela porta; o de titulo COM baixa e so leitura', async ({ page }) => {
  await montar(page);
  const patches = await registrarPatchDeTransacao(page);
  await page.goto('/empresa/contas?aba=conferir');

  const bloco = page.locator('[data-bloco="titulos"]');
  const semBaixa = bloco.locator('li[data-id="p2"]');
  const comBaixa = bloco.locator('li[data-id="p1"]');
  // ANCORA POSITIVA: as duas linhas montaram, cada uma pelo SEU saldo.
  await expect(semBaixa.locator('[data-saldo]')).toHaveText('+ R$ 500,00');
  await expect(comBaixa.locator('[data-saldo]')).toHaveText('− R$ 300,00');

  //  CASO 2 — o titulo COM baixa nao tem celula de face: tem o face em texto e
  //  o motivo, em linguagem de gente.
  await expect(comBaixa.getByLabel('Valor de face de Aluguel')).toHaveCount(0);
  const travada = comBaixa.locator('[data-face-travada]');
  await expect(travada).toContainText('R$ 400,00');
  await expect(travada).toContainText('já tem baixa; estorne antes de corrigir o valor');

  //  CASO 1 — o titulo SEM baixa tem a celula, e ela grava.
  const celula = semBaixa.getByLabel('Valor de face de Venda de setembro');
  await expect(celula).toHaveCount(1);
  await celula.click();
  await semBaixa.getByLabel('Valor de face de Venda de setembro').fill('620,00');
  await semBaixa.getByLabel('Valor de face de Venda de setembro').press('Enter');

  await expect.poll(() => patches.length).toBe(1);
  expect(patches[0]).toEqual({ valor: 620 });
  //  E nada saiu para o titulo com baixa.
  expect(patches).toHaveLength(1);
});

test('C1: corrigir o face de titulo em periodo CONCILIADO e recusado -- e nao grava', async ({ page }) => {
  //  A conta `c1` esta fechada ate 15/09 e `p2` vence em 12/09: corrigir o face
  //  mexeria no saldo de um periodo ja conferido.
  await montar(page, { conciliacoes: [fechada('c1', '2026-09-15')] });
  const patches = await registrarPatchDeTransacao(page);
  await page.goto('/empresa/contas?aba=receber');

  const linha = page.locator('[data-bloco="titulos"] li[data-id="p2"]');
  // ANCORA POSITIVA: a celula existe (o titulo nao tem baixa)...
  const celula = linha.getByLabel('Valor de face de Venda de setembro');
  await expect(celula).toHaveCount(1);
  await celula.click();
  await linha.getByLabel('Valor de face de Venda de setembro').fill('620,00');
  await linha.getByLabel('Valor de face de Venda de setembro').press('Enter');

  // ...e a guarda recusou, com a frase de dominio.
  await expect(page.getByRole('alert').filter({ hasText: 'foi fechada até 15/09' })).toBeVisible();
  await page.waitForTimeout(300);
  expect(patches).toEqual([]);
});

// ── I3: a guarda decide sobre o que o banco diz AGORA ───────────────────────

test('I3: conciliacao fechada por OUTRO membro passa a bloquear sem recarregar a pagina', async ({ page }) => {
  //  A rota das conciliacoes muda de resposta NO MEIO da sessao — e o que
  //  acontece quando outra pessoa fecha a conciliacao noutra maquina.
  let fechadaAgora = false;
  await montar(page);
  await page.route('**/rest/v1/conciliacoes*', (r) =>
    r.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(fechadaAgora ? [fechada('c1', '2026-09-16')] : []),
    }),
  );
  const chamadas = await registrarBaixa(page);
  await page.goto('/empresa/contas?aba=conferir');

  const bloco = page.locator('[data-bloco="titulos"]');
  //  ANCORA POSITIVA: com nada fechado, o Conferir BAIXA.
  await bloco.locator('li[data-id="p2"]').getByRole('button', { name: 'Conferir' }).press('Enter');
  await expect.poll(() => chamadas.length).toBe(1);

  //  Outro membro fecha a conciliacao da conta `c1` ate hoje. A pagina NAO
  //  recarrega e `conciliacoes` esta fora do Realtime: so a guarda, indo ao
  //  banco na hora de decidir, enxerga isso.
  fechadaAgora = true;
  await bloco.locator('li[data-id="p1"]').getByRole('button', { name: 'Conferir' }).press('Enter');
  await expect(page.getByRole('alert').filter({ hasText: 'foi fechada até 16/09' })).toBeVisible();
  await page.waitForTimeout(300);
  //  A segunda baixa NAO saiu.
  expect(chamadas).toHaveLength(1);
});

// ── M2: titulo em conta ARQUIVADA ───────────────────────────────────────────

test('M2: titulo em conta ARQUIVADA nao trava o Conferir -- a guarda consulta a conta assim mesmo', async ({ page }) => {
  //  Arquivar tira a conta das listas, nao do passado: `p1` continua na view,
  //  com `conta_id = c1`, e continua ganhando "Conferir".
  await montar(page, { contas: [{ ...CAIXA, arquivada: true }, ITAU] });
  const conciliacoesPedidas: string[] = [];
  await page.route('**/rest/v1/conciliacoes*', (r) => {
    conciliacoesPedidas.push(new URL(r.request().url()).searchParams.get('conta_id') ?? '');
    return r.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
  });
  const chamadas = await registrarBaixa(page);
  await page.goto('/empresa/contas?aba=pagar');

  const linha = page.locator('[data-bloco="titulos"] li[data-id="p1"]');
  // ANCORA POSITIVA: a linha montou, com o saldo.
  await expect(linha.locator('[data-saldo]')).toHaveText('− R$ 300,00');
  //  A guarda ja pre-carregou a conta ARQUIVADA (e o que faz a leitura sincrona
  //  `avaliar` conhece-la em vez de responder "ainda conferindo" para sempre).
  await expect.poll(() => conciliacoesPedidas).toContain('eq.c1');

  await linha.getByRole('button', { name: 'Conferir' }).press('Enter');
  //  E a baixa sai, na conta do titulo.
  await expect.poll(() => chamadas.length).toBe(1);
  expect(chamadas[0]).toMatchObject({ p_transacao: 'p1', p_conta: 'c1', p_valor: 300, p_data: null });
  //  Nenhuma recusa de "ainda conferindo".
  await expect(page.getByRole('alert').filter({ hasText: 'Ainda conferindo' })).toHaveCount(0);
});

// ── I2: o aging classifica pelo hoje DO ESPACO ──────────────────────────────

/**
 * 23:30 UTC de 16/09: em Sao Paulo ainda e 16/09; em Toquio ja e 17/09.
 * O titulo vence em 16/09 — para o ESPACO (Toquio) ele venceu ONTEM
 * (`vencido_30`); para Sao Paulo ele vence HOJE (`vence_em_5`).
 * A RPC `titulos_por_faixa` apura no banco, por `hoje_no_espaco`: ela devolve
 * `vencido_30`. Classificar a LINHA pelo hoje de Sao Paulo a jogava para "fora
 * das faixas apuradas agora", ao lado de uma faixa do banco com ZERO linhas.
 */
test('I2: num espaco em Asia/Tokyo a LINHA cai na mesma faixa que o banco apurou', async ({ page }) => {
  await montar(page, {
    agora: new Date('2026-09-16T23:30:00.000Z'),
    titulos: [{ id: 'p9', tipo: 'saida', data: '2026-09-16', descricao: 'Boleto da virada', valor: 700 }],
  });
  await page.route('**/rest/v1/calendarios_expediente*', (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ fuso: 'Asia/Tokyo' }) }),
  );
  await page.route('**/rest/v1/rpc/titulos_por_faixa*', async (r) => {
    const { p_tipo } = r.request().postDataJSON() as { p_tipo?: string };
    await r.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(p_tipo === 'saida' ? [{ faixa: 'vencido_30', quantidade: 1, total: '700.00' }] : []),
    });
  });
  await page.goto('/empresa/contas?aba=pagar');

  const bloco = page.locator('[data-bloco="titulos"]');
  // ANCORA POSITIVA: a faixa do BANCO montou, com a contagem e o total dele...
  //  O primeiro `<h3>` do bloco e o cabecalho da FAIXA (`FaixaDeAging`); os
  //  seguintes sao os dias dentro da lista.
  await expect(bloco.getByRole('heading', { level: 3 }).first()).toContainText('Vencido há até 30 dias · 1 título');
  await expect(bloco.getByTestId('total-a-pagar')).toHaveText('R$ 700,00');
  // ...e a LINHA esta dentro dela: nem "fora das faixas", nem faixa sem linhas.
  await expect(bloco.locator('li[data-id="p9"]')).toBeVisible();
  await expect(bloco.locator('[data-faixa-sem-linhas]')).toHaveCount(0);
  await expect(bloco.getByRole('heading', { name: 'Fora das faixas apuradas agora' })).toHaveCount(0);
});

// ── M6: o extrato acompanha a virada do dia ─────────────────────────────────

/**
 * O extrato pegava o instante com um `useState(() => new Date())` — congelado
 * na montagem. Uma aba deixada aberta atravessava a meia-noite cortando o
 * extrato em ONTEM, enquanto `posicao_de_caixa` (que o banco apura a cada
 * pedido) ja respondia por HOJE — e o cruzamento acusava divergencia que nao
 * existia. `useHojeDoEspaco` reconfere no foco e a cada minuto.
 */
test('M6: a aba aberta na virada do dia passa a cortar o extrato no dia NOVO do espaco', async ({ page }) => {
  // 23:58 de 16/09 em Sao Paulo (o fuso padrao do mock).
  await montar(page, { agora: new Date('2026-09-17T02:58:00.000Z'), saldoDoLivro: '1200.00' });
  await page.goto('/empresa/contas');

  const extrato = page.locator('[data-bloco="extrato"]');
  const corte = extrato.locator('[data-saldo-final] time');
  // ANCORA POSITIVA: o extrato montou e corta em 16/09, com o numero do banco.
  await expect(extrato.locator('[data-saldo-final] [data-saldo-valor]')).toHaveText('R$ 1.200,00');
  await expect(corte).toHaveAttribute('datetime', '2026-09-16');
  await expect(extrato.locator('[data-extrato-diverge-do-bloco-1]')).toHaveCount(0);

  // Vira o dia no espaco (00:05 de 17/09) e a janela volta ao foco.
  await page.clock.setFixedTime(new Date('2026-09-17T03:05:00.000Z'));
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));

  // O corte acompanha; e nada de divergencia falsa contra o bloco 1.
  await expect(corte).toHaveAttribute('datetime', '2026-09-17');
  await expect(extrato.locator('[data-extrato-diverge-do-bloco-1]')).toHaveCount(0);
});

// ── A3 (revisao externa): o TIPO de titulo com baixa nao se troca ────────────

/**
 * A releitura do saldo que a PORTA guardada faz na hora de gravar
 * (`listarSaldosDeTitulos` -> `id=in.(...)`), com o estado mudavel NO MEIO da
 * sessao. Os outros pedidos da view seguem para o mock de `montar`
 * (`route.fallback()`). Devolve os ids pedidos, para provar que a releitura
 * aconteceu.
 */
async function controlarAReleituraDoSaldo(page: Page, estado: () => 'igual' | 'baixado' | 'sumiu') {
  const releituras: string[] = [];
  await page.route('**/rest/v1/titulos_em_aberto*', async (r) => {
    const id = new URL(r.request().url()).searchParams.get('id') ?? '';
    if (!id.startsWith('in.(')) return r.fallback();
    releituras.push(id);
    const agora = estado();
    if (agora === 'igual') return r.fallback();
    const corpo =
      agora === 'sumiu'
        ? []
        : [{
            id: 'p2', espaco_id: EMPRESA, setor_id: null, conta_id: 'c1', tipo: 'entrada', data: '2026-09-12',
            descricao: 'Venda de setembro', valor: '500.00', saldo: '200.00', efetivada: false,
            fornecedor_id: null, transferencia_id: null,
          }];
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(corpo) });
  });
  return releituras;
}

test('A3: o tipo de titulo SEM baixa troca pela porta guardada; o de titulo COM baixa e so leitura, com o motivo', async ({ page }) => {
  await montar(page);
  const patches = await registrarPatchDeTransacao(page);
  const releituras = await controlarAReleituraDoSaldo(page, () => 'igual');
  await page.goto('/empresa/contas?aba=conferir');

  const bloco = page.locator('[data-bloco="titulos"]');
  const semBaixa = bloco.locator('li[data-id="p2"]');
  const comBaixa = bloco.locator('li[data-id="p1"]');
  // ANCORA POSITIVA: as duas linhas montaram, cada uma pelo SEU saldo.
  await expect(semBaixa.locator('[data-saldo]')).toHaveText('+ R$ 500,00');
  await expect(comBaixa.locator('[data-saldo]')).toHaveText('− R$ 300,00');

  //  O titulo COM baixa (face 400, saldo 300) nao tem botao de tipo: tem o icone
  //  fechado e o motivo, em texto de dominio.
  await expect(comBaixa.getByRole('button', { name: /Marcar como/ })).toHaveCount(0);
  await expect(comBaixa.locator('[data-tipo-fechado]')).toHaveCount(1);
  await expect(comBaixa.locator('[data-tipo-travado]')).toContainText('já tem baixa; estorne antes de trocar entrada e saída');

  //  O titulo SEM baixa (entrada) tem o botao, e ele grava -- pela porta, que
  //  RELEU o saldo antes (e a releitura bate com a tela, entao passa).
  const botao = semBaixa.getByRole('button', { name: 'Marcar como saída' });
  await expect(botao).toHaveCount(1);
  await botao.click();
  await expect.poll(() => patches.length).toBe(1);
  //  UM PATCH so, com o tipo e a categoria limpa JUNTOS -- nada de segundo PATCH
  //  pelo CRUD generico, e nada de `valor`.
  await page.waitForTimeout(300);
  expect(patches).toEqual([{ tipo: 'saida', categoria_id: null }]);
  expect(releituras.length).toBeGreaterThanOrEqual(1);
  expect(releituras.every((r) => r === 'in.(p2)')).toBe(true);
});

test('A3: baixa que entrou DEPOIS do desenho -- a porta relê o saldo e RECUSA a troca de tipo', async ({ page }) => {
  await montar(page);
  const patches = await registrarPatchDeTransacao(page);
  //  A corrida real: quando a pagina desenhou, `p2` nao tinha baixa (o botao
  //  abriu); no meio, outro membro baixou R$ 300,00 (saldo 200 de face 500).
  let jaBaixaram = false;
  const releituras = await controlarAReleituraDoSaldo(page, () => (jaBaixaram ? 'baixado' : 'igual'));
  await page.goto('/empresa/contas?aba=receber');

  const linha = page.locator('[data-bloco="titulos"] li[data-id="p2"]');
  // ANCORA POSITIVA: o botao foi oferecido, com o saldo da tela.
  await expect(linha.locator('[data-saldo]')).toHaveText('+ R$ 500,00');
  const botao = linha.getByRole('button', { name: 'Marcar como saída' });
  await expect(botao).toHaveCount(1);

  jaBaixaram = true;
  await botao.click();

  //  A recusa vem com a frase de dominio, a partir da releitura...
  await expect(page.getByRole('alert').filter({ hasText: 'já tem baixa; estorne antes de trocar entrada e saída' })).toBeVisible();
  expect(releituras).toEqual(['in.(p2)']);
  //  ...e NADA foi gravado.
  await page.waitForTimeout(300);
  expect(patches).toEqual([]);
});

test('A3: saldo DESCONHECIDO na hora de gravar (a view nao devolveu a linha) -- a porta recusa, nao adivinha', async ({ page }) => {
  await montar(page);
  const patches = await registrarPatchDeTransacao(page);
  let sumiu = false;
  await controlarAReleituraDoSaldo(page, () => (sumiu ? 'sumiu' : 'igual'));
  await page.goto('/empresa/contas?aba=receber');

  const linha = page.locator('[data-bloco="titulos"] li[data-id="p2"]');
  // ANCORA POSITIVA: o botao existe enquanto o saldo e conhecido.
  const botao = linha.getByRole('button', { name: 'Marcar como saída' });
  await expect(botao).toHaveCount(1);

  sumiu = true;
  await botao.click();
  await expect(page.getByRole('alert').filter({ hasText: 'ainda não sei quanto já foi baixado' })).toBeVisible();
  await page.waitForTimeout(300);
  expect(patches).toEqual([]);
});

test('A3: trocar o tipo de titulo em periodo CONCILIADO e recusado pela guarda -- e nao grava', async ({ page }) => {
  //  A conta `c1` esta fechada ate 15/09 e `p2` vence em 12/09: trocar o tipo
  //  inverteria o sinal de um periodo ja conferido.
  await montar(page, { conciliacoes: [fechada('c1', '2026-09-15')] });
  const patches = await registrarPatchDeTransacao(page);
  await page.goto('/empresa/contas?aba=receber');

  const linha = page.locator('[data-bloco="titulos"] li[data-id="p2"]');
  // ANCORA POSITIVA: o botao existe (o titulo nao tem baixa)...
  const botao = linha.getByRole('button', { name: 'Marcar como saída' });
  await expect(botao).toHaveCount(1);
  await botao.click();

  // ...e a guarda recusou, com a frase de dominio.
  await expect(page.getByRole('alert').filter({ hasText: 'foi fechada até 15/09' })).toBeVisible();
  await page.waitForTimeout(300);
  expect(patches).toEqual([]);
});
