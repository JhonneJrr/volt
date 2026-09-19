/**
 * Blocos 1, 2 e 3 da tela unica de Contas (fase Contas, setor 12): posicao de
 * caixa (`12.5`), titulos por faixa (`12.1`/`12.3`) e extrato da conta
 * (`12.4`).
 *
 * REGRA DURA DO PROJETO: sessao FALSA em localStorage, nenhuma rede real, e
 * `**\/auth/v1/signup` jamais alcancado. `bloquearRestNaoMockado` e a PRIMEIRA
 * rota registrada: todo `/rest/v1/` que nenhum mock atendeu e abortado, e a
 * lista do que escapou fica em `escapou` para o teste olhar.
 *
 * Os `numeric` chegam como STRING, igual ao PostgREST (convencao de
 * `financeiroLinhas.ts`): um mock em `number` esconderia a conversao.
 */
import { expect, test } from 'playwright/test';
import type { Page } from 'playwright/test';
import {
  bloquearRestNaoMockado,
  interceptarPerfilAcesso,
  interceptarRest,
  interceptarTitulosEmAberto,
} from '../visual/helpers/mock-rest';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';
import { mockarVinculoDoDono } from '../helpers/vinculoDoDono';

const EMPRESA = 'empresa-contas-blocos';
const USUARIO = 'usuario-blocos';

const POSICAO = [
  { conta_id: 'c1', nome: 'Caixa',   tipo: 'carteira', saldo_efetivado: '1200.00', saldo_projetado: '900.00',  entra_no_total: true },
  { conta_id: 'c2', nome: 'Itaú PJ', tipo: 'banco',    saldo_efetivado: '8000.00', saldo_projetado: '7400.00', entra_no_total: true },
];

const CONTAS = [
  { id: 'c1', espaco_id: EMPRESA, nome: 'Caixa', tipo: 'carteira', instituicao: null, icone: 'wallet',
    cor: '#6d5efc', saldo_inicial: '0.00', incluir_no_saldo_geral: true, arquivada: false, criado_em: '', atualizado_em: '' },
];

async function montar(page: Page, escapou: string[] = []) {
  await bloquearRestNaoMockado(page, (u) => escapou.push(u));
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [{ id: EMPRESA, nome: 'Empresa Blocos', pessoal: false }]);
  await mockarVinculoDoDono(page, USUARIO);
  for (const tabela of ['contas', 'categorias', 'setores', 'transacoes']) {
    await interceptarRest(page, tabela, tabela === 'contas' ? CONTAS : []);
  }
  //  O shell pergunta onde a pessoa gere pessoas (nav). Nada a ver com Contas.
  await page.route('**/rest/v1/rpc/espacos_onde_posso*', (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await page.route('**/rest/v1/rpc/posicao_de_caixa*', (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(POSICAO) }),
  );
  await page.route('**/rest/v1/rpc/titulos_por_faixa*', (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await page.route('**/rest/v1/titulos_em_aberto*', (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await injetarSessaoFake(page, USUARIO);
}

test('12.1/12.5: o bloco 1 carimba CADA numero com a hora da apuracao', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-09-16T10:42:00.000Z'));
  const escapou: string[] = [];
  await montar(page, escapou);
  await page.goto('/empresa/contas');

  const bloco = page.locator('[data-bloco="posicao"]');
  await expect(bloco).toBeVisible();

  // ANCORA POSITIVA: o bloco tem numeros de verdade, vindos da RPC.
  const numeros = bloco.locator('[data-valor]');
  await expect(numeros).not.toHaveCount(0);
  await expect(bloco).toContainText('Itaú PJ');
  // O consolidado e a soma das linhas da RPC, convertidas de string.
  await expect(numeros.first()).toHaveText('R$ 9.200,00');

  // 🔴 A prova que o teste de fumaca NAO da: um carimbo por numero, nem um a
  // menos. Comparar as duas contagens e o que distingue "tem carimbo" de "tem
  // um carimbo solto no cabecalho do bloco".
  const carimbos = bloco.locator('time[data-carimbo]');
  await expect(carimbos).toHaveCount(await numeros.count());
  // E o carimbo diz a HORA, nao so o dia -- a do relogio fixado, em Sao Paulo.
  await expect(carimbos.first()).toHaveText('16/09 · 07:42');
  await expect(carimbos.first()).toHaveAttribute('datetime', /^\d{4}-\d{2}-\d{2}T/);
  // Nada saiu sem mock (a ancora positiva acima prova que a tela montou).
  expect(escapou).toEqual([]);
});

/**
 * Regra 4 do orquestrador: ERRO NUNCA VIRA R$ 0. Uma RPC que falha e uma tela
 * que mostra "R$ 0,00" dizem a mesma coisa a quem vai pagar -- "nao ha
 * dinheiro" --, e so uma delas e verdade.
 */
test('12.5: a posicao que falha mostra ERRO, nunca R$ 0,00', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-09-16T10:42:00.000Z'));
  await montar(page);
  // Registrada DEPOIS de `montar`: o Playwright prioriza a ultima rota.
  await page.route('**/rest/v1/rpc/posicao_de_caixa*', (r) =>
    r.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"falhou"}' }),
  );
  await page.goto('/empresa/contas');

  const bloco = page.locator('[data-bloco="posicao"]');
  // ANCORA POSITIVA: o bloco montou e diz que falhou.
  await expect(bloco.getByRole('alert')).toContainText('Não consegui apurar a posição de caixa');
  // ...e SO ENTAO: nenhum numero, e nenhum zero fabricado.
  await expect(bloco.locator('[data-valor]')).toHaveCount(0);
  await expect(bloco).not.toContainText('R$ 0,00');
});

// ── Bloco 2: titulos por faixa, o que era Pendencias ─────────────────────────

/**
 * 🔴 AS LINHAS SAO DA VIEW `titulos_em_aberto`, NAO DE `transacoes`.
 * A tela le `saldo` e `conta_id` de cada titulo, e `saldo` so existe na view --
 * em `transacoes` ha `valor`, que e o valor de FACE.
 *
 * `p1` tem baixa parcial (face 300, saldo 200) DE PROPOSITO: e a unica forma
 * de o teste distinguir "leu o saldo" de "leu o valor".
 *
 * Relogio fixo em 16/09 (Sao Paulo): p1 vence 10/09 (6 dias atras,
 * `vencido_30`) e p2 vence 20/09 (em 4 dias, `vence_em_5`) -- as faixas da RPC
 * abaixo sao as que o banco daria para essas datas.
 */
const EM_ABERTO = [
  { id: 'p1', tipo: 'saida' as const, data: '2026-09-10', descricao: 'Aluguel', valor: 300, saldo: 200 },
  { id: 'p2', tipo: 'entrada' as const, data: '2026-09-20', descricao: 'Venda de setembro', valor: 500, saldo: 500 },
];

/** O que a RPC `titulos_por_faixa` devolve para cada `p_tipo`. Os totais sao
 *  os do SALDO -- 200 e 500 --, nunca os do face; o `numeric` chega string. */
const FAIXAS: Record<string, Array<{ faixa: string; quantidade: number; total: string }>> = {
  saida: [{ faixa: 'vencido_30', quantidade: 1, total: '200.00' }],
  entrada: [{ faixa: 'vence_em_5', quantidade: 1, total: '500.00' }],
};

async function mockarPendentes(page: Page, faixasChamadas: string[] = []) {
  // Mock filtro-aware (helper da T16): cada sub-aba precisa pedir o filtro certo.
  await interceptarTitulosEmAberto(page, EM_ABERTO);
  await page.route('**/rest/v1/rpc/titulos_por_faixa*', async (route) => {
    const corpo = route.request().postDataJSON() as { p_tipo?: string };
    faixasChamadas.push(corpo.p_tipo ?? '?');
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(FAIXAS[corpo.p_tipo ?? ''] ?? []),
    });
  });
}

test('12.1/12.3: o bloco 2 preserva os tres totalizadores e o total geral da sub-aba, pelo SALDO', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-09-16T10:42:00.000Z'));
  const escapou: string[] = [];
  await montar(page, escapou);
  await mockarPendentes(page);
  await page.goto('/empresa/contas');

  const bloco = page.locator('[data-bloco="titulos"]');
  await expect(bloco).toBeVisible();
  // A ancora que as specs herdadas usam como "a tela carregou".
  await expect(page.locator('[data-pendencias]')).toBeVisible();

  // Os TRES totalizadores, com os `data-testid` de Pendencias. 🔴 SAO DO SALDO:
  // "a pagar" e R$ 200,00 (o que ainda se deve), nao R$ 300,00 (o face).
  await expect(page.getByTestId('pendencias-total-a-pagar')).toHaveText('R$ 200,00');
  await expect(page.getByTestId('pendencias-total-a-receber')).toHaveText('R$ 500,00');
  await expect(page.getByTestId('pendencias-total-liquido')).toHaveText('R$ 300,00');

  // Sub-aba default = Pagar, com o total geral dela.
  await expect(page.getByRole('tab', { name: 'Pagar' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('total-a-pagar')).toHaveText('R$ 200,00');
  // A faixa de aging continua sendo desenhada por `FaixaDeAging` (h3).
  await expect(bloco.getByRole('heading', { level: 3 }).first()).toContainText('1 título');

  // A LINHA tambem mostra o saldo -- e diz o face ao lado, porque a baixa foi parcial.
  const linha = bloco.locator('li[data-id="p1"]');
  await expect(linha.locator('[data-saldo]')).toHaveText('− R$ 200,00');
  await expect(linha).toContainText('R$ 300,00');
  expect(escapou).toEqual([]);
});

test('12.1/12.3: o bloco 2 le titulos_por_faixa e a view -- nunca `transacoes` pendente', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-09-16T10:42:00.000Z'));
  await montar(page);
  const faixas: string[] = [];
  await mockarPendentes(page, faixas);

  // Registra TODA leitura de `transacoes` que a tela fizer.
  const transacoes: string[] = [];
  await page.route('**/rest/v1/transacoes*', async (r) => {
    transacoes.push(r.request().url());
    await r.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
  });

  await page.goto('/empresa/contas?aba=pagar');
  await expect(page.locator('[data-bloco="titulos"]')).toBeVisible();

  // ANCORA POSITIVA: a RPC do aging FOI chamada, para os dois tipos...
  await expect.poll(() => [...new Set(faixas)].sort()).toEqual(['entrada', 'saida']);
  await expect(page.getByTestId('total-a-pagar')).toHaveText('R$ 200,00');
  // ...e SO ENTAO: ninguem pediu `transacoes` pendentes para montar as faixas.
  expect(transacoes.filter((u) => u.includes('efetivada=eq.false'))).toEqual([]);
});

test('12.1: a sub-aba vive na URL (?aba=) e sobrevive a um reload', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-09-16T10:42:00.000Z'));
  await montar(page);
  await mockarPendentes(page);

  await page.goto('/empresa/contas?aba=receber');
  await expect(page.getByRole('tab', { name: 'Receber' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('total-a-receber')).toHaveText('R$ 500,00');

  await page.reload();
  // ANCORA POSITIVA do reload: a pagina montou de novo...
  await expect(page.locator('[data-bloco="titulos"]')).toBeVisible();
  // ...e a sub-aba continua a mesma, porque o estado mora em `?aba=`.
  await expect(page.getByRole('tab', { name: 'Receber' })).toHaveAttribute('aria-selected', 'true');

  // Trocar pelo clique grava a URL.
  await page.getByRole('tab', { name: 'Conferir' }).click();
  await expect(page).toHaveURL(/aba=conferir/);
  await expect(page.getByRole('tab', { name: 'Conferir' })).toHaveAttribute('aria-selected', 'true');
  // 🔴 R$ 700,00 = 200 + 500, os SALDOS. O brief da T21 dizia R$ 800,00, que e
  // 300 + 500 -- a soma dos valores de FACE; cravar 800 aqui selaria como
  // contrato exatamente o defeito que esta fase existe para tirar.
  await expect(page.getByTestId('total-a-conferir')).toHaveText('R$ 700,00');
});

/** Regra 4 do orquestrador, no bloco 2: a RPC que falha nao vira R$ 0,00. */
test('12.1/12.3: totalizador cuja RPC falhou diz indisponivel, nunca R$ 0,00', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-09-16T10:42:00.000Z'));
  await montar(page);
  await mockarPendentes(page);
  await page.route('**/rest/v1/rpc/titulos_por_faixa*', (r) =>
    r.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"falhou"}' }),
  );
  await page.goto('/empresa/contas');

  const bloco = page.locator('[data-bloco="titulos"]');
  // ANCORA POSITIVA: o bloco montou e o painel diz que falhou.
  await expect(bloco.getByRole('alert')).toContainText('Não consegui carregar agora');
  await expect(page.getByTestId('pendencias-total-a-pagar')).toHaveText('indisponível');
  await expect(page.getByTestId('pendencias-total-liquido')).toHaveText('indisponível');
  // ...e SO ENTAO: nenhum zero fabricado no bloco.
  await expect(bloco).not.toContainText('R$ 0,00');
});
