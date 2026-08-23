import { expect, test } from 'playwright/test';
import { medirAlvosTocaveis } from './helpers/piso';

const PORTA = process.env.VOLT_PORTA_EMPRESA ?? '5184';
const BASE = `http://localhost:${PORTA}`;

// Congela o relógio no mês dos mocks: `LancamentosPage` recorta as transações
// pelo MÊS CORRENTE (`periodoDoMesCorrente`), então sem isto o teste apodrece
// sozinho quando a data real sair de agosto/2026.
const MOMENTO_DOS_MOCKS = new Date('2026-08-15T12:00:00');

const CATEGORIA = {
  id: 'cat-mercado',
  nome: 'Mercado',
  icone: 'shopping-cart',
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

const LANCAMENTO_EXISTENTE = {
  id: 't1',
  tipo: 'saida',
  efetivada: true,
  valor: 120,
  descricao: 'Papelaria',
  data: '2026-08-10',
  categoria_id: 'cat-mercado',
  conta_id: 'c1',
  espaco_id: 'usuario-mock',
  setor_id: null,
  origem: 'manual',
  origem_metadata: null,
  boleto_url: null,
  criado_por: null,
  criado_em: '',
  atualizado_em: '',
};

async function prepararLancamentos(
  page: import('playwright/test').Page,
  opcoes: { onPost?: (corpo: unknown) => unknown; onPatch?: (id: string, corpo: unknown) => unknown } = {},
) {
  await page.clock.setFixedTime(MOMENTO_DOS_MOCKS);
  await page.route('**/rest/v1/categorias*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([CATEGORIA]) }),
  );
  await page.route('**/rest/v1/contas*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([CONTA]) }),
  );
  // useGastosData chama useOrcamentos() mesmo aqui, que não lê orçamento —
  // mock aditivo (achado da revisão da Task 7 sobre 'erro' bundlar as 4
  // consultas): sem isto, a rota real cai fora do sandbox de teste e
  // 'erro' fica verdadeiro por um motivo que esta tela não desenha.
  await page.route('**/rest/v1/orcamentos*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await page.route('**/rest/v1/transacoes*', async (route) => {
    const metodo = route.request().method();
    if (metodo === 'POST' && opcoes.onPost) {
      const corpo = route.request().postDataJSON();
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({ id: 'novo', ...(corpo as Record<string, unknown>) }),
      });
      opcoes.onPost(corpo);
      return;
    }
    if (metodo === 'PATCH' && opcoes.onPatch) {
      const url = route.request().url();
      const idNaUrl = new URL(url).searchParams.get('id') ?? '';
      const corpo = route.request().postDataJSON();
      await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
      opcoes.onPatch(idNaUrl, corpo);
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([LANCAMENTO_EXISTENTE]),
    });
  });
  await page.goto(`${BASE}/__preview/empresa-lancamentos`);
  await expect(page.getByRole('heading', { name: 'Lançamentos' })).toBeVisible(); // âncora positiva
}

// 13.1 lançamentos contábeis (escrituração) — Lançamentos cria uma saída via
// os MESMOS componentes do app pessoal (`AddGastoDialog`/`useGastosData`).
// Prova por MUTAÇÃO: captura o POST e confere corpo, não só "o diálogo abriu".
test('Novo lançamento grava uma saída da empresa, com origem manual (13.1)', async ({ page }) => {
  let corpoEnviado: unknown = null;
  await prepararLancamentos(page, { onPost: (corpo) => (corpoEnviado = corpo) });

  await expect(page.getByText('Papelaria')).toBeVisible(); // âncora: a lista existente já renderizou

  await page.getByRole('button', { name: 'Novo lançamento' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();

  await dialog.getByLabel(/valor/i).fill('5000'); // máscara de centavos: 5000 → R$ 50,00
  await dialog.getByLabel(/descri/i).fill('Combustível');
  await dialog.getByRole('button', { name: /^Categoria\b/i }).click();
  await page.getByRole('option', { name: 'Mercado' }).click();
  await dialog.getByRole('button', { name: /^Conta\b/i }).click();
  await page.getByRole('option', { name: 'Banco Empresa' }).click();
  await dialog.getByRole('button', { name: 'Salvar gasto' }).click();

  await expect.poll(() => corpoEnviado).not.toBeNull();
  expect(corpoEnviado).toMatchObject({
    tipo: 'saida',
    origem: 'manual',
    descricao: 'Combustível',
    valor: 50,
    categoria_id: 'cat-mercado',
    conta_id: 'c1',
    efetivada: true,
  });
});

// Editar reusa o MESMO `AddGastoDialog`, agora em modo edição — prova por
// mutação: o PATCH tem de mirar a linha CERTA (achado recorrente nesta fase,
// ver `empresa-vistas.spec.ts`, "a linha certa, não qualquer uma").
test('editar um lançamento existente manda PATCH para a linha certa (13.1)', async ({ page }) => {
  let idPatch = '';
  let corpoPatch: unknown = null;
  await prepararLancamentos(page, {
    onPatch: (id, corpo) => {
      idPatch = id;
      corpoPatch = corpo;
    },
  });

  await expect(page.getByText('Papelaria')).toBeVisible(); // âncora positiva

  await page.getByRole('button', { name: /Editar gasto Papelaria/ }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel(/descri/i)).toHaveValue('Papelaria');

  await dialog.getByLabel(/descri/i).fill('Papelaria e material de escritório');
  await dialog.getByRole('button', { name: 'Salvar alterações' }).click();

  await expect.poll(() => corpoPatch).not.toBeNull();
  expect(idPatch).toBe('eq.t1'); // a linha CERTA, não qualquer uma (PostgREST: id=eq.<id>)
  expect(corpoPatch).toMatchObject({ descricao: 'Papelaria e material de escritório' });
});

// O filtro de categoria (`FiltrosGastos`) reage de verdade — não é decoração.
test('o filtro de categoria esconde os lançamentos de outras categorias', async ({ page }) => {
  const OUTRA_CATEGORIA = { ...CATEGORIA, id: 'cat-servicos', nome: 'Serviços' };
  const OUTRO_LANCAMENTO = {
    ...LANCAMENTO_EXISTENTE,
    id: 't2',
    descricao: 'Consultoria jurídica',
    categoria_id: 'cat-servicos',
  };

  await page.clock.setFixedTime(MOMENTO_DOS_MOCKS);
  await page.route('**/rest/v1/categorias*', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([CATEGORIA, OUTRA_CATEGORIA]),
    }),
  );
  await page.route('**/rest/v1/contas*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([CONTA]) }),
  );
  await page.route('**/rest/v1/orcamentos*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await page.route('**/rest/v1/transacoes*', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([LANCAMENTO_EXISTENTE, OUTRO_LANCAMENTO]),
    }),
  );

  await page.goto(`${BASE}/__preview/empresa-lancamentos`);
  await expect(page.getByRole('heading', { name: 'Lançamentos' })).toBeVisible();
  await expect(page.getByText('Papelaria')).toBeVisible();
  await expect(page.getByText('Consultoria jurídica')).toBeVisible();

  await page.getByRole('button', { name: 'Mercado' }).click();

  await expect(page.getByText('Papelaria')).toBeVisible();
  await expect(page.getByText('Consultoria jurídica')).toHaveCount(0);
});

// Piso de 44px: mesma disciplina de `conferencia`/`hierarquia`
// (`helpers/piso.ts`) — mede a CAIXA renderizada, nunca a classe do JSX
// (`cn()` deste projeto não usa tailwind-merge). Medido com o diálogo
// FECHADO: os controles do formulário nascem/somem com ele, então medir a
// lista é o que fica estável.
//
// Escopo: `data-lancamentos-acoes` (o cabeçalho, com "Novo lançamento") e
// `data-lancamentos-lista` (o `GlassCard` com `ListaGastos`) — os DOIS
// pedaços que ESTA task desenhou. O `FiltrosGastos` entre os dois fica DE
// FORA de propósito: é reaproveitado sem mudança do app pessoal (a task
// pediu reúso, não reforma), e o teste abaixo documenta por quê.
test('os controles desta tela (cabeçalho e lista) têm pelo menos 44px de alvo tocável', async ({
  page,
}) => {
  await prepararLancamentos(page);
  await expect(page.getByText('Papelaria')).toBeVisible(); // âncora positiva

  for (const raiz of ['[data-lancamentos-acoes]', '[data-lancamentos-lista]']) {
    const alvos = await medirAlvosTocaveis(page, raiz);
    const semCaixa = alvos.filter((a) => !a.temCaixa);
    expect(semCaixa.map((a) => `${a.tag} "${a.nome}"`), `${raiz}: alvo sem caixa tocável`).toEqual([]);
    expect(alvos.length, `${raiz}: nenhum controle encontrado`).toBeGreaterThan(0);
    for (const a of alvos) {
      expect(a.alturaTocavel, `${raiz} "${a.nome}": altura`).toBeGreaterThanOrEqual(44);
    }
  }
});

// Achado medido, não escondido: os chips de período do `FiltrosGastos`
// reaproveitado (inalterado do app pessoal) ficam ABAIXO do piso de 44px
// desta seção. Documentado como teste — não como comentário solto — para que
// uma correção futura em `FiltrosGastos` (que exigiria tocar um componente AO
// VIVO do app pessoal, decisão que esta task não toma sozinha) precise achar
// e apagar esta asserção, não descobrir o gap do zero.
test('achado conhecido: os chips de período do FiltrosGastos reaproveitado ficam abaixo do piso (não corrigido aqui — ver relatório da Task 7)', async ({
  page,
}) => {
  await prepararLancamentos(page);
  await expect(page.getByText('Papelaria')).toBeVisible(); // âncora positiva

  const alvoPeriodo = page.getByRole('button', { name: 'Mês todo' });
  const caixa = await alvoPeriodo.boundingBox();
  expect(caixa).not.toBeNull();
  expect(
    caixa!.height,
    'se isto ficou vermelho, FiltrosGastos foi corrigido — apague este teste',
  ).toBeLessThan(44);
});

// RULING da revisão da Task 7 (Important 1): `useGastosData` antes coagia
// falha para array vazio (`data ?? []`), indistinguível de "mês vazio" — e
// esta é a tela de CRIAÇÃO: quem vê "nenhum lançamento" depois de uma falha
// de rede tende a RELANÇAR um registro que já existe, duplicando dado real
// da empresa. Prova de que a tela nunca mostra contagem/vazio fabricados
// durante erro — mesma disciplina de `DrePage`/`PainelPage`
// ("Nunca mostre número que não veio dos dados").
test('em erro de carga, a tela NÃO diz "nenhum lançamento" nem mostra contagem zero fabricada', async ({
  page,
}) => {
  await page.clock.setFixedTime(MOMENTO_DOS_MOCKS);
  await page.route('**/rest/v1/categorias*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([CATEGORIA]) }),
  );
  await page.route('**/rest/v1/contas*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([CONTA]) }),
  );
  await page.route('**/rest/v1/orcamentos*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  // Só transações falha, de propósito: isolar a causa do erro exatamente
  // no que o nome do teste promete.
  await page.route('**/rest/v1/transacoes*', (route) =>
    route.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"erro simulado no teste"}' }),
  );

  await page.goto(`${BASE}/__preview/empresa-lancamentos`);

  // Âncora positiva ANTES de qualquer asserção negativa: a tela reagiu ao
  // erro (a mensagem apareceu), não ficou em branco/carregando pra sempre.
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.getByText('Não consegui carregar agora. Recarregue a página.')).toBeVisible();

  // A frase que uma tela de CRIAÇÃO nunca pode mostrar durante uma falha real
  // — ela convidaria a relançar um registro que já existe.
  await expect(page.getByText('Nenhum lançamento neste período')).toHaveCount(0);
  // Nenhuma contagem "0 lançamentos"/"0 lançamento" fabricada no cabeçalho da lista.
  await expect(page.getByText(/^0 lançamento/)).toHaveCount(0);
  // A lista/filtros não desenham por cima do erro.
  await expect(page.getByRole('button', { name: 'Novo lançamento' })).toBeVisible(); // o cabeçalho continua de pé
  await expect(page.getByRole('button', { name: 'Mês todo' })).toHaveCount(0); // mas os filtros, não
});
