/**
 * Task 8 — a aba Contas (rota + navegação + a lista), primeira task da Onda 3
 * ("Contas da empresa"). Reusa `CartaoConta` (presentacional, sem callbacks) e
 * os hooks `useContas`/`useTransacoes` que já existem — nenhuma migration
 * nova: `contas` já é por espaço (0024) e `contas_delete` já é dono-only
 * (0032). CRUD (criar/editar/apagar) fica para a Task 9; esta tela só lista.
 *
 * Task 9 acrescenta o CRUD: "Nova conta" abre `AddContaDialog` (reusado do
 * Pessoal); editar é o mesmo dialog, pré-preenchido; remover é gated a
 * `souDono` NA TELA — a policy `contas_delete` (0032) já recusaria os outros
 * no banco, mas a Fase 3 nomeou a dívida de oferecer um botão que o RLS
 * recusaria ("+ Novo oferecido a quem o RLS recusa"). `ExcluirDialog`
 * (mesmo componente do Pessoal, `AjustesPage.tsx`) confirma antes de
 * executar, avisa que as transações da conta são apagadas em cascade (medido
 * em `migration-0040.spec.ts`: `transacoes.conta_id` é `on delete cascade`)
 * e oferece "Arquivar" como alternativa não-destrutiva (fix do C2 da revisão
 * final -- o texto antigo mentia que as transações sobreviviam).
 *
 * T23 (fase Contas, 16/09): Contas virou a tela ÚNICA do Financeiro e o
 * cartão de conta que somava TODAS as transações do espaço no navegador
 * (`CartaoConta` + `useTransacoes()` sem filtro, que caía calado no teto de
 * 1.000 linhas do PostgREST) saiu — ruling R1, uma fonte por número. O saldo
 * de cada conta vem de `posicao_de_caixa` (bloco 1); o cadastro (bloco
 * "Contas e cartão") mostra nome, tipo, instituição e saldo INICIAL. Os
 * testes abaixo afirmam o mesmo contrato — a tela mostra o saldo de cada
 * conta, e esse saldo conta as duas pernas da transferência — na fonte nova.
 *
 * REGRA DURA DO PROJETO: sessão FALSA em `localStorage`, nenhuma rede real —
 * `auth/v1` e `rest/v1` respondidos localmente (`route.fulfill()`, nunca
 * `route.continue()`).
 */
import { expect, test } from 'playwright/test';
import { interceptarPerfilAcesso, interceptarRest } from '../visual/helpers/mock-rest';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';
import { mockarVinculoDoDono } from '../helpers/vinculoDoDono';

const EMPRESA_ID = 'empresa-contas';
const USUARIO_MOCK = 'usuario-contas';

const CONTA_ITAU = {
  id: 'c2',
  espaco_id: EMPRESA_ID,
  nome: 'Itaú PJ',
  tipo: 'banco',
  instituicao: 'Itaú',
  icone: 'landmark',
  cor: '#6d5efc',
  saldo_inicial: 1000,
  incluir_no_saldo_geral: true,
  arquivada: false,
  criado_em: '',
  atualizado_em: '',
};

test.beforeEach(async ({ page }) => {
  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [{ id: EMPRESA_ID, nome: 'Empresa Contas', pessoal: false }]);
  //  Fase Hierarquia (Task 9): `/empresa/contas` passou a exigir `ver_contas`
  //  pela rota, e a nav so desenha o item com o verbo. Sem este mock,
  //  `espaco_membros`/`cargos` caem no catch-all acima (`[]`), o vinculo
  //  resolve fail-closed e a aba inteira some -- nada a ver com o que estes
  //  testes afirmam. Dono ve tudo (`podeVerModulo` curto-circuita em `dono`).
  await mockarVinculoDoDono(page, USUARIO_MOCK);
  await injetarSessaoFake(page, USUARIO_MOCK);
});

test('a aba Contas existe na navegacao e abre', async ({ page }) => {
  await page.goto('/empresa');
  await page.getByRole('link', { name: 'Contas' }).click();
  await expect(page).toHaveURL(/\/empresa\/contas$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Contas' })).toBeVisible();
});

/** `posicao_de_caixa` (0068) — uma linha por conta, `numeric` em string como o PostgREST entrega. */
async function mockarPosicao(page: import('playwright/test').Page, linhas: unknown[]) {
  await page.route('**/rest/v1/rpc/posicao_de_caixa*', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(linhas) }),
  );
}

test('a tela lista as contas do espaco e mostra o saldo de cada uma', async ({ page }) => {
  await interceptarRest(page, 'contas', [
    {
      id: 'c1',
      espaco_id: EMPRESA_ID,
      nome: 'Caixa',
      tipo: 'carteira',
      instituicao: null,
      icone: 'wallet',
      cor: '#6d5efc',
      saldo_inicial: 0,
      incluir_no_saldo_geral: true,
      arquivada: false,
      criado_em: '',
      atualizado_em: '',
    },
    CONTA_ITAU,
  ]);
  await mockarPosicao(page, [
    { conta_id: 'c1', nome: 'Caixa', tipo: 'carteira', saldo_efetivado: '123.23', saldo_projetado: '123.23', entra_no_total: true },
    { conta_id: 'c2', nome: 'Itaú PJ', tipo: 'banco', saldo_efetivado: '1500.00', saldo_projetado: '1500.00', entra_no_total: true },
  ]);
  await page.goto('/empresa/contas');
  // O CADASTRO lista as duas contas (bloco "Contas e cartão")...
  const cadastro = page.locator('[data-bloco="contas"]');
  await expect(cadastro.getByRole('heading', { level: 3, name: 'Caixa' })).toBeVisible();
  await expect(cadastro.getByRole('heading', { level: 3, name: 'Itaú PJ' })).toBeVisible();
  // ...e o SALDO de cada uma aparece UMA vez, no bloco 1, vindo do banco.
  const porConta = page.getByRole('list', { name: 'Saldo efetivado por conta' });
  await expect(porConta.getByRole('listitem').filter({ hasText: 'Caixa' })).toContainText('R$ 123,23');
  await expect(porConta.getByRole('listitem').filter({ hasText: 'Itaú PJ' })).toContainText('R$ 1.500,00');
  // Uma fonte por número (R1): o cadastro não repete o saldo apurado.
  await expect(cadastro.getByText('R$ 1.500,00')).toHaveCount(0);
});

/**
 * 🔴 O SALDO POR CONTA CONTA AS DUAS PERNAS DA TRANSFERENCIA (T10, `12.5`), e
 * desde a T23 ele sai do BANCO: `posicao_de_caixa` inclui a transferencia --
 * provado em PGlite em `migration-0068-agregacoes.spec.ts` ("posicao_de_caixa
 * INCLUI transferencia"). O que este teste prende agora e o outro lado da
 * mesma garantia (ruling R1): a tela NAO volta a somar transacoes no
 * navegador. A consulta sem filtro de conta era exatamente a que somava
 * (e a que recortar transferencia faria mentir); se ela voltar, este teste
 * acende.
 */
test('o saldo por conta vem de posicao_de_caixa, e a tela NAO soma transacoes no navegador (R1)', async ({ page }) => {
  const urlsDeTransacoes: string[] = [];
  let posicaoPedida = false;
  await page.route('**/rest/v1/transacoes*', (rota) => {
    urlsDeTransacoes.push(rota.request().url());
    return rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
  });
  await interceptarRest(page, 'contas', [CONTA_ITAU]);
  await page.route('**/rest/v1/rpc/posicao_de_caixa*', (rota) => {
    posicaoPedida = true;
    return rota.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        { conta_id: 'c2', nome: 'Itaú PJ', tipo: 'banco', saldo_efetivado: '1500.00', saldo_projetado: '1500.00', entra_no_total: true },
      ]),
    });
  });
  await page.goto('/empresa/contas');
  // ANCORA POSITIVA: a tela carregou e o saldo por conta veio da RPC.
  const porConta = page.getByRole('list', { name: 'Saldo efetivado por conta' });
  await expect(porConta.getByRole('listitem').filter({ hasText: 'Itaú PJ' })).toContainText('R$ 1.500,00');
  expect(posicaoPedida).toBe(true);
  // O extrato (bloco 3) le `transacoes` FILTRADO por conta; espere ele pedir,
  // para que o "nenhuma consulta sem conta" abaixo nao passe por vacuidade.
  await expect.poll(() => urlsDeTransacoes.length).toBeGreaterThan(0);
  // E NENHUMA consulta de `transacoes` sem filtro de conta: essa era a soma no
  // navegador que a absorcao tirou.
  expect(urlsDeTransacoes.filter((u) => !u.includes('conta_id='))).toEqual([]);
});

test('o papel da aba aparece acima do titulo -- padrao Eyebrow das outras abas', async ({ page }) => {
  await page.goto('/empresa/contas');
  // Eyebrow da TELA: código e rótulo. T23: a tela única cobre 12.1–12.5
  // (Pendências absorvida), não mais só 12.4–12.5.
  await expect(page.getByText('(12.1–12.5)')).toBeVisible();
  await expect(page.getByText('contas', { exact: true })).toBeVisible();
});

test('criar conta manda o espaco_id certo no corpo', async ({ page }) => {
  let corpo: Record<string, unknown> | null = null;
  await page.route('**/rest/v1/contas*', async (rota) => {
    if (rota.request().method() === 'POST') {
      corpo = rota.request().postDataJSON() as Record<string, unknown>;
      return rota.fulfill({ status: 201, contentType: 'application/json', body: '[]' });
    }
    return rota.fallback();
  });
  await page.goto('/empresa/contas');
  await page.getByRole('button', { name: /nova conta/i }).click();
  await page.getByRole('textbox', { name: /nome/i }).fill('Bradesco PJ');
  // O rótulo do botão de submissão do `AddContaDialog` no modo criação é
  // "Criar conta" (não "Salvar" — só o modo edição usa "Salvar alterações").
  await page.getByRole('button', { name: /criar conta/i }).click();
  await expect.poll(() => corpo).not.toBeNull();
  expect((corpo as unknown as Record<string, unknown>).espaco_id).toBe(EMPRESA_ID);
  expect((corpo as unknown as Record<string, unknown>).arquivada).toBe(false);
});

test('quem NAO e dono nao ve o botao de remover conta', async ({ page }) => {
  await interceptarRest(page, 'contas', [CONTA_ITAU]);
  //  Fase Hierarquia (Task 9): este membro precisa de um CARGO com `ver_contas`
  //  para a rota deixar a tela montar. Continua NAO sendo dono -- que e
  //  exatamente o que este teste afirma.
  await interceptarRest(page, 'cargos', [
    { id: 'cargo-ve-contas', espaco_id: EMPRESA_ID, nome: 'Financeiro', nivel: 1, escopo: 'tudo', permissoes: ['ver_contas'] },
  ]);
  await interceptarRest(page, 'espaco_membros', [
    { usuario_id: USUARIO_MOCK, papel: 'membro', cargo_id: 'cargo-ve-contas', setor_id: null, ativo: true },
  ]);
  await page.goto('/empresa/contas');
  // Ancora positiva: a ficha da conta esta na tela, com a acao de editar.
  await expect(page.getByRole('button', { name: 'Editar conta Itaú PJ' })).toBeVisible();
  await expect(page.getByRole('button', { name: /remover conta/i })).toHaveCount(0);
});

test('o dono ve o remover, e ele pede confirmacao antes -- avisa do cascade e oferece arquivar', async ({ page }) => {
  await interceptarRest(page, 'contas', [CONTA_ITAU]);
  await interceptarRest(page, 'espaco_membros', [
    { usuario_id: USUARIO_MOCK, papel: 'dono', cargo_id: null, setor_id: null, ativo: true },
  ]);
  await page.goto('/empresa/contas');
  await page.getByRole('button', { name: /remover conta Itaú PJ/i }).click();
  // C2 da revisão final: o texto antigo ("a conta some... junto com o
  // vínculo dela nas transações") mentia -- `transacoes.conta_id` é `on
  // delete cascade` (0003/0016), a transação inteira some junto. A cópia
  // nova, medida em `migration-0040.spec.ts`, afirma isso sem meias-palavras.
  await expect(page.getByRole('dialog')).toContainText(/apaga TODAS as transações/i);
  await expect(page.getByRole('dialog')).toContainText(/não pode ser desfeita/i);
  // 🔴 E O AVISO TEM DE CONTAR A SEGUNDA METADE, que a T10 criou: o gatilho
  // `tg_transferencia_morre_em_par` (0068, bloco 8) faz a perna irmã de uma
  // transferência sumir JUNTO -- e ela vive em OUTRA conta. Sem esta linha o
  // teste media a EXISTENCIA do aviso, nao o que ele diz, e o texto seguiu
  // verde enquanto virava mentira.
  await expect(page.getByRole('dialog')).toContainText(/transfer[êe]ncia/i);
  await expect(page.getByRole('dialog')).toContainText(/outra ponta.*outra conta/i);
  // ⚠️ E O AVISO NAO PODE TER DIRECAO: o gatilho e SIMETRICO (`t.id <> old.id`,
  // sem lado). "conta de destino" era meia-verdade -- so valeria apagando a
  // conta de ORIGEM, e o caso mais provavel e o inverso, porque
  // `pagar_fatura_de_cartao` ENTRA no cartao: apagar o cartao apaga lancamento
  // da conta do banco. A primeira versao deste teste PRENDIA a redacao errada.
  await expect(page.getByRole('dialog')).not.toContainText(/conta de destino/i);
  await expect(page.getByRole('button', { name: /arquivar/i })).toBeVisible();
});
