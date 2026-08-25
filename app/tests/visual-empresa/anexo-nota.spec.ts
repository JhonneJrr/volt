/**
 * Task 4 (Onda A, "planilha viva" — spec §5, decisão f): anexo de nota fiscal
 * no desktop. DEGRADADO — ruling do controlador, gate do dono pendente (o
 * SQL do bucket `notas`/policies de `storage.objects`, medido VAZIO em
 * produção em 24/08, está reproduzido no relatório da task e NÃO foi
 * aplicado: é infra irreversível de produção, fora da autorização "aceite o
 * recomendado" enquanto o dono está ausente — mesma régua da Task 1).
 *
 * O brief original pedia uma suíte com Storage MOCKADO na rede provando
 * upload real. Sem a UI para disparar esse caminho (o clipe está
 * desabilitado de propósito), esta suíte prova o ESTADO DEGRADADO em vez
 * disso:
 *  1) o clipe de cada linha é visivelmente desabilitado, com "em breve"
 *     descoberto pelo `aria-label` — sem depender de hover/foco disparado;
 *  2) NENHUMA chamada de rede para `**\/storage/v1/object/**` acontece ao
 *     interagir com a linha (clicar o clipe desabilitado não dispara nada);
 *  3) "Ver detalhes" abre `DrawerDetalhes` com os dados REAIS do lançamento
 *     (descrição/valor/categoria/setor/origem/lançado em);
 *  4) dentro do drawer, a seção de anexo também é só o aviso "Em breve" —
 *     sem input de arquivo, sem preview;
 *  5) Esc fecha o drawer e devolve o foco para quem abriu.
 *
 * Mesmo padrão de mock de rede de `planilha-viva.spec.ts`/`checkbox-
 * pendente.spec.ts`: rota REAL (`/empresa/lancamentos`), sessão FALSA via
 * `injetarSessaoFake`/`interceptarPerfilAcesso`, `interceptarRest` para as
 * listas que não mudam no teste.
 *
 * REGRA DURA DO PROJETO: sessão FALSA em `localStorage`, nenhuma rede real.
 */
import { expect, test } from 'playwright/test';
import type { Page } from 'playwright/test';
import { interceptarPerfilAcesso, interceptarRest } from '../visual/helpers/mock-rest';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';

const MOMENTO_DOS_MOCKS = new Date('2026-08-15T12:00:00');

const CATEGORIA = {
  id: 'cat-mercado',
  nome: 'Mercado',
  icone: 'shopping-cart',
  cor: '#6d5efc',
  tipo: 'despesa',
  arquivada: false,
  espaco_id: 'empresa-anexo-nota',
  criado_em: '',
  atualizado_em: '',
};

const CONTA = {
  id: 'c1',
  nome: 'Banco Empresa',
  tipo: 'banco',
  instituicao: null,
  cor: null,
  icone: null,
  saldo_inicial: 0,
  incluir_no_saldo_geral: true,
  arquivada: false,
  espaco_id: 'empresa-anexo-nota',
  criado_em: '',
  atualizado_em: '',
};

const SETOR = { id: 'setor-compras', nome: 'Compras' };

const TRANSACAO_EXISTENTE = {
  id: 'transacao-existente-1',
  espaco_id: 'empresa-anexo-nota',
  conta_id: CONTA.id,
  categoria_id: CATEGORIA.id,
  valor: 84.9,
  tipo: 'saida',
  descricao: 'Compra de material de limpeza',
  data: '2026-08-10',
  origem: 'manual',
  origem_metadata: null,
  boleto_url: null,
  efetivada: true,
  criado_por: 'usuario-teste',
  setor_id: SETOR.id,
  // Data de propósito DIFERENTE de `data` (acima): o subtítulo do drawer
  // mostra `data` e o campo "Lançado em" mostra `criado_em` — se os dois
  // caíssem no mesmo dia, `getByText` bateria nos dois elementos (achado
  // real: a 1ª versão desta suíte usava o mesmo dia e quebrou por
  // "strict mode violation", dois nós com o mesmo texto).
  criado_em: '2026-07-02T14:32:00Z',
  atualizado_em: '2026-07-02T14:32:00Z',
};

async function montarPagina(page: Page): Promise<void> {
  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [{ id: 'empresa-anexo-nota', nome: 'Empresa Anexo Nota', pessoal: false }]);
  await injetarSessaoFake(page, 'usuario-teste');
  await page.clock.setFixedTime(MOMENTO_DOS_MOCKS);
  await interceptarRest(page, 'categorias', [CATEGORIA]);
  await interceptarRest(page, 'contas', [CONTA]);
  await interceptarRest(page, 'orcamentos', []);
  await interceptarRest(page, 'setores', [SETOR]);
  await page.route('**/rest/v1/transacoes*', (route) => {
    if (route.request().method() === 'GET') {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([TRANSACAO_EXISTENTE]),
      });
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
  });

  await page.goto('/empresa/lancamentos');
  await expect(page.getByRole('heading', { name: 'Lançamentos' })).toBeVisible(); // âncora positiva
}

test('o clipe da linha é desabilitado e o "em breve" é descoberto pelo aria-label, sem depender de hover', async ({
  page,
}) => {
  await montarPagina(page);

  const clipe = page.getByRole('button', { name: 'Anexar nota fiscal — em breve' });
  await expect(clipe).toBeVisible();
  await expect(clipe).toBeDisabled();
});

test('clicar na linha NUNCA chama a rede de Storage — nenhum caminho de UI dispara upload nesta fase', async ({
  page,
}) => {
  const chamadasDeStorage: string[] = [];
  await page.route('**/storage/v1/object/**', (route) => {
    chamadasDeStorage.push(route.request().url());
    return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });

  await montarPagina(page);

  // Interage com tudo que existe na linha: o clipe desabilitado e "Ver detalhes".
  await page.getByRole('button', { name: 'Anexar nota fiscal — em breve' }).click({ force: true }).catch(() => {});
  await page.getByRole('button', { name: `Ver detalhes de ${TRANSACAO_EXISTENTE.descricao}` }).click();
  await expect(page.getByRole('dialog')).toBeVisible();

  expect(chamadasDeStorage).toEqual([]);
});

test('"Ver detalhes" abre o drawer com os dados reais do lançamento (descrição/valor/categoria/setor/origem/lançado em)', async ({
  page,
}) => {
  await montarPagina(page);

  await page.getByRole('button', { name: `Ver detalhes de ${TRANSACAO_EXISTENTE.descricao}` }).click();

  // Formatado com a MESMA função (`Intl.DateTimeFormat('pt-BR', { dateStyle:
  // 'short' })`, ver `lib/format.ts:formatData`) em vez de um texto fixo:
  // `criado_em` carrega HORÁRIO, e a data exibida depende do fuso da máquina
  // que roda o teste — calcular aqui é o que mantém a suíte estável em
  // qualquer fuso, sem apostar que o executor está em UTC-3.
  const lancadoEmEsperado = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short' }).format(
    new Date(TRANSACAO_EXISTENTE.criado_em),
  );

  const drawer = page.getByRole('dialog');
  await expect(drawer).toBeVisible();
  await expect(drawer.getByRole('heading', { name: TRANSACAO_EXISTENTE.descricao })).toBeVisible();
  await expect(drawer.getByText('R$ 84,90')).toBeVisible();
  await expect(drawer.getByText(CATEGORIA.nome)).toBeVisible();
  await expect(drawer.getByText(SETOR.nome)).toBeVisible();
  await expect(drawer.getByText('Manual')).toBeVisible(); // origem
  await expect(drawer.getByText(lancadoEmEsperado)).toBeVisible(); // lançado em (criado_em)
});

test('dentro do drawer, a seção de anexo é só o aviso "Em breve" — sem input de arquivo', async ({ page }) => {
  await montarPagina(page);

  await page.getByRole('button', { name: `Ver detalhes de ${TRANSACAO_EXISTENTE.descricao}` }).click();

  const drawer = page.getByRole('dialog');
  await expect(drawer.getByLabel('Anexar nota fiscal — em breve')).toBeVisible();
  await expect(drawer.getByText('Em breve')).toBeVisible();
  await expect(drawer.locator('input[type="file"]')).toHaveCount(0);
});

test('Esc fecha o drawer e devolve o foco para "Ver detalhes"', async ({ page }) => {
  await montarPagina(page);

  const botaoDetalhes = page.getByRole('button', { name: `Ver detalhes de ${TRANSACAO_EXISTENTE.descricao}` });
  await botaoDetalhes.click();
  await expect(page.getByRole('dialog')).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(botaoDetalhes).toBeFocused();
});
