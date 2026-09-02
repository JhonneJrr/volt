/**
 * Task 4 (Onda A, "planilha viva" — spec §5, decisão f): anexo de nota fiscal
 * no desktop. Nasceu DEGRADADA — gate do dono pendente (o SQL do bucket
 * `notas`/policies de `storage.objects`, medido VAZIO em produção em 24/08,
 * NÃO tinha sido aplicado) — e Task 1 (dívida 26, 25/08) religou depois que o
 * SQL foi aplicado em produção. Esta suíte prova o estado RELIGADO:
 *  1) o clipe de cada linha é alcançável (não `disabled`), com um
 *     `aria-label` por lançamento (`Anexar nota fiscal de <descrição>`);
 *  2) clicar no clipe SEM escolher arquivo nenhum não dispara rede de
 *     Storage (`**\/storage/v1/object/**`) — só o `onChange` do
 *     `<input type="file">`, ao selecionar um arquivo, chama `subirNota`;
 *  3) "Ver detalhes" abre `DrawerDetalhes` com os dados REAIS do lançamento
 *     (descrição/valor/categoria/setor/origem/lançado em);
 *  4) dentro do drawer, a seção de anexo tem um `<input type="file">` real
 *     (rotulado "Anexar nota fiscal", sem "em breve" em nenhum texto);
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
import { mockarVinculoDoDono } from '../helpers/vinculoDoDono';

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
  // Ajustes pós-teste (02/09): o clipe de anexo é um UPDATE em `transacoes`
  // e só é OFERECIDO a quem pode alterar a linha -- quem olha aqui é o dono.
  await mockarVinculoDoDono(page, 'usuario-teste');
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

test('o clipe da linha é alcançável (não desabilitado) e tem aria-label por lançamento', async ({ page }) => {
  await montarPagina(page);

  // FIX (regressão de 98985a0): o clipe da lista virou um `<label>` que
  // envolve o `input[type=file]` (mesmo padrão do drawer, ver
  // `ListaDeLancamentos.tsx:ClipeDeAnexo`) — `getByLabel` acha o `<input>`
  // pelo `aria-label`, que continua carregando o mesmo texto de antes.
  const clipe = page.getByLabel(`Anexar nota fiscal de ${TRANSACAO_EXISTENTE.descricao}`);
  await expect(clipe).toBeVisible();
  await expect(clipe).toBeEnabled();
});

test('clicar no clipe sem escolher arquivo NÃO chama a rede de Storage', async ({ page }) => {
  const chamadasDeStorage: string[] = [];
  await page.route('**/storage/v1/object/**', (route) => {
    chamadasDeStorage.push(route.request().url());
    return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });

  await montarPagina(page);

  // Clica no clipe (abre o seletor nativo de arquivo, que este teste não
  // preenche — nenhum `onChange` dispara) e em "Ver detalhes". `force: true`
  // porque o alvo agora é o `input[sr-only]` (achado pelo `aria-label`) — sua
  // caixa própria é de 1px, então a checagem de "visível o bastante para
  // clicar" do Playwright falha mesmo estando corretamente no DOM; o
  // `<label>` visível ao redor é quem recebe o clique real do usuário.
  await page
    .getByLabel(`Anexar nota fiscal de ${TRANSACAO_EXISTENTE.descricao}`)
    .click({ force: true });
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

test('dentro do drawer, a seção de anexo tem um input de arquivo real (nunca "em breve")', async ({ page }) => {
  await montarPagina(page);

  await page.getByRole('button', { name: `Ver detalhes de ${TRANSACAO_EXISTENTE.descricao}` }).click();

  const drawer = page.getByRole('dialog');
  await expect(drawer.getByLabel('Anexar nota fiscal')).toBeVisible();
  await expect(drawer.locator('input[type="file"]')).toHaveCount(1);
  await expect(drawer.getByText(/em breve/i)).toHaveCount(0);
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

// Task 1 (dívida 26): o bucket `notas` e as policies foram para produção em
// 25/08 — o gate que degradava esta suíte inteira caiu. Este teste prende o
// religamento do clipe da linha (item 1/2 do brief); os dois testes acima que
// ainda descreviam o estado "em breve" foram ajustados junto (mesmo arquivo,
// mesmo commit) para não deixar a suíte com asserções que contradizem a UI.
test('o clipe de anexar nota NAO esta mais desabilitado', async ({ page }) => {
  await montarPagina(page);

  const clipe = page.getByLabel(/anexar nota/i).first();
  await expect(clipe).toBeVisible();
  await expect(clipe).toBeEnabled();
  await expect(clipe).not.toHaveAttribute('title', /em breve/i);
});

// Além do "não está mais desabilitado" (brief), prova que o clipe está de
// fato ligado a `subirNota`: escolher um arquivo dispara um PUT real para o
// Storage no caminho `<espaço>/<transação>/<nome-sanitizado>`.
test('escolher um arquivo no clipe chama subirNota (PUT no Storage, caminho espaço/transação/nome)', async ({
  page,
}) => {
  const chamadasDeStorage: string[] = [];
  await page.route('**/storage/v1/object/**', (route) => {
    chamadasDeStorage.push(route.request().url());
    return route.fulfill({ status: 200, contentType: 'application/json', body: '{"Key":"ok"}' });
  });

  await montarPagina(page);

  // Só existe UM lançamento nesta página (`TRANSACAO_EXISTENTE`), então só há
  // um input de arquivo na lista — seguro selecionar sem ambiguidade.
  await page
    .locator('input[type="file"]')
    .first()
    .setInputFiles({ name: 'nota.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 fake') });

  await expect.poll(() => chamadasDeStorage.length).toBeGreaterThan(0);
  expect(chamadasDeStorage[0]).toContain(
    `/storage/v1/object/notas/empresa-anexo-nota/${TRANSACAO_EXISTENTE.id}/nota.pdf`,
  );
});

// Ruling do controlador (rodada de correção): a dívida 26 cobre o caminho
// INTEIRO Lançamentos → "Ver detalhes" → drawer, não só o clipe da lista.
// `LancamentosPage.tsx` era o resquício mudo — `aoAnexar`/`aoRemoverAnexo`
// ficavam `() => {}` mesmo depois do gate do Storage cair. Este teste prova
// que o input DENTRO do drawer, chegando por `LancamentosPage` (não por um
// componente isolado), chama `subirNota` de verdade — mesmo padrão do teste
// acima para o clipe da lista.
test('escolher um arquivo no input do drawer (via LancamentosPage) chama subirNota', async ({ page }) => {
  const chamadasDeStorage: string[] = [];
  await page.route('**/storage/v1/object/**', (route) => {
    chamadasDeStorage.push(route.request().url());
    return route.fulfill({ status: 200, contentType: 'application/json', body: '{"Key":"ok"}' });
  });

  await montarPagina(page);

  // `montarPagina` responde ao PATCH de `transacoes` com `[]` (suficiente
  // para os outros testes, que não olham o resultado do PATCH) — mas
  // `atualizarTransacao` usa `.select().single()`, que EXIGE exatamente uma
  // linha de volta. Sobrescreve só para este teste, com a linha atualizada
  // (registrado DEPOIS de `montarPagina`, então tem prioridade).
  await page.route('**/rest/v1/transacoes*', (route) => {
    if (route.request().method() !== 'PATCH') return route.fallback();
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        ...TRANSACAO_EXISTENTE,
        boleto_url: `empresa-anexo-nota/${TRANSACAO_EXISTENTE.id}/nota-drawer.pdf`,
      }),
    });
  });

  await page.getByRole('button', { name: `Ver detalhes de ${TRANSACAO_EXISTENTE.descricao}` }).click();
  const drawer = page.getByRole('dialog');
  await expect(drawer).toBeVisible();

  await drawer
    .getByLabel('Anexar nota fiscal')
    .setInputFiles({ name: 'nota-drawer.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 fake') });

  await expect.poll(() => chamadasDeStorage.length).toBeGreaterThan(0);
  expect(chamadasDeStorage[0]).toContain(
    `/storage/v1/object/notas/empresa-anexo-nota/${TRANSACAO_EXISTENTE.id}/nota-drawer.pdf`,
  );

  // Sucesso atualiza o drawer no lugar: "Remover" aparece sem fechar/reabrir.
  await expect(drawer.getByRole('button', { name: 'Remover' })).toBeVisible();
});

// I4 da revisão final do branch: `subirNota`/`removerNota` são chamadas fora
// de qualquer mutation do TanStack Query, e antes desta correção nada
// invalidava a query de transações cacheada (`useTransacoes`) depois do
// upload. Este teste prova que subir um arquivo pelo CLIPE DA LISTA dispara
// um novo GET de `transacoes` (o refetch que `invalidateQueries` provoca) —
// sem isso, fechar e reabrir o drawer continuava mostrando "Anexar nota
// fiscal" com o `boleto_url` velho (null), mesmo depois do upload ter dado
// certo.
test('subir anexo pelo clipe da lista invalida o cache -- refetch real de transacoes', async ({ page }) => {
  await page.route('**/storage/v1/object/**', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '{"Key":"ok"}' }),
  );

  await montarPagina(page);

  // Registrada DEPOIS de `montarPagina` (LIFO: rota mais recente vence) --
  // sem isto, o `**/rest/v1/transacoes*` que `montarPagina` já registrou
  // continuaria respondendo tudo, e o contador nunca incrementaria.
  let getsDeTransacoes = 0;
  await page.route('**/rest/v1/transacoes*', (route) => {
    if (route.request().method() === 'GET') {
      getsDeTransacoes += 1;
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([TRANSACAO_EXISTENTE]),
      });
    }
    if (route.request().method() === 'PATCH') {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ...TRANSACAO_EXISTENTE, boleto_url: 'empresa-anexo-nota/x/nota.pdf' }),
      });
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
  });
  const getsAntes = getsDeTransacoes;

  await page
    .locator('input[type="file"]')
    .first()
    .setInputFiles({ name: 'nota.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 fake') });

  // O refetch é assíncrono (dispara depois do PATCH resolver) -- `poll`
  // espera o novo GET aparecer em vez de checar uma contagem síncrona.
  await expect.poll(() => getsDeTransacoes).toBeGreaterThan(getsAntes);
});

// Feedback mínimo (I4): sem isto, subir pelo clipe da lista não dava NENHUM
// sinal visível de sucesso -- o ícone de clipe continuava igual antes e
// depois do upload.
test('subir anexo pelo clipe da lista mostra um indicador de sucesso', async ({ page }) => {
  await page.route('**/storage/v1/object/**', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '{"Key":"ok"}' }),
  );
  await page.route('**/rest/v1/transacoes*', (route) => {
    if (route.request().method() === 'PATCH') {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ...TRANSACAO_EXISTENTE, boleto_url: 'empresa-anexo-nota/x/nota.pdf' }),
      });
    }
    if (route.request().method() === 'GET') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([TRANSACAO_EXISTENTE]) });
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
  });

  await montarPagina(page);

  await page
    .locator('input[type="file"]')
    .first()
    .setInputFiles({ name: 'nota.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 fake') });

  await expect(page.getByTestId('anexo-sucesso')).toBeVisible();
});
