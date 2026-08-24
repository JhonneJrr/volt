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
}

test('o seletor "+ Entrada" grava tipo:\'entrada\' pendente, e ela aparece em Lançamentos, A receber e no Painel (Task 17)', async ({
  page,
}) => {
  const itens: Transacao[] = [SAIDA_EXISTENTE as unknown as Transacao];
  let corpoEnviado: unknown = null;

  await page.clock.setFixedTime(MOMENTO_DOS_MOCKS);
  await mockarDependenciasDeLancamentos(page);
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

  // --- 1) Cria a entrada, pela linha rápida (Task 2) ---
  await page.goto('/__preview/empresa-lancamentos');
  await expect(page.getByRole('heading', { name: 'Lançamentos' })).toBeVisible();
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
  await expect(page.getByRole('heading', { name: 'Lançamentos' })).toBeVisible();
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

  // --- 3) A CONSEQUÊNCIA (Step 6): aparece em "Pendências", sub-aba Receber ---
  // `/__preview/empresa-receber` (deep link ANTIGO) agora é um redirect
  // (Task 4) para `PendenciasPage` na sub-aba certa.
  await page.goto('/__preview/empresa-receber');
  await expect(page).toHaveURL(/\?aba=receber$/);
  await expect(page.getByRole('heading', { name: 'Pendências' })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Receber' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText('Venda de setembro')).toBeVisible(); // não fica "Nada a receber em aberto"
  await expect(page.getByTestId('total-a-receber')).toHaveText('R$ 500,00');

  // --- 4) A CONSEQUÊNCIA (Task 7): o título aparece na Agenda de
  // Vencimentos do Painel, não mais escondido num StatTile "A receber" (o
  // Painel antigo virou dashboard na Task 7 — `AgendaVencimentos` é onde os
  // pendentes aparecem agora). Escopado pelo `role="link"` da PRÓPRIA linha
  // (`AgendaVencimentos.tsx`) — evita ambiguidade com a mesma descrição
  // reaparecendo na fita de lançamentos (`FitaCaixa`, que não usa `role=link`).
  await page.goto('/__preview/empresa');
  await expect(page.getByRole('heading', { name: 'Painel' })).toBeVisible();
  const linhaAgenda = page.getByRole('link', { name: /Venda de setembro/ });
  await expect(linhaAgenda).toContainText('R$ 500,00');
  await expect(linhaAgenda).toHaveAttribute('href', '/empresa/pendencias?aba=receber');
});

/**
 * APOSENTADO na Task 3 (Onda A "planilha viva", spec §5, mesmo dia 24/08 —
 * `.superpowers/sdd/2026-08-24-empresa4-de-demo-a-produto/`): esta suíte
 * documentava a "ordem do dono 24/08" que trouxe o seletor "+ Entrada/−
 * Saída" e o checkbox `pendente` de VOLTA para dentro do `AddGastoDialog` em
 * modo edição. A Task 3, no MESMO dia, supersede essa decisão — o modal de
 * edição sai de `LancamentosPage.tsx` por completo (é o título da task: "o
 * modal morre na porta empresa"), substituído por edição inline
 * (`CelulaEditavel`/`ListaDeLancamentos.tsx`) que cobre só
 * descrição/valor/data/categoria — NÃO tipo nem pendência.
 *
 * Isto é uma REGRESSÃO DE CAPACIDADE real, não um detalhe de implementação:
 * hoje não existe NENHUM caminho de UI em `LancamentosPage` para trocar o
 * tipo (entrada/saída) ou a pendência de um lançamento já existente — só na
 * criação (`LinhaRapidaLancamento`). `editarGasto` continua aceitando
 * `tipo`/`pendente` no input (`useGastosData.ts:205`, mecanismo intacto),
 * só falta quem os monte. Ver o relatório da Task 3 — flag para o dono
 * decidir se isso é aceitável por agora ou se vira uma task de acompanhamento
 * (ex.: os dois controles ganham uma célula inline também).
 */
test.skip('APOSENTADO (Task 3): editar uma entrada existente mantém a categoria de receita — não some do formulário (achado da revisão, Important 1)', async ({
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
  await expect(page.getByRole('heading', { name: 'Lançamentos' })).toBeVisible();
  await expect(page.getByText('Consultoria prestada')).toBeVisible(); // âncora positiva

  await page
    .getByRole('listitem')
    .filter({ hasText: 'Consultoria prestada' })
    .getByRole('button', { name: 'Editar' })
    .click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  // Ordem do dono (24/08, spec Empresa 3 §6.3) reverteu a Task 17: o
  // seletor "+ Entrada / − Saída" (e o checkbox `pendente`) agora aparece
  // TAMBÉM em edição (ver `editar tipo e pendente de um lançamento
  // existente…`, abaixo) — só o título continua genérico.
  await expect(dialog.getByRole('heading', { name: 'Editar gasto' })).toBeVisible();

  // Achado da revisão (Important 1, `AddGastoDialog.tsx`): sem sincronizar
  // `tipo` no efeito de edição, `categoriasDoTipo` continuava filtrando só
  // DESPESA (o `tipo` local nunca saía do default 'saida'), e a categoria
  // de RECEITA já preenchida (`categoria_id`) não estava entre as opções —
  // o botão caía no placeholder "Selecione…", como se o registro tivesse
  // perdido a categoria.
  const botaoCategoria = dialog.getByRole('button', { name: /^Categoria\b/i });
  await expect(botaoCategoria).toContainText('Vendas');
  await expect(botaoCategoria).not.toContainText('Selecione');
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
  await expect(page.getByRole('heading', { name: 'Lançamentos' })).toBeVisible();

  const linha = page.locator('[data-linha-rapida-lancamento]');
  await linha.getByLabel('Valor').fill('7500'); // 7500 → R$ 75,00
  await linha.getByLabel('Descrição').fill('Papelaria');
  await linha.getByLabel('Categoria').selectOption(CATEGORIA_DESPESA.id);
  // Toggle fica em "Saída" — não tocamos nele: é o caminho de sempre.
  await linha.getByLabel('Valor').press('Enter');

  await expect.poll(() => corpoEnviado).not.toBeNull();
  expect(corpoEnviado).toMatchObject({ tipo: 'saida', descricao: 'Papelaria', efetivada: true });
});

// APOSENTADO na Task 3 (ver o docblock acima do outro teste aposentado nesta
// suíte, "editar uma entrada existente…" — mesmo motivo: o modal de edição
// que este teste clicava (`Editar` → `AddGastoDialog`) saiu de
// `LancamentosPage.tsx` por completo. `editarGasto` continua sabendo mandar
// `tipo`/`efetivada` no PATCH quando o input os inclui (mecanismo intacto,
// coberto por outros testes) — só não existe mais UI em Lançamentos que
// preencha esse input a partir de um registro já existente.
test.skip('APOSENTADO (Task 3): editar tipo e pendente de um lançamento existente grava tipo:\'entrada\' e efetivada:false no PATCH (ordem do dono 24/08)', async ({
  page,
}) => {
  let corpoPatch: unknown = null;

  await page.clock.setFixedTime(MOMENTO_DOS_MOCKS);
  await mockarDependenciasDeLancamentos(page);
  await page.route('**/rest/v1/transacoes*', async (route) => {
    if (route.request().method() === 'PATCH') {
      corpoPatch = route.request().postDataJSON();
      await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([SAIDA_EXISTENTE]),
    });
  });

  await page.goto('/__preview/empresa-lancamentos');
  await expect(page.getByRole('heading', { name: 'Lançamentos' })).toBeVisible();
  await expect(page.getByText('Material de escritório')).toBeVisible(); // âncora positiva

  await page
    .getByRole('listitem')
    .filter({ hasText: 'Material de escritório' })
    .getByRole('button', { name: 'Editar' })
    .click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();

  // O seletor e o checkbox NÃO ficam mais escondidos em edição — a prova
  // visual de que os guards `!editando` saíram.
  await expect(dialog.getByRole('button', { name: '− Saída' })).toBeVisible();
  await expect(dialog.getByRole('button', { name: '+ Entrada' })).toBeVisible();
  const checkboxPendente = dialog.getByRole('checkbox', { name: 'Ainda não foi pago' });
  await expect(checkboxPendente).toBeVisible();
  // `SAIDA_EXISTENTE.efetivada` é `true` — o checkbox abre DESMARCADO,
  // prova de que o efeito de edição sincroniza `pendente` a partir do
  // registro (`setPendente(!registroEmEdicao.efetivada)`).
  await expect(checkboxPendente).not.toBeChecked();

  await dialog.getByRole('button', { name: '+ Entrada' }).click();
  // Trocar de tipo limpa a categoria (ela pertencia ao outro conjunto,
  // despesa) — escolhe uma categoria de receita antes de salvar.
  await dialog.getByRole('button', { name: /^Categoria\b/i }).click();
  await page.getByRole('option', { name: 'Vendas' }).click();
  await dialog.getByRole('checkbox', { name: 'Ainda não foi recebido' }).check();
  await dialog.getByRole('button', { name: 'Salvar alterações' }).click();

  await expect.poll(() => corpoPatch).not.toBeNull();
  expect(corpoPatch).toMatchObject({ tipo: 'entrada', efetivada: false });
});
