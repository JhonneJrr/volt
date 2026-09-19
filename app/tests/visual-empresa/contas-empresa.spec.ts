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
 * REGRA DURA DO PROJETO: sessão FALSA em `localStorage`, nenhuma rede real —
 * `auth/v1` e `rest/v1` respondidos localmente (`route.fulfill()`, nunca
 * `route.continue()`).
 */
import { expect, test } from 'playwright/test';
import { interceptarPerfilAcesso, interceptarRest } from '../visual/helpers/mock-rest';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';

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
  await injetarSessaoFake(page, USUARIO_MOCK);
});

test('a aba Contas existe na navegacao e abre', async ({ page }) => {
  await page.goto('/empresa');
  await page.getByRole('link', { name: 'Contas' }).click();
  await expect(page).toHaveURL(/\/empresa\/contas$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Contas' })).toBeVisible();
});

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
  await page.goto('/empresa/contas');
  // Pelo nome acessivel do CARTAO (`CartaoConta`), nao pelo texto solto: desde
  // a T21 a mesma tela diz "Posição de caixa" (bloco 1) e lista as contas no
  // seletor do extrato (bloco 3), e `getByText` passou a achar mais de um.
  await expect(page.getByLabel(/^Caixa: saldo/)).toBeVisible();
  await expect(page.getByLabel(/^Itaú PJ: saldo/)).toBeVisible();
});

/**
 * 🔴 O RECORTE DE TRANSFERENCIA E DESLIGADO AQUI DE PROPOSITO (T10, `12.5`), e
 * so este teste prende isso: `filtro-transacoes.spec.ts` prova a funcao PURA --
 * apagar o `incluirTransferencias: true` de `ContasPage` deixava a suite INTEIRA
 * verde, e os saldos por conta passavam a mentir, que e o defeito que a tarefa
 * existe para evitar.
 *
 * A prova e a URL da consulta: uma transferencia MOVE dinheiro entre duas contas
 * de verdade, entao o saldo POR CONTA precisa das duas pernas -- o oposto da
 * DRE, que as exclui por omissao.
 */
test('a consulta de transacoes da tela de Contas NAO recorta transferencia (saldo por conta precisa das duas pernas)', async ({
  page,
}) => {
  const urls: string[] = [];
  await page.route('**/rest/v1/transacoes*', (rota) => {
    urls.push(rota.request().url());
    return rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
  });
  await interceptarRest(page, 'contas', [CONTA_ITAU]);
  await page.goto('/empresa/contas');
  // Ancora de renderizacao: a tela carregou de verdade (uma pagina em branco
  // tambem "nao recorta").
  await expect(page.getByLabel(/^Itaú PJ: saldo/)).toBeVisible();
  // Desde a T21 o extrato (bloco 3) tambem le `transacoes`, filtrado por
  // `conta_id`: a consulta do SALDO por conta e a que NAO filtra conta.
  await expect.poll(() => urls.some((u) => !u.includes('conta_id='))).toBe(true);

  const consulta = urls.find((u) => !u.includes('conta_id='))!;
  // ANCORA POSITIVA: e a consulta CERTA -- espaco do vinculo e todas as colunas.
  expect(consulta).toContain(`espaco_id=eq.${EMPRESA_ID}`);
  expect(consulta).toContain('select=*');
  // E O RECORTE NAO VEIO: nenhum `transferencia_id=is.null` na query string.
  expect(consulta).not.toContain('transferencia_id');
});

test('o papel da aba aparece acima do titulo -- padrao Eyebrow das outras abas', async ({ page }) => {
  await page.goto('/empresa/contas');
  // Eyebrow: código e rótulo
  await expect(page.getByText(/12\.4–12\.5/)).toBeVisible();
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
  await interceptarRest(page, 'espaco_membros', [
    { usuario_id: USUARIO_MOCK, papel: 'membro', cargo_id: null, setor_id: null, ativo: true },
  ]);
  await page.goto('/empresa/contas');
  await expect(page.getByLabel(/^Itaú PJ: saldo/)).toBeVisible();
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
