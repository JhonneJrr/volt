/**
 * Task 17 (decisão do dono em 23/08, por entrevista) — o eixo saída × entrada.
 * A Task 15 fechou "A pagar" e "Conferência" (dívida 19), mas "A receber"
 * continuava vazia por um motivo diferente: nada no Volt Empresa criava
 * transação de `tipo: 'entrada'` — `useGastosData` era hard-wired em
 * `useTransacoes({ tipo: 'saida' })` em DOIS lugares (a leitura E a criação).
 *
 * Esta suíte prova as DUAS pernas que a task exigia, não só uma:
 * (1) o toggle "+ Entrada / − Saída" — na CRIAÇÃO, Task 2 moveu isto de
 *     `AddGastoDialog.tsx` (`permitirEscolherTipo`) para
 *     `LinhaRapidaLancamento.tsx` (a linha rápida); em EDIÇÃO o seletor
 *     original de `AddGastoDialog` continua valendo — grava `tipo:
 *     'entrada'` no CORPO do POST/PATCH — prova por mutação, não só "a UI
 *     reagiu"; e
 * (2) a CONSEQUÊNCIA: a entrada criada aparece de verdade na própria aba
 *     Lançamentos (a armadilha da leitura condicional, ver o cabeçalho de
 *     `useGastosData.ts`), em "A receber" e no cartão "A receber" do Painel —
 *     não só que o POST está certo.
 *
 * Mock filtro-aware (espelhando `aplicarFiltroTransacoes`,
 * `lib/filtroTransacoes.ts`): um mock que devolvesse a mesma lista pra
 * qualquer query string não alcançaria a prova de que cada tela (e a leitura
 * condicional de `useGastosData`) pede o filtro certo — lição já registrada
 * em `tests/visual/empresa-vistas.spec.ts` e reaplicada em
 * `checkbox-pendente.spec.ts` (Task 15).
 *
 * O que NÃO é desta suíte: a prova de que o app pessoal (`GastosPage`/
 * `CompartilharPage`) continua criando só saídas — essas telas vivem em
 * `tests/visual/` e a rede de regressão delas (`leque-toque.spec.ts`,
 * `nota-fiscal.spec.ts`) já captura o corpo do POST de `adicionarGasto`;
 * rodar essa rede isolada é o portão desta task.
 */
import { expect, test } from 'playwright/test';
import { mockarVinculoDoDono } from '../helpers/vinculoDoDono';
import {
  bloquearRestNaoMockado,
  interceptarTitulosEmAberto,
  interceptarTitulosPorFaixa,
} from '../visual/helpers/mock-rest';
import { mockarPainel } from '../helpers/mockPainel';
import { resumoDeContasExemplo } from '../helpers/painelRespostas';

// Congela o relógio no mês dos mocks: `LancamentosPage` recorta pelo MÊS
// CORRENTE (`periodoDoMesCorrente`) — sem isto o teste apodrece sozinho
// quando a data real sair de agosto/2026.
const MOMENTO_DOS_MOCKS = new Date('2026-08-15T12:00:00');

const CATEGORIA_DESPESA = {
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

const CATEGORIA_RECEITA = {
  id: 'cat-vendas',
  nome: 'Vendas',
  icone: 'trending-up',
  cor: '#2e9e6d',
  tipo: 'receita',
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

/** Uma saída liquidada, já existente — âncora positiva em Lançamentos. */
const SAIDA_EXISTENTE = {
  id: 'seed-saida',
  tipo: 'saida',
  efetivada: true,
  valor: 90,
  descricao: 'Material de escritório',
  data: '2026-08-05',
  categoria_id: CATEGORIA_DESPESA.id,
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
 * prova de que CADA tela (e a leitura condicional de `useGastosData`) pede o
 * filtro certo.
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
  //  O fuso do calendario padrao do espaco (`calendarios_expediente.fuso`, a
  //  coluna que `hoje_no_espaco` le). Entrou com a revisao final do branch da
  //  fase Contas (I2): o bloco 2 e a agenda de vencimentos classificam as
  //  linhas pelo HOJE DO ESPACO, como o bloco 1 e o extrato -- sem este mock a
  //  leitura falha e o bloco fica no estado de ERRO (fail-closed), sem linha
  //  nenhuma. `.maybeSingle()` pede OBJETO, nao array.
  await page.route('**/rest/v1/calendarios_expediente*', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ fuso: 'America/Sao_Paulo' }),
    }),
  );
  await page.route('**/rest/v1/categorias*', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([CATEGORIA_DESPESA, CATEGORIA_RECEITA]),
    }),
  );
  await page.route('**/rest/v1/contas*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([CONTA]) }),
  );
  await page.route('**/rest/v1/orcamentos*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  // O Painel (Task 7) monta o card do Consultor com `useInsightProativo`,
  // que também depende de `metas`/`aportes` — vazias aqui é suficiente para
  // resolver rápido (sem insight do dia) na navegação final deste teste.
  await page.route('**/rest/v1/metas*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await page.route('**/rest/v1/aportes*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  // Task 8: `LancamentosPage` e o bloco 2 de Contas chamam
  // `useSetores(espacoId)` — vazio aqui é aditivo, mesmo raciocínio das
  // rotas de `metas`/`aportes` acima.
  await page.route('**/rest/v1/setores*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  // Ajustes pós-teste (02/09): a edição inline só é OFERECIDA a quem pode
  // alterar a linha -- o preview olha como dono.
  await mockarVinculoDoDono(page);
}

test('o seletor "+ Entrada" grava tipo:\'entrada\' pendente, e ela aparece em Lançamentos, A receber e no Painel (Task 17)', async ({
  page,
}) => {
  const itens: Transacao[] = [SAIDA_EXISTENTE as unknown as Transacao];
  let corpoEnviado: unknown = null;

  await page.clock.setFixedTime(MOMENTO_DOS_MOCKS);
  //  T23: a consequência do passo 3 aterrissa na tela ÚNICA de Contas, que
  //  monta seis blocos. A rede de contenção é a PRIMEIRA rota (a de menor
  //  prioridade): o que ficar sem mock é abortado, nunca vai à produção.
  await bloquearRestNaoMockado(page);
  await mockarDependenciasDeLancamentos(page);

  //  T23: os próximos vencimentos do Painel novo vêm de `resumo_de_contas`,
  //  não mais de `titulos_em_aberto` -- refletidos do MESMO `itens`. Registrado
  //  ANTES da rota de `transacoes` do próprio teste, que vence por ser a
  //  última (e é ela que grava o POST/filtra o GET desta suíte).
  function pendentesDoCaixa() {
    return itens
      .filter((t) => !t.efetivada)
      .map((t) => ({
        transacao_id: t.id,
        tipo: t.tipo === 'entrada' ? 'entrada' : 'saida',
        descricao: t.descricao,
        data: t.data,
        saldo_cent: Math.round(Number(t.valor) * 100),
      }));
  }
  await mockarPainel(page, { respostaDe: { resumo_de_contas: () => ({ ...resumoDeContasExemplo(), proximos: pendentesDoCaixa() }) } });

  await page.route('**/rest/v1/transacoes*', async (route) => {
    if (route.request().method() === 'POST') {
      const corpo = route.request().postDataJSON() as Record<string, unknown>;
      corpoEnviado = corpo;
      const criado = { id: 'nova-entrada', ...corpo } as Transacao;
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

  //  T16 (0067): a Agenda do Painel lê a view `titulos_em_aberto`, não mais
  // `transacoes?efetivada=eq.false`. A view é projeção da MESMA tabela: lida a
  // cada pedido a partir de `itens`, o lançamento criado abaixo aparece nela
  // sem baixa nenhuma (`saldo === valor`), como no banco.
  const titulosDaView = () =>
    itens
      //  C da rodada 2: a view NAO filtra por `efetivada` (0068: "titulo
      //  recem-liquidado continua na lista com saldo 0") -- quem filtra e o
      //  CHAMADOR, e `interceptarTitulosEmAberto` ja aplica o filtro da URL.
      //  Pre-filtrar aqui escondia a linha EFETIVADA da leitura de saldo por
      //  ids, e a tela (fail-closed) travava a celula do valor dela.
      .map((t) => ({
        id: String(t.id),
        tipo: t.tipo as 'entrada' | 'saida',
        data: String(t.data),
        valor: Number(t.valor),
        descricao: String(t.descricao ?? ''),
        efetivada: Boolean(t.efetivada),
      }));
  await interceptarTitulosEmAberto(page, titulosDaView);
  //  T23: o bloco 2 de Contas tira os TOTAIS da RPC `titulos_por_faixa`
  //  (somados no banco), apurados aqui dos MESMOS títulos da view.
  await interceptarTitulosPorFaixa(page, titulosDaView, '2026-08-15');

  // --- 1) Cria a entrada, pela linha rápida (Task 2) ---
  await page.goto('/__preview/empresa-lancamentos');
  // `/__preview/*` monta a casca sem sessão -- a Topbar (Tarefa 3) não monta
  // aí, e `LancamentosPage` não desenha mais o próprio <h1>. `[data-lancamentos]`
  // (raiz da página) é a âncora "carregou" que sobra.
  await expect(page.locator('[data-lancamentos]')).toBeVisible();
  await expect(page.getByText('Material de escritório')).toBeVisible(); // âncora positiva (saída existente)

  const linha = page.locator('[data-linha-rapida-lancamento]');

  // Default é saída — o toggle abre com "Saída" marcado.
  await expect(linha.getByRole('button', { name: 'Saída' })).toHaveAttribute('aria-pressed', 'true');
  await expect(linha.getByRole('button', { name: 'Entrada' })).toHaveAttribute('aria-pressed', 'false');

  await linha.getByRole('button', { name: 'Entrada' }).click();
  await expect(linha.getByRole('button', { name: 'Entrada' })).toHaveAttribute('aria-pressed', 'true');

  await linha.getByLabel('Valor').fill('50000'); // máscara de centavos: 50000 → R$ 500,00
  await linha.getByLabel('Descrição').fill('Venda de setembro');

  // A categoria só oferece RECEITA agora — "Aluguel" (despesa) não aparece,
  // prova de que a linha rápida filtra pelo tipo escolhido, não só pelo
  // que `useGastosData` expõe.
  await expect(linha.getByLabel('Categoria').locator('option', { hasText: 'Aluguel' })).toHaveCount(0);
  await linha.getByLabel('Categoria').selectOption(CATEGORIA_RECEITA.id);

  // O gatilho reage ao tipo: "pago" não descreve um recebimento.
  const gatilhoPendente = linha.getByRole('switch', { name: 'Ainda não foi recebido' });
  await expect(gatilhoPendente).toHaveAttribute('aria-checked', 'false');
  await gatilhoPendente.click();
  await expect(gatilhoPendente).toHaveAttribute('aria-checked', 'true');

  await linha.getByLabel('Valor').press('Enter');

  // Prova por MUTAÇÃO: o corpo do POST, não só "a linha limpou".
  await expect.poll(() => corpoEnviado).not.toBeNull();
  expect(corpoEnviado).toMatchObject({
    tipo: 'entrada',
    descricao: 'Venda de setembro',
    valor: 500,
    categoria_id: CATEGORIA_RECEITA.id,
    conta_id: CONTA.id,
    efetivada: false,
  });
  // Campos de FORMULÁRIO, não coluna — nunca devem chegar ao wire.
  const corpo = corpoEnviado as Record<string, unknown>;
  expect('pendente' in corpo).toBe(false);

  // --- 2) A CONSEQUÊNCIA (Step 7): aparece na PRÓPRIA aba Lançamentos ---
  // É o defeito que a leitura condicional de `useGastosData` (`todosOsTipos`)
  // previne — sem ela, esta lista continuaria hard-wired em `tipo: 'saida'`
  // e não mostraria a entrada que ela mesma acabou de criar.
  //
  // `page.reload()` é ESSENCIAL aqui, não decoração: o update OTIMISTA do
  // React Query (`atualizarListasCacheadas`, `lib/hooks/crud.ts`) insere a
  // entrada em QUALQUER lista cacheada, inclusive a filtrada errado — então
  // sem forçar um refetch de verdade contra o mock (que filtra por `tipo` na
  // query string), este teste passaria mesmo com a leitura hard-wired em
  // `'saida'` (medido: reverti a leitura pra `'saida'` fixo e, sem reload,
  // os 2 testes continuaram verdes — só o reload pegou a regressão).
  await page.reload();
  // `/__preview/*` monta a casca sem sessão -- a Topbar (Tarefa 3) não monta
  // aí, e `LancamentosPage` não desenha mais o próprio <h1>. `[data-lancamentos]`
  // (raiz da página) é a âncora "carregou" que sobra.
  await expect(page.locator('[data-lancamentos]')).toBeVisible();
  await expect(page.getByText('Venda de setembro')).toBeVisible();
  await expect(page.getByText('Material de escritório')).toBeVisible(); // a saída continua lá também

  // Achado da revisão (Important 2, ListaGastos.tsx): sinal e cor eram
  // incondicionais ("−"/vermelho pra tudo) — uma entrada de R$ 500 aparecia
  // como "− R$ 500,00", o sinal contrário do que a feature acabou de gravar.
  // Prova por `getComputedStyle` (não por className — `cn()` deste projeto
  // não usa tailwind-merge, comparar className não prova a cor RENDERIZADA):
  // a entrada mostra "+" e uma cor diferente da saída ao lado.
  //
  // Task 2: a lista virou `ListaDeLancamentos` (ruling do controlador) — o
  // item não é mais um `<button>` só ("Editar gasto X"), é um `<li>` com o
  // texto e um botão de ação SEPARADO ("Editar"); acha-se o item pela
  // DESCRIÇÃO, não pelo nome do botão.
  const linhaEntrada = page.getByRole('listitem').filter({ hasText: 'Venda de setembro' });
  const linhaSaida = page.getByRole('listitem').filter({ hasText: 'Material de escritório' });
  await expect(linhaEntrada.locator('span.num')).toHaveText('+ R$ 500,00');
  await expect(linhaSaida.locator('span.num')).toHaveText('− R$ 90,00');
  const corEntrada = await linhaEntrada.locator('span.num').evaluate((el) => getComputedStyle(el).color);
  const corSaida = await linhaSaida.locator('span.num').evaluate((el) => getComputedStyle(el).color);
  expect(corEntrada).not.toBe(corSaida);

  // --- 3) A CONSEQUÊNCIA (Step 6): aparece em "A receber" (bloco 2 de Contas) ---
  // `/__preview/empresa-receber` (deep link ANTIGO) é um redirect (Task 4)
  // que, desde a T23, leva à tela única de Contas, na sub-aba certa.
  await page.goto('/__preview/empresa-receber');
  await expect(page).toHaveURL(/\?aba=receber#bloco-titulos$/);
  await expect(page.locator('[data-pendencias]')).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Receber' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText('Venda de setembro')).toBeVisible(); // não fica "Nada a receber em aberto"
  await expect(page.getByTestId('total-a-receber')).toHaveText('R$ 500,00');

  // --- 4) A CONSEQUÊNCIA: o título aparece nos PRÓXIMOS VENCIMENTOS do bloco
  // Caixa do Painel novo (spec 2026-09-26-painel-novo §6.3) -- a Agenda de
  // Vencimentos deu lugar a eles; o link continua levando à fila da aba certa.
  await page.goto('/__preview/empresa');
  await expect(page.locator('[data-painel]')).toBeVisible();
  const caixa = page.locator('[data-bloco-painel="caixa"]');
  const linhaCaixa = caixa.getByRole('link', { name: /Venda de setembro/ });
  await expect(linhaCaixa).toContainText('R$ 500,00');
  await expect(linhaCaixa).toHaveAttribute('href', '/empresa/contas?aba=receber#bloco-titulos');
});

/**
 * FIX ROUND (24/08, mesmo dia da Task 3 — `.superpowers/sdd/
 * 2026-08-24-empresa4-de-demo-a-produto/task-3-report.md`): a Task 3 tirou o
 * `AddGastoDialog` de `LancamentosPage.tsx` e, com ele, o único caminho de UI
 * para trocar tipo/pendência de um lançamento JÁ EXISTENTE — regressão de
 * capacidade contra a ordem do dono que esta suíte documentava (Fase 3 Task
 * 10). Ruling do controlador: fechar a lacuna com controles inline na própria
 * linha de `ListaDeLancamentos.tsx`, em vez de reabrir o modal — os dois
 * testes abaixo, antes `test.skip`, foram REESCRITOS para exercitar o
 * caminho novo (o modal não existe mais, então não há mais nada a abrir).
 *
 * Este primeiro teste prova que a categoria de uma ENTRADA já existente
 * continua visível no seletor inline (não regride para "Sem categoria") —
 * versão adaptada do achado original (Important 1, `AddGastoDialog.tsx`):
 * lá o bug era um `tipo` local que não sincronizava e filtrava a lista de
 * opções; aqui `SeletorCategoriaInline` não filtra por tipo (mostra todas as
 * categorias), então a garantia que sobra é mais simples e ainda real: o
 * registro mantém e exibe a categoria certa.
 */
test('editar uma entrada existente mantém a categoria de receita — não some do seletor inline', async ({
  page,
}) => {
  const ENTRADA_EXISTENTE = {
    id: 'seed-entrada',
    tipo: 'entrada',
    efetivada: true,
    valor: 1200,
    descricao: 'Consultoria prestada',
    data: '2026-08-08',
    categoria_id: CATEGORIA_RECEITA.id,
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

  await page.clock.setFixedTime(MOMENTO_DOS_MOCKS);
  await mockarDependenciasDeLancamentos(page);
  await page.route('**/rest/v1/transacoes*', async (route) => {
    if (route.request().method() === 'PATCH') {
      await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([ENTRADA_EXISTENTE]),
    });
  });

  await page.goto('/__preview/empresa-lancamentos');
  // `/__preview/*` monta a casca sem sessão -- a Topbar (Tarefa 3) não monta
  // aí, e `LancamentosPage` não desenha mais o próprio <h1>. `[data-lancamentos]`
  // (raiz da página) é a âncora "carregou" que sobra.
  await expect(page.locator('[data-lancamentos]')).toBeVisible();
  await expect(page.getByText('Consultoria prestada')).toBeVisible(); // âncora positiva

  const linha = page.getByRole('listitem').filter({ hasText: 'Consultoria prestada' });
  const rotuloCategoria = 'Categoria de Consultoria prestada';

  // Display: mostra "Vendas", não "Sem categoria" — a categoria não sumiu.
  await expect(linha.getByRole('button', { name: rotuloCategoria })).toHaveText('Vendas');

  // Ativa o select: a opção selecionada É a categoria do registro.
  await linha.getByRole('button', { name: rotuloCategoria }).click();
  await expect(linha.getByLabel(rotuloCategoria)).toHaveValue(CATEGORIA_RECEITA.id);
});

test('sem tocar no toggle, o lançamento continua sendo criado como saída — comportamento de sempre', async ({
  page,
}) => {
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
        body: JSON.stringify({ id: 'nova-saida', ...corpo }),
      });
      return;
    }
    await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
  });

  await page.goto('/__preview/empresa-lancamentos');
  // `/__preview/*` monta a casca sem sessão -- a Topbar (Tarefa 3) não monta
  // aí, e `LancamentosPage` não desenha mais o próprio <h1>. `[data-lancamentos]`
  // (raiz da página) é a âncora "carregou" que sobra.
  await expect(page.locator('[data-lancamentos]')).toBeVisible();

  const linha = page.locator('[data-linha-rapida-lancamento]');
  await linha.getByLabel('Valor').fill('7500'); // 7500 → R$ 75,00
  await linha.getByLabel('Descrição').fill('Papelaria');
  await linha.getByLabel('Categoria').selectOption(CATEGORIA_DESPESA.id);
  // Toggle fica em "Saída" — não tocamos nele: é o caminho de sempre.
  await linha.getByLabel('Valor').press('Enter');

  await expect.poll(() => corpoEnviado).not.toBeNull();
  expect(corpoEnviado).toMatchObject({ tipo: 'saida', descricao: 'Papelaria', efetivada: true });
});

/**
 * FIX ROUND (24/08, mesmo dia — ver o docblock acima do teste anterior nesta
 * suíte): reescrito para o caminho inline. `editarGasto` (`useGastosData.ts:
 * 205-226`) NÃO foi tocado — continua mandando `tipo`/`efetivada` no PATCH só
 * quando o input os inclui (mecanismo da Fase 3 Task 10). O que mudou é quem
 * monta esse input a partir de um registro existente: agora é o botão de
 * tipo e o `role="switch"` de pendência na própria linha de
 * `ListaDeLancamentos.tsx`, não mais um seletor dentro de `AddGastoDialog`.
 *
 * Cada clique dispara o SEU PRÓPRIO PATCH (edição inline não é um formulário
 * com "Salvar" — é gesto por campo, mesmo espírito de `CelulaEditavel`) — daí
 * capturar uma LISTA de corpos em vez de um só, e checar cada PATCH
 * separadamente.
 */
test('trocar tipo e pendência de um lançamento existente pelos controles inline grava tipo:\'entrada\' e efetivada:false no PATCH (ordem do dono 24/08)', async ({
  page,
}) => {
  const patches: Record<string, unknown>[] = [];

  await page.clock.setFixedTime(MOMENTO_DOS_MOCKS);
  await mockarDependenciasDeLancamentos(page);
  await page.route('**/rest/v1/transacoes*', async (route) => {
    if (route.request().method() === 'PATCH') {
      patches.push(route.request().postDataJSON() as Record<string, unknown>);
      await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([SAIDA_EXISTENTE]),
    });
  });
  //  🔴 A3 da revisao externa: o botao de tipo so abre para quem a view diz que
  //  NAO tem baixa (`saldo === valor`), e a porta RELE esse saldo na hora de
  //  gravar. Sem este mock a resposta e "nao sei" e o botao fecha (fail-closed),
  //  que e o certo -- mesma licao do valor de face em `planilha-viva.spec.ts`.
  await interceptarTitulosEmAberto(page, [
    { id: 'seed-saida', tipo: 'saida', data: '2026-08-05', descricao: 'Material de escritório', valor: 90, efetivada: true },
  ]);
  //  E a troca de tipo passa pela guarda de periodo conciliado (fail-closed: sem
  //  conseguir ler as conciliacoes da conta, recusa). Nenhuma conciliacao fechada.
  await page.route('**/rest/v1/conciliacoes*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );

  await page.goto('/__preview/empresa-lancamentos');
  // `/__preview/*` monta a casca sem sessão -- a Topbar (Tarefa 3) não monta
  // aí, e `LancamentosPage` não desenha mais o próprio <h1>. `[data-lancamentos]`
  // (raiz da página) é a âncora "carregou" que sobra.
  await expect(page.locator('[data-lancamentos]')).toBeVisible();
  await expect(page.getByText('Material de escritório')).toBeVisible(); // âncora positiva

  const linha = page.getByRole('listitem').filter({ hasText: 'Material de escritório' });

  // `SAIDA_EXISTENTE.tipo` é 'saida' — o botão de tipo abre oferecendo
  // "Marcar como entrada" (a AÇÃO do clique, não o estado atual).
  const botaoTipo = linha.getByRole('button', { name: 'Marcar como entrada' });
  await expect(botaoTipo).toBeVisible();

  // `SAIDA_EXISTENTE.efetivada` é `true` — o switch de pendência abre
  // DESMARCADO, prova de que ele lê o registro (não um estado local órfão).
  const switchPendente = linha.getByRole('switch', { name: 'Ainda não foi pago' });
  await expect(switchPendente).toHaveAttribute('aria-checked', 'false');

  await botaoTipo.click();
  await expect.poll(() => patches.length).toBe(1);
  expect(patches[0]).toMatchObject({ tipo: 'entrada' });

  // A troca de tipo é otimista no cache (`atualizarListasCacheadas`,
  // `lib/hooks/crud.ts`) — o `aria-label` do switch muda de "Ainda não foi
  // pago" para "Ainda não foi recebido" assim que `ehEntrada` vira `true`.
  // Relocaliza pelo `role` (sem nome) para não depender do rótulo antigo.
  const switchPendenteAtualizado = linha.getByRole('switch');
  await switchPendenteAtualizado.click();
  await expect.poll(() => patches.length).toBe(2);
  expect(patches[1]).toMatchObject({ efetivada: false });
});
