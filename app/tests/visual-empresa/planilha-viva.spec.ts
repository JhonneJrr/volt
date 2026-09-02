/**
 * Task 2 (Onda A, "planilha viva" — spec §5, decisão e): a criação de um
 * lançamento deixa de ser um diálogo modal e vira digitação corrida — uma
 * linha SEMPRE visível acima da lista (`LinhaRapidaLancamento.tsx`), montada
 * em `LancamentosPage.tsx` no lugar do antigo botão "Novo lançamento" +
 * `AddGastoDialog` em modo criação.
 *
 * Mesmo padrão de mock de rede dos vizinhos (`paleta.spec.ts`): rota REAL
 * (`/empresa/lancamentos`, não `__preview`), sessão FALSA via
 * `injetarSessaoFake`/`interceptarPerfilAcesso`, `interceptarRest` para as
 * listas que não mudam no teste. `transacoes` ganha uma rota própria para
 * capturar o corpo do POST — prova por MUTAÇÃO, não só "a linha limpou".
 *
 * Locators escopados em `[data-linha-rapida-lancamento]`: `FiltrosGastos`
 * (reaproveitado, logo abaixo na mesma página) também tem um
 * `role="group" aria-label="Filtrar por categoria"`, e "Categoria" sozinho
 * bateria nos dois — medido, não hipótese (a primeira versão deste arquivo
 * quebrou exatamente nisso).
 *
 * REGRA DURA DO PROJETO: sessão FALSA em `localStorage`, nenhuma rede real.
 */
import { expect, test } from 'playwright/test';
import type { Locator, Page } from 'playwright/test';
import { interceptarPerfilAcesso, interceptarRest } from '../visual/helpers/mock-rest';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';
import { mockarVinculoDoDono } from '../helpers/vinculoDoDono';

const MOMENTO_DOS_MOCKS = new Date('2026-08-15T12:00:00');

const CATEGORIA_DESPESA = {
  id: 'cat-mercado',
  nome: 'Mercado',
  icone: 'shopping-cart',
  cor: '#6d5efc',
  tipo: 'despesa',
  arquivada: false,
  espaco_id: 'empresa-planilha-viva',
  criado_em: '',
  atualizado_em: '',
};

const CATEGORIA_RECEITA = {
  id: 'cat-vendas',
  nome: 'Vendas',
  icone: 'trending-up',
  cor: '#2e9e6d',
  tipo: 'receita',
  arquivada: false,
  espaco_id: 'empresa-planilha-viva',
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
  espaco_id: 'empresa-planilha-viva',
  criado_em: '',
  atualizado_em: '',
};

type CorpoPost = Record<string, unknown>;

/**
 * Um lançamento já existente (Task 3): dentro do mês/quinzena que
 * `LancamentosPage` mostra por padrão sob `MOMENTO_DOS_MOCKS` (15/08/2026,
 * `periodo` default 'mes' cobre o mês inteiro — nenhum filtro de quinzena
 * precisa ser tocado pelo teste).
 */
const TRANSACAO_EXISTENTE = {
  id: 'transacao-existente-1',
  espaco_id: 'empresa-planilha-viva',
  conta_id: CONTA.id,
  categoria_id: CATEGORIA_DESPESA.id,
  valor: 120,
  tipo: 'saida',
  descricao: 'Aluguel do galpão',
  data: '2026-08-10',
  origem: 'manual',
  origem_metadata: null,
  boleto_url: null,
  efetivada: true,
  criado_por: 'usuario-teste',
  setor_id: null,
  criado_em: '2026-08-10T12:00:00Z',
  atualizado_em: '2026-08-10T12:00:00Z',
};

async function montarPagina(
  page: Page,
  opcoes: {
    onPost?: (corpo: CorpoPost) => void;
    onPatch?: (corpo: CorpoPost) => void;
    itensIniciais?: CorpoPost[];
  } = {},
): Promise<Locator> {
  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [
    { id: 'empresa-planilha-viva', nome: 'Empresa Planilha Viva', pessoal: false },
  ]);
  await injetarSessaoFake(page, 'usuario-teste');
  // Ajustes pós-teste (02/09): a edição inline só é OFERECIDA a quem pode
  // alterar a linha -- quem olha aqui é o dono.
  await mockarVinculoDoDono(page, 'usuario-teste');
  await page.clock.setFixedTime(MOMENTO_DOS_MOCKS);
  await interceptarRest(page, 'categorias', [CATEGORIA_DESPESA, CATEGORIA_RECEITA]);
  await interceptarRest(page, 'contas', [CONTA]);
  await interceptarRest(page, 'orcamentos', []);

  let proximoId = 1;
  await page.route('**/rest/v1/transacoes*', async (route) => {
    const metodo = route.request().method();
    if (metodo === 'POST') {
      const corpo = route.request().postDataJSON() as CorpoPost;
      const criado = { id: `novo-${proximoId}`, ...corpo };
      proximoId += 1;
      await route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify(criado) });
      opcoes.onPost?.(corpo);
      return;
    }
    if (metodo === 'PATCH') {
      const corpo = route.request().postDataJSON() as CorpoPost;
      opcoes.onPatch?.(corpo);
      await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
      return;
    }
    if (metodo === 'GET') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(opcoes.itensIniciais ?? []),
      });
      return;
    }
    await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
  });

  await page.goto('/empresa/lancamentos');
  await expect(page.getByRole('heading', { name: 'Lançamentos' })).toBeVisible(); // âncora positiva

  return page.locator('[data-linha-rapida-lancamento]');
}

test('preencher descrição/valor/categoria e Enter grava a linha, com o corpo certo (§5 decisão e)', async ({
  page,
}) => {
  const corpos: CorpoPost[] = [];
  const linha = await montarPagina(page, { onPost: (corpo) => corpos.push(corpo) });

  await linha.getByLabel('Descrição').fill('Combustível');
  await linha.getByLabel('Valor').fill('5000'); // máscara de centavos: 5000 → R$ 50,00
  await linha.getByLabel('Categoria').selectOption(CATEGORIA_DESPESA.id);
  await linha.getByLabel('Valor').press('Enter');

  await expect.poll(() => corpos.length).toBe(1);
  expect(corpos[0]).toMatchObject({
    valor: 50,
    tipo: 'saida',
    efetivada: true,
    descricao: 'Combustível',
    categoria_id: CATEGORIA_DESPESA.id,
    conta_id: CONTA.id,
  });
});

test('depois do Enter, o foco volta ao primeiro campo (Descrição) e a DATA é mantida — lançamento em lote', async ({
  page,
}) => {
  const corpos: CorpoPost[] = [];
  const linha = await montarPagina(page, { onPost: (corpo) => corpos.push(corpo) });

  const campoData = linha.getByLabel('Data');
  const dataAntes = await campoData.inputValue();
  expect(dataAntes).toBe('2026-08-15'); // hojeLocalISO() sob o relógio congelado

  await linha.getByLabel('Descrição').fill('Papelaria');
  await linha.getByLabel('Valor').fill('1200');
  await linha.getByLabel('Categoria').selectOption(CATEGORIA_DESPESA.id);
  await linha.getByLabel('Valor').press('Enter');

  await expect.poll(() => corpos.length).toBe(1);

  // Lote: a data continua a mesma, o foco volta para o campo de digitação —
  // pronto para o PRÓXIMO lançamento do mesmo dia, sem tocar no mouse.
  await expect(campoData).toHaveValue(dataAntes);
  await expect(linha.getByLabel('Descrição')).toBeFocused();
  await expect(linha.getByLabel('Descrição')).toHaveValue(''); // a linha limpou
});

test('o toggle +/− alterna o tipo gravado no corpo', async ({ page }) => {
  const corpos: CorpoPost[] = [];
  const linha = await montarPagina(page, { onPost: (corpo) => corpos.push(corpo) });

  // Default nasce em "− Saída".
  await expect(linha.getByRole('button', { name: 'Saída' })).toHaveAttribute('aria-pressed', 'true');
  await expect(linha.getByRole('button', { name: 'Entrada' })).toHaveAttribute('aria-pressed', 'false');

  await linha.getByRole('button', { name: 'Entrada' }).click();
  await expect(linha.getByRole('button', { name: 'Entrada' })).toHaveAttribute('aria-pressed', 'true');

  // Trocar de tipo limpa a categoria escolhida (pertencia ao outro conjunto,
  // despesa) — só RECEITA fica disponível agora.
  await expect(linha.getByLabel('Categoria')).toHaveValue('');
  await linha.getByLabel('Descrição').fill('Venda de setembro');
  await linha.getByLabel('Valor').fill('50000'); // 50000 → R$ 500,00
  await linha.getByLabel('Categoria').selectOption(CATEGORIA_RECEITA.id);
  await linha.getByLabel('Valor').press('Enter');

  await expect.poll(() => corpos.length).toBe(1);
  expect(corpos[0]).toMatchObject({
    tipo: 'entrada',
    valor: 500,
    categoria_id: CATEGORIA_RECEITA.id,
  });
});

test('Esc limpa a linha sem gravar nada', async ({ page }) => {
  const corpos: CorpoPost[] = [];
  const linha = await montarPagina(page, { onPost: (corpo) => corpos.push(corpo) });

  await linha.getByLabel('Descrição').fill('Vai ser apagado');
  await linha.getByLabel('Descrição').press('Escape');

  await expect(linha.getByLabel('Descrição')).toHaveValue('');
  expect(corpos.length).toBe(0);
});

test('Enter sem categoria não grava e foca o campo Categoria', async ({ page }) => {
  const corpos: CorpoPost[] = [];
  const linha = await montarPagina(page, { onPost: (corpo) => corpos.push(corpo) });

  await linha.getByLabel('Descrição').fill('Sem categoria');
  await linha.getByLabel('Valor').fill('1000');
  await linha.getByLabel('Valor').press('Enter');

  expect(corpos.length).toBe(0);
  await expect(linha.getByLabel('Categoria')).toBeFocused();
});

/**
 * Task 3 (spec §5): a edição deixou de ser modal — `CelulaEditavel` na
 * própria linha. Prova por MUTAÇÃO, mesmo padrão das demais suítes: captura
 * o corpo do PATCH real, nunca só "a tela mudou".
 *
 * Ruling do controlador (ver o brief da task): `editarGasto` é COMPARTILHADA
 * com o app pessoal e manda os 5 campos-base (conta/categoria/valor/
 * descrição/data) sempre juntos — não tem como omitir só o que não mudou.
 * `LancamentosPage.editarCampo` reenvia os outros 4 com o valor ATUAL da
 * transação (idempotente, mesmo padrão já aprovado para `tipo`/`efetivada`
 * na Fase 3 Task 10). Por isso as asserções abaixo checam PRESENÇA com o
 * valor pré-edição nos campos não tocados — não ausência.
 */
test('editar só o VALOR de uma linha manda o valor novo e os outros 4 campos-base com o valor atual (reenvio idempotente)', async ({
  page,
}) => {
  const patches: CorpoPost[] = [];
  await montarPagina(page, {
    onPatch: (corpo) => patches.push(corpo),
    itensIniciais: [TRANSACAO_EXISTENTE],
  });

  const rotulo = `Valor de ${TRANSACAO_EXISTENTE.descricao}`;
  await expect(page.getByRole('button', { name: rotulo })).toBeVisible(); // âncora positiva
  await page.getByRole('button', { name: rotulo }).click();

  const campo = page.getByLabel(rotulo);
  await campo.fill('150,00');
  await campo.press('Enter');

  await expect.poll(() => patches.length).toBe(1);
  expect(patches[0]).toMatchObject({
    valor: 150,
    descricao: TRANSACAO_EXISTENTE.descricao,
    categoria_id: TRANSACAO_EXISTENTE.categoria_id,
    conta_id: TRANSACAO_EXISTENTE.conta_id,
    data: TRANSACAO_EXISTENTE.data,
  });
});

test('editar só a DESCRIÇÃO de uma linha manda a descrição nova e os outros 4 campos-base com o valor atual (reenvio idempotente)', async ({
  page,
}) => {
  const patches: CorpoPost[] = [];
  await montarPagina(page, {
    onPatch: (corpo) => patches.push(corpo),
    itensIniciais: [TRANSACAO_EXISTENTE],
  });

  const rotulo = `Descrição de ${TRANSACAO_EXISTENTE.descricao}`;
  await expect(page.getByRole('button', { name: rotulo })).toBeVisible(); // âncora positiva
  await page.getByRole('button', { name: rotulo }).click();

  const campo = page.getByLabel(rotulo);
  await campo.fill('Aluguel do galpão, reajustado');
  await campo.press('Enter');

  await expect.poll(() => patches.length).toBe(1);
  expect(patches[0]).toMatchObject({
    descricao: 'Aluguel do galpão, reajustado',
    valor: TRANSACAO_EXISTENTE.valor,
    categoria_id: TRANSACAO_EXISTENTE.categoria_id,
    conta_id: TRANSACAO_EXISTENTE.conta_id,
    data: TRANSACAO_EXISTENTE.data,
  });
});

/**
 * Achado #2 da revisão final: `Transacao.categoria_id` é `UUID | null`, NUNCA
 * `''`. `editarCampo` (`LancamentosPage.tsx`) mandava `atual.categoria_id ?? ''`
 * como base de QUALQUER edição — editar só a descrição de um lançamento SEM
 * categoria mandava `categoria_id: ''` no PATCH, e o Postgres rejeita `''`
 * para uma coluna `uuid` (22P02). Prova por MUTAÇÃO: o corpo do PATCH real
 * tem `categoria_id: null`, nunca `''`.
 */
test('editar a descrição de um lançamento SEM categoria manda categoria_id: null no PATCH, nunca "" (achado #2)', async ({
  page,
}) => {
  const SEM_CATEGORIA = { ...TRANSACAO_EXISTENTE, id: 'transacao-sem-categoria', categoria_id: null };
  const patches: CorpoPost[] = [];
  await montarPagina(page, {
    onPatch: (corpo) => patches.push(corpo),
    itensIniciais: [SEM_CATEGORIA],
  });

  const rotulo = `Descrição de ${SEM_CATEGORIA.descricao}`;
  await expect(page.getByRole('button', { name: rotulo })).toBeVisible();
  await page.getByRole('button', { name: rotulo }).click();

  const campo = page.getByLabel(rotulo);
  await campo.fill('Aluguel do galpão, sem categoria ainda');
  await campo.press('Enter');

  await expect.poll(() => patches.length).toBe(1);
  expect(patches[0]?.categoria_id).toBeNull();
  expect(patches[0]?.categoria_id).not.toBe('');
});

test('selecionar "Sem categoria" no seletor inline manda categoria_id: null no PATCH, nunca "" (achado #2)', async ({
  page,
}) => {
  const patches: CorpoPost[] = [];
  await montarPagina(page, {
    onPatch: (corpo) => patches.push(corpo),
    itensIniciais: [TRANSACAO_EXISTENTE], // categoria_id: CATEGORIA_DESPESA.id
  });

  const rotulo = `Categoria de ${TRANSACAO_EXISTENTE.descricao}`;
  await expect(page.getByRole('button', { name: rotulo })).toBeVisible();
  await page.getByRole('button', { name: rotulo }).click();

  await page.getByLabel(rotulo).selectOption('');

  await expect.poll(() => patches.length).toBe(1);
  expect(patches[0]?.categoria_id).toBeNull();
  expect(patches[0]?.categoria_id).not.toBe('');
});

/**
 * Achado #3 da revisão final: o toggle de tipo inline (± ) flipava `tipo` SEM
 * limpar `categoria_id` — a categoria de despesa sobrevivia numa transação
 * que virou entrada (ou vice-versa), o mesmo tipo de bug que
 * `LinhaRapidaLancamento.trocarTipo` já evita na criação. Prova por MUTAÇÃO:
 * um ÚNICO PATCH carrega `tipo` novo E `categoria_id: null` juntos.
 */
test('toggle de tipo inline num lançamento com categoria manda tipo novo E categoria_id: null no MESMO PATCH (achado #3)', async ({
  page,
}) => {
  const patches: CorpoPost[] = [];
  await montarPagina(page, {
    onPatch: (corpo) => patches.push(corpo),
    itensIniciais: [TRANSACAO_EXISTENTE], // tipo: 'saida', categoria_id: CATEGORIA_DESPESA.id
  });

  await page.getByRole('button', { name: 'Marcar como entrada' }).click();

  await expect.poll(() => patches.length).toBe(1);
  expect(patches[0]).toMatchObject({ tipo: 'entrada', categoria_id: null });
});

test('Esc numa célula editável cancela sem disparar nenhum PATCH', async ({ page }) => {
  const patches: CorpoPost[] = [];
  await montarPagina(page, {
    onPatch: (corpo) => patches.push(corpo),
    itensIniciais: [TRANSACAO_EXISTENTE],
  });

  const rotulo = `Valor de ${TRANSACAO_EXISTENTE.descricao}`;
  await page.getByRole('button', { name: rotulo }).click();

  const campo = page.getByLabel(rotulo);
  await campo.fill('999,00');
  await campo.press('Escape');

  // Volta a ser o botão de display — a edição foi cancelada, não gravada.
  await expect(page.getByRole('button', { name: rotulo })).toBeVisible();
  expect(patches.length).toBe(0);
});

test('blur sem Enter cancela a edição sem disparar PATCH (gravar é gesto explícito)', async ({ page }) => {
  const patches: CorpoPost[] = [];
  await montarPagina(page, {
    onPatch: (corpo) => patches.push(corpo),
    itensIniciais: [TRANSACAO_EXISTENTE],
  });

  const rotulo = `Descrição de ${TRANSACAO_EXISTENTE.descricao}`;
  await page.getByRole('button', { name: rotulo }).click();

  const campo = page.getByLabel(rotulo);
  await campo.fill('Não deveria gravar');
  await campo.blur();

  await expect(page.getByRole('button', { name: rotulo })).toBeVisible();
  expect(patches.length).toBe(0);
});
