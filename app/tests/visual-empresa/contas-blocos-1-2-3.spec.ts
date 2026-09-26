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
    cor: '#6d5efc', saldo_inicial: '1000.00', incluir_no_saldo_geral: true, arquivada: false, criado_em: '', atualizado_em: '' },
];

/**
 * `saldo_efetivado_da_conta('c1', ate)` do cenario do extrato: saldo inicial
 * 1000; +305 em 05/09 (direto); -105 em 12/09 (baixa de 100 + 5 de juros);
 * -40 em 25/09 (direto pre-datado, AGENDADO). Hoje e 16/09.
 */
function SALDO_DE_C1(ate: string): string {
  let centavos = 100000;
  if (ate >= '2026-09-05') centavos += 30500;
  if (ate >= '2026-09-12') centavos -= 10500;
  if (ate >= '2026-09-25') centavos -= 4000;
  return (centavos / 100).toFixed(2);
}

async function montar(page: Page, escapou: string[] = []) {
  await bloquearRestNaoMockado(page, (u) => escapou.push(u));
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [{ id: EMPRESA, nome: 'Empresa Blocos', pessoal: false }]);
  await mockarVinculoDoDono(page, USUARIO);
  for (const tabela of ['contas', 'categorias', 'setores', 'transacoes', 'titulo_baixas']) {
    await interceptarRest(page, tabela, tabela === 'contas' ? CONTAS : []);
  }
  //  O shell pergunta onde a pessoa gere pessoas (nav). Nada a ver com Contas.
  await page.route('**/rest/v1/rpc/espacos_onde_posso*', (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  //  O fuso do calendario padrao do espaco (rodada 3) -- a coluna que
  //  `hoje_no_espaco` le. `.maybeSingle()` pede OBJETO.
  await page.route('**/rest/v1/calendarios_expediente*', (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ fuso: 'America/Sao_Paulo' }) }),
  );
  //  O saldo efetivado de UMA conta ate uma data (rodada 2): o saldo anterior e
  //  o final do extrato. Filtro-aware em `p_ate`, `numeric` como string.
  await page.route('**/rest/v1/rpc/saldo_efetivado_da_conta*', async (r) => {
    const corpo = r.request().postDataJSON() as { p_conta?: string; p_ate?: string };
    await r.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(SALDO_DE_C1(corpo.p_ate ?? '')),
    });
  });
  await page.route('**/rest/v1/rpc/posicao_de_caixa*', (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(POSICAO) }),
  );
  await page.route('**/rest/v1/rpc/titulos_por_faixa*', (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await page.route('**/rest/v1/titulos_em_aberto*', (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  //  T22: os blocos 4, 5 e 6 que a pagina passou a montar. Vazios: este arquivo
  //  prova os blocos 1-3; os novos tem o proprio spec.
  await page.route('**/rest/v1/rpc/projecao_de_caixa*', (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await interceptarRest(page, 'fatura_de_cartao', []);
  await interceptarRest(page, 'conciliacoes', []);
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
  // Os QUATRO cartoes do mockup (a), cada um com o seu selo.
  for (const rotulo of ['Saldo efetivado', 'A receber pendente', 'A pagar pendente', 'Saldo projetado']) {
    await expect(bloco.getByText(rotulo, { exact: true })).toBeVisible();
  }
  await expect(bloco).toContainText('Já aconteceu');
  // T22 (ruling R6): `aoTransferir` agora abre `DialogoDeTransferencia`, e a
  // pagina so o passa a quem pode transferir (o dono pode). O botao deixou de
  // ser inerte -- a prova de que ele SOME para quem nao pode mora em
  // `contas-dialogos.spec.ts`.
  await expect(bloco.getByRole('button', { name: 'Transferir entre contas' })).toBeVisible();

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

// ── Bloco 2, rodada 1: divergencia entre a lista e o banco NUNCA e silenciosa ──

test('12.1/12.3: faixa com menos linhas que a contagem do banco diz "mostrando X de N" e o total e o do banco', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-09-16T10:42:00.000Z'));
  await montar(page);
  await mockarPendentes(page);
  // O banco ve 3 titulos (600) na faixa; a lista so trouxe 1.
  await page.route('**/rest/v1/rpc/titulos_por_faixa*', async (route) => {
    const corpo = route.request().postDataJSON() as { p_tipo?: string };
    const baldes = corpo.p_tipo === 'saida' ? [{ faixa: 'vencido_30', quantidade: 3, total: '600.00' }] : FAIXAS.entrada;
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(baldes) });
  });
  await page.goto('/empresa/contas');

  const bloco = page.locator('[data-bloco="titulos"]');
  // ANCORA POSITIVA: a linha que chegou esta la.
  await expect(bloco.locator('li[data-id="p1"]')).toBeVisible();
  await expect(bloco.getByRole('heading', { level: 3 }).first()).toContainText('3 títulos');
  await expect(bloco.locator('[data-faixa-parcial]')).toHaveText(/Mostrando 1 de 3 títulos/);
  // O total e o do BANCO (600), nunca a soma das linhas visiveis (200).
  await expect(page.getByTestId('total-a-pagar')).toHaveText('R$ 600,00');
  await expect(page.getByTestId('total-a-pagar-vencido_30')).toHaveText('R$ 600,00');
});

test('12.1/12.3: faixa com total do banco e ZERO linhas nunca diz "nada em aberto"', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-09-16T10:42:00.000Z'));
  await montar(page);
  await mockarPendentes(page);
  // A view nao trouxe nenhum titulo de saida, mas o banco apurou 2.
  await interceptarTitulosEmAberto(page, EM_ABERTO.filter((t) => t.tipo === 'entrada'));
  await page.route('**/rest/v1/rpc/titulos_por_faixa*', async (route) => {
    const corpo = route.request().postDataJSON() as { p_tipo?: string };
    const baldes = corpo.p_tipo === 'saida' ? [{ faixa: 'vencido_30', quantidade: 2, total: '450.00' }] : FAIXAS.entrada;
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(baldes) });
  });
  await page.goto('/empresa/contas?aba=pagar');

  const bloco = page.locator('[data-bloco="titulos"]');
  // ANCORA POSITIVA: o aviso de linhas que nao couberam, com a contagem do banco.
  await expect(bloco.locator('[data-faixa-sem-linhas]')).toContainText('2 títulos');
  await expect(page.getByTestId('total-a-pagar')).toHaveText('R$ 450,00');
  // ...e SO ENTAO: nenhum texto de vazio mentiroso ao lado de R$ 450,00.
  await expect(bloco).not.toContainText('Nenhuma conta em aberto');
});

test('12.1/12.3: titulo pendente de saldo ZERADO nao entra em faixa (a mesma regua da RPC, 0068:1479)', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-09-16T10:42:00.000Z'));
  await montar(page);
  await mockarPendentes(page);
  await interceptarTitulosEmAberto(page, [
    ...EM_ABERTO,
    { id: 'p0', tipo: 'saida', data: '2026-09-11', descricao: 'Liquidado agora', valor: 90, saldo: 0 },
  ]);
  await page.goto('/empresa/contas?aba=pagar');

  const bloco = page.locator('[data-bloco="titulos"]');
  // ANCORA POSITIVA: o titulo com saldo, na mesma faixa, esta la.
  await expect(bloco.locator('li[data-id="p1"]')).toBeVisible();
  // ...e o de saldo zerado nao.
  await expect(bloco.locator('li[data-id="p0"]')).toHaveCount(0);
  await expect(bloco).not.toContainText('Liquidado agora');
});

/** Menor 8: o liquido "indisponivel" nao tem cor de resultado. */
test('12.1/12.3: liquido indisponivel tem tom neutro, nunca o verde de sobra', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-09-16T10:42:00.000Z'));
  await montar(page);
  await mockarPendentes(page);
  await page.route('**/rest/v1/rpc/titulos_por_faixa*', (r) =>
    r.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"falhou"}' }),
  );
  await page.goto('/empresa/contas');
  const liquido = page.getByTestId('pendencias-total-liquido');
  // ANCORA POSITIVA: o texto de indisponivel chegou.
  await expect(liquido).toHaveText('indisponível');
  await expect(liquido.locator('xpath=..')).toHaveAttribute('data-tom', 'neutro');
});

// ── Bloco 2, rodada 1 (I3): o "Conferir" segue a porta da BAIXA ──────────────

async function mockarVinculo(page: Page, v: { papel: string; permissoes: string[]; escopo: string; setorId: string | null }) {
  await page.route('**/rest/v1/cargos*', (r) =>
    r.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([{ id: 'cargo-x', nome: 'Financeiro', escopo: v.escopo, permissoes: v.permissoes }]),
    }),
  );
  await page.route('**/rest/v1/espaco_membros*', (r) =>
    r.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        { usuario_id: USUARIO, papel: v.papel, cargo_id: v.papel === 'dono' ? null : 'cargo-x', setor_id: v.setorId, ativo: true },
      ]),
    }),
  );
}

for (const caso of [
  { nome: 'o dono ve o Conferir (ancora)', v: { papel: 'dono', permissoes: [], escopo: 'tudo', setorId: null }, ve: true },
  //  Fase Hierarquia (Task 9): `ver_contas` entra nos cargos mockados SO para
  // `/empresa/contas` montar -- `baixar_titulo`, o verbo que estes casos pesam,
  // continua presente/ausente exatamente como cada um afirma.
  { nome: 'com o verbo baixar_titulo ve o Conferir', v: { papel: 'financeiro', permissoes: ['ver_contas', 'baixar_titulo'], escopo: 'setor', setorId: 's1' }, ve: true },
  {
    nome: 'SEM o verbo nao ve o Conferir -- nem com editar_alheio',
    v: { papel: 'financeiro', permissoes: ['ver_contas', 'editar_alheio', 'editar_proprio'], escopo: 'tudo', setorId: 's1' },
    ve: false,
  },
]) {
  test(`12.1/12.3: ${caso.nome}`, async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-09-16T10:42:00.000Z'));
    await montar(page);
    await mockarPendentes(page);
    await mockarVinculo(page, caso.v);
    await page.goto('/empresa/contas?aba=pagar');

    const linha = page.locator('[data-bloco="titulos"] li[data-id="p1"]');
    // ANCORA POSITIVA: a linha do titulo montou, com o saldo.
    await expect(linha.locator('[data-saldo]')).toHaveText('− R$ 200,00');
    const conferir = linha.getByRole('button', { name: 'Conferir' });
    //  T22 rodada 1 (I4): a baixa COM DETALHES segue a MESMA porta do Conferir.
    const detalhada = linha.getByRole('button', { name: /^Registrar baixa de / });
    if (caso.ve) {
      await expect(conferir).toBeVisible();
      await expect(detalhada).toBeVisible();
    } else {
      await expect(conferir).toHaveCount(0);
      await expect(detalhada).toHaveCount(0);
    }
  });
}

// ── Bloco 3: extrato da conta -- o DINHEIRO QUE ANDOU (rodada 1, I1) ─────────

/**
 * O cenario da conferencia. Conta `c1`, saldo inicial R$ 1.000,00:
 * - lancamento direto efetivado, entrada de R$ 305,00 em 05/09 (sem baixa);
 * - o titulo `p1` (Aluguel, face 300) teve UMA baixa nesta conta em 12/09:
 *   R$ 100,00 de principal + R$ 5,00 de juros -> sai R$ 105,00, na data da baixa;
 * - `p1` continua pendente com saldo R$ 200,00 (secao "Pendente").
 * Efetivado do bloco 1 para `c1`: 1000 + 305 - 105 = R$ 1.200,00 -- o que o
 * mock de `posicao_de_caixa` devolve. A soma do extrato fecha com ele.
 */
const DIRETOS = [
  { id: 'd1', conta_id: 'c1', tipo: 'entrada', data: '2026-09-05', descricao: 'Venda balcao', valor: '305.00',
    setor_id: null, categoria_id: null, origem: 'manual', transferencia_id: null, titulo_baixas: [] },
  // Efetivado com data DEPOIS de hoje: aparece como AGENDADO, fora do saldo final.
  { id: 'd2', conta_id: 'c1', tipo: 'saida', data: '2026-09-25', descricao: 'Debito agendado', valor: '40.00',
    setor_id: null, categoria_id: null, origem: 'manual', transferencia_id: null, titulo_baixas: [] },
];
const BAIXAS = [
  { id: 'b1', espaco_id: EMPRESA, transacao_id: 'p1', data_baixa: '2026-09-12', valor_principal: '100.00',
    juros: '5.00', multa: '0.00', desconto: '0.00', conta_id: 'c1', origem: 'manual', fitid: null,
    criado_por: USUARIO, criado_em: '',
    transacao: { tipo: 'saida', descricao: 'Aluguel', setor_id: null, categoria_id: null, transferencia_id: null } },
];

/** Rede filtro-aware das duas pernas. Guarda as URLs para o teste olhar. */
async function mockarExtrato(page: Page, urls: { baixas: string[]; diretos: string[] } = { baixas: [], diretos: [] }) {
  await page.route('**/rest/v1/titulo_baixas*', (r) => {
    const u = r.request().url();
    urls.baixas.push(u);
    const corpo = u.includes('conta_id=eq.c1') ? BAIXAS : [];
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(corpo) });
  });
  await page.route('**/rest/v1/transacoes*', (r) => {
    const u = r.request().url();
    // So a perna (b) do extrato -- efetivada, desta conta, SEM baixa (anti-join).
    const ehPernaB = u.includes('conta_id=eq.c1') && u.includes('titulo_baixas=is.null');
    if (ehPernaB) urls.diretos.push(u);
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(ehPernaB ? DIRETOS : []) });
  });
}

test('12.4: o extrato mostra o dinheiro que andou -- a baixa na data dela, com juros, e o pendente pelo SALDO', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-09-16T10:42:00.000Z'));
  const escapou: string[] = [];
  await montar(page, escapou);
  await mockarPendentes(page);
  const urls = { baixas: [] as string[], diretos: [] as string[] };
  await mockarExtrato(page, urls);
  await page.goto('/empresa/contas');

  const extrato = page.locator('[data-bloco="extrato"]');
  const efetivadas = extrato.locator('[data-linha-extrato][data-situacao="efetivada"]');
  const pendentes = extrato.locator('[data-linha-extrato][data-situacao="pendente"]');
  // ANCORA POSITIVA: as duas pernas chegaram.
  await expect(efetivadas).toHaveCount(2);
  // A baixa: UMA linha de R$ 105,00 (100 + 5 de juros), na DATA DA BAIXA (12/09).
  const daBaixa = efetivadas.filter({ hasText: 'Aluguel' });
  await expect(daBaixa).toHaveCount(1);
  await expect(daBaixa).toContainText('− R$ 105,00');
  await expect(daBaixa.locator('time')).toHaveAttribute('datetime', '2026-09-12');
  await expect(daBaixa).toContainText('Baixa de título');
  // O lancamento direto, com a origem.
  await expect(efetivadas.filter({ hasText: 'Venda balcao' })).toContainText('Lançamento manual');
  // O pendente, pelo SALDO (200) -- nunca o face (300).
  const p1 = pendentes.filter({ hasText: 'Aluguel' });
  await expect(p1).toContainText('− R$ 200,00');
  await expect(p1).toContainText('Pendente');
  await expect(p1).not.toContainText('R$ 300,00');

  // 🔴 O EXTRATO FECHA (rodada 2): SALDO ANTERIOR (do banco, na vespera da
  // janela) + movimentos ate HOJE = SALDO FINAL (do banco, no corte de hoje)
  // = o efetivado de `c1` no bloco 1.
  const anterior = extrato.locator('[data-saldo-anterior]');
  const final = extrato.locator('[data-saldo-final]');
  await expect(anterior.locator('[data-saldo-valor]')).toHaveText('R$ 1.000,00');
  await expect(anterior.locator('time')).toHaveAttribute('datetime', '2026-08-31');
  await expect(final.locator('[data-saldo-valor]')).toHaveText('R$ 1.200,00');
  await expect(final.locator('time')).toHaveAttribute('datetime', '2026-09-16');
  const centavos = await efetivadas.evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-centavos'))));
  expect(100000 + centavos.reduce((a, b) => a + b, 0)).toBe(120000);
  const caixaNoBloco1 = page.locator('[data-bloco="posicao"] li').filter({ hasText: 'Caixa' }).locator('[data-valor]');
  await expect(caixaNoBloco1).toHaveText('R$ 1.200,00');
  await expect(extrato.locator('[data-extrato-nao-fecha]')).toHaveCount(0);
  // Rodada 3: saldo final == efetivado da conta no bloco 1 -> sem aviso de divergencia.
  await expect(extrato.locator('[data-extrato-diverge-do-bloco-1]')).toHaveCount(0);
  // O pedido do saldo anterior e do final foi ao BANCO, com as datas certas.
  // O agendado (25/09) aparece A PARTE e nao entrou no saldo final de hoje.
  const agendado = extrato.locator('[data-linha-extrato][data-situacao="agendada"]');
  await expect(agendado).toHaveCount(1);
  await expect(agendado).toContainText('Debito agendado');
  await expect(agendado).toContainText('Agendada');
  //  M8 da revisao final: `data-secao-agendados` era um gancho ORFAO. A secao
  //  existe, e o agendado esta DENTRO dela -- separado do corpo do saldo final.
  const secaoAgendados = extrato.locator('[data-secao-agendados]');
  await expect(secaoAgendados).toContainText('fora do saldo final');
  await expect(secaoAgendados.locator('[data-linha-extrato]')).toHaveCount(1);
  await expect(secaoAgendados.locator('[data-linha-extrato]')).toHaveAttribute('data-situacao', 'agendada');
  // As contagens, lista por lista.
  await expect(extrato.locator('[data-contagem-movimentos]')).toContainText('Movimentos: 2 de 2 · agendados: 1 de 1');
  await expect(extrato.locator('[data-contagem-pendentes]')).toContainText('Pendentes: 2 de 2');

  // Os controles do mockup (e), pelo nome acessivel, e o nome da conta na legenda.
  //  `exact`: o bloco agora tem a SETA de recolher, e ela se anuncia pelo titulo
  //  ("Extrato por conta", via aria-labelledby) -- que CONTEM "Conta". O rotulo
  //  do seletor continua sendo so "Conta"; a asserção segue a mesma, sobre o mesmo
  //  <select>, e a ancora positiva e ele estar visivel.
  await expect(extrato.getByLabel('Conta', { exact: true })).toBeVisible();
  await expect(extrato.getByLabel('Período')).toBeVisible();
  await expect(extrato.getByLabel('Situação')).toBeVisible();
  await expect(extrato.getByLabel('Buscar no extrato')).toBeVisible();
  await expect(extrato.locator('[data-legenda]')).toHaveText('Caixa');
  await expect(extrato.getByRole('columnheader', { name: 'Categoria · setor' })).toBeVisible();
  // So a tabela rola na horizontal.
  await expect(extrato.locator('[data-rolagem-x]')).toHaveCSS('overflow-x', 'auto');

  // Os pedidos: baixas desta conta pela `data_baixa`; diretos efetivados, sem baixa.
  expect(urls.baixas.find((u) => u.includes('conta_id=eq.c1'))).toContain('data_baixa=gte.2026-09-01');
  const pernaB = urls.diretos[0];
  expect(pernaB).toContain('efetivada=eq.true');
  expect(pernaB).toContain('data=lte.2026-09-30');
  // Menor 3 da rodada 2: o extrato NAO corta transferencia -- e movimento de
  // conta de verdade. Ancora: as duas URLs acima sao as do extrato.
  expect(pernaB).not.toContain('transferencia_id=is.null');
  expect(urls.baixas.find((u) => u.includes('conta_id=eq.c1'))).not.toContain('transferencia_id=is.null');

  // Filtro Situacao: so pendentes. Ancora: havia efetivadas antes.
  await extrato.getByLabel('Situação').selectOption('pendentes');
  await expect(efetivadas).toHaveCount(0);
  await expect(pendentes.first()).toBeVisible();
  await extrato.getByLabel('Situação').selectOption('todas');

  // Trocar o periodo refaz os pedidos com a nova janela.
  await extrato.getByLabel('Período').selectOption('ano');
  await expect.poll(() => urls.diretos.some((u) => u.includes('data=gte.2026-01-01'))).toBe(true);

  // A busca filtra -- ancora: as duas efetivadas estavam la.
  await extrato.getByLabel('Buscar no extrato').fill('venda');
  await expect(efetivadas).toHaveCount(1);
  await expect(efetivadas.first()).toContainText('Venda balcao');
  expect(escapou).toEqual([]);
});

// ── Rodada 3: o "hoje" do extrato e o do ESPACO, e o saldo final cruza com o bloco 1 ──

test('12.4: num espaco em Asia/Tokyo, perto da meia-noite UTC, o extrato corta no dia do ESPACO', async ({ page }) => {
  // 23:30 UTC de 16/09: em Sao Paulo ainda e 16; em Toquio ja e 17.
  await page.clock.setFixedTime(new Date('2026-09-16T23:30:00.000Z'));
  await montar(page);
  await mockarPendentes(page);
  await mockarExtrato(page);
  await page.route('**/rest/v1/calendarios_expediente*', (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ fuso: 'Asia/Tokyo' }) }),
  );
  const pedidosDeSaldo: string[] = [];
  await page.route('**/rest/v1/rpc/saldo_efetivado_da_conta*', async (r) => {
    const corpo = r.request().postDataJSON() as { p_ate?: string };
    pedidosDeSaldo.push(corpo.p_ate ?? '');
    await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(SALDO_DE_C1(corpo.p_ate ?? '')) });
  });
  await page.goto('/empresa/contas');

  const extrato = page.locator('[data-bloco="extrato"]');
  // ANCORA POSITIVA: o saldo final montou, com numero.
  await expect(extrato.locator('[data-saldo-final] [data-saldo-valor]')).toHaveText('R$ 1.200,00');
  // O corte e 17/09 -- o hoje de Toquio --, e foi ESSE dia que se pediu ao banco.
  await expect(extrato.locator('[data-saldo-final] time')).toHaveAttribute('datetime', '2026-09-17');
  expect(pedidosDeSaldo).toContain('2026-09-17');
  expect(pedidosDeSaldo).not.toContain('2026-09-16');
});

test('12.4/12.5: saldo final do extrato diferente do efetivado da conta no bloco 1 AVISA -- nunca dois numeros em silencio', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-09-16T10:42:00.000Z'));
  await montar(page);
  await mockarPendentes(page);
  await mockarExtrato(page);
  // O bloco 1 diz 1.250 para a conta `c1`; o extrato (saldo_efetivado_da_conta no corte) diz 1.200.
  await page.route('**/rest/v1/rpc/posicao_de_caixa*', (r) =>
    r.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([{ ...POSICAO[0], saldo_efetivado: '1250.00' }, POSICAO[1]]),
    }),
  );
  await page.goto('/empresa/contas');

  const extrato = page.locator('[data-bloco="extrato"]');
  // ANCORA POSITIVA: os dois numeros estao na tela.
  await expect(extrato.locator('[data-saldo-final] [data-saldo-valor]')).toHaveText('R$ 1.200,00');
  await expect(page.locator('[data-bloco="posicao"] li').filter({ hasText: 'Caixa' }).locator('[data-valor]')).toHaveText('R$ 1.250,00');
  // ...e a tela DIZ que eles nao batem, com os dois valores e o que fazer.
  const aviso = extrato.locator('[data-extrato-diverge-do-bloco-1]');
  await expect(aviso).toContainText('não bate com o saldo efetivado da mesma conta na posição de caixa');
  await expect(aviso).toContainText('R$ 1.200,00');
  await expect(aviso).toContainText('R$ 1.250,00');
});

test('12.4/12.5: em 320px nada dos tres blocos passa da tela -- so a tabela rola, dentro do seu recipiente', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.clock.setFixedTime(new Date('2026-09-16T10:42:00.000Z'));
  await montar(page);
  await mockarPendentes(page);
  await mockarExtrato(page);
  await page.goto('/empresa/contas');

  // ANCORA POSITIVA: os tres blocos montaram com conteudo de verdade.
  await expect(page.locator('[data-bloco="posicao"] [data-valor]').first()).toHaveText('R$ 9.200,00');
  await expect(page.getByTestId('total-a-pagar')).toHaveText('R$ 200,00');
  await expect(page.locator('[data-bloco="extrato"] [data-linha-extrato][data-situacao="efetivada"]')).toHaveCount(2);
  // ...e SO ENTAO: nada passou da tela. Medido POR ELEMENTO dentro dos tres
  // blocos: a topbar do shell ja passa de 320px (seletor de mes + avatar),
  // fora do escopo desta tarefa, e um `scrollWidth` do documento acusaria ela.
  const estourados = await page.evaluate(() =>
    [...document.querySelectorAll('[data-bloco] *')]
      .filter((e) => !e.closest('[data-rolagem-x]'))
      .filter((e) => e.getBoundingClientRect().right > window.innerWidth + 1)
      .map((e) => `${e.closest('[data-bloco]')?.getAttribute('data-bloco')}: ${e.tagName} ${e.textContent?.slice(0, 30)}`),
  );
  expect(estourados).toEqual([]);
  // A tabela do extrato E mais larga que a tela -- e rola dentro do seu recipiente.
  const rolagem = page.locator('[data-bloco="extrato"] [data-rolagem-x]');
  expect(await rolagem.evaluate((e) => e.scrollWidth > e.clientWidth)).toBe(true);
});

test('12.4: o extrato que falha mostra erro, nunca uma tabela vazia', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-09-16T10:42:00.000Z'));
  await montar(page);
  await mockarPendentes(page);
  await page.route('**/rest/v1/titulo_baixas*', (r) =>
    r.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"falhou"}' }),
  );
  await page.goto('/empresa/contas');

  const extrato = page.locator('[data-bloco="extrato"]');
  // ANCORA POSITIVA: o bloco montou e diz que falhou.
  await expect(extrato.getByRole('alert')).toHaveText('Não consegui carregar o extrato agora. Recarregue a página.');
  // ...e SO ENTAO: nenhuma linha, e nenhum "nenhum movimento" mentiroso.
  await expect(extrato.locator('[data-linha-extrato]')).toHaveCount(0);
  await expect(extrato).not.toContainText('Nenhum movimento');
});
