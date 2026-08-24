/**
 * Dívida 19 (Task 15, decisão do dono em 23/08) — o eixo pendente × liquidado
 * não tinha produtor: nenhum caminho de UI gravava `efetivada: false`, então
 * "A pagar", "A receber" e "Conferência" ficavam vazias para sempre, mesmo
 * com a empresa cheia de lançamentos (ver `docs/ROADMAP-EMPRESA.md`, item 19).
 *
 * Esta suíte prova as DUAS pernas que a dívida exigia, não só uma:
 * (1) o checkbox "Ainda não foi pago" (`AddGastoDialog.tsx`, só quando
 *     `permitirPendente` — a `LancamentosPage`) grava `efetivada: false` no
 *     CORPO do POST — prova por mutação, não só "o diálogo abriu"; e
 * (2) a CONSEQUÊNCIA: o lançamento criado pendente aparece de verdade em
 *     "A pagar" e em "Conferência" — não só que o POST está certo. Fica em
 *     `visual-empresa/` (não em `visual/`): roda contra a porta com
 *     `VITE_MODO=empresa` (mesmo raciocínio do docblock de
 *     `orcamento-centro.spec.ts`).
 *
 * O que NÃO é desta suíte: a prova de que o campo continua AUSENTE (não
 * desabilitado) na `GastosPage`/`CompartilharPage` do app pessoal — essas
 * telas vivem em `tests/visual/` (porta pessoal) e a rede de regressão delas
 * (`leque-toque.spec.ts`, `nota-fiscal.spec.ts`) já captura o corpo do POST
 * de `adicionarGasto`; rodar essa rede isolada é o portão desta task.
 */
import { expect, test } from 'playwright/test';

// Congela o relógio no mês dos mocks: `LancamentosPage` recorta pelo MÊS
// CORRENTE (`periodoDoMesCorrente`) — sem isto o teste apodrece sozinho
// quando a data real sair de agosto/2026.
const MOMENTO_DOS_MOCKS = new Date('2026-08-15T12:00:00');

const CATEGORIA = {
  id: 'cat-aluguel',
  nome: 'Aluguel',
  icone: 'home',
  cor: '#6d5efc',
  tipo: 'despesa',
  arquivada: false,
  espaco_id: 'usuario-mock',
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
  espaco_id: 'usuario-mock',
  criado_em: '',
  atualizado_em: '',
};

/** Uma transação liquidada, já existente — âncora positiva em Lançamentos. */
const LANCAMENTO_LIQUIDADO_EXISTENTE = {
  id: 'seed-1',
  tipo: 'saida',
  efetivada: true,
  valor: 90,
  descricao: 'Material de escritório',
  data: '2026-08-05',
  categoria_id: CATEGORIA.id,
  conta_id: CONTA.id,
  espaco_id: 'usuario-mock',
  setor_id: null,
  origem: 'manual',
  origem_metadata: null,
  boleto_url: null,
  criado_por: null,
  criado_em: '',
  atualizado_em: '',
};

type Transacao = Record<string, unknown> & { tipo: string; efetivada: boolean };

/**
 * Filtro-aware, espelhando `aplicarFiltroTransacoes` (`lib/filtroTransacoes.ts`):
 * um mock que devolve a mesma lista pra qualquer query string não alcançaria a
 * prova de que CADA tela pede o filtro certo (lição já registrada em
 * `tests/visual/empresa-vistas.spec.ts`).
 */
function filtrarPorQuery(url: URL, itens: Transacao[]): Transacao[] {
  const tipo = url.searchParams.get('tipo');
  const efetivada = url.searchParams.get('efetivada');
  return itens.filter((t) => {
    if (tipo !== null && `eq.${t.tipo}` !== tipo) return false;
    if (efetivada !== null) {
      const querEfetivada = efetivada === 'eq.true';
      if (t.efetivada !== querEfetivada) return false;
    }
    return true;
  });
}

async function mockarDependenciasDeLancamentos(page: import('playwright/test').Page) {
  await page.route('**/rest/v1/categorias*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([CATEGORIA]) }),
  );
  await page.route('**/rest/v1/contas*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([CONTA]) }),
  );
  // useGastosData chama useOrcamentos() mesmo aqui (achado da revisão da
  // Task 7 sobre `erro` bundlar as 4 consultas) — mock aditivo, senão a rota
  // real cai fora do sandbox e `erro` vira `true` por um motivo que esta
  // tela não desenha.
  await page.route('**/rest/v1/orcamentos*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
}

test('o checkbox "Ainda não foi pago" grava efetivada:false, e o lançamento aparece em A pagar e em Conferência (dívida 19)', async ({
  page,
}) => {
  const itens: Transacao[] = [LANCAMENTO_LIQUIDADO_EXISTENTE as unknown as Transacao];
  let corpoEnviado: unknown = null;

  await page.clock.setFixedTime(MOMENTO_DOS_MOCKS);
  await mockarDependenciasDeLancamentos(page);
  await page.route('**/rest/v1/transacoes*', async (route) => {
    if (route.request().method() === 'POST') {
      const corpo = route.request().postDataJSON() as Record<string, unknown>;
      corpoEnviado = corpo;
      const criado = { id: 'novo-pendente', ...corpo } as Transacao;
      itens.push(criado);
      await route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify(criado) });
      return;
    }
    const url = new URL(route.request().url());
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(filtrarPorQuery(url, itens)),
    });
  });

  // --- 1) Cria o lançamento marcado como pendente, na tela Lançamentos ---
  await page.goto('/__preview/empresa-lancamentos');
  await expect(page.getByRole('heading', { name: 'Lançamentos' })).toBeVisible();
  await expect(page.getByText('Material de escritório')).toBeVisible(); // âncora positiva

  await page.getByRole('button', { name: 'Novo lançamento' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();

  await dialog.getByLabel(/valor/i).fill('30000'); // máscara de centavos: 30000 → R$ 300,00
  await dialog.getByLabel(/descri/i).fill('Aluguel de setembro');
  await dialog.getByRole('button', { name: /^Categoria\b/i }).click();
  await page.getByRole('option', { name: 'Aluguel' }).click();
  await dialog.getByRole('button', { name: /^Conta\b/i }).click();
  await page.getByRole('option', { name: 'Banco Empresa' }).click();

  const checkboxPendente = dialog.getByRole('checkbox', { name: 'Ainda não foi pago' });
  await expect(checkboxPendente).not.toBeChecked(); // default é liquidado
  await checkboxPendente.check();

  await dialog.getByRole('button', { name: 'Salvar gasto' }).click();

  // Prova por MUTAÇÃO: o corpo do POST, não só "o diálogo fechou".
  await expect.poll(() => corpoEnviado).not.toBeNull();
  expect(corpoEnviado).toMatchObject({
    tipo: 'saida',
    descricao: 'Aluguel de setembro',
    valor: 300,
    categoria_id: CATEGORIA.id,
    conta_id: CONTA.id,
    efetivada: false,
  });
  // `pendente` é campo de FORMULÁRIO, não coluna — nunca deve chegar ao wire
  // (o wrapper `useGastosData.adicionarGasto` monta o objeto campo a campo,
  // sem spread de `input`).
  expect('pendente' in (corpoEnviado as Record<string, unknown>)).toBe(false);

  // --- 2) A CONSEQUÊNCIA: aparece em "Pendências", sub-aba Pagar ---
  // `/__preview/empresa-pagar` (deep link ANTIGO) agora é um redirect (Task
  // 4) para `PendenciasPage` na sub-aba certa — "A pagar" deixou de ser uma
  // tela própria, virou `?aba=pagar`.
  await page.goto('/__preview/empresa-pagar');
  await expect(page).toHaveURL(/\?aba=pagar$/);
  await expect(page.getByRole('heading', { name: 'Pendências' })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Pagar' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText('Aluguel de setembro')).toBeVisible(); // não fica "Nenhuma conta em aberto"
  await expect(page.getByTestId('total-a-pagar')).toHaveText('R$ 300,00');

  // --- 3) A CONSEQUÊNCIA: aparece em "Pendências", sub-aba Conferir ---
  await page.goto('/__preview/empresa-conferencia');
  await expect(page).toHaveURL(/\?aba=conferir$/);
  await expect(page.getByRole('heading', { name: 'Pendências' })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Conferir' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText('Aluguel de setembro')).toBeVisible(); // não fica "Nada pendente de conferência"
  await expect(page.getByRole('button', { name: 'Conferir' })).toBeVisible();
});

test('sem marcar o checkbox, o lançamento continua liquidado — comportamento de sempre', async ({ page }) => {
  let corpoEnviado: unknown = null;

  await page.clock.setFixedTime(MOMENTO_DOS_MOCKS);
  await mockarDependenciasDeLancamentos(page);
  await page.route('**/rest/v1/transacoes*', async (route) => {
    if (route.request().method() === 'POST') {
      const corpo = route.request().postDataJSON() as Record<string, unknown>;
      corpoEnviado = corpo;
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({ id: 'novo-liquidado', ...corpo }),
      });
      return;
    }
    await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
  });

  await page.goto('/__preview/empresa-lancamentos');
  await expect(page.getByRole('heading', { name: 'Lançamentos' })).toBeVisible();

  await page.getByRole('button', { name: 'Novo lançamento' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();

  await dialog.getByLabel(/valor/i).fill('7500'); // 7500 → R$ 75,00
  await dialog.getByLabel(/descri/i).fill('Papelaria');
  await dialog.getByRole('button', { name: /^Categoria\b/i }).click();
  await page.getByRole('option', { name: 'Aluguel' }).click();
  await dialog.getByRole('button', { name: /^Conta\b/i }).click();
  await page.getByRole('option', { name: 'Banco Empresa' }).click();
  // Checkbox fica UNCHECKED — não tocamos nele: é o caminho de sempre.
  await dialog.getByRole('button', { name: 'Salvar gasto' }).click();

  await expect.poll(() => corpoEnviado).not.toBeNull();
  expect(corpoEnviado).toMatchObject({ descricao: 'Papelaria', efetivada: true });
  expect('pendente' in (corpoEnviado as Record<string, unknown>)).toBe(false);
});
