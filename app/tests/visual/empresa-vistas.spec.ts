import { expect, test } from 'playwright/test';
import { medirAlvosTocaveis } from './helpers/piso';

const PORTA = process.env.VOLT_PORTA_EMPRESA ?? '5184';
const BASE = `http://localhost:${PORTA}`;

// Pendências (Task 3/4, microprocessos 12.1-12.4): "A pagar", "A receber" e
// "Conferência" eram três telas (`TitulosPage`/`ConferenciaPage`); a Task 4
// apagou as duas e trocou as rotas antigas por redirects para `PendenciasPage`,
// que serve o mesmo conteúdo em sub-abas (`?aba=pagar|receber|conferir`).
// Os testes abaixo navegam pela rota CANÔNICA nova (preview de Pendências);
// o teste de redirect, ao final do arquivo, cobre o deep link antigo.
test('Pendências (sub-aba Pagar) lista so saida pendente, e o total confere', async ({ page }) => {
  await page.route('**/rest/v1/transacoes*', async (route) => {
    // Filtro-aware: um mock que devolve os mesmos dois lançamentos para
    // QUALQUER query string não alcança o filtro (o defeito não vira teste
    // vermelho). Espelha, do lado do mock, o `eq('efetivada', filtro.efetivada)`
    // que `aplicarFiltroTransacoes` (Task 1, `lib/filtroTransacoes.ts`) manda
    // pro Supabase.
    const url = new URL(route.request().url());
    if (url.searchParams.get('efetivada') !== 'eq.false') {
      await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        { id: '1', tipo: 'saida', efetivada: false, valor: 150.5, descricao: 'Fornecedor A', data: '2026-08-30', categoria_id: null, conta_id: 'c1', espaco_id: 'usuario-mock', setor_id: null, origem: 'manual', origem_metadata: null, boleto_url: null, criado_por: null, criado_em: '', atualizado_em: '' },
        { id: '2', tipo: 'saida', efetivada: false, valor: 49.5, descricao: 'Fornecedor B', data: '2026-09-02', categoria_id: null, conta_id: 'c1', espaco_id: 'usuario-mock', setor_id: null, origem: 'manual', origem_metadata: null, boleto_url: null, criado_por: null, criado_em: '', atualizado_em: '' },
      ]),
    });
  });

  await page.goto(`${BASE}/__preview/empresa-pendencias?aba=pagar`);

  // Ancora positiva ANTES de qualquer toHaveCount(0):
  // sem ela, uma pagina em branco passaria no teste.
  await expect(page.getByRole('heading', { name: 'Pendências' })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Pagar' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText('Fornecedor A')).toBeVisible();
  await expect(page.getByText('Fornecedor B')).toBeVisible();
  await expect(page.getByTestId('total-a-pagar')).toHaveText('R$ 200,00');
});

test('Pendências (sub-aba Receber) lista so entrada pendente, e o total confere', async ({ page }) => {
  await page.route('**/rest/v1/transacoes*', async (route) => {
    // Filtro-aware nas DUAS dimensões que distinguem esta sub-aba da "Pagar":
    // `efetivada=eq.false` (pendente) e `tipo=eq.entrada` (achado da revisão
    // da Task 3 — sem checar `tipo` aqui, a prova por mutação do `tipo` não
    // alcançaria este teste, mesma lógica de `aplicarFiltroTransacoes`,
    // `lib/filtroTransacoes.ts`).
    const url = new URL(route.request().url());
    const efetivadaOk = url.searchParams.get('efetivada') === 'eq.false';
    const tipoOk = url.searchParams.get('tipo') === 'eq.entrada';
    if (!efetivadaOk || !tipoOk) {
      await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        { id: '3', tipo: 'entrada', efetivada: false, valor: 275.9, descricao: 'Cliente A', data: '2026-09-03', categoria_id: null, conta_id: 'c1', espaco_id: 'usuario-mock', setor_id: null, origem: 'manual', origem_metadata: null, boleto_url: null, criado_por: null, criado_em: '', atualizado_em: '' },
        { id: '4', tipo: 'entrada', efetivada: false, valor: 124.15, descricao: 'Cliente B', data: '2026-09-08', categoria_id: null, conta_id: 'c1', espaco_id: 'usuario-mock', setor_id: null, origem: 'manual', origem_metadata: null, boleto_url: null, criado_por: null, criado_em: '', atualizado_em: '' },
      ]),
    });
  });

  await page.goto(`${BASE}/__preview/empresa-pendencias?aba=receber`);

  // Ancora positiva ANTES de qualquer toHaveCount(0):
  // sem ela, uma pagina em branco passaria no teste.
  await expect(page.getByRole('heading', { name: 'Pendências' })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Receber' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText('Cliente A')).toBeVisible();
  await expect(page.getByText('Cliente B')).toBeVisible();
  await expect(page.getByTestId('total-a-receber')).toHaveText('R$ 400,05');
});

// Conferência (12.4 conciliação bancária, reduzida a "marcar manual" — sem
// extrato importado, ver o docblock de `PendenciasPage.tsx`, que absorveu a
// antiga `ConferenciaPage.tsx` na Task 4). Este teste prova a MUTAÇÃO, não a
// tela: captura o PATCH e assere corpo E url, porque um mock que devolvesse
// as mesmas linhas ignorando query params passaria mesmo com o lançamento
// errado marcado (lição da prova por mutação da Task 3).
test('conferir um lancamento manda efetivada=true para a linha certa (12.4)', async ({ page }) => {
  const patches: Array<{ url: string; corpo: unknown }> = [];

  await page.route('**/rest/v1/transacoes*', async (route) => {
    if (route.request().method() === 'PATCH') {
      patches.push({ url: route.request().url(), corpo: JSON.parse(route.request().postData() ?? '{}') });
      await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        { id: 'alvo-1', tipo: 'saida', efetivada: false, valor: 10, descricao: 'Boleto luz', data: '2026-08-25', categoria_id: null, conta_id: 'c1', espaco_id: 'usuario-mock', setor_id: null, origem: 'manual', origem_metadata: null, boleto_url: null, criado_por: null, criado_em: '', atualizado_em: '' },
      ]),
    });
  });

  await page.goto(`${BASE}/__preview/empresa-pendencias?aba=conferir`);
  await expect(page.getByRole('heading', { name: 'Pendências' })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Conferir' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText('Boleto luz')).toBeVisible(); // ancora positiva

  // Piso de 44px: "Conferir" e o UNICO controle interativo do PAINEL desta
  // sub-aba — a feature inteira e clicar nele. Escopado a `#painel-conferir`
  // (o `role="tabpanel"` da sub-aba ativa, `PendenciasPage.tsx`), não a
  // `[data-pendencias]` inteiro, que também tem os botões da barra de
  // sub-abas. Mesmo instrumento de hierarquia.spec.ts (helpers/piso.ts): mede
  // a CAIXA renderizada, nao a classe do JSX (o `cn()` deste projeto nao usa
  // tailwind-merge).
  const alvos = await medirAlvosTocaveis(page, '#painel-conferir');
  const semCaixa = alvos.filter((a) => !a.temCaixa);
  expect(semCaixa.map((a) => `${a.tag} "${a.nome}"`), 'alvo no DOM sem caixa tocável').toEqual([]);
  for (const a of alvos) {
    expect(a.alturaTocavel, `"${a.nome}": altura`).toBeGreaterThanOrEqual(44);
  }

  await page.getByRole('button', { name: 'Conferir' }).click();

  await expect.poll(() => patches.length).toBe(1);
  expect(patches[0]?.corpo).toMatchObject({ efetivada: true });
  expect(patches[0]?.url).toContain('alvo-1'); // a linha CERTA, nao qualquer uma
});

// Task 4 (re-revisão obrigatória): as 3 rotas ANTIGAS viraram redirects para
// `PendenciasPage`, na sub-aba certa — este é o assert dedicado que prova o
// deep link antigo aterrissando no lugar certo (as 3 provas acima já testam
// o conteúdo via a rota NOVA; esta prova o REDIRECT em si, nas 3 direções).
test('deep link antigo de A pagar/A receber/Conferência redireciona para a sub-aba certa de Pendências', async ({
  page,
}) => {
  await page.route('**/rest/v1/transacoes*', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
  });

  await page.goto(`${BASE}/__preview/empresa-pagar`);
  await expect(page).toHaveURL(/\/__preview\/empresa-pendencias\?aba=pagar$/);
  await expect(page.getByRole('heading', { name: 'Pendências' })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Pagar' })).toHaveAttribute('aria-selected', 'true');

  await page.goto(`${BASE}/__preview/empresa-receber`);
  await expect(page).toHaveURL(/\/__preview\/empresa-pendencias\?aba=receber$/);
  await expect(page.getByRole('tab', { name: 'Receber' })).toHaveAttribute('aria-selected', 'true');

  await page.goto(`${BASE}/__preview/empresa-conferencia`);
  await expect(page).toHaveURL(/\/__preview\/empresa-pendencias\?aba=conferir$/);
  await expect(page.getByRole('tab', { name: 'Conferir' })).toHaveAttribute('aria-selected', 'true');
});

// DRE (2.3 apuração da DRE gerencial). A soma em si já é provada, com mutação,
// em `tests/agregacao.spec.ts` (Node puro, sem tela). Este teste prova só a
// TUBULAÇÃO: que `DrePage` busca as transações do período, chama
// `agregarPorCategoria`/`resultado` (Task 5, `lib/agregacao.ts`) e desenha o
// que elas devolvem — categoria nula incluída, sem misturar receita e
// despesa.
test('DRE agrega por categoria e mostra os totais do período, sem misturar receita e despesa (2.3)', async ({
  page,
}) => {
  await page.route('**/rest/v1/transacoes*', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        { id: 't1', tipo: 'entrada', efetivada: true, valor: 1000, descricao: 'Venda A', data: '2026-08-05', categoria_id: 'cat-vendas', conta_id: 'c1', espaco_id: 'usuario-mock', setor_id: null, origem: 'manual', origem_metadata: null, boleto_url: null, criado_por: null, criado_em: '', atualizado_em: '' },
        { id: 't2', tipo: 'saida', efetivada: true, valor: 300, descricao: 'Custo A', data: '2026-08-06', categoria_id: 'cat-vendas', conta_id: 'c1', espaco_id: 'usuario-mock', setor_id: null, origem: 'manual', origem_metadata: null, boleto_url: null, criado_por: null, criado_em: '', atualizado_em: '' },
        { id: 't3', tipo: 'saida', efetivada: true, valor: 50, descricao: 'Sem categoria ainda', data: '2026-08-07', categoria_id: null, conta_id: 'c1', espaco_id: 'usuario-mock', setor_id: null, origem: 'manual', origem_metadata: null, boleto_url: null, criado_por: null, criado_em: '', atualizado_em: '' },
      ]),
    });
  });
  await page.route('**/rest/v1/categorias*', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        { id: 'cat-vendas', nome: 'Vendas', icone: '', cor: '#000000', tipo: 'receita', arquivada: false, espaco_id: 'usuario-mock', criado_em: '', atualizado_em: '' },
      ]),
    });
  });

  await page.goto(`${BASE}/__preview/empresa-dre`);

  // Ancora positiva ANTES de qualquer asserção de contagem/valor.
  await expect(page.getByText('Vendas')).toBeVisible();
  await expect(page.getByText('Sem categoria')).toBeVisible();

  await expect(page.getByTestId('dre-total-receita')).toHaveText('R$ 1.000,00');
  await expect(page.getByTestId('dre-total-despesa')).toHaveText('R$ 350,00');
  await expect(page.getByTestId('dre-total-saldo')).toHaveText('R$ 650,00');

  const linhaVendas = page.getByRole('row', { name: /Vendas/ });
  await expect(linhaVendas).toContainText('R$ 1.000,00');
  await expect(linhaVendas).toContainText('R$ 300,00');
  await expect(linhaVendas).toContainText('R$ 700,00');

  const linhaSemCategoria = page.getByRole('row', { name: /Sem categoria/ });
  await expect(linhaSemCategoria).toContainText('R$ 0,00'); // receita da linha, não some com a de Vendas
  await expect(linhaSemCategoria).toContainText('R$ 50,00');
});

// Achado da revisão da Task 5 (Important): os 3 cartões do cabeçalho
// desenhavam `resultado(itens ?? [])` incondicionalmente — durante um erro de
// carga, "R$ 0,00" aparecia como se fosse o resultado real, indefinidamente.
// Este teste é a rede: mocka a rota de transações FALHANDO e prova que o
// cabeçalho nunca mostra "R$ 0,00" como valor resolvido nesse estado.
test('DRE em erro de carga: o cabeçalho não mostra R$ 0,00 fabricado (Important da revisão)', async ({ page }) => {
  await page.route('**/rest/v1/transacoes*', async (route) => {
    await route.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"erro simulado no teste"}' });
  });
  await page.route('**/rest/v1/categorias*', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
  });

  await page.goto(`${BASE}/__preview/empresa-dre`);

  // Ancora positiva ANTES de qualquer asserção negativa: a tela reagiu ao
  // erro (a mensagem da tabela apareceu), não ficou em branco/carregando.
  // Escopado a `dre-secao-tabela` (achado da revisão da Task 9, quando
  // `OrcadoXRealizado` ainda renderizava dentro da DRE e mostrava a MESMA
  // frase — um locator page-wide ficava ambíguo, 2 elementos, strict mode).
  // Desde a Task 14, `OrcadoXRealizado` mudou para a aba própria Orçamento
  // (reverteu o Ruling 12) e a ambiguidade não existe mais nesta página — o
  // escopo continua aqui por ser mais preciso, não por necessidade.
  await expect(
    page.getByTestId('dre-secao-tabela').getByText('Não consegui carregar agora. Recarregue a página.'),
  ).toBeVisible();

  // Os 3 valores resolvidos (`data-testid`) não devem existir no DOM: o
  // `data-testid` só é escrito no ramo "resolvido" de `CartaoTotal`.
  await expect(page.getByTestId('dre-total-receita')).toHaveCount(0);
  await expect(page.getByTestId('dre-total-despesa')).toHaveCount(0);
  await expect(page.getByTestId('dre-total-saldo')).toHaveCount(0);

  // E nenhum cartão do cabeçalho mostra "R$" (nem "R$ 0,00" fabricado, nem
  // qualquer outro valor) — só a mensagem de erro.
  await expect(page.getByText(/R\$/)).toHaveCount(0);
  await expect(page.getByText('Não consegui carregar').first()).toBeVisible();
});

// Painel (12.5 fluxo de caixa). Três StatTile — saldo do mês, a pagar, a
// receber — cada um de uma query PRÓPRIA (`useTransacoes` com filtro
// diferente), mais três atalhos de navegação (A pagar, A receber, DRE). O
// mock abaixo distingue as TRÊS formas de chamada pela mesma rota
// `**/rest/v1/transacoes*`: sem `efetivada`/`tipo` → período do mês (saldo);
// `efetivada=eq.false&tipo=eq.saida` → a pagar; `efetivada=eq.false&tipo=eq.entrada`
// → a receber. Um mock cego (mesma lista pra tudo) não alcançaria a tubulação
// de 3 queries — a mesma lição de "filtro-aware" dos testes de A pagar/A
// receber acima.
test('Painel resume saldo do mês, a pagar e a receber, com atalhos para as três abas (12.5)', async ({ page }) => {
  await page.route('**/rest/v1/transacoes*', async (route) => {
    const url = new URL(route.request().url());
    const efetivada = url.searchParams.get('efetivada');
    const tipo = url.searchParams.get('tipo');
    let body: unknown[];
    if (efetivada === 'eq.false' && tipo === 'eq.saida') {
      body = [
        { id: 'ap1', tipo: 'saida', efetivada: false, valor: 300, descricao: 'Aluguel', data: '2026-09-05', categoria_id: null, conta_id: 'c1', espaco_id: 'usuario-mock', setor_id: null, origem: 'manual', origem_metadata: null, boleto_url: null, criado_por: null, criado_em: '', atualizado_em: '' },
        { id: 'ap2', tipo: 'saida', efetivada: false, valor: 120, descricao: 'Energia', data: '2026-09-10', categoria_id: null, conta_id: 'c1', espaco_id: 'usuario-mock', setor_id: null, origem: 'manual', origem_metadata: null, boleto_url: null, criado_por: null, criado_em: '', atualizado_em: '' },
      ];
    } else if (efetivada === 'eq.false' && tipo === 'eq.entrada') {
      body = [
        { id: 'ar1', tipo: 'entrada', efetivada: false, valor: 800, descricao: 'Cliente X', data: '2026-09-06', categoria_id: null, conta_id: 'c1', espaco_id: 'usuario-mock', setor_id: null, origem: 'manual', origem_metadata: null, boleto_url: null, criado_por: null, criado_em: '', atualizado_em: '' },
        { id: 'ar2', tipo: 'entrada', efetivada: false, valor: 200, descricao: 'Cliente Y', data: '2026-09-11', categoria_id: null, conta_id: 'c1', espaco_id: 'usuario-mock', setor_id: null, origem: 'manual', origem_metadata: null, boleto_url: null, criado_por: null, criado_em: '', atualizado_em: '' },
      ];
    } else if (efetivada === null && tipo === null) {
      body = [
        { id: 'm1', tipo: 'entrada', efetivada: true, valor: 5000, descricao: 'Venda do mês', data: '2026-08-05', categoria_id: null, conta_id: 'c1', espaco_id: 'usuario-mock', setor_id: null, origem: 'manual', origem_metadata: null, boleto_url: null, criado_por: null, criado_em: '', atualizado_em: '' },
        { id: 'm2', tipo: 'saida', efetivada: true, valor: 3000, descricao: 'Custo do mês', data: '2026-08-10', categoria_id: null, conta_id: 'c1', espaco_id: 'usuario-mock', setor_id: null, origem: 'manual', origem_metadata: null, boleto_url: null, criado_por: null, criado_em: '', atualizado_em: '' },
      ];
    } else {
      body = [];
    }
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  });

  await page.goto(`${BASE}/__preview/empresa`);

  // Ancora positiva ANTES de qualquer toHaveCount(0): os três toHaveCount(0)
  // do plano original da T7 passavam numa página em branco. O saldo do mês
  // (5000 - 3000 = 2000) é o número mais importante da tela.
  await expect(page.getByText('R$ 2.000,00')).toBeVisible();
  await expect(page.getByText('R$ 420,00')).toBeVisible(); // a pagar: 300 + 120
  await expect(page.getByText('R$ 1.000,00')).toBeVisible(); // a receber: 800 + 200

  // Os três atalhos são links de verdade (Tab + Enter), não `div` com onClick.
  const atalhoPagar = page.getByRole('link', { name: /^A pagar:/ });
  const atalhoReceber = page.getByRole('link', { name: /^A receber:/ });
  const atalhoDre = page.getByRole('link', { name: /^DRE:/ });
  await expect(atalhoPagar).toHaveAttribute('href', '/empresa/pagar');
  await expect(atalhoReceber).toHaveAttribute('href', '/empresa/receber');
  await expect(atalhoDre).toHaveAttribute('href', '/empresa/dre');

  // Piso de 44px: os três atalhos são os únicos controles interativos da
  // tela. Mesmo instrumento de `conferencia`/`hierarquia` (helpers/piso.ts):
  // mede a CAIXA renderizada do `<a>`, não a classe do JSX (`cn()` deste
  // projeto não usa tailwind-merge).
  const alvos = await medirAlvosTocaveis(page, '[data-painel]');
  const semCaixa = alvos.filter((a) => !a.temCaixa);
  expect(semCaixa.map((a) => `${a.tag} "${a.nome}"`), 'alvo no DOM sem caixa tocável').toEqual([]);
  expect(alvos.length).toBeGreaterThanOrEqual(3); // os três atalhos, no mínimo
  for (const a of alvos) {
    expect(a.alturaTocavel, `"${a.nome}": altura`).toBeGreaterThanOrEqual(44);
  }
});

// Mesma disciplina da DRE (achado da revisão da T5): cada StatTile é gateado
// na SUA PRÓPRIA query — nunca "R$ 0,00" fabricado enquanto o dado está em
// voo ou falhou. Aqui as três queries falham juntas (mesma rota).
test('Painel em erro de carga: os StatTiles não mostram R$ 0,00 fabricado (12.5)', async ({ page }) => {
  await page.route('**/rest/v1/transacoes*', async (route) => {
    await route.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"erro simulado no teste"}' });
  });

  await page.goto(`${BASE}/__preview/empresa`);

  // Ancora positiva ANTES de qualquer asserção negativa: a tela reagiu ao
  // erro (o aviso apareceu), não ficou em branco/carregando pra sempre.
  await expect(page.getByRole('alert')).toBeVisible();

  // Nenhum valor em "R$" aparece — nem fabricado, nem qualquer outro.
  await expect(page.getByText(/R\$/)).toHaveCount(0);
});
