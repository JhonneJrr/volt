/**
 * Visão por setor e o vazio que explica o recorte (Onda B, Task 6,
 * microprocesso `1.2` — ver `docs/MAPA-DE-PROCESSOS.md`, achado A2).
 *
 * `GastoPorSetor` mora entre o Mini-DRE/Orçado compacto (Task 5) e a agenda
 * de vencimentos no `PainelPage` -- fica em `visual-empresa/` (porta 5184,
 * casca de empresa) pelo mesmo raciocínio de `painel-hub.spec.ts`, cujos
 * mocks de rede (`mockarTransacoes`/`mockarCategoriasESetores`) esta spec
 * reaproveita em espírito (mesmo formato de dataset, arquivo próprio para
 * não acoplar dois specs por import).
 *
 * A peça nova é `espaco_membros`: `useMeuVinculo` lê essa tabela direto
 * (`useVinculos`, já usado por `HierarquiaPage`) -- sem ela mockada, o
 * vínculo nunca resolve e o rodapé "você vê o setor X" nunca aparece.
 */
import { expect, test } from 'playwright/test';
import { bloquearRestNaoMockado, interceptarTitulosEmAberto } from '../visual/helpers/mock-rest';
import { paths } from '../../src/routes/paths';
import { mockarPainel } from '../helpers/mockPainel';
import { fluxoExemplo, totaisExemplo } from '../helpers/painelRespostas';
import { formatarCentavos } from '../../src/features/empresa/components/painel/formatacaoDoPainel';

/** `totais_do_painel` com o gasto por setor dado (reais -> centavos), e o saldo do mês. */
function totaisComSetores(linhas: { setorId: string | null; valor: number }[], saldoCent = 0) {
  const total = linhas.reduce((s, l) => s + Math.round(l.valor * 100), 0);
  return {
    ...totaisExemplo(),
    competencia: '2026-08-01',
    hoje: '2026-08-15',
    comparacao: null,
    mes: { receita_cent: 0, despesa_cent: total, saldo_cent: saldoCent, quantidade: linhas.length },
    por_setor: { total_cent: total, linhas: linhas.map((l) => ({ setor_id: l.setorId, total_cent: Math.round(l.valor * 100) })) },
  };
}

const MOMENTO_DO_MOCK = new Date('2026-08-15T12:00:00');
const USUARIO_MOCK = 'usuario-mock';

const SETOR_COMERCIAL = { id: 'setor-comercial', nome: 'Comercial' };
const SETOR_OPERACIONAL = { id: 'setor-operacional', nome: 'Operacional' };

function transacao(p: {
  id: string;
  tipo: 'entrada' | 'saida';
  valor: number;
  data: string;
  setorId?: string | null;
}) {
  return {
    id: p.id,
    tipo: p.tipo,
    efetivada: true,
    valor: p.valor,
    descricao: `Lançamento ${p.id}`,
    data: p.data,
    categoria_id: null,
    conta_id: 'c1',
    espaco_id: USUARIO_MOCK,
    setor_id: p.setorId ?? null,
    origem: 'manual',
    origem_metadata: null,
    boleto_url: null,
    criado_por: null,
    criado_em: '2026-08-01T08:00:00Z',
    atualizado_em: '',
  };
}

/** Filtra o dataset como o Postgrest filtraria de verdade -- mesmo instrumento de `painel-hub.spec.ts`. */
async function mockarTransacoes(page: import('playwright/test').Page, itens: ReturnType<typeof transacao>[]) {
  //  T16: o Painel lê a view `titulos_em_aberto` -- os pendentes do dataset, sem baixa.
  await interceptarTitulosEmAberto(
    page,
    itens.filter((t) => !t.efetivada).map((t) => ({
      id: t.id, tipo: t.tipo as 'entrada' | 'saida', data: t.data, valor: t.valor,
    })),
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

async function mockarCategoriasESetores(
  page: import('playwright/test').Page,
  setores: { id: string; nome: string }[] = [SETOR_COMERCIAL, SETOR_OPERACIONAL],
) {
  await page.route('**/rest/v1/categorias*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await page.route('**/rest/v1/setores*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(setores) }),
  );
}

async function mockarMetasEAportes(page: import('playwright/test').Page) {
  for (const rota of ['metas', 'aportes']) {
    await page.route(`**/rest/v1/${rota}*`, (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
    );
  }
}

async function mockarOrcamentosVazio(page: import('playwright/test').Page) {
  await page.route('**/rest/v1/orcamentos*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
}

/** Uma conta única — o mínimo que `useGastosData` (via `LancamentosPage`) exige pra resolver `loading`. */
async function mockarContas(page: import('playwright/test').Page) {
  await page.route('**/rest/v1/contas*', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        {
          id: 'c1',
          nome: 'Banco Empresa',
          tipo: 'banco',
          instituicao: null,
          cor: null,
          icone: null,
          saldo_inicial: 0,
          incluir_no_saldo_geral: true,
          arquivada: false,
          espaco_id: USUARIO_MOCK,
          criado_em: '',
          atualizado_em: '',
        },
      ]),
    }),
  );
}

/** Alias do mock filtro-aware acima -- reaproveitado pelo teste do chip de setor (Task 8), que também navega para Lançamentos. */
const mockarTransacoesLancamentos = mockarTransacoes;

/** O vínculo de QUEM OLHA -- `espaco_membros`, lido direto por `useVinculos`/`useMeuVinculo`. */
async function mockarMeuVinculo(
  page: import('playwright/test').Page,
  vinculo: { papel: 'dono' | 'lancador'; cargoId: string | null; setorId: string | null },
) {
  await page.route('**/rest/v1/espaco_membros*', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        {
          usuario_id: USUARIO_MOCK,
          papel: vinculo.papel,
          cargo_id: vinculo.cargoId,
          setor_id: vinculo.setorId,
          ativo: true,
        },
      ]),
    }),
  );
}

async function mockarCargos(
  page: import('playwright/test').Page,
  cargos: { id: string; nome: string; escopo: 'tudo' | 'setor' | 'proprios'; permissoes: string[] }[] = [],
) {
  await page.route('**/rest/v1/cargos*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(cargos) }),
  );
}

//  T16 rodada 1 (I-2): nenhum pedido deste arquivo vai à rede real. Registrado
// ANTES de toda rota dos testes: vira a de menor prioridade e aborta só o que
// ficou sem mock.
test.beforeEach(async ({ page }) => {
  await bloquearRestNaoMockado(page);
});

test('Gasto por setor: barras horizontais com % do total, balde "Sem setor" para o que não tem centro (1.2)', async ({
  page,
}) => {
  await page.clock.setFixedTime(MOMENTO_DO_MOCK);
  await mockarPainel(page, {
    respostas: {
      totais_do_painel: totaisComSetores([
        { setorId: SETOR_COMERCIAL.id, valor: 800 },
        { setorId: SETOR_OPERACIONAL.id, valor: 200 },
        { setorId: null, valor: 100 },
      ]),
    },
  });
  await mockarCategoriasESetores(page);
  await mockarMetasEAportes(page);
  await mockarOrcamentosVazio(page);
  await mockarMeuVinculo(page, { papel: 'dono', cargoId: null, setorId: null });
  await mockarCargos(page);

  await page.goto('/__preview/empresa');
  // `/__preview/*` monta a casca sem sessão -- a Topbar (Tarefa 3) não monta
  // aí, e `PainelPage` não desenha mais o próprio <h1>. `[data-painel]`
  // (raiz da página) é a âncora "carregou" que sobra.
  await expect(page.locator('[data-painel]')).toBeVisible();

  const bloco = page.getByTestId('gasto-por-setor');
  await expect(bloco).toBeVisible();

  await expect(bloco).toContainText('Comercial');
  await expect(bloco).toContainText('R$ 800,00');
  await expect(bloco).toContainText('Operacional');
  await expect(bloco).toContainText('R$ 200,00');
  await expect(bloco).toContainText('Sem setor');
  await expect(bloco).toContainText('R$ 100,00');

  // Comercial é 800 de 1100 (~72,7%) -- prova que o % é calculado, não fixo.
  await expect(bloco).toContainText('72,7%');

  // Achado A-3 (Fase C, Task 5): o destino do cartão passou de Lançamentos
  // para a DRE. O Painel novo (§5.3) tirou o link do cartão em si -- quem
  // leva à DRE é o TÍTULO do bloco Resultado, onde `BarrasPorSetor` mora.
  await expect(page.locator('#t-painel-resultado a')).toHaveAttribute('href', paths.empresaDre);

  // Dono enxerga a empresa inteira -- não deve aparecer o rodapé de recorte.
  await expect(page.getByTestId('gasto-por-setor-rodape')).toHaveCount(0);
});

test('Gasto por setor: cargo de escopo "setor" mostra "Você vê o setor X" -- honestidade do recorte (achado A2)', async ({
  page,
}) => {
  await page.clock.setFixedTime(MOMENTO_DO_MOCK);
  // RLS já recortou: só transações do setor Comercial chegam aqui.
  await mockarPainel(page, { respostas: { totais_do_painel: totaisComSetores([{ setorId: SETOR_COMERCIAL.id, valor: 500 }]) } });
  await mockarCategoriasESetores(page, [SETOR_COMERCIAL]);
  await mockarMetasEAportes(page);
  await mockarOrcamentosVazio(page);
  await mockarCargos(page, [
    //  Fase Hierarquia (Task 10, D2): `GastoPorSetor` inteiro agora mora atrás
    // de `ver_dre_analises` (o bloco não MONTA sem ele -- fail-closed). Este
    // teste prova a honestidade do RECORTE por setor, um eixo diferente do
    // verbo de módulo -- o cargo precisa dos DOIS para o cenário continuar de pé.
    { id: 'cargo-vendedor', nome: 'Vendedor', escopo: 'setor', permissoes: ['lancar', 'ver_dre_analises'] },
  ]);
  await mockarMeuVinculo(page, { papel: 'lancador', cargoId: 'cargo-vendedor', setorId: SETOR_COMERCIAL.id });

  await page.goto('/__preview/empresa');
  // `/__preview/*` monta a casca sem sessão -- a Topbar (Tarefa 3) não monta
  // aí, e `PainelPage` não desenha mais o próprio <h1>. `[data-painel]`
  // (raiz da página) é a âncora "carregou" que sobra.
  await expect(page.locator('[data-painel]')).toBeVisible();

  const bloco = page.getByTestId('gasto-por-setor');
  await expect(bloco).toBeVisible();
  await expect(page.getByTestId('gasto-por-setor-rodape')).toHaveText('Você vê o setor Comercial');
});

test('Gasto por setor: vazio explica o recorte -- "Você está vendo só o setor X" quando não há saída no mês (achado A2)', async ({
  page,
}) => {
  await page.clock.setFixedTime(MOMENTO_DO_MOCK);
  await mockarPainel(page, { respostas: { totais_do_painel: totaisComSetores([]) } });
  await mockarCategoriasESetores(page, [SETOR_COMERCIAL]);
  await mockarMetasEAportes(page);
  await mockarOrcamentosVazio(page);
  await mockarCargos(page, [
    //  Fase Hierarquia (Task 10, D2): mesma nota do teste acima -- o bloco
    // não monta sem `ver_dre_analises`.
    { id: 'cargo-vendedor', nome: 'Vendedor', escopo: 'setor', permissoes: ['lancar', 'ver_dre_analises'] },
  ]);
  await mockarMeuVinculo(page, { papel: 'lancador', cargoId: 'cargo-vendedor', setorId: SETOR_COMERCIAL.id });

  await page.goto('/__preview/empresa');
  // `/__preview/*` monta a casca sem sessão -- a Topbar (Tarefa 3) não monta
  // aí, e `PainelPage` não desenha mais o próprio <h1>. `[data-painel]`
  // (raiz da página) é a âncora "carregou" que sobra.
  await expect(page.locator('[data-painel]')).toBeVisible();

  const vazio = page.getByTestId('estado-vazio-recorte');
  await expect(vazio).toBeVisible();
  await expect(vazio).toContainText('Você está vendo só o setor Comercial');
  await expect(vazio).toContainText('Nenhuma saída lançada neste mês.');
});

// 🔴 Fase Hierarquia (Task 10, D2), achado #4 da revisão final REESCRITO: antes
// desta fase, `GastoPorSetor` sempre montava e só o RODAPÉ dependia do
// vínculo -- "cargos falhando" tirava só a honestidade do recorte, o bloco em
// si continuava. Com D2 o bloco inteiro mora atrás de `ver_dre_analises`
// (`veTendencia` em `PainelPage`), e `useMeuVinculo` é fail-closed em
// `isError` (`vinculo: null`, nunca um objeto pela metade) -- `cargos`
// falhando agora esconde o BLOCO INTEIRO, não só o rodapé. É o mesmo
// contrato, uma camada acima: nenhuma leitura fica de pé sobre um vínculo que
// não resolveu.
test('Gasto por setor: cargos falhando esconde o bloco inteiro (fail-closed, D2) -- nunca "Você vê o setor X" fabricado', async ({
  page,
}) => {
  await page.clock.setFixedTime(MOMENTO_DO_MOCK);
  await mockarPainel(page, {
    respostas: {
      totais_do_painel: totaisComSetores([{ setorId: SETOR_COMERCIAL.id, valor: 500 }], -50_000),
      // O hero (incondicional, D2) le o fluxo: o saldo negativo que a ancora do teste confere.
      fluxo_de_caixa_do_painel: {
        ...fluxoExemplo(), competencia: '2026-08-01', hoje: '2026-08-15', comparacao: null,
        mes: { entradas_cent: 0, saidas_cent: 50_000, saldo_cent: -50_000 },
      },
    },
  });
  await mockarCategoriasESetores(page, [SETOR_COMERCIAL]);
  await mockarMetasEAportes(page);
  await mockarOrcamentosVazio(page);
  await mockarMeuVinculo(page, { papel: 'lancador', cargoId: 'cargo-vendedor', setorId: SETOR_COMERCIAL.id });
  // `cargos` falha -- sem ele, `useMeuVinculo` não consegue resolver
  // `escopo`, então `vinculo` precisa virar `null` (nunca um objeto pela
  // metade com `escopo: null` lido como "não é recorte de setor").
  await page.route('**/rest/v1/cargos*', (route) =>
    route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: 'erro' }) }),
  );

  await page.goto('/__preview/empresa');
  // `/__preview/*` monta a casca sem sessão -- a Topbar (Tarefa 3) não monta
  // aí, e `PainelPage` não desenha mais o próprio <h1>. `[data-painel]`
  // (raiz da página) é a âncora "carregou" que sobra.
  await expect(page.locator('[data-painel]')).toBeVisible();
  // ANCORA POSITIVA: o hero (incondicional, D2) continua de pé -- a página não
  // quebrou. Menos tipográfico (Review Focus 3), não hífen.
  await expect(page.getByTestId('painel-saldo-mes')).toHaveText(formatarCentavos(-50_000));

  // Sem vínculo resolvido, `veTendencia` é `false`: `GastoPorSetor` NÃO MONTA
  // -- nem o bloco, nem o rodapé de honestidade do recorte.
  await expect(page.getByTestId('gasto-por-setor')).toHaveCount(0);
  await expect(page.getByTestId('gasto-por-setor-rodape')).toHaveCount(0);
});

/**
 * Task 8 (Onda C, spec §6, dor 4 do dono: "criei um setor e ele não aparece em
 * lugar nenhum") — `ListaDeLancamentos` ganha a prop opt-in `setores`. Mesma
 * família de `itensPreCarregados`/`edicaoInline`/`anexos` (Tasks 2/3/4):
 * ausente => render idêntico a hoje; presente => cada linha com `setor_id`
 * não-nulo ganha um chip com o NOME do setor (nunca o uuid cru).
 *
 * `LancamentosPage` é o consumidor escolhido para provar o caminho novo (usa
 * `useSetores(espacoId)`, o MESMO hook que `GastoPorSetor` já usa acima nesta
 * suíte — não um `listarSetores` novo). `PendenciasPage` está coberta por
 * teste próprio dela (ver `tests/visual-empresa/pendencias.spec.ts`), já que
 * ambas páginas passam pelo MESMO componente `ListaDeLancamentos` -- provar o
 * chip numa só evita duplicar a mesma asserção de render duas vezes.
 */
test('Chip de setor: linha com setor_id mostra o NOME do setor (não o uuid); linha sem setor não mostra chip (Task 8)', async ({
  page,
}) => {
  await page.clock.setFixedTime(MOMENTO_DO_MOCK);
  await mockarTransacoesLancamentos(page, [
    transacao({ id: 't-com-setor', tipo: 'saida', valor: 90, data: '2026-08-10', setorId: SETOR_COMERCIAL.id }),
    transacao({ id: 't-sem-setor', tipo: 'saida', valor: 40, data: '2026-08-11', setorId: null }),
  ]);
  await mockarCategoriasESetores(page);
  await mockarContas(page);
  await mockarOrcamentosVazio(page);

  await page.goto('/__preview/empresa-lancamentos');
  // Mesmo raciocínio: sem Topbar no preview, `[data-lancamentos]` é a âncora.
  await expect(page.locator('[data-lancamentos]')).toBeVisible();

  const linhaComSetor = page.getByRole('listitem').filter({ hasText: `Lançamento t-com-setor` });
  const linhaSemSetor = page.getByRole('listitem').filter({ hasText: `Lançamento t-sem-setor` });

  // Mostra o NOME do setor — nunca o uuid `setor-comercial` cru na tela.
  await expect(linhaComSetor).toContainText(SETOR_COMERCIAL.nome);
  await expect(linhaComSetor).not.toContainText(SETOR_COMERCIAL.id);

  // Linha sem setor não desenha chip nenhum (nem vazio, nem quebrado).
  await expect(linhaSemSetor).not.toContainText(SETOR_COMERCIAL.nome);
  await expect(linhaSemSetor).not.toContainText(SETOR_OPERACIONAL.nome);
});

test('Gasto por setor: vazio sem escopo de setor mostra só a mensagem, sem inventar recorte', async ({ page }) => {
  await page.clock.setFixedTime(MOMENTO_DO_MOCK);
  await mockarPainel(page, { respostas: { totais_do_painel: totaisComSetores([]) } });
  await mockarCategoriasESetores(page);
  await mockarMetasEAportes(page);
  await mockarOrcamentosVazio(page);
  await mockarCargos(page);
  // Dono: escopo é sempre 'tudo', nunca recortado por setor.
  await mockarMeuVinculo(page, { papel: 'dono', cargoId: null, setorId: null });

  await page.goto('/__preview/empresa');
  // `/__preview/*` monta a casca sem sessão -- a Topbar (Tarefa 3) não monta
  // aí, e `PainelPage` não desenha mais o próprio <h1>. `[data-painel]`
  // (raiz da página) é a âncora "carregou" que sobra.
  await expect(page.locator('[data-painel]')).toBeVisible();

  const vazio = page.getByTestId('estado-vazio-recorte');
  await expect(vazio).toBeVisible();
  await expect(vazio).toHaveText('Nenhuma saída lançada neste mês.');
  await expect(vazio).not.toContainText('Você está vendo só');
});
