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
import { bloquearRestNaoMockado, interceptarPerfilAcesso, interceptarRest } from '../visual/helpers/mock-rest';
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
