/**
 * Orçamento por centro de custo (Task 9, migration 0037, microprocesso 2.6)
 * — a metade EMPRESA: a tela tem aba própria, "Orçamento" (`empresaOrcamento`,
 * Task 14), e só existe no app de empresa. Fica em `visual-empresa/` (não em
 * `visual/`) por isso: `visual` roda contra a porta 5183 (modo pessoal),
 * `visual-empresa` contra a 5184 — achado Minor 4 da revisão da rodada 1, que
 * pegou os quatro testes daqui navegando com uma porta 5184 codificada à mão
 * dentro do projeto `visual`, fora da suíte que audita regressão de empresa.
 *
 * ⚠️ Até a Task 14 a tela morava dentro da aba DRE (Ruling 12 do controlador,
 * de madrugada em 23/08). O dono reverteu isso no mesmo dia, por entrevista:
 * escolheu aba própria — o mapa de processos confirma que `2.6` não pertence
 * ao `2.3` (DRE gerencial). Os testes abaixo navegam para
 * `/__preview/empresa-orcamento`, não mais para `/__preview/empresa-dre`. A
 * prova de que a DRE **não** renderiza mais o comparativo mora em
 * `tests/visual/empresa-vistas.spec.ts` (a mesma suíte que testa a DRE).
 *
 * O teste do espaço PESSOAL (o seletor NÃO aparece) e o espelho do POST sem
 * `setor_id` continuam em `tests/visual/orcamento-centro.spec.ts` — são do
 * app pessoal, que roda contra a 5183.
 */
import { expect, test } from 'playwright/test';

// Congela o relógio no mês dos mocks: a DRE (e o comparativo) recortam pelo
// MÊS CORRENTE (`periodoDoMesCorrente`), então sem isto o teste apodrece
// sozinho quando a data real sair de agosto/2026.
const MOMENTO_DOS_MOCKS = new Date('2026-08-15T12:00:00');
const MES_REFERENCIA = '2026-08';

const SETOR_COMERCIAL = { id: 'setor-comercial', nome: 'Comercial' };
const SETOR_OPERACIONAL = { id: 'setor-operacional', nome: 'Operacional' };

const CATEGORIA_ALUGUEL = {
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

function transacao(id: string, valor: number, setorId: string | null) {
  return {
    id,
    tipo: 'saida',
    efetivada: true,
    valor,
    descricao: `Despesa ${id}`,
    data: '2026-08-10',
    categoria_id: CATEGORIA_ALUGUEL.id,
    conta_id: 'c1',
    espaco_id: 'usuario-mock',
    setor_id: setorId,
    origem: 'manual',
    origem_metadata: null,
    boleto_url: null,
    criado_por: null,
    criado_em: '',
    atualizado_em: '',
  };
}

function orcamento(id: string, limite: number, setorId: string | null) {
  return {
    id,
    categoria_id: CATEGORIA_ALUGUEL.id,
    mes_referencia: MES_REFERENCIA,
    limite,
    setor_id: setorId,
    espaco_id: 'usuario-mock',
    criado_em: '',
    atualizado_em: '',
  };
}

test('Aba Orçamento mostra orçado x realizado por centro de custo, sem misturar setores (2.6)', async ({ page }) => {
  await page.clock.setFixedTime(MOMENTO_DOS_MOCKS);
  await page.route('**/rest/v1/categorias*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([CATEGORIA_ALUGUEL]) }),
  );
  await page.route('**/rest/v1/setores*', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([SETOR_COMERCIAL, SETOR_OPERACIONAL]),
    }),
  );
  await page.route('**/rest/v1/orcamentos*', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        orcamento('orc-empresa', 1000, null),
        orcamento('orc-comercial', 300, SETOR_COMERCIAL.id),
      ]),
    }),
  );
  await page.route('**/rest/v1/transacoes*', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        transacao('t-empresa', 200, null),
        transacao('t-comercial', 150, SETOR_COMERCIAL.id),
        // Gasto do Operacional: NÃO tem orçamento nenhum, e não pode vazar
        // para o realizado de "Sem centro definido" nem de "Comercial".
        transacao('t-operacional', 999, SETOR_OPERACIONAL.id),
      ]),
    }),
  );

  await page.goto('/__preview/empresa-orcamento');

  // Âncora positiva ANTES de qualquer asserção de valor.
  await expect(page.getByRole('heading', { name: 'Orçamento por centro de custo' })).toBeVisible();

  const lista = page.getByTestId('lista-orcado-realizado');
  const blocoSemCentro = lista.getByRole('listitem', { name: /Sem centro definido/ });
  await expect(blocoSemCentro).toContainText('R$ 1.000,00'); // orçado
  await expect(blocoSemCentro).toContainText('R$ 200,00'); // realizado: só t-empresa

  const blocoComercial = lista.getByRole('listitem', { name: /Comercial/ });
  await expect(blocoComercial).toContainText('R$ 300,00'); // orçado
  await expect(blocoComercial).toContainText('R$ 150,00'); // realizado: só t-comercial

  // O gasto do Operacional (999) não aparece em nenhum dos dois blocos: não
  // há orçamento para aquele centro, então ele não entra no comparativo.
  await expect(lista.getByText('R$ 999,00')).toHaveCount(0);

  // Task 19 (dívida 18) — trava a SEMÂNTICA do rótulo: "Sem centro definido"
  // NÃO promete o total da empresa. Se o filtro (ou o rótulo) voltasse a
  // prometer visibilidade total, este bloco somaria o gasto do Comercial
  // (200+150=350) e/ou do Operacional (+999=1.349) junto com o dele próprio
  // — nenhum dos dois pode aparecer no bloco "Sem centro definido".
  await expect(blocoSemCentro).not.toContainText('R$ 350,00');
  await expect(blocoSemCentro).not.toContainText('R$ 1.349,00');
});

test('Definir orçamento manda setor_id no POST — prova por mutação (2.1/2.6)', async ({ page }) => {
  await page.clock.setFixedTime(MOMENTO_DOS_MOCKS);
  let corpoEnviado: unknown = null;

  await page.route('**/rest/v1/categorias*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([CATEGORIA_ALUGUEL]) }),
  );
  await page.route('**/rest/v1/setores*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([SETOR_COMERCIAL]) }),
  );
  await page.route('**/rest/v1/transacoes*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await page.route('**/rest/v1/orcamentos*', async (route) => {
    if (route.request().method() === 'POST') {
      corpoEnviado = route.request().postDataJSON();
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({ id: 'novo', ...(corpoEnviado as Record<string, unknown>) }),
      });
      return;
    }
    await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
  });

  await page.goto('/__preview/empresa-orcamento');
  await expect(page.getByRole('heading', { name: 'Orçamento por centro de custo' })).toBeVisible();

  await page.getByRole('button', { name: 'Definir orçamento' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();

  await dialog.getByRole('button', { name: /^Categoria\b/i }).click();
  await page.getByRole('option', { name: 'Aluguel' }).click();
  await dialog.getByLabel('Centro de custo').selectOption(SETOR_COMERCIAL.id);
  await dialog.getByLabel(/limite mensal/i).fill('50000'); // máscara de centavos: 50000 → R$ 500,00
  await dialog.getByRole('button', { name: 'Salvar orçamento' }).click();

  await expect.poll(() => corpoEnviado).not.toBeNull();
  // Prova por mutação: se a implementação omitir `setor_id` do insert, esta
  // asserção fica vermelha (o campo vem `undefined`, não `SETOR_COMERCIAL.id`).
  expect(corpoEnviado).toMatchObject({
    categoria_id: CATEGORIA_ALUGUEL.id,
    limite: 500,
    mes_referencia: MES_REFERENCIA,
    setor_id: SETOR_COMERCIAL.id,
  });
});

test('Definir orçamento sem escolher setor manda setor_id nulo ("Sem centro definido")', async ({ page }) => {
  await page.clock.setFixedTime(MOMENTO_DOS_MOCKS);
  let corpoEnviado: unknown = null;

  await page.route('**/rest/v1/categorias*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([CATEGORIA_ALUGUEL]) }),
  );
  await page.route('**/rest/v1/setores*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([SETOR_COMERCIAL]) }),
  );
  await page.route('**/rest/v1/transacoes*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await page.route('**/rest/v1/orcamentos*', async (route) => {
    if (route.request().method() === 'POST') {
      corpoEnviado = route.request().postDataJSON();
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({ id: 'novo', ...(corpoEnviado as Record<string, unknown>) }),
      });
      return;
    }
    await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
  });

  await page.goto('/__preview/empresa-orcamento');
  await page.getByRole('button', { name: 'Definir orçamento' }).click();
  const dialog = page.getByRole('dialog');

  // O seletor de centro de custo já nasce em "Sem centro definido" (opção vazia).
  await expect(dialog.getByLabel('Centro de custo')).toHaveValue('');

  await dialog.getByRole('button', { name: /^Categoria\b/i }).click();
  await page.getByRole('option', { name: 'Aluguel' }).click();
  await dialog.getByLabel(/limite mensal/i).fill('20000');
  await dialog.getByRole('button', { name: 'Salvar orçamento' }).click();

  await expect.poll(() => corpoEnviado).not.toBeNull();
  expect((corpoEnviado as Record<string, unknown>).setor_id).toBeNull();
});

test('Orçado x realizado em erro de carga: não fabrica R$ 0,00 (precedente vinculante)', async ({ page }) => {
  await page.clock.setFixedTime(MOMENTO_DOS_MOCKS);
  await page.route('**/rest/v1/categorias*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await page.route('**/rest/v1/setores*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await page.route('**/rest/v1/transacoes*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  // A consulta que falha é justamente a de orçamentos.
  await page.route('**/rest/v1/orcamentos*', (route) =>
    route.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"erro simulado no teste"}' }),
  );

  await page.goto('/__preview/empresa-orcamento');

  const secao = page.getByTestId('orcado-realizado');
  // Âncora positiva ANTES de qualquer asserção negativa: a seção reagiu ao
  // erro (a mensagem apareceu), não ficou em branco/carregando pra sempre.
  await expect(secao.getByText('Não consegui carregar o orçamento por centro de custo agora. Recarregue a página.')).toBeVisible();

  // Nem a lista resolvida, nem "Nenhum orçamento definido" (que seria
  // indistinguível de um mês genuinamente vazio), nem nenhum "R$" fabricado.
  await expect(secao.getByTestId('lista-orcado-realizado')).toHaveCount(0);
  await expect(secao.getByText(/Nenhum orçamento/)).toHaveCount(0);
  await expect(secao.getByText(/R\$/)).toHaveCount(0);
});

// Achado Important 2 da revisão da rodada 1: o botão "Definir orçamento"
// ficava fora do isPending/isError da SEÇÃO (que só gateia a tabela) — e o
// diálogo que ele abre monta `categoriasDeDespesa` a partir de `categorias`
// DIRETO, sem olhar pending/erro nenhum. Se a consulta de categorias falhar,
// a lista fica `[]`, e o AddOrcamentoDialog acende o ramo "Todas as
// categorias de despesa já têm orçamento definido" — um FATO FALSO (a busca
// falhou, não é que não sobrou categoria), induzindo a criar uma categoria
// duplicada. Itens/setores/orçamentos aqui respondem RÁPIDO E BEM: só a
// consulta de categorias falha, para provar que o botão reage a ELA
// especificamente, não só ao isPending/isError que a seção já tinha.
test('Botão "Definir orçamento" trava se as categorias falharem, e não afirma "já têm orçamento" (Important 2)', async ({
  page,
}) => {
  await page.clock.setFixedTime(MOMENTO_DOS_MOCKS);
  await page.route('**/rest/v1/categorias*', (route) =>
    route.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"erro simulado no teste"}' }),
  );
  await page.route('**/rest/v1/setores*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await page.route('**/rest/v1/transacoes*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await page.route('**/rest/v1/orcamentos*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );

  await page.goto('/__preview/empresa-orcamento');

  // Âncora positiva: a seção existe e resolveu (categorias não faz parte do
  // seu próprio isPending/isError — o corpo mostra "Nenhum orçamento", que é
  // verdade aqui: itens/setores/orçamentos vieram vazios de verdade).
  await expect(page.getByRole('heading', { name: 'Orçamento por centro de custo' })).toBeVisible();

  const botao = page.getByRole('button', { name: 'Definir orçamento' });
  await expect(botao).toBeDisabled();

  // Prova por mutação: se o disabled voltar a depender só do isPending/isError
  // da seção (sem `categoriasPending`/`categoriasError`), esta asserção
  // vermelha é o que pega. Sem o clique disparar (botão trava de verdade),
  // o diálogo nunca abre e a frase falsa nunca aparece.
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByText(/já têm orçamento definido/)).toHaveCount(0);
});

// Task 14 reverteu o Ruling 12: `OrcadoXRealizado` saiu de dentro da DRE e
// ganhou aba própria. Prova a DIREÇÃO QUE FALTA — as outras seis provas deste
// arquivo já mostram que o componente renderiza em `/__preview/empresa-orcamento`;
// esta prova que ele NÃO renderiza mais em `/__preview/empresa-dre`, mesmo com
// dado que o preencheria (achado I5 da revisão ampla: sem isto, um teste
// "DRE não mostra Orçamento" com mocks vazios passaria mesmo se o componente
// nunca tivesse saído de lá — a lista de orçamentos abaixo é a MESMA que faz
// a linha "Sem centro definido" aparecer no teste de cima).
test('DRE não renderiza mais o orçado x realizado (Ruling 12 revertido, Task 14)', async ({ page }) => {
  await page.clock.setFixedTime(MOMENTO_DOS_MOCKS);
  await page.route('**/rest/v1/categorias*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([CATEGORIA_ALUGUEL]) }),
  );
  await page.route('**/rest/v1/setores*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([SETOR_COMERCIAL]) }),
  );
  await page.route('**/rest/v1/orcamentos*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([orcamento('orc-empresa', 1000, null)]) }),
  );
  await page.route('**/rest/v1/transacoes*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([transacao('t-empresa', 200, null)]) }),
  );

  await page.goto('/__preview/empresa-dre');

  // Âncora positiva: a DRE em si está de pé (a tabela por categoria antiga
  // -- `dre-secao-tabela` -- saiu na Task 8 da Fase B; a faixa de medidores
  // é o equivalente atual "a tela carregou de verdade").
  await expect(page.getByTestId('dre-faixa-medidores')).toBeVisible();

  // O bloco do comparativo — pelo `data-testid` do `GlassCard` que o
  // envolve, e pelo heading que só ele desenha — não existe mais nesta rota.
  await expect(page.getByTestId('orcado-realizado')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Orçamento por centro de custo' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Definir orçamento' })).toHaveCount(0);
});
