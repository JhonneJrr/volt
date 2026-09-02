import { expect, test } from 'playwright/test';
import { medirAlvosTocaveis } from './helpers/piso';
import { mockarVinculoDoDono } from '../helpers/vinculoDoDono';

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
  // Task 8: `LancamentosPage` passou a chamar `useSetores(espacoId)` — vazio
  // aqui é aditivo, mesmo raciocínio do mock de `orcamentos` acima.
  await page.route('**/rest/v1/setores*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  // Ajustes pós-teste (02/09): a edição inline só é OFERECIDA a quem pode
  // alterar a linha -- o preview olha como dono.
  await mockarVinculoDoDono(page);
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
  // `/__preview/*` monta a casca sem sessão -- a Topbar (Tarefa 3) não monta
  // aí, e `LancamentosPage` não desenha mais o próprio <h1>. `[data-lancamentos]`
  // (raiz da página) é a âncora "carregou" que sobra.
  await expect(page.locator('[data-lancamentos]')).toBeVisible(); // âncora positiva
}

// 13.1 lançamentos contábeis (escrituração) — Lançamentos cria uma saída pela
// LINHA RÁPIDA (Task 2, spec §5 decisão e — substituiu o botão "Novo
// lançamento" + `AddGastoDialog` em modo criação). Prova por MUTAÇÃO: captura
// o POST e confere corpo, não só "a linha limpou". A cobertura funda de
// `LinhaRapidaLancamento` (Enter, foco, Esc, toggle) mora em
// `tests/visual-empresa/planilha-viva.spec.ts` — este teste só garante que a
// integração na PÁGINA (`ListaGastos` → `ListaDeLancamentos`) continua viva.
test('a linha rápida grava uma saída da empresa, com origem manual (13.1)', async ({ page }) => {
  let corpoEnviado: unknown = null;
  await prepararLancamentos(page, { onPost: (corpo) => (corpoEnviado = corpo) });

  await expect(page.getByText('Papelaria')).toBeVisible(); // âncora: a lista existente já renderizou

  const linha = page.locator('[data-linha-rapida-lancamento]');
  await linha.getByLabel('Descrição').fill('Combustível');
  await linha.getByLabel('Valor').fill('5000'); // máscara de centavos: 5000 → R$ 50,00
  await linha.getByLabel('Categoria').selectOption('cat-mercado');
  await linha.getByLabel('Valor').press('Enter');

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

// Task 3 (spec §5, "o modal morre na porta empresa"): o botão "Editar" +
// `AddGastoDialog` saíram de `LancamentosPage.tsx` por completo — a edição
// agora é INLINE, direto na linha (`CelulaEditavel`, `ListaDeLancamentos.tsx`
// com a prop `edicaoInline`). Este teste (que já existia antes da Task 3,
// contra o caminho do modal) foi reescrito para o novo caminho — mesma
// garantia, PATCH mira a linha CERTA (achado recorrente nesta fase, ver
// `empresa-vistas.spec.ts`, "a linha certa, não qualquer uma"), só que agora
// clicando a célula de descrição em vez de abrir um diálogo.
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

  const rotulo = 'Descrição de Papelaria';
  await page.getByRole('button', { name: rotulo }).click();
  const campo = page.getByLabel(rotulo);
  await expect(campo).toHaveValue('Papelaria');

  await campo.fill('Papelaria e material de escritório');
  await campo.press('Enter');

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
  await page.route('**/rest/v1/setores*', (route) =>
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
  await expect(page.locator('[data-lancamentos]')).toBeVisible();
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
// Escopo (Task 2 ajustou): `data-lancamentos-acoes` PERDEU seu único
// controle ("Novo lançamento" — a linha rápida o substituiu, e mora dentro
// de `data-lancamentos-lista`) — ficou só texto (`h1`+subtítulo), então sai
// do loop de "tem de ter controle" e ganha uma asserção própria abaixo,
// documentando o zero. `data-lancamentos-lista` continua cobrindo os
// controles que esta seção desenha: agora a linha rápida
// (`LinhaRapidaLancamento`) e cada linha de `ListaDeLancamentos`. O
// `FiltrosGastos` entre os dois fica DE FORA de propósito: é reaproveitado
// sem mudança do app pessoal (a task pediu reúso, não reforma), e o teste
// abaixo documenta por quê.
test('os controles desta tela (cabeçalho e lista) têm pelo menos 44px de alvo tocável', async ({
  page,
}) => {
  await prepararLancamentos(page);
  await expect(page.getByText('Papelaria')).toBeVisible(); // âncora positiva

  const alvosAcoes = await medirAlvosTocaveis(page, '[data-lancamentos-acoes]');
  expect(alvosAcoes, '[data-lancamentos-acoes]: virou só texto — a criação mudou de casa (Task 2)').toEqual([]);

  const alvos = await medirAlvosTocaveis(page, '[data-lancamentos-lista]');
  const semCaixa = alvos.filter((a) => !a.temCaixa);
  expect(semCaixa.map((a) => `${a.tag} "${a.nome}"`), 'data-lancamentos-lista: alvo sem caixa tocável').toEqual([]);
  expect(alvos.length, 'data-lancamentos-lista: nenhum controle encontrado').toBeGreaterThan(0);
  for (const a of alvos) {
    expect(a.alturaTocavel, `data-lancamentos-lista "${a.nome}": altura`).toBeGreaterThanOrEqual(44);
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
  await page.route('**/rest/v1/setores*', (route) =>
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
  // A lista/filtros não desenham por cima do erro. Task 2: o cabeçalho não
  // tem mais botão (a criação virou a linha rápida, que só monta FORA do
  // estado de erro). Tarefa 3: o `h1` saiu (foi para a Topbar, que não monta
  // em `/__preview/*`) — quem prova que o cabeçalho continua de pé agora é o
  // wrapper `[data-lancamentos-acoes]` (só texto, ver comentário no JSX).
  await expect(page.locator('[data-lancamentos-acoes]')).toBeVisible(); // o cabeçalho continua de pé
  await expect(page.locator('[data-linha-rapida-lancamento]')).toHaveCount(0); // a linha rápida não desenha por cima do erro
  await expect(page.getByRole('button', { name: 'Mês todo' })).toHaveCount(0); // mas os filtros, não
});
