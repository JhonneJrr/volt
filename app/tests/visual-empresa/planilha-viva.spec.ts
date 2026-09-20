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
    /**
     * C da rodada 2: o SALDO de cada linha, como a view `titulos_em_aberto` o
     * devolve. Ausente = saldo igual ao face (titulo SEM baixa), que e o estado
     * de toda linha desta suite antes desta rodada. Uma funcao permite mudar a
     * resposta NO MEIO da sessao (a corrida de "alguem baixou enquanto eu
     * editava").
     */
    saldos?: () => Record<string, number>;
    /**
     * A3 da revisao externa: os ids que a view NAO devolve (a RLS recortou, a
     * leitura parou no teto do PostgREST) -- "nao sei o saldo" desta linha.
     * Uma funcao, para mudar NO MEIO da sessao.
     */
    foraDaView?: () => string[];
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
  //  🔴 C da rodada 2: a tela passou a perguntar ao banco QUANTO JA FOI BAIXADO
  //  de cada linha visivel, pela view `titulos_em_aberto` -- e so oferece a
  //  celula do face para quem nao tem baixa. Sem este mock a resposta e "nao
  //  sei" e TODA celula fecha (fail-closed), que e o certo e derrubaria os
  //  testes de edicao desta suite. `numeric` chega STRING, como o PostgREST.
  await page.route('**/rest/v1/titulos_em_aberto*', (rota) => {
    const porId = opcoes.saldos?.() ?? {};
    const fora = opcoes.foraDaView?.() ?? [];
    const linhas = (opcoes.itensIniciais ?? []).filter((t) => !fora.includes(String(t.id))).map((t) => {
      const face = Number(t.valor);
      return {
        id: t.id, espaco_id: 'empresa-planilha-viva', setor_id: null, conta_id: t.conta_id,
        tipo: t.tipo, data: t.data, descricao: t.descricao, valor: face.toFixed(2),
        saldo: (porId[String(t.id)] ?? face).toFixed(2),
        efetivada: t.efetivada, fornecedor_id: null, transferencia_id: null,
      };
    });
    return rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(linhas) });
  });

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
test('C rodada 2, caso 1: linha SEM baixa edita o VALOR, e a gravacao vai SO com o face -- pela porta guardada', async ({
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
  //  🔴 MUDOU NA RODADA 2. Antes o face saia junto com os 4 campos-base, pelo
  //  reenvio idempotente de `editarGasto` -- o MESMO caminho por onde um titulo
  //  COM baixa tinha o face corrigido sem regra nenhuma. Agora o face sai
  //  sozinho, por `useEscritaGuardada.corrigirFace`, que confere quanto ja foi
  //  baixado e o periodo conciliado. Os outros campos continuam saindo pelo
  //  reenvio idempotente quando SAO eles que mudam (teste da descricao abaixo).
  expect(patches[0]).toEqual({ valor: 150 });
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

// ── C da rodada 2: a regra do FACE é do DOMÍNIO, e vale aqui também ─────────

/**
 * A rodada 1 fechou a edição inline do valor de face só no bloco 2 de Contas.
 * ESTA lista desenha a mesma célula sobre `transacoes`, e um título COM baixa
 * aparece nela (é `transacoes` com `efetivada = false`): o face dele se
 * corrigia sem regra de domínio e sem a guarda de período — o mesmo saldo
 * negativo que o C1 existe para impedir.
 */
const TITULO_PENDENTE = {
  ...TRANSACAO_EXISTENTE,
  id: 'titulo-com-baixa',
  descricao: 'Fornecedor do galpão',
  valor: 1000,
  efetivada: false,
};

test('C rodada 2, caso 2: linha COM baixa NAO oferece a celula do face, e diz por que', async ({ page }) => {
  const patches: CorpoPost[] = [];
  await montarPagina(page, {
    onPatch: (corpo) => patches.push(corpo),
    itensIniciais: [TRANSACAO_EXISTENTE, TITULO_PENDENTE],
    //  Face 1.000, saldo 700: R$ 300,00 já baixados.
    saldos: () => ({ [TITULO_PENDENTE.id]: 700 }),
  });

  const semBaixa = page.locator(`li[data-id="${TRANSACAO_EXISTENTE.id}"]`);
  const comBaixa = page.locator(`li[data-id="${TITULO_PENDENTE.id}"]`);
  //  ANCORA POSITIVA: as duas linhas montaram, e a linha SEM baixa continua
  //  com a célula -- a recusa é da baixa, não da tela inteira.
  await expect(semBaixa.getByRole('button', { name: `Valor de ${TRANSACAO_EXISTENTE.descricao}` })).toBeVisible();

  //  E a linha COM baixa não tem célula nenhuma: tem o face em texto e o motivo.
  await expect(comBaixa.getByLabel(`Valor de ${TITULO_PENDENTE.descricao}`)).toHaveCount(0);
  const travada = comBaixa.locator('[data-face-travada]');
  await expect(travada).toContainText('R$ 1.000,00');
  await expect(travada).toContainText('já tem baixa; estorne antes de corrigir o valor');

  //  Editar a DESCRIÇÃO dessa mesma linha continua funcionando -- a trava é do
  //  face, não da linha.
  await comBaixa.getByRole('button', { name: `Descrição de ${TITULO_PENDENTE.descricao}` }).click();
  const descricao = page.getByLabel(`Descrição de ${TITULO_PENDENTE.descricao}`);
  await descricao.fill('Fornecedor renomeado');
  await descricao.press('Enter');
  await expect.poll(() => patches.length).toBe(1);
  expect(patches[0]).toMatchObject({ descricao: 'Fornecedor renomeado', valor: TITULO_PENDENTE.valor });
});

test('C rodada 2, caso 3: face ABAIXO do ja baixado e RECUSADO -- o saldo e relido na hora de gravar', async ({
  page,
}) => {
  const patches: CorpoPost[] = [];
  //  A corrida real: quando a página desenhou, o título não tinha baixa (a
  //  célula abriu); no meio da edição, outro membro baixou R$ 300,00.
  let jaBaixaram = false;
  await montarPagina(page, {
    onPatch: (corpo) => patches.push(corpo),
    itensIniciais: [TITULO_PENDENTE],
    saldos: () => (jaBaixaram ? { [TITULO_PENDENTE.id]: 700 } : {}),
  });

  const rotulo = `Valor de ${TITULO_PENDENTE.descricao}`;
  //  ANCORA POSITIVA: sem baixa, a célula foi oferecida.
  await expect(page.getByRole('button', { name: rotulo })).toBeVisible();
  await page.getByRole('button', { name: rotulo }).click();

  jaBaixaram = true;
  const campo = page.getByLabel(rotulo);
  //  R$ 200,00 é MENOS que os R$ 300,00 já baixados: o saldo iria a −100.
  await campo.fill('200,00');
  await campo.press('Enter');

  //  A recusa vem com a frase de domínio, com o número do que já foi baixado...
  await expect(page.getByRole('alert').filter({ hasText: 'já teve' })).toContainText('300,00');
  await expect(page.getByRole('alert').filter({ hasText: 'saldo fica negativo' })).toBeVisible();
  //  ...e NADA foi gravado.
  await page.waitForTimeout(300);
  expect(patches).toEqual([]);
});

// ── A3 (revisao externa): o TIPO de titulo com baixa nao se troca ────────────

/**
 * O banco deriva o SINAL de todas as baixas do `tipo` ATUAL do titulo
 * (`0068`, `saldo_efetivado_da_conta`). Trocar entrada por saida num titulo com
 * baixa de R$ 300 inverte +300 em -300 retroativamente -- ate em periodo
 * conciliado. O botao de tipo desta lista gravava direto (`atualizarCampos` ->
 * `mutate`), sem regra e sem guarda. Agora fecha com baixa ou saldo
 * desconhecido, e a troca sai por `useEscritaGuardada.corrigirTipo`, que RELE o
 * saldo dentro da porta.
 */
test('A3 caso 1: linha SEM baixa troca o tipo -- UM PATCH so, com tipo e categoria juntos e SEM o face do cache', async ({
  page,
}) => {
  const patches: CorpoPost[] = [];
  await montarPagina(page, {
    onPatch: (corpo) => patches.push(corpo),
    itensIniciais: [TRANSACAO_EXISTENTE], // tipo: 'saida', categoria_id: CATEGORIA_DESPESA.id
  });

  const linha = page.locator(`li[data-id="${TRANSACAO_EXISTENTE.id}"]`);
  // ANCORA POSITIVA: sem baixa, o botao existe.
  const botao = linha.getByRole('button', { name: 'Marcar como entrada' });
  await expect(botao).toHaveCount(1);
  await botao.click();

  await expect.poll(() => patches.length).toBe(1);
  //  Espera o que um SEGUNDO PATCH (o do CRUD generico, que reenviaria o face
  //  do cache) levaria para chegar, e confere que so houve o da porta.
  await page.waitForTimeout(300);
  expect(patches).toEqual([{ tipo: 'entrada', categoria_id: null }]);
});

test('A3 caso 2: linha COM baixa NAO oferece o botao de tipo, e diz por que', async ({ page }) => {
  const patches: CorpoPost[] = [];
  await montarPagina(page, {
    onPatch: (corpo) => patches.push(corpo),
    itensIniciais: [TRANSACAO_EXISTENTE, TITULO_PENDENTE],
    //  Face 1.000, saldo 700: R$ 300,00 já baixados.
    saldos: () => ({ [TITULO_PENDENTE.id]: 700 }),
  });

  const semBaixa = page.locator(`li[data-id="${TRANSACAO_EXISTENTE.id}"]`);
  const comBaixa = page.locator(`li[data-id="${TITULO_PENDENTE.id}"]`);
  //  ANCORA POSITIVA: a linha SEM baixa continua com o botao -- a recusa e da
  //  baixa, nao da tela inteira.
  await expect(semBaixa.getByRole('button', { name: 'Marcar como entrada' })).toHaveCount(1);

  //  A linha COM baixa nao tem botao nenhum: tem o icone fechado e o motivo.
  await expect(comBaixa.getByRole('button', { name: /Marcar como/ })).toHaveCount(0);
  await expect(comBaixa.locator('[data-tipo-fechado]')).toHaveCount(1);
  await expect(comBaixa.locator('[data-tipo-travado]')).toContainText('já tem baixa; estorne antes de trocar entrada e saída');
  await page.waitForTimeout(300);
  expect(patches).toEqual([]);
});

test('A3 caso 3: saldo DESCONHECIDO (a view nao devolveu a linha) fecha o botao de tipo -- em silencio, com o motivo no tooltip', async ({
  page,
}) => {
  const patches: CorpoPost[] = [];
  await montarPagina(page, {
    onPatch: (corpo) => patches.push(corpo),
    itensIniciais: [TRANSACAO_EXISTENTE, TITULO_PENDENTE],
    foraDaView: () => [TITULO_PENDENTE.id],
  });

  const semBaixa = page.locator(`li[data-id="${TRANSACAO_EXISTENTE.id}"]`);
  const semSaldo = page.locator(`li[data-id="${TITULO_PENDENTE.id}"]`);
  //  ANCORA POSITIVA: a linha que a view devolveu tem o botao, e a que ficou sem
  //  saldo montou (a descricao dela esta la) -- a recusa e do "nao sei".
  await expect(semBaixa.getByRole('button', { name: 'Marcar como entrada' })).toHaveCount(1);
  await expect(semSaldo.getByRole('button', { name: `Descrição de ${TITULO_PENDENTE.descricao}` })).toBeVisible();

  await expect(semSaldo.getByRole('button', { name: /Marcar como/ })).toHaveCount(0);
  await expect(semSaldo.locator('[data-tipo-fechado]')).toHaveAttribute('title', /ainda não sei quanto já foi baixado/);
  //  Em silencio: nada de aviso piscando enquanto a leitura nao chega.
  await expect(semSaldo.locator('[data-tipo-travado]')).toHaveCount(0);
  expect(patches).toEqual([]);
});

test('A3 caso 4: baixa que entrou DEPOIS do desenho -- a porta relê o saldo e RECUSA a troca de tipo', async ({
  page,
}) => {
  const patches: CorpoPost[] = [];
  //  A corrida real: quando a pagina desenhou, o titulo nao tinha baixa (o botao
  //  abriu); no meio, outro membro baixou R$ 300,00.
  let jaBaixaram = false;
  await montarPagina(page, {
    onPatch: (corpo) => patches.push(corpo),
    itensIniciais: [TITULO_PENDENTE],
    saldos: () => (jaBaixaram ? { [TITULO_PENDENTE.id]: 700 } : {}),
  });

  const botao = page.getByRole('button', { name: 'Marcar como entrada' });
  //  ANCORA POSITIVA: sem baixa, o botao foi oferecido.
  await expect(botao).toHaveCount(1);

  jaBaixaram = true;
  await botao.click();

  //  A recusa vem da RELEITURA, com a frase de dominio...
  await expect(page.getByRole('alert').filter({ hasText: 'já tem baixa; estorne antes de trocar entrada e saída' })).toBeVisible();
  //  ...e NADA foi gravado.
  await page.waitForTimeout(300);
  expect(patches).toEqual([]);
});

test('A3 caso 5: saldo que SUMIU na hora de gravar -- a porta recusa, nao adivinha', async ({ page }) => {
  const patches: CorpoPost[] = [];
  let sumiu = false;
  await montarPagina(page, {
    onPatch: (corpo) => patches.push(corpo),
    itensIniciais: [TITULO_PENDENTE],
    foraDaView: () => (sumiu ? [TITULO_PENDENTE.id] : []),
  });

  const botao = page.getByRole('button', { name: 'Marcar como entrada' });
  //  ANCORA POSITIVA: enquanto o saldo e conhecido, o botao existe.
  await expect(botao).toHaveCount(1);

  sumiu = true;
  await botao.click();
  await expect(page.getByRole('alert').filter({ hasText: 'ainda não sei quanto já foi baixado' })).toBeVisible();
  await page.waitForTimeout(300);
  expect(patches).toEqual([]);
});
