/**
 * Os dialogos da tela de Contas (fase Contas, T22): baixa completa (`12.1`/
 * `12.3`) e transferencia entre contas (`12.5`). O de pagamento de fatura
 * mora em `contas-blocos-4-5-6.spec.ts`, junto do bloco do cartao.
 *
 * Estado na URL (`?baixa=<id>`, `?transferencia=1`): o teste abre o dialogo
 * pelo deep link, sem simular ponteiro. Relogio fixo: hoje do espaco = 16/09.
 */
import { expect, test } from 'playwright/test';
import type { Page } from 'playwright/test';
import { CAIXA, CARTAO, EMPRESA, ITAU, mockarVinculo, montar } from '../helpers/contasMock';

async function registrar(page: Page, rpc: string, corpo: unknown) {
  const chamadas: Record<string, unknown>[] = [];
  await page.route(`**/rest/v1/rpc/${rpc}*`, async (r) => {
    chamadas.push(r.request().postDataJSON());
    await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(corpo) });
  });
  return chamadas;
}

const BAIXA_OK = { baixa_id: 'b1', saldo_restante: '0.00', efetivada: true };
const TRANSF_OK = { transferencia_id: 't1', saida_id: 's1', entrada_id: 'e1' };

// ── DialogoDeBaixa ───────────────────────────────────────────────────────────

test('12.1: o dialogo de baixa sugere o SALDO (300), nunca o face (400)', async ({ page }) => {
  await montar(page);
  await page.goto('/empresa/contas?aba=pagar&baixa=p1');
  const dialogo = page.getByRole('dialog', { name: 'Dar baixa' });
  await expect(dialogo).toContainText('Aluguel'); // ancora
  await expect(dialogo.locator('[data-saldo-do-titulo]')).toHaveText('R$ 300,00');
  await expect(dialogo.getByLabel('Valor (R$)')).toHaveValue('300,00');
  await expect(dialogo.getByLabel('Conta')).toHaveValue('c1');
  // A data padrao e o hoje DO ESPACO, e o teto tambem.
  await expect(dialogo.getByLabel('Data da baixa')).toHaveValue('2026-09-16');
  await expect(dialogo.getByLabel('Data da baixa')).toHaveAttribute('max', '2026-09-16');
});

test('12.1: a baixa completa manda juros, multa e desconto -- e o desconto ABATE', async ({ page }) => {
  await montar(page);
  const chamadas = await registrar(page, 'baixar_titulo', BAIXA_OK);
  await page.goto('/empresa/contas?aba=pagar&baixa=p1');

  const dialogo = page.getByRole('dialog', { name: 'Dar baixa' });
  await expect(dialogo).toContainText('Aluguel'); // ancora
  await dialogo.getByLabel('Valor (R$)').fill('250,00');
  await dialogo.getByLabel('Desconto (R$)').fill('50,00');
  await dialogo.getByLabel('Juros (R$)').fill('10,00');
  // Desconto abate (300 - 250 - 50 = 0); juros nao abate, mas anda na conta (260).
  await expect(dialogo.locator('[data-saldo-depois]')).toHaveText('R$ 0,00');
  await expect(dialogo.locator('[data-anda-na-conta]')).toContainText('R$ 260,00');
  await dialogo.getByRole('button', { name: 'Registrar baixa' }).press('Enter');

  await expect.poll(() => chamadas.length).toBe(1);
  expect(chamadas[0]).toMatchObject({
    p_transacao: 'p1', p_valor: 250, p_desconto: 50, p_juros: 10, p_multa: 0,
    p_data: '2026-09-16', p_conta: 'c1', p_origem: 'manual', p_fitid: null,
  });
  // Sucesso fecha e limpa a URL.
  await expect(dialogo).toHaveCount(0);
  await expect(page).not.toHaveURL(/baixa=/);
});

test('12.1: data DEPOIS de hoje e recusada na tela -- baixa e dinheiro que ja andou', async ({ page }) => {
  await montar(page);
  const chamadas = await registrar(page, 'baixar_titulo', BAIXA_OK);
  await page.goto('/empresa/contas?aba=pagar&baixa=p1');
  const dialogo = page.getByRole('dialog', { name: 'Dar baixa' });
  await dialogo.getByLabel('Data da baixa').fill('2026-09-17');
  await dialogo.getByRole('button', { name: 'Registrar baixa' }).press('Enter');
  // ANCORA POSITIVA: a objecao aparece, com palavras...
  await expect(dialogo.getByRole('alert')).toContainText('não pode ser depois de hoje (16/09)');
  // ...e so por isso o vazio abaixo significa alguma coisa.
  expect(chamadas).toEqual([]);
});

test('12.1: valor mais desconto acima do saldo e recusado na tela', async ({ page }) => {
  await montar(page);
  const chamadas = await registrar(page, 'baixar_titulo', BAIXA_OK);
  await page.goto('/empresa/contas?aba=pagar&baixa=p1');
  const dialogo = page.getByRole('dialog', { name: 'Dar baixa' });
  await dialogo.getByLabel('Desconto (R$)').fill('10,00');
  await dialogo.getByRole('button', { name: 'Registrar baixa' }).press('Enter');
  await expect(dialogo.getByRole('alert')).toContainText('passa do saldo do título (R$ 300,00)');
  expect(chamadas).toEqual([]);
});

test('12.1: Esc fecha o dialogo de baixa e tira o parametro da URL', async ({ page }) => {
  await montar(page);
  await page.goto('/empresa/contas?aba=pagar&baixa=p1');
  const dialogo = page.getByRole('dialog', { name: 'Dar baixa' });
  await expect(dialogo).toBeVisible(); // ancora
  await expect(dialogo).toHaveAttribute('aria-modal', 'true');
  // O foco abre DENTRO do dialogo (no valor), nao no botao de fechar.
  await expect(dialogo.getByLabel('Valor (R$)')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialogo).toHaveCount(0);
  await expect(page).toHaveURL(/aba=pagar/);
  await expect(page).not.toHaveURL(/baixa=/);
});

test('12.1: sem o verbo baixar_titulo, o deep link NAO abre o dialogo', async ({ page }) => {
  await montar(page);
  //  Fase Hierarquia (Task 9): `/empresa/contas` exige `ver_contas` pela rota.
  //  O verbo entra no cargo mockado SO para a tela montar -- o verbo que este
  //  teste afirma ausente continua ausente.
  await mockarVinculo(page, { papel: 'financeiro', permissoes: ['ver_contas', 'lancar', 'editar_alheio'], escopo: 'tudo', setorId: null });
  await page.goto('/empresa/contas?aba=pagar&baixa=p1');
  // ANCORA POSITIVA: a tela montou, com o titulo na lista do bloco 2.
  await expect(page.locator('[data-bloco="titulos"] li[data-id="p1"]')).toBeVisible();
  await expect(page.getByRole('dialog', { name: 'Dar baixa' })).toHaveCount(0);
});

// ── DialogoDeTransferencia ──────────────────────────────────────────────────

test('12.5: "Transferir entre contas" do bloco 1 abre o dialogo (R6)', async ({ page }) => {
  await montar(page);
  await page.goto('/empresa/contas');
  await page.locator('[data-bloco="posicao"]').getByRole('button', { name: 'Transferir entre contas' }).press('Enter');
  await expect(page.getByRole('dialog', { name: 'Transferir entre contas' })).toBeVisible();
  await expect(page).toHaveURL(/transferencia=1/);
});

test('12.5: sem o verbo lancar, o bloco 1 NAO oferece transferir', async ({ page }) => {
  await montar(page);
  //  Fase Hierarquia (Task 9): `/empresa/contas` exige `ver_contas` pela rota.
  //  O verbo entra no cargo mockado SO para a tela montar -- o verbo que este
  //  teste afirma ausente continua ausente.
  await mockarVinculo(page, { papel: 'financeiro', permissoes: ['ver_contas', 'baixar_titulo', 'conciliar_banco'], escopo: 'tudo', setorId: null });
  await page.goto('/empresa/contas?transferencia=1');
  const bloco = page.locator('[data-bloco="posicao"]');
  await expect(bloco.locator('[data-valor]').first()).toHaveText('R$ 9.200,00'); // ancora
  await expect(bloco.getByRole('button', { name: 'Transferir entre contas' })).toHaveCount(0);
  await expect(page.getByRole('dialog', { name: 'Transferir entre contas' })).toHaveCount(0);
});

test('12.5: a transferencia manda as DUAS pernas numa RPC so', async ({ page }) => {
  await montar(page);
  const chamadas = await registrar(page, 'transferir_entre_contas', TRANSF_OK);
  await page.goto('/empresa/contas?transferencia=1');

  const dialogo = page.getByRole('dialog', { name: 'Transferir entre contas' });
  await expect(dialogo).toBeVisible(); // ancora
  await dialogo.getByLabel('Sai de').selectOption('c1');
  await dialogo.getByLabel('Entra em').selectOption('c2');
  await dialogo.getByLabel('Valor (R$)').fill('400,00');
  await expect(dialogo.locator('[data-previa-transferencia]')).toContainText('de Caixa e entra R$ 400,00 em Itaú PJ');
  await dialogo.getByRole('button', { name: 'Registrar as duas pernas' }).press('Enter');

  await expect.poll(() => chamadas.length).toBe(1);
  expect(chamadas[0]).toMatchObject({ p_origem: 'c1', p_destino: 'c2', p_valor: 400, p_data: '2026-09-16' });
  await expect(dialogo).toHaveCount(0);
});

test('12.5: origem igual a destino e RECUSADO na tela, antes de sair da maquina', async ({ page }) => {
  await montar(page);
  let bateu = false;
  await page.route('**/rest/v1/rpc/transferir_entre_contas*', async (r) => {
    bateu = true;
    await r.abort();
  });
  await page.goto('/empresa/contas?transferencia=1');
  const dialogo = page.getByRole('dialog', { name: 'Transferir entre contas' });
  await dialogo.getByLabel('Sai de').selectOption('c1');
  await dialogo.getByLabel('Entra em').selectOption('c1');
  await dialogo.getByLabel('Valor (R$)').fill('400,00');
  await dialogo.getByRole('button', { name: 'Registrar as duas pernas' }).press('Enter');
  // ANCORA POSITIVA: a objecao aparece, com palavras...
  await expect(dialogo.getByRole('alert')).toContainText(/mesma conta/i);
  // ...e so por isso o `false` abaixo significa alguma coisa.
  expect(bateu).toBe(false);
});

// ── Rodada 1 ────────────────────────────────────────────────────────────────

const COMPRA_NO_CARTAO = { id: 'p4', tipo: 'saida' as const, data: '2026-09-10', descricao: 'Compra no cartão', valor: 120, conta_id: 'cc' };

test('I2: baixa com data dentro de conciliacao FECHADA da conta de destino e recusada', async ({ page }) => {
  await montar(page, {
    conciliacoes: [{
      id: 'k0', espaco_id: EMPRESA, conta_id: 'c1', data_referencia: '2026-09-15', saldo_do_banco: '9000.00',
      saldo_do_sistema: '9000.00', fechada_em: '2026-09-16T09:00:00Z', fechada_por: null, criado_em: '',
    }],
  });
  const chamadas = await registrar(page, 'baixar_titulo', BAIXA_OK);
  await page.goto('/empresa/contas?aba=pagar&baixa=p1');
  const dialogo = page.getByRole('dialog', { name: 'Dar baixa' });
  await dialogo.getByLabel('Data da baixa').fill('2026-09-15');
  await dialogo.getByRole('button', { name: 'Registrar baixa' }).press('Enter');
  // ANCORA POSITIVA: a objecao de dominio apareceu...
  await expect(dialogo.getByRole('alert')).toContainText('foi fechada até 15/09');
  expect(chamadas).toEqual([]);
  // ...e o dia seguinte ao fechamento passa (a trava nao e "tudo bloqueado").
  await dialogo.getByLabel('Data da baixa').fill('2026-09-16');
  await dialogo.getByRole('button', { name: 'Registrar baixa' }).press('Enter');
  await expect.poll(() => chamadas.length).toBe(1);
  expect(chamadas[0]).toMatchObject({ p_data: '2026-09-16', p_conta: 'c1' });
});

test('I3: o destino da baixa NUNCA e cartao -- cartao e passivo, nao caixa', async ({ page }) => {
  //  Titulo NORMAL (`p1`, conta `c1`) num espaco que TEM cartao: a lista de
  //  destinos oferece as contas de caixa e nunca o cartao.
  await montar(page, { contas: [CAIXA, ITAU, CARTAO] });
  await page.goto('/empresa/contas?aba=pagar&baixa=p1');
  const dialogo = page.getByRole('dialog', { name: 'Dar baixa' });
  const conta = dialogo.getByLabel('Conta');
  // ANCORA POSITIVA: as contas de caixa estao la...
  await expect(conta.locator('option[value="c1"]')).toHaveCount(1);
  await expect(conta.locator('option[value="c2"]')).toHaveCount(1);
  // ...e o cartao nao.
  await expect(conta.locator('option[value="cc"]')).toHaveCount(0);
  await expect(conta).toHaveValue('c1');
});

/**
 * 🔴 C2 da revisao final. Ate aqui, o diálogo aceitava baixar a compra do
 * cartao contra o Banco -- e a fatura do cartao soma o valor de FACE das
 * compras do ciclo (`0068`), entao o mesmo dinheiro saia DUAS vezes: uma na
 * baixa e outra no pagamento da fatura, que transfere o total dela.
 * Modelo de mercado: compra de cartao se paga PELA FATURA.
 */
test('C2: o dialogo RECUSA titulo de cartao e manda pagar pela fatura', async ({ page }) => {
  await montar(page, { contas: [CAIXA, ITAU, CARTAO], titulos: [COMPRA_NO_CARTAO] });
  const chamadas = await registrar(page, 'baixar_titulo', BAIXA_OK);
  await page.goto('/empresa/contas?aba=pagar&baixa=p4');
  const dialogo = page.getByRole('dialog', { name: 'Dar baixa' });
  // ANCORA POSITIVA: o dialogo abriu para ESTE titulo...
  await expect(dialogo).toContainText('Compra no cartão');
  // ...e diz, em texto de dominio, que o caminho e a fatura.
  const recusa = dialogo.locator('[data-baixa-de-cartao]');
  await expect(recusa).toContainText('Cartão Empresa');
  await expect(recusa).toContainText('fatura');
  // O formulario nem existe: nao ha destino para escolher, nem botao ativo.
  await expect(dialogo.getByLabel('Conta')).toHaveCount(0);
  await expect(dialogo.getByRole('button', { name: 'Registrar baixa' })).toBeDisabled();
  await page.waitForTimeout(300);
  expect(chamadas).toEqual([]);
});

/**
 * 🔴 I DA RODADA 2 — as DUAS provas que a reescrita do C2 tinha deixado cair:
 * a validacao "Escolha a conta" e uma baixa REAL com a conta escolhida a mao
 * (`p_conta: c2`). Elas moravam no antigo "I3: o destino da baixa NUNCA e
 * cartao", que passava por um titulo de CARTAO -- caminho que o C2 agora
 * RECUSA. O caminho que continua valendo e o do titulo cuja conta a tela NAO
 * conhece (arquivada fora da lista, apagada, de outro recorte): ele abre o
 * dialogo justamente para a pessoa escolher onde o dinheiro andou.
 */
const TITULO_SEM_CONTA_CONHECIDA = {
  id: 'p5', tipo: 'saida' as const, data: '2026-09-11',
  descricao: 'Boleto sem conta na lista', valor: 220, conta_id: 'c-sumida',
};

test('I rodada 2: titulo SEM conta conhecida exige "Escolha a conta", e a baixa sai na conta escolhida a mao', async ({
  page,
}) => {
  await montar(page, { contas: [CAIXA, ITAU], titulos: [TITULO_SEM_CONTA_CONHECIDA] });
  const chamadas = await registrar(page, 'baixar_titulo', BAIXA_OK);
  await page.goto('/empresa/contas?aba=pagar&baixa=p5');

  const dialogo = page.getByRole('dialog', { name: 'Dar baixa' });
  // ANCORA POSITIVA: o dialogo abriu para ESTE titulo, com o saldo dele...
  await expect(dialogo).toContainText('Boleto sem conta na lista');
  await expect(dialogo.locator('[data-saldo-do-titulo]')).toHaveText('R$ 220,00');
  const conta = dialogo.getByLabel('Conta');
  // ...e o destino comeca VAZIO, porque a conta do titulo nao esta na lista.
  await expect(conta).toHaveValue('');

  // PROVA 1 -- a validacao de tela: sem destino, nao sai nada.
  await dialogo.getByRole('button', { name: 'Registrar baixa' }).press('Enter');
  await expect(dialogo.getByRole('alert')).toContainText('Escolha a conta');
  expect(chamadas).toEqual([]);

  // PROVA 2 -- com a conta escolhida a mao, a baixa sai NELA.
  await conta.selectOption('c2');
  await expect(dialogo.getByRole('button', { name: 'Registrar baixa' })).toBeEnabled();
  await dialogo.getByRole('button', { name: 'Registrar baixa' }).press('Enter');
  await expect.poll(() => chamadas.length).toBe(1);
  expect(chamadas[0]).toMatchObject({ p_transacao: 'p5', p_conta: 'c2', p_valor: 220 });
});

test('I4: o Conferir de um clique chama baixar_titulo com o SALDO, data nula e a conta do titulo -- nunca PATCH', async ({ page }) => {
  await montar(page);
  const chamadas = await registrar(page, 'baixar_titulo', BAIXA_OK);
  const escritas: string[] = [];
  await page.route('**/rest/v1/transacoes*', async (r) => {
    if (r.request().method() !== 'GET') escritas.push(`${r.request().method()} ${r.request().url()}`);
    await r.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
  });
  await page.goto('/empresa/contas?aba=pagar');
  const linha = page.locator('[data-bloco="titulos"] li[data-id="p1"]');
  await linha.getByRole('button', { name: 'Conferir' }).press('Enter');
  await expect.poll(() => chamadas.length).toBe(1);
  expect(chamadas[0]).toEqual({
    p_transacao: 'p1', p_valor: 300, p_data: null, p_conta: 'c1',
    p_juros: 0, p_multa: 0, p_desconto: 0, p_origem: 'manual', p_fitid: null,
  });
  // 🔴 Ancora acima; e NENHUMA escrita direta em `transacoes` (o antigo efetivada: true).
  expect(escritas).toEqual([]);
});

test('C2: o Conferir de titulo de CARTAO recusa e manda pagar pela fatura -- nao abre o dialogo', async ({ page }) => {
  await montar(page, { contas: [CAIXA, ITAU, CARTAO], titulos: [COMPRA_NO_CARTAO] });
  const chamadas = await registrar(page, 'baixar_titulo', BAIXA_OK);
  await page.goto('/empresa/contas?aba=pagar');
  const linha = page.locator('[data-bloco="titulos"] li[data-id="p4"]');
  // ANCORA POSITIVA: a linha do titulo de cartao montou, com o saldo.
  await expect(linha.locator('[data-saldo]')).toHaveText('− R$ 120,00');
  await linha.getByRole('button', { name: 'Conferir' }).press('Enter');
  //  O aviso de dominio aparece...
  await expect(page.getByRole('alert').filter({ hasText: 'entra na fatura do cartão' })).toBeVisible();
  //  ...e NEM a baixa saiu, NEM o dialogo abriu (era ele que oferecia o caminho
  //  errado: baixar a compra contra o Banco).
  await expect(page).not.toHaveURL(/baixa=p4/);
  await expect(page.getByRole('dialog', { name: 'Dar baixa' })).toHaveCount(0);
  expect(chamadas).toEqual([]);
});

test('I4: "Registrar baixa..." na linha abre o dialogo completo daquele titulo', async ({ page }) => {
  await montar(page);
  await page.goto('/empresa/contas?aba=pagar');
  await page
    .locator('[data-bloco="titulos"] li[data-id="p1"]')
    .getByRole('button', { name: 'Registrar baixa de Aluguel' })
    .press('Enter');
  const dialogo = page.getByRole('dialog', { name: 'Dar baixa' });
  await expect(dialogo.locator('[data-saldo-do-titulo]')).toHaveText('R$ 300,00');
  await expect(page).toHaveURL(/baixa=p1/);
});

test('I4: deep link para titulo que NAO esta em aberto diz isso em palavras', async ({ page }) => {
  await montar(page);
  await page.goto('/empresa/contas?aba=pagar&baixa=nao-existe');
  const dialogo = page.getByRole('dialog', { name: 'Dar baixa' });
  await expect(dialogo.getByRole('alert')).toContainText('Este título não está em aberto');
  await expect(dialogo.getByRole('button', { name: 'Registrar baixa' })).toBeDisabled();
});

test('M6: transferencia com data depois de hoje e recusada -- as pernas nascem efetivadas', async ({ page }) => {
  await montar(page);
  const chamadas = await registrar(page, 'transferir_entre_contas', TRANSF_OK);
  await page.goto('/empresa/contas?transferencia=1');
  const dialogo = page.getByRole('dialog', { name: 'Transferir entre contas' });
  await expect(dialogo.getByLabel('Data')).toHaveAttribute('max', '2026-09-16');
  await dialogo.getByLabel('Valor (R$)').fill('400,00');
  await dialogo.getByLabel('Data').fill('2026-09-17');
  await dialogo.getByRole('button', { name: 'Registrar as duas pernas' }).press('Enter');
  await expect(dialogo.getByRole('alert')).toContainText('não pode ser depois de hoje (16/09)');
  expect(chamadas).toEqual([]);
});

test('M6: pagamento de fatura com data depois de hoje e recusado', async ({ page }) => {
  await montar(page, {
    contas: [CAIXA, ITAU, CARTAO],
    faturas: [{ id: 'f1', espaco_id: EMPRESA, conta_id: 'cc', fechamento: '2026-09-20', vencimento: '2026-09-28',
      total: '1234.56', paga_em: null, transferencia_id: null, criado_em: '' }],
  });
  const chamadas = await registrar(page, 'pagar_fatura_de_cartao', TRANSF_OK);
  await page.goto('/empresa/contas?pagarFatura=f1');
  const dialogo = page.getByRole('dialog', { name: 'Pagar fatura' });
  await expect(dialogo.getByLabel('Data')).toHaveAttribute('max', '2026-09-16');
  await dialogo.getByLabel('Sai de').selectOption('c1');
  await dialogo.getByLabel('Data').fill('2026-09-17');
  await dialogo.getByRole('button', { name: 'Pagar fatura' }).press('Enter');
  await expect(dialogo.getByRole('alert')).toContainText('não pode ser depois de hoje (16/09)');
  expect(chamadas).toEqual([]);
});

test('M7: pagina aberta de um dia para o outro -- ao voltar o foco, o hoje do espaco vira o dia novo', async ({ page }) => {
  // 23:58 de 16/09 em Sao Paulo.
  await montar(page, { agora: new Date('2026-09-17T02:58:00.000Z') });
  await page.goto('/empresa/contas?transferencia=1');
  const dialogo = page.getByRole('dialog', { name: 'Transferir entre contas' });
  await expect(dialogo.getByLabel('Data')).toHaveValue('2026-09-16'); // ancora: ainda e 16
  // Vira o dia no espaco (00:05 de 17/09) e a janela volta ao foco.
  await page.clock.setFixedTime(new Date('2026-09-17T03:05:00.000Z'));
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(dialogo.getByLabel('Data')).toHaveValue('2026-09-17');
  await expect(dialogo.getByLabel('Data')).toHaveAttribute('max', '2026-09-17');
});

// ── Rodada 2: a GUARDA UNICA de periodo conciliado, caminho por caminho ─────

/** Conciliacao FECHADA ate HOJE (16/09) na conta dada: o hoje do espaco cai dentro dela. */
function fechadaHoje(contaId: string) {
  return {
    id: `k-${contaId}`, espaco_id: EMPRESA, conta_id: contaId, data_referencia: '2026-09-16', saldo_do_banco: '0.00',
    saldo_do_sistema: '0.00', fechada_em: '2026-09-16T10:00:00Z', fechada_por: null, criado_em: '',
  };
}

/** `conciliacoes` filtro-aware por `conta_id`: a guarda pede conta a conta. */
async function mockarConciliacoesPorConta(page: Page, porConta: Record<string, unknown[]>) {
  await page.route('**/rest/v1/conciliacoes*', (r) => {
    const conta = (new URL(r.request().url()).searchParams.get('conta_id') ?? '').replace('eq.', '');
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(porConta[conta] ?? []) });
  });
}

test('rodada 2: o CONFERIR com data nula respeita conciliacao fechada HOJE -- nao baixa e diz por que', async ({ page }) => {
  await montar(page);
  await mockarConciliacoesPorConta(page, { c1: [fechadaHoje('c1')] });
  const chamadas = await registrar(page, 'baixar_titulo', BAIXA_OK);
  await page.goto('/empresa/contas?aba=pagar');
  await page.locator('[data-bloco="titulos"] li[data-id="p1"]').getByRole('button', { name: 'Conferir' }).press('Enter');
  // ANCORA POSITIVA: o aviso de dominio apareceu...
  await expect(page.getByRole('alert').filter({ hasText: 'foi fechada até 16/09' })).toBeVisible();
  // ...e a baixa NAO saiu.
  expect(chamadas).toEqual([]);
});

test('rodada 2: o INTERRUPTOR de pendencia passa pela mesma guarda', async ({ page }) => {
  await montar(page);
  await mockarConciliacoesPorConta(page, { c1: [fechadaHoje('c1')] });
  const chamadas = await registrar(page, 'baixar_titulo', BAIXA_OK);
  await page.goto('/empresa/contas?aba=pagar');
  await page.locator('[data-bloco="titulos"] li[data-id="p1"]').getByRole('switch', { name: 'Ainda não foi pago' }).press('Enter');
  await expect(page.getByRole('alert').filter({ hasText: 'foi fechada até 16/09' })).toBeVisible();
  expect(chamadas).toEqual([]);
});

test('rodada 2: sem conciliacao fechada, o mesmo Conferir BAIXA (a guarda nao trava tudo)', async ({ page }) => {
  await montar(page);
  await mockarConciliacoesPorConta(page, { c2: [fechadaHoje('c2')] });
  const chamadas = await registrar(page, 'baixar_titulo', BAIXA_OK);
  await page.goto('/empresa/contas?aba=pagar');
  await page.locator('[data-bloco="titulos"] li[data-id="p1"]').getByRole('button', { name: 'Conferir' }).press('Enter');
  await expect.poll(() => chamadas.length).toBe(1);
  expect(chamadas[0]).toMatchObject({ p_transacao: 'p1', p_conta: 'c1', p_data: null });
});

test('rodada 2: TRANSFERENCIA bloqueada quando a conta de DESTINO tem conciliacao fechada na data', async ({ page }) => {
  await montar(page);
  await mockarConciliacoesPorConta(page, { c2: [fechadaHoje('c2')] });
  const chamadas = await registrar(page, 'transferir_entre_contas', TRANSF_OK);
  await page.goto('/empresa/contas?transferencia=1');
  const dialogo = page.getByRole('dialog', { name: 'Transferir entre contas' });
  await dialogo.getByLabel('Sai de').selectOption('c1');
  await dialogo.getByLabel('Entra em').selectOption('c2');
  await dialogo.getByLabel('Valor (R$)').fill('400,00');
  await expect(dialogo.getByRole('button', { name: 'Registrar as duas pernas' })).toBeEnabled();
  await dialogo.getByRole('button', { name: 'Registrar as duas pernas' }).press('Enter');
  await expect(dialogo.getByRole('alert')).toContainText('conta Itaú PJ foi fechada até 16/09');
  expect(chamadas).toEqual([]);
});

test('rodada 2: PAGAMENTO de fatura bloqueado quando o CARTAO tem conciliacao fechada na data', async ({ page }) => {
  await montar(page, {
    contas: [CAIXA, ITAU, CARTAO],
    faturas: [{ id: 'f1', espaco_id: EMPRESA, conta_id: 'cc', fechamento: '2026-09-10', vencimento: '2026-09-28',
      total: '1234.56', paga_em: null, transferencia_id: null, criado_em: '' }],
  });
  await mockarConciliacoesPorConta(page, { cc: [fechadaHoje('cc')] });
  const chamadas = await registrar(page, 'pagar_fatura_de_cartao', TRANSF_OK);
  await page.goto('/empresa/contas?pagarFatura=f1');
  const dialogo = page.getByRole('dialog', { name: 'Pagar fatura' });
  await dialogo.getByLabel('Sai de').selectOption('c1');
  await expect(dialogo.getByRole('button', { name: 'Pagar fatura' })).toBeEnabled();
  await dialogo.getByRole('button', { name: 'Pagar fatura' }).press('Enter');
  await expect(dialogo.getByRole('alert')).toContainText('conta Cartão Empresa foi fechada até 16/09');
  expect(chamadas).toEqual([]);
});

test('rodada 2: o deep link busca o titulo ESPECIFICO (id=eq.), nao a lista', async ({ page }) => {
  await montar(page);
  const pedidos: string[] = [];
  page.on('request', (req) => {
    if (req.url().includes('/rest/v1/titulos_em_aberto')) pedidos.push(req.url());
  });
  await page.goto('/empresa/contas?aba=pagar&baixa=p1');
  await expect(page.getByRole('dialog', { name: 'Dar baixa' }).locator('[data-saldo-do-titulo]')).toHaveText('R$ 300,00');
  expect(pedidos.some((u) => u.includes('id=eq.p1'))).toBe(true);
});

test('rodada 2: deep link de titulo LIQUIDADO (efetivada) diz que nao esta em aberto', async ({ page }) => {
  await montar(page, {
    titulos: [{ id: 'p8', tipo: 'saida', data: '2026-09-01', descricao: 'Pago antes', valor: 100, saldo: 0, efetivada: true }],
  });
  await page.goto('/empresa/contas?aba=pagar&baixa=p8');
  const dialogo = page.getByRole('dialog', { name: 'Dar baixa' });
  await expect(dialogo.getByRole('alert')).toContainText('Este título não está em aberto');
});

// ── Rodada 3: DUPLO CLIQUE -- uma RPC so, nos seis caminhos ─────────────────

/** RPC LENTA (400ms): o segundo clique chega com a primeira ainda em voo. Conta os pedidos. */
async function registrarLento(page: Page, rpc: string, corpo: unknown) {
  const chamadas: Record<string, unknown>[] = [];
  await page.route(`**/rest/v1/rpc/${rpc}*`, async (r) => {
    chamadas.push(r.request().postDataJSON());
    await new Promise((ok) => setTimeout(ok, 400));
    await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(corpo) });
  });
  return chamadas;
}

/** Espera o fim da primeira escrita e confere que NAO houve segunda. */
async function umaSo(chamadas: unknown[], page: Page) {
  await expect.poll(() => chamadas.length).toBe(1); // ANCORA POSITIVA: a primeira saiu
  await page.waitForTimeout(700); // a janela em que a segunda sairia, se saisse
  expect(chamadas).toHaveLength(1);
}

test('rodada 3: duplo clique no CONFERIR gera UMA baixa', async ({ page }) => {
  await montar(page);
  const chamadas = await registrarLento(page, 'baixar_titulo', BAIXA_OK);
  await page.goto('/empresa/contas?aba=pagar');
  const conferir = page.locator('[data-bloco="titulos"] li[data-id="p1"]').getByRole('button', { name: 'Conferir' });
  await expect(conferir).toBeEnabled();
  await conferir.press('Enter');
  await conferir.press('Enter');
  await umaSo(chamadas, page);
});

test('rodada 3: duplo clique no INTERRUPTOR gera UMA baixa', async ({ page }) => {
  await montar(page);
  const chamadas = await registrarLento(page, 'baixar_titulo', BAIXA_OK);
  await page.goto('/empresa/contas?aba=pagar');
  const chave = page.locator('[data-bloco="titulos"] li[data-id="p1"]').getByRole('switch', { name: 'Ainda não foi pago' });
  await expect(chave).toBeEnabled();
  await chave.press('Enter');
  await chave.press('Enter');
  await umaSo(chamadas, page);
});

test('rodada 3: duplo clique em "Registrar baixa" do dialogo gera UMA baixa', async ({ page }) => {
  await montar(page);
  const chamadas = await registrarLento(page, 'baixar_titulo', BAIXA_OK);
  await page.goto('/empresa/contas?aba=pagar&baixa=p1');
  const botao = page.getByRole('dialog', { name: 'Dar baixa' }).getByRole('button', { name: 'Registrar baixa' });
  await expect(botao).toBeEnabled();
  await botao.press('Enter');
  await botao.press('Enter');
  await umaSo(chamadas, page);
});

test('rodada 3: duplo clique na TRANSFERENCIA gera UMA transferencia', async ({ page }) => {
  await montar(page);
  const chamadas = await registrarLento(page, 'transferir_entre_contas', TRANSF_OK);
  await page.goto('/empresa/contas?transferencia=1');
  const dialogo = page.getByRole('dialog', { name: 'Transferir entre contas' });
  await dialogo.getByLabel('Sai de').selectOption('c1');
  await dialogo.getByLabel('Entra em').selectOption('c2');
  await dialogo.getByLabel('Valor (R$)').fill('400,00');
  const botao = dialogo.getByRole('button', { name: 'Registrar as duas pernas' });
  await botao.press('Enter');
  await botao.press('Enter');
  await umaSo(chamadas, page);
});

test('rodada 3: duplo clique no PAGAMENTO de fatura gera UM pagamento', async ({ page }) => {
  await montar(page, {
    contas: [CAIXA, ITAU, CARTAO],
    faturas: [{ id: 'f1', espaco_id: EMPRESA, conta_id: 'cc', fechamento: '2026-09-10', vencimento: '2026-09-28',
      total: '1234.56', paga_em: null, transferencia_id: null, criado_em: '' }],
  });
  const chamadas = await registrarLento(page, 'pagar_fatura_de_cartao', TRANSF_OK);
  await page.goto('/empresa/contas?pagarFatura=f1');
  const dialogo = page.getByRole('dialog', { name: 'Pagar fatura' });
  await dialogo.getByLabel('Sai de').selectOption('c1');
  const botao = dialogo.getByRole('button', { name: 'Pagar fatura' });
  await botao.press('Enter');
  await botao.press('Enter');
  await umaSo(chamadas, page);
});
