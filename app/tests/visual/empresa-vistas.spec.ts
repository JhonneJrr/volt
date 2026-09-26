import { expect, test } from 'playwright/test';
import { medirAlvosTocaveis } from './helpers/piso';
import {
  bloquearRestNaoMockado,
  interceptarRest,
  interceptarTitulosEmAberto,
  interceptarTitulosPorFaixa,
} from './helpers/mock-rest';
import type { TituloEmAbertoDoMock } from './helpers/mock-rest';
import { mockarVinculoDoDono } from '../helpers/vinculoDoDono';
import { CAIXA, ITAU } from '../helpers/contasMock';

const PORTA = process.env.VOLT_PORTA_EMPRESA ?? '5184';
const BASE = `http://localhost:${PORTA}`;

//  T16 rodada 1 (I-2): nenhum pedido deste arquivo vai à rede real. Registrado
// no `beforeEach` de nível de arquivo, ANTES de toda rota dos testes: vira a
// rota de menor prioridade e aborta só o que ficou sem mock.
test.beforeEach(async ({ page }) => {
  await bloquearRestNaoMockado(page);
});

// A pagar e a receber (12.1/12.3), o bloco 2 da tela única de Contas. "A
// pagar", "A receber" e "Conferência" eram três telas (`TitulosPage`/
// `ConferenciaPage`); a Task 4 as fundiu em Pendências, e a absorção de 16/09
// (T23 da fase Contas) fundiu Pendências em `ContasPage`, que serve o mesmo
// conteúdo em sub-abas (`?aba=pagar|receber|conferir`). Os testes abaixo
// navegam pela rota CANÔNICA (preview de Contas); o teste de redirect, ao final
// do bloco, cobre os QUATRO deep links antigos.
//
// T23: o bloco lê a VIEW `titulos_em_aberto` (as linhas, com `saldo` e
// `conta_id`) e a RPC `titulos_por_faixa` (os totais, somados no banco) — não
// mais `transacoes` pendente. O `beforeEach` do arquivo já registrou
// `bloquearRestNaoMockado`: os outros cinco blocos da tela única ficam sem
// rede (estado de erro), e só o que o bloco 2 e a baixa leem é servido. O
// vínculo é o do PREVIEW (`usuario-mock`), dono.
//
// ⚠️ NÃO usar `montar` (helpers/contasMock) aqui: ele injeta sessão e serve
// `espacos` com a empresa da suíte T22, e no PREVIEW (espaço fixo
// `usuario-mock`, `setEspacoId` inerte) a casca não monta o `<Outlet/>` —
// medido na T23: `main` vazio, zero pedidos.
const HOJE_DO_BLOCO_2 = '2026-09-01';

async function montarBloco2(page: import('playwright/test').Page, titulos: TituloEmAbertoDoMock[]) {
  await page.clock.setFixedTime(new Date(`${HOJE_DO_BLOCO_2}T15:00:00.000Z`));
  await mockarVinculoDoDono(page);
  await interceptarRest(page, 'contas', [CAIXA, ITAU]);
  await interceptarRest(page, 'setores', []);
  await interceptarRest(page, 'conciliacoes', []);
  await page.route('**/rest/v1/calendarios_expediente*', (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ fuso: 'America/Sao_Paulo' }) }),
  );
  await interceptarTitulosEmAberto(page, titulos);
  // A RPC apura os baldes a partir dos MESMOS títulos, pelo saldo e pela
  // faixa de vencimento — do lado do mock, a mesma conta que o banco faz.
  await interceptarTitulosPorFaixa(page, titulos, HOJE_DO_BLOCO_2);
}

test('Contas, bloco 2 (sub-aba Pagar) lista so saida pendente, e o total confere', async ({ page }) => {
  await montarBloco2(page, [
    { id: '1', tipo: 'saida', valor: 150.5, descricao: 'Fornecedor A', data: '2026-08-30' },
    { id: '2', tipo: 'saida', valor: 49.5, descricao: 'Fornecedor B', data: '2026-09-02' },
    // Chamariz do OUTRO tipo: o mock é filtro-aware (`tipo=eq.`), então ele só
    // aparece se a sub-aba pedir o tipo errado.
    { id: '9', tipo: 'entrada', valor: 999, descricao: 'Cliente chamariz', data: '2026-09-02' },
  ]);

  await page.goto(`${BASE}/__preview/empresa-contas?aba=pagar`);

  // Ancora positiva ANTES de qualquer toHaveCount(0):
  // sem ela, uma pagina em branco passaria no teste.
  // `/__preview/*` monta a casca sem sessão -- a Topbar não monta aí.
  // `[data-pendencias]` (raiz do bloco 2) é a âncora "carregou" que sobra.
  await expect(page.locator('[data-pendencias]')).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Pagar' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText('Fornecedor A')).toBeVisible();
  await expect(page.getByText('Fornecedor B')).toBeVisible();
  await expect(page.getByTestId('total-a-pagar')).toHaveText('R$ 200,00');
  await expect(page.getByText('Cliente chamariz')).toHaveCount(0);
});

test('Contas, bloco 2 (sub-aba Receber) lista so entrada pendente, e o total confere', async ({ page }) => {
  await montarBloco2(page, [
    { id: '3', tipo: 'entrada', valor: 275.9, descricao: 'Cliente A', data: '2026-09-03' },
    { id: '4', tipo: 'entrada', valor: 124.15, descricao: 'Cliente B', data: '2026-09-08' },
    { id: '9', tipo: 'saida', valor: 999, descricao: 'Fornecedor chamariz', data: '2026-09-03' },
  ]);

  await page.goto(`${BASE}/__preview/empresa-contas?aba=receber`);

  await expect(page.locator('[data-pendencias]')).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Receber' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText('Cliente A')).toBeVisible();
  await expect(page.getByText('Cliente B')).toBeVisible();
  await expect(page.getByTestId('total-a-receber')).toHaveText('R$ 400,05');
  await expect(page.getByText('Fornecedor chamariz')).toHaveCount(0);
});

// Conferência: este teste prova a ESCRITA, não a tela — captura o pedido e
// assere o corpo INTEIRO, porque um mock que respondesse a qualquer coisa
// passaria mesmo com o lançamento errado. T23 (spec §6.3): o "Conferir" deixou
// de ser `PATCH efetivada=true` (que diria "pago" sem dizer quanto, quando nem
// onde) e virou BAIXA TOTAL por `baixar_titulo`: o saldo da linha da view, a
// conta do título e `p_data` nulo (o banco resolve o hoje do espaço). A mesma
// linha certa, pela porta nova.
test('conferir um titulo baixa o SALDO da linha certa, na conta dela, com data nula (12.1)', async ({ page }) => {
  await montarBloco2(page, [
    { id: 'alvo-1', tipo: 'saida', valor: 10, descricao: 'Boleto luz', data: '2026-08-25' },
    { id: 'outro-2', tipo: 'saida', valor: 20, descricao: 'Boleto agua', data: '2026-08-26' },
  ]);
  const chamadas: Record<string, unknown>[] = [];
  const patches: string[] = [];
  await page.route('**/rest/v1/rpc/baixar_titulo*', async (r) => {
    chamadas.push(r.request().postDataJSON());
    await r.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ baixa_id: 'b1', saldo_restante: '0.00', efetivada: true }),
    });
  });
  await page.route('**/rest/v1/transacoes*', async (r) => {
    if (r.request().method() === 'PATCH') patches.push(r.request().url());
    await r.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
  });

  await page.goto(`${BASE}/__preview/empresa-contas?aba=conferir`);
  await expect(page.locator('[data-pendencias]')).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Conferir' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText('Boleto luz')).toBeVisible(); // ancora positiva

  // Piso de 44px em todo controle do PAINEL desta sub-aba (Conferir, Registrar
  // baixa, o interruptor de pendência). Escopado a `#painel-conferir` (o
  // `role="tabpanel"` da sub-aba ativa), não ao bloco inteiro, que também tem
  // a barra de sub-abas. Mesmo instrumento de hierarquia.spec.ts
  // (helpers/piso.ts): mede a CAIXA renderizada, nao a classe do JSX.
  const alvos = await medirAlvosTocaveis(page, '#painel-conferir');
  expect(alvos.length).toBeGreaterThan(0); // ancora: o painel tem controles
  const semCaixa = alvos.filter((a) => !a.temCaixa);
  expect(semCaixa.map((a) => `${a.tag} "${a.nome}"`), 'alvo no DOM sem caixa tocável').toEqual([]);
  for (const a of alvos) {
    expect(a.alturaTocavel, `"${a.nome}": altura`).toBeGreaterThanOrEqual(44);
  }

  await page.locator('#painel-conferir li[data-id="alvo-1"]').getByRole('button', { name: 'Conferir' }).click();

  await expect.poll(() => chamadas.length).toBe(1);
  expect(chamadas[0]).toMatchObject({ p_transacao: 'alvo-1', p_valor: 10, p_data: null, p_conta: 'c1' });
  // E NENHUM PATCH de `efetivada` na mão: a baixa é a única escrita.
  expect(patches).toEqual([]);
});

// Os deep links ANTIGOS, no preview — o assert dedicado que prova cada um
// aterrissando no lugar certo (as provas acima testam o conteúdo pela rota
// canônica; esta prova o REDIRECT em si). Os três de aba fixa vieram da Task 4;
// o QUARTO (`/__preview/empresa-pendencias`) é da T23 e PRESERVA a aba e o
// `?baixa=` (ruling R2) — favorito salvo em "Receber" não cai em "Pagar".
const DEEP_LINKS_DO_PREVIEW: ReadonlyArray<readonly [string, RegExp, string]> = [
  ['/__preview/empresa-pagar', /\/__preview\/empresa-contas\?aba=pagar#bloco-titulos$/, 'pagar'],
  ['/__preview/empresa-receber', /\/__preview\/empresa-contas\?aba=receber#bloco-titulos$/, 'receber'],
  ['/__preview/empresa-conferencia', /\/__preview\/empresa-contas\?aba=conferir#bloco-titulos$/, 'conferir'],
  ['/__preview/empresa-pendencias', /\/__preview\/empresa-contas\?aba=pagar#bloco-titulos$/, 'pagar'],
  ['/__preview/empresa-pendencias?aba=pagar', /\/__preview\/empresa-contas\?aba=pagar#bloco-titulos$/, 'pagar'],
  ['/__preview/empresa-pendencias?aba=receber', /\/__preview\/empresa-contas\?aba=receber#bloco-titulos$/, 'receber'],
  ['/__preview/empresa-pendencias?aba=conferir', /\/__preview\/empresa-contas\?aba=conferir#bloco-titulos$/, 'conferir'],
  // Aba inválida cai no padrão, na lista (rodada 1).
  ['/__preview/empresa-pendencias?aba=lixo', /\/__preview\/empresa-contas\?aba=pagar#bloco-titulos$/, 'pagar'],
  ['/__preview/empresa-pendencias?aba=conferir&baixa=t-9', /\/__preview\/empresa-contas\?aba=conferir&baixa=t-9#bloco-titulos$/, 'conferir'],
];

test('deep link antigo (A pagar/A receber/Conferência/Pendências) redireciona para a sub-aba certa de Contas', async ({
  page,
}) => {
  await montarBloco2(page, []);
  for (const [origem, destino, aba] of DEEP_LINKS_DO_PREVIEW) {
    await page.goto(`${BASE}${origem}`);
    await expect(page, `deep link ${origem}`).toHaveURL(destino);
    // `/__preview/*` monta a casca sem sessão; `[data-pendencias]` é a âncora
    // "carregou" -- VISÍVEL em toda variante sem modal. Só a de `?baixa=` usa
    // `toBeAttached`: ali o diálogo cobre o fundo. A aba pelo `id`, não pelo
    // papel: com `?baixa=` o modal tira o fundo da árvore de acessibilidade.
    if (origem.includes('baixa=')) await expect(page.locator('[data-pendencias]')).toBeAttached();
    else await expect(page.locator('[data-pendencias]')).toBeVisible();
    await expect(page.locator(`#aba-${aba}`), `aba de ${origem}`).toHaveAttribute('aria-selected', 'true');
  }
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

  // Ancora positiva ANTES de qualquer asserção de contagem/valor. "Vendas"/
  // "Sem categoria" já aparecem sem precisar expandir nada: são as barras
  // "para onde vai a despesa" (`BarrasDeCategoria`, Fase B Task 5).
  await expect(page.getByText('Vendas')).toBeVisible();
  await expect(page.getByText('Sem categoria')).toBeVisible();

  // Fase B reformulou a DRE (Tasks 1-8): os três cartões `dre-total-*` e a
  // cascata (`dre-secao-cascata`/`dre-margem-liquida`) saíram na Task 8; os
  // MESMOS totais agora vêm dos quatro medidores (`MedidoresDaDre`) — 2ª
  // parte da prova da "tubulação" que este teste sempre quis fazer.
  await expect(page.getByTestId('dre-medidor-receita')).toHaveText('R$ 1.000,00');
  await expect(page.getByTestId('dre-medidor-despesas')).toHaveText('R$ 350,00');
  await expect(page.getByTestId('dre-medidor-resultado')).toHaveText('R$ 650,00');
  await expect(page.getByTestId('dre-medidor-margem')).toHaveText('65,0%'); // 650/1000

  // O Demonstrativo prova "sem misturar receita e despesa" por categoria:
  // expande as duas linhas-mãe e confere que "Vendas" tem receita (1.000)
  // E despesa (300) em linhas SEPARADAS, e que "Sem categoria" (t3, sem
  // `categoria_id`) nunca se soma à de Vendas.
  await page.getByRole('button', { name: 'Receita' }).click();
  await page.getByRole('button', { name: 'Despesas' }).click();

  const filhosReceita = page.getByTestId('dre-filho-receita');
  await expect(filhosReceita.filter({ hasText: 'Vendas' })).toContainText('R$ 1.000');

  const filhosDespesa = page.getByTestId('dre-filho-despesas');
  await expect(filhosDespesa.filter({ hasText: 'Vendas' })).toContainText('R$ 300');
  await expect(filhosDespesa.filter({ hasText: 'Sem categoria' })).toContainText('R$ 50');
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
  // erro, não ficou em branco/carregando. Fase B Task 8 trocou o `<p
  // role="alert">` da tabela por `EstadoErroDaDre` (`role="alert"` também,
  // texto próprio) — mesma disciplina, endereço novo.
  const alerta = page.getByRole('alert');
  await expect(alerta).toContainText(/não consegui carregar/i);

  // Os quatro medidores (`data-testid`) não devem existir no DOM: Task 8
  // troca a seção INTEIRA (medidores + série + anel + demonstrativo/matriz +
  // barras) por `EstadoErroDaDre` durante `isError` -- nenhuma delas monta.
  await expect(page.getByTestId('dre-medidor-receita')).toHaveCount(0);
  await expect(page.getByTestId('dre-medidor-despesas')).toHaveCount(0);
  await expect(page.getByTestId('dre-medidor-resultado')).toHaveCount(0);

  // E nada na tela mostra "R$" (nem "R$ 0,00" fabricado, nem qualquer outro
  // valor) — só a mensagem de erro.
  await expect(page.getByText(/R\$/)).toHaveCount(0);
});

// Painel (12.5 fluxo de caixa, Task 7 — virou o dashboard). QUATRO queries de
// `useTransacoes` na mesma rota `**/rest/v1/transacoes*`: o mês ativo (hero +
// mini-stats), a janela de 6 meses (RioFluxo + FitaCaixa), e as duas de
// pendentes (AgendaVencimentos). O mock abaixo filtra um dataset único como o
// Postgrest faria de verdade (por `tipo`/`efetivada`/`data` gte-lte) — mais
// robusto que ramificar por combinação exata de parâmetro, e alcança as
// QUATRO formas de chamada sem precisar prever cada uma.
// "Hoje" perto do FIM do mês ativo, de propósito: os títulos pendentes
// (datados de setembro, o mês seguinte) ficam FORA da janela de 6 meses
// (que termina em 31/08) e do próprio mês ativo -- exatamente como o mock
// original fazia. Sem isso, um pendente datado DENTRO de agosto entraria
// também na query do "mês ativo" (que não filtra `efetivada`) e inflaria o
// saldo/entradas/saídas do hero com valor ainda não efetivado.
const HOJE_DO_MOCK = new Date('2026-08-29T12:00:00');

const TRANSACOES_DO_PAINEL = [
  // Mês ativo (agosto/2026) — efetivadas, alimentam o hero e as mini-stats.
  { id: 'm1', tipo: 'entrada', efetivada: true, valor: 5000, descricao: 'Venda do mês', data: '2026-08-05', criado_em: '2026-08-05T09:00:00Z' },
  { id: 'm2', tipo: 'saida', efetivada: true, valor: 3000, descricao: 'Custo do mês', data: '2026-08-10', criado_em: '2026-08-10T14:00:00Z' },
  // Fora do mês ativo mas dentro da janela de 6 meses — só entra no rio/fita.
  { id: 'j1', tipo: 'entrada', efetivada: true, valor: 1000, descricao: 'Venda de abril', data: '2026-04-12', criado_em: '2026-04-12T10:00:00Z' },
  // Pendente ATRASADO, dentro da janela (julho) mas fora do mês ativo — some
  // do hero, mas aparece na fita com o selo "pendente".
  { id: 'ar1', tipo: 'entrada', efetivada: false, valor: 800, descricao: 'Cliente atrasado', data: '2026-07-20', criado_em: '2026-07-20T08:00:00Z' },
  // Pendentes (a pagar): um urgente (em 4d, âmbar) e um tranquilo (em 22d) —
  // datados de setembro, fora do mês ativo E da janela.
  { id: 'ap1', tipo: 'saida', efetivada: false, valor: 300, descricao: 'Aluguel', data: '2026-09-02', criado_em: '2026-08-01T08:00:00Z' },
  { id: 'ap2', tipo: 'saida', efetivada: false, valor: 120, descricao: 'Energia', data: '2026-09-20', criado_em: '2026-08-02T08:00:00Z' },
  // Pendente (a receber) urgente (em 3d).
  { id: 'ar2', tipo: 'entrada', efetivada: false, valor: 200, descricao: 'Cliente Y', data: '2026-09-01', criado_em: '2026-08-03T08:00:00Z' },
].map((t) => ({
  ...t,
  categoria_id: null,
  conta_id: 'c1',
  espaco_id: 'usuario-mock',
  setor_id: null,
  origem: 'manual',
  origem_metadata: null,
  boleto_url: null,
  criado_por: null,
  atualizado_em: '',
}));

/** A view `titulos_em_aberto` sobre o dataset: os pendentes, sem baixa (`saldo === valor`). */
function titulosDoPainel(itens: typeof TRANSACOES_DO_PAINEL) {
  return itens
    .filter((t) => !t.efetivada)
    .map((t) => ({ id: t.id, tipo: t.tipo as 'entrada' | 'saida', data: t.data, valor: t.valor, descricao: t.descricao }));
}

/** Filtra o dataset como o Postgrest filtraria de verdade — `tipo`, `efetivada`
 *  e `data` (`gte`/`lte`, podem repetir a mesma chave). */
async function mockarTransacoesDoPainel(page: import('playwright/test').Page, itens = TRANSACOES_DO_PAINEL) {
  //  T16 (0067): a Agenda e a projeção do Painel leem a view
  // `titulos_em_aberto`, não mais `transacoes?efetivada=eq.false`. Os
  // pendentes do MESMO dataset, sem baixa nenhuma (`saldo === valor`).
  await interceptarTitulosEmAberto(page, titulosDoPainel(itens));
  //  O fuso do calendario padrao do espaco (`calendarios_expediente.fuso`, a
  //  coluna que `hoje_no_espaco` le). Entrou com a revisao final do branch da
  //  fase Contas (I2): a agenda de vencimentos passou a classificar pelo HOJE
  //  DO ESPACO, como o bloco 1 e o extrato -- sem este mock a leitura falha e a
  //  agenda nao desenha linha nenhuma. `.maybeSingle()` pede OBJETO.
  await page.route('**/rest/v1/calendarios_expediente*', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ fuso: 'America/Sao_Paulo' }),
    }),
  );
  await page.route('**/rest/v1/transacoes*', async (route) => {
    const url = new URL(route.request().url());
    const tipo = url.searchParams.get('tipo');
    const efetivada = url.searchParams.get('efetivada');
    let filtrados = itens;
    if (tipo) filtrados = filtrados.filter((t) => `eq.${t.tipo}` === tipo);
    if (efetivada) filtrados = filtrados.filter((t) => `eq.${t.efetivada}` === efetivada);
    for (const d of url.searchParams.getAll('data')) {
      if (d.startsWith('gte.')) filtrados = filtrados.filter((t) => t.data >= d.slice(4));
      if (d.startsWith('lte.')) filtrados = filtrados.filter((t) => t.data <= d.slice(4));
    }
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(filtrados) });
  });
}

// Fase Hierarquia (Task 10, D2): o Painel some BLOCO A BLOCO atrás do vínculo
// de quem olha (`useMeuVinculo`) -- sem `espaco_membros`/`cargos`/`setores`
// mockados, as três consultas do hook ficam sem rota (o `beforeEach` do
// arquivo já bloqueia REST não mockado), o vínculo nunca resolve
// (fail-closed) e TODO bloco atrás de `ver_contas`/`ver_dre_analises`/
// `usar_consultor` some -- inclusive a agenda, o rio e a fita, que os testes
// abaixo dependem. `mockarVinculoDoDono` cobre `espaco_membros`/`cargos`; o
// dono vê tudo (`podeVerModulo` curto-circuita em `papel === 'dono'`), mas
// `setores` fica de fora dela (mesmo recorte de `montarBloco2`, acima) e
// precisa do próprio mock aqui.
async function mockarVinculoDoPainel(page: import('playwright/test').Page) {
  await mockarVinculoDoDono(page);
  await interceptarRest(page, 'setores', []);
}

/** `useInsightProativo` (card do Consultor) depende de mais 4 rotas — vazias
 *  aqui é o suficiente para resolver rápido e sem insight (o card cai no
 *  convite "Pergunte ao Consultor", que é o próprio caso testado abaixo). */
async function mockarDependenciasDoConsultor(page: import('playwright/test').Page) {
  for (const rota of ['orcamentos', 'categorias', 'metas', 'aportes']) {
    await page.route(`**/rest/v1/${rota}*`, (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
    );
  }
}

test('Painel: hero, agenda de vencimentos e consultor mostram os dados certos (12.5)', async ({ page }) => {
  await page.clock.setFixedTime(HOJE_DO_MOCK);
  await mockarVinculoDoPainel(page);
  await mockarTransacoesDoPainel(page);
  await mockarDependenciasDoConsultor(page);

  await page.goto(`${BASE}/__preview/empresa`);

  // Ancora positiva ANTES de qualquer asserção negativa: o saldo do mês
  // (5000 − 3000 = 2000) é o número mais importante da tela.
  // `/__preview/*` monta a casca sem sessão -- a Topbar (Tarefa 3) não monta
  // aí, e `PainelPage` não desenha mais o próprio <h1>. `[data-painel]`
  // (raiz da página) é a âncora "carregou" que sobra.
  await expect(page.locator('[data-painel]')).toBeVisible();
  // `data-testid` no hero -- "R$ 5.000,00"/"R$ 3.000,00" também aparecem na
  // fita de lançamentos (marquee duplicado) e na tabela `sr-only` do
  // `RioFluxo`, então um `getByText` solto seria ambíguo (mesma lição do
  // "Minor 4" da revisão de Task 17, DRE e afins).
  await expect(page.getByTestId('painel-saldo-mes')).toHaveText('R$ 2.000,00');
  await expect(page.getByTestId('painel-entradas-mes')).toHaveText('R$ 5.000,00');
  await expect(page.getByTestId('painel-saidas-mes')).toHaveText('R$ 3.000,00');

  // Agenda de vencimentos: cada título pendente é uma linha CLICÁVEL — um
  // `<Link>` de verdade (`role="link"`, com `href` real, o mesmo padrão que
  // `AtalhoAba` já usava no Painel antigo), não um `<div>` com `onClick`.
  const linhaUrgente = page.getByRole('link', { name: /Aluguel/ });
  await expect(linhaUrgente).toContainText('em 4d');
  await expect(linhaUrgente).toContainText('R$ 300,00');
  await expect(linhaUrgente).toHaveAttribute('href', '/empresa/contas?aba=pagar#bloco-titulos');

  const linhaTranquila = page.getByRole('link', { name: /Energia/ });
  await expect(linhaTranquila).toContainText('em 22d');

  // O achado central do Step 3: "venceu há Xd" para quem já passou do prazo
  // (dias negativos), não "em -40d".
  const linhaAtrasada = page.getByRole('link', { name: /Cliente atrasado/ });
  await expect(linhaAtrasada).toContainText('venceu há 40d');
  await expect(linhaAtrasada).not.toContainText('em -40d');

  // Título "a receber" leva para a sub-aba certa (`?aba=receber`), diferente
  // da de "a pagar" acima.
  const linhaReceber = page.getByRole('link', { name: /Cliente Y/ });
  await expect(linhaReceber).toHaveAttribute('href', '/empresa/contas?aba=receber#bloco-titulos');

  // Fita de caixa (fase FitaCaixa, 02/09): mostra o MÊS ATIVO, com a DATA do
  // lançamento ("05 AGO"), não mais a hora de registro. O pendente de julho
  // ("Cliente atrasado") saiu da fita junto com a janela de 6 meses — ele
  // continua na agenda acima; o selo "pendente" da fita é coberto por
  // `visual-empresa/fita-caixa.spec.ts`.
  const fita = page.locator('[aria-label="Últimos lançamentos"]');
  await expect(fita).toContainText('Venda do mês');
  await expect(fita).toContainText('05 AGO');
  await expect(fita).not.toContainText('Cliente atrasado');

  // Consultor: sem insight do dia (as 4 rotas de dependência vieram vazias),
  // o card convida a perguntar em vez de ficar quebrado/vazio. O 1º chip é
  // `<Link>` para `paths.empresaConsultor`; o 2º, desde a Fase C Task 5, leva
  // à leitura da Análises (`paths.empresaAnalises`), não mais "Ver conversa
  // completa"/`paths.empresaConsultor` -- este teste ficou órfão dessa
  // migração (commit 0c4b41d); conserta a asserção, não o comportamento.
  await expect(page.getByText('Pergunte ao Consultor')).toBeVisible();
  const chipAbrirConsultor = page.getByRole('link', { name: 'Abrir o Consultor' });
  await expect(chipAbrirConsultor).toBeVisible();
  await expect(chipAbrirConsultor).toHaveAttribute('href', '/empresa/consultor');
  await expect(page.getByRole('link', { name: 'Ver a leitura do mês' })).toHaveAttribute(
    'href',
    '/empresa/analises',
  );

  // Piso de 44px: toda linha da agenda + os 2 chips do Consultor. Mesmo
  // instrumento de `conferencia`/`hierarquia` (helpers/piso.ts): mede a
  // CAIXA renderizada, não a classe do JSX (`cn()` deste projeto não usa
  // tailwind-merge).
  const alvos = await medirAlvosTocaveis(page, '[data-painel]');
  const semCaixa = alvos.filter((a) => !a.temCaixa);
  expect(semCaixa.map((a) => `${a.tag} "${a.nome}"`), 'alvo no DOM sem caixa tocável').toEqual([]);
  expect(alvos.length).toBeGreaterThanOrEqual(6); // 4 linhas da agenda + 2 chips do Consultor
  for (const a of alvos) {
    expect(a.alturaTocavel, `"${a.nome}": altura`).toBeGreaterThanOrEqual(44);
  }
});

// Achado da revisão da Task 7: `janela` (a query de 6 meses) só era travada
// por `isError`, nunca por `isPending` — enquanto ela estava em voo,
// `RioFluxo` desenhava a grade (fallback `Math.max(1, ...)`, o MESMO
// fabricado que o teste de erro acima prova ser bug) e `FitaCaixa` mostrava
// "Nenhum lançamento recente." como se de fato não houvesse nada -- um vazio
// tão fabricado quanto um "R$ 0,00". Este teste segura a resposta da query
// da janela deliberadamente para provar que, ENQUANTO ela está pendente, o
// rio e a fita mostram "carregando", não dado zerado/vazio.
test('Painel: enquanto a janela de 6 meses carrega, rio e fita mostram carregando — não dado fabricado (12.5)', async ({
  page,
}) => {
  await page.clock.setFixedTime(HOJE_DO_MOCK);
  await mockarVinculoDoPainel(page);
  await mockarDependenciasDoConsultor(page);
  //  T16: a Agenda lê a view -- os pendentes do mesmo dataset, sem baixa.
  await interceptarTitulosEmAberto(page, titulosDoPainel(TRANSACOES_DO_PAINEL));

  let liberarJanela: () => void = () => {};
  const janelaLiberada = new Promise<void>((resolve) => {
    liberarJanela = resolve;
  });

  await page.route('**/rest/v1/transacoes*', async (route) => {
    const url = new URL(route.request().url());
    // A query da janela é a única com `data=gte.2026-03-01` (mês ativo − 5,
    // ver `PainelPage.tsx`) — as outras três (mês ativo, a pagar, a receber)
    // respondem na hora.
    const ehJanela = url.searchParams.getAll('data').includes('gte.2026-03-01');
    if (ehJanela) await janelaLiberada;

    const tipo = url.searchParams.get('tipo');
    const efetivada = url.searchParams.get('efetivada');
    let filtrados = TRANSACOES_DO_PAINEL;
    if (tipo) filtrados = filtrados.filter((t) => `eq.${t.tipo}` === tipo);
    if (efetivada) filtrados = filtrados.filter((t) => `eq.${t.efetivada}` === efetivada);
    for (const d of url.searchParams.getAll('data')) {
      if (d.startsWith('gte.')) filtrados = filtrados.filter((t) => t.data >= d.slice(4));
      if (d.startsWith('lte.')) filtrados = filtrados.filter((t) => t.data <= d.slice(4));
    }
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(filtrados) });
  });

  await page.goto(`${BASE}/__preview/empresa`);
  // `/__preview/*` monta a casca sem sessão -- a Topbar (Tarefa 3) não monta
  // aí, e `PainelPage` não desenha mais o próprio <h1>. `[data-painel]`
  // (raiz da página) é a âncora "carregou" que sobra.
  await expect(page.locator('[data-painel]')).toBeVisible();

  // O hero NÃO depende da janela (é `transacoesDoMes`, uma query própria) —
  // já resolvido enquanto a janela segue pendurada.
  await expect(page.getByTestId('painel-saldo-mes')).toHaveText('R$ 2.000,00');

  // O rio mostra "carregando" -- nem dado zerado. (A fita, desde a fase
  // FitaCaixa de 02/09, lê `transacoesDoMes` e não a janela: ela já está
  // resolvida aqui, junto com o hero.)
  await expect(page.getByText('Carregando o gráfico…')).toBeVisible();
  await expect(page.locator('[data-painel] svg[role="img"]')).toHaveCount(0);
  await expect(page.locator('[aria-label="Últimos lançamentos"]')).toContainText('Venda do mês');

  // Libera a resposta: o rio aparece com o dado real.
  liberarJanela();
  await expect(page.locator('[data-painel] svg[role="img"]')).toBeVisible();
});

// Mesma disciplina da DRE (achado da revisão da T5): cada bloco de dado é
// gateado na SUA PRÓPRIA query — nunca "R$ 0,00" fabricado enquanto o dado
// está em voo ou falhou. Aqui as três queries de transações (mesma rota) E as
// duas da view `titulos_em_aberto` (T16: a Agenda lê a view, um pedido por
// tipo) falham juntas, com 500 DE PROPÓSITO -- a agenda cai no aviso de erro,
// não em "Nenhum título".
test('Painel em erro de carga: hero e agenda não mostram dado fabricado (12.5)', async ({ page }) => {
  await page.clock.setFixedTime(HOJE_DO_MOCK);
  await mockarVinculoDoPainel(page);
  await page.route('**/rest/v1/transacoes*', async (route) => {
    await route.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"erro simulado no teste"}' });
  });
  await page.route('**/rest/v1/titulos_em_aberto*', async (route) => {
    await route.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"erro simulado no teste"}' });
  });
  await mockarDependenciasDoConsultor(page);

  await page.goto(`${BASE}/__preview/empresa`);

  // Ancora positiva ANTES de qualquer asserção negativa: a tela reagiu ao
  // erro (o aviso apareceu), não ficou em branco/carregando pra sempre.
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.getByText('Não consegui carregar os títulos agora.')).toBeVisible();

  // Nenhum valor em "R$" aparece — nem fabricado, nem qualquer outro.
  await expect(page.getByText(/R\$/)).toHaveCount(0);

  // E a agenda não mostra "Nenhum título em aberto" como se de fato não
  // houvesse pendência — isso seria um vazio FABRICADO, o mesmo defeito que
  // "R$ 0,00" seria para um valor.
  await expect(page.getByText('Nenhum título em aberto.')).toHaveCount(0);
});

// ── Painel, movimento reduzido: o marquee da fita e a correnteza do rio ────
// NUNCA aparecem sob `prefers-reduced-motion` -- viram vazio genuíno (fita:
// lista estática rolável, sem itens duplicados; rio: sem as partículas de
// `animateMotion`), não uma animação só pausada.
//
// `test.use({ reducedMotion: 'reduce' })` (o context option do Playwright)
// NÃO propaga para `window.matchMedia(...)` neste ambiente -- confirmado com
// uma reprodução mínima (uma página estática com `@keyframes` + `@media
// (prefers-reduced-motion: reduce)`, sem nenhum código deste projeto: o CSS
// não muda de estado e `matchMedia(...).matches` continua `false`). Como
// `FitaCaixa`/`RioFluxo`/o hero decidem via `window.matchMedia(...).matches`
// (o mesmo padrão que `RioFluxo` já usava desde a Task 6), a forma
// determinística de testar a lógica real é sobrescrever `matchMedia` com
// `addInitScript`, ANTES da página carregar -- não depender da emulação do
// browser, que está inoperante aqui.
test.describe('Painel, movimento reduzido', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      const original = window.matchMedia.bind(window);
      window.matchMedia = (query: string) => {
        if (query.includes('prefers-reduced-motion')) {
          return {
            matches: true,
            media: query,
            onchange: null,
            addListener: () => {},
            removeListener: () => {},
            addEventListener: () => {},
            removeEventListener: () => {},
            dispatchEvent: () => false,
          } as MediaQueryList;
        }
        return original(query);
      };
    });
  });

  test('a fita não duplica itens nem anima, e o rio não tem correnteza (12.5/13.1)', async ({ page }) => {
    await page.clock.setFixedTime(HOJE_DO_MOCK);
    await mockarVinculoDoPainel(page);
    await mockarTransacoesDoPainel(page);
    await mockarDependenciasDoConsultor(page);

    await page.goto(`${BASE}/__preview/empresa`);
    // `/__preview/*` monta a casca sem sessão -- a Topbar (Tarefa 3) não monta
    // aí, e `PainelPage` não desenha mais o próprio <h1>. `[data-painel]`
    // (raiz da página) é a âncora "carregou" que sobra.
    await expect(page.locator('[data-painel]')).toBeVisible();

    // Nenhum elemento do Painel usa `animation` sob movimento reduzido --
    // nem a fita (`.fita-marquee`), nem a correnteza do rio (ausente do DOM,
    // não só pausada -- `RioFluxo.tsx` já garante isso desde a Task 6).
    const animados = await page.evaluate(() => {
      const raiz = document.querySelector('[data-painel]');
      if (!raiz) return [];
      return Array.from(raiz.querySelectorAll('*'))
        .filter((el) => getComputedStyle(el).animationName !== 'none')
        .map((el) => el.tagName.toLowerCase());
    });
    expect(animados, 'o Painel não deve introduzir animação ambiente sob movimento reduzido').toEqual([]);

    // A fita vira lista estática rolável: cada descrição aparece só UMA vez
    // (o marquee normal duplica a lista para fechar o loop de
    // `translateX(-50%)` -- sem reduced motion não há por que duplicar).
    const fita = page.locator('[aria-label="Últimos lançamentos"]');
    await expect(fita.getByText('Venda do mês')).toHaveCount(1);

    // A correnteza do rio (partículas via `<animateMotion>`, SMIL -- não
    // pega no cheque de `animation-name` acima) também precisa estar
    // AUSENTE do DOM, não só parada.
    await expect(page.locator('[data-painel] animateMotion')).toHaveCount(0);
  });
});
