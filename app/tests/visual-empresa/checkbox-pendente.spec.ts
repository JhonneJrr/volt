/**
 * Dívida 19 (Task 15, decisão do dono em 23/08) — o eixo pendente × liquidado
 * não tinha produtor: nenhum caminho de UI gravava `efetivada: false`, então
 * "A pagar", "A receber" e "Conferência" ficavam vazias para sempre, mesmo
 * com a empresa cheia de lançamentos (ver `docs/ROADMAP-EMPRESA.md`, item 19).
 *
 * Esta suíte prova as DUAS pernas que a dívida exigia, não só uma:
 * (1) o gatilho "Pendente" (Task 2: `LinhaRapidaLancamento.tsx`, um
 *     `role="switch"` — ANTES era o checkbox "Ainda não foi pago" de
 *     `AddGastoDialog.tsx`, mas a Task 2 tirou o modo CRIAÇÃO daquele
 *     diálogo) grava `efetivada: false` no CORPO do POST — prova por
 *     mutação, não só "a linha limpou"; e
 * (2) a CONSEQUÊNCIA: o lançamento criado pendente aparece de verdade em
 *     "A pagar" e em "Conferência" — não só que o POST está certo. Fica em
 *     `visual-empresa/` (não em `visual/`): roda contra a porta com
 *     `VITE_MODO=empresa` (mesmo raciocínio do docblock de
 *     `orcamento-centro.spec.ts`).
 *
 * O que NÃO é desta suíte: a prova de que o campo continua AUSENTE (não
 * desabilitado) na `GastosPage`/`CompartilharPage` do app pessoal — essas
 * telas vivem em `tests/visual/` (porta pessoal) e a rede de regressão delas
 * (`leque-toque.spec.ts`, `nota-fiscal.spec.ts`) já captura o corpo do POST
 * de `adicionarGasto`; rodar essa rede isolada é o portão desta task.
 */
import { expect, test } from 'playwright/test';
import { mockarVinculoDoDono } from '../helpers/vinculoDoDono';
import {
  bloquearRestNaoMockado,
  interceptarTitulosEmAberto,
  interceptarTitulosPorFaixa,
} from '../visual/helpers/mock-rest';

// Congela o relógio no mês dos mocks: `LancamentosPage` recorta pelo MÊS
// CORRENTE (`periodoDoMesCorrente`) — sem isto o teste apodrece sozinho
// quando a data real sair de agosto/2026.
const MOMENTO_DOS_MOCKS = new Date('2026-08-15T12:00:00');

const CATEGORIA = {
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

/** Uma transação liquidada, já existente — âncora positiva em Lançamentos. */
const LANCAMENTO_LIQUIDADO_EXISTENTE = {
  id: 'seed-1',
  tipo: 'saida',
  efetivada: true,
  valor: 90,
  descricao: 'Material de escritório',
  data: '2026-08-05',
  categoria_id: CATEGORIA.id,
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
 * prova de que CADA tela pede o filtro certo (lição já registrada em
 * `tests/visual/empresa-vistas.spec.ts`).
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
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([CATEGORIA]) }),
  );
  await page.route('**/rest/v1/contas*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([CONTA]) }),
  );
  // useGastosData chama useOrcamentos() mesmo aqui (achado da revisão da
  // Task 7 sobre `erro` bundlar as 4 consultas) — mock aditivo, senão a rota
  // real cai fora do sandbox e `erro` vira `true` por um motivo que esta
  // tela não desenha.
  await page.route('**/rest/v1/orcamentos*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  // Task 8: `LancamentosPage` e o bloco 2 de Contas chamam
  // `useSetores(espacoId)` — vazio aqui é aditivo, mesmo raciocínio do mock
  // de `orcamentos` acima.
  await page.route('**/rest/v1/setores*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  // Ajustes pós-teste (02/09): os controles inline (switch de pendência,
  // "Conferir") só são OFERECIDOS a quem pode alterar a linha -- o preview
  // olha como dono.
  await mockarVinculoDoDono(page);
}

test('o checkbox "Ainda não foi pago" grava efetivada:false, e o lançamento aparece em A pagar e em Conferência (dívida 19)', async ({
  page,
}) => {
  const itens: Transacao[] = [LANCAMENTO_LIQUIDADO_EXISTENTE as unknown as Transacao];
  let corpoEnviado: unknown = null;

  await page.clock.setFixedTime(MOMENTO_DOS_MOCKS);
  //  T23: as consequências aterrissam na tela ÚNICA de Contas (seis blocos).
  //  Rede de contenção PRIMEIRO: o que ficar sem mock é abortado, nunca vai
  //  à produção.
  await bloquearRestNaoMockado(page);
  await mockarDependenciasDeLancamentos(page);
  await page.route('**/rest/v1/transacoes*', async (route) => {
    if (route.request().method() === 'POST') {
      const corpo = route.request().postDataJSON() as Record<string, unknown>;
      corpoEnviado = corpo;
      const criado = { id: 'novo-pendente', ...corpo } as Transacao;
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

  //  T23: o bloco 2 de Contas lê a VIEW `titulos_em_aberto` (projeção da MESMA
  //  tabela, lida a cada pedido, então o lançamento criado abaixo aparece sem
  //  baixa nenhuma) e os TOTAIS da RPC `titulos_por_faixa`, apurados dos
  //  mesmos títulos — não mais `transacoes?efetivada=eq.false`.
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
  await interceptarTitulosPorFaixa(page, titulosDaView, '2026-08-15');

  // --- 1) Cria o lançamento marcado como pendente, na linha rápida ---
  await page.goto('/__preview/empresa-lancamentos');
  // `/__preview/*` monta a casca sem sessão -- a Topbar (Tarefa 3) não monta
  // aí, e `LancamentosPage` não desenha mais o próprio <h1>. `[data-lancamentos]`
  // (raiz da página) é a âncora "carregou" que sobra.
  await expect(page.locator('[data-lancamentos]')).toBeVisible();
  await expect(page.getByText('Material de escritório')).toBeVisible(); // âncora positiva

  const linha = page.locator('[data-linha-rapida-lancamento]');
  await linha.getByLabel('Valor').fill('30000'); // máscara de centavos: 30000 → R$ 300,00
  await linha.getByLabel('Descrição').fill('Aluguel de setembro');
  await linha.getByLabel('Categoria').selectOption(CATEGORIA.id);

  const gatilhoPendente = linha.getByRole('switch', { name: 'Ainda não foi pago' });
  await expect(gatilhoPendente).toHaveAttribute('aria-checked', 'false'); // default é liquidado
  await gatilhoPendente.click();
  await expect(gatilhoPendente).toHaveAttribute('aria-checked', 'true');

  await linha.getByLabel('Valor').press('Enter');

  // Prova por MUTAÇÃO: o corpo do POST, não só "a linha limpou".
  await expect.poll(() => corpoEnviado).not.toBeNull();
  expect(corpoEnviado).toMatchObject({
    tipo: 'saida',
    descricao: 'Aluguel de setembro',
    valor: 300,
    categoria_id: CATEGORIA.id,
    conta_id: CONTA.id,
    efetivada: false,
  });
  // `pendente` é campo de FORMULÁRIO, não coluna — nunca deve chegar ao wire
  // (o wrapper `useGastosData.adicionarGasto` monta o objeto campo a campo,
  // sem spread de `input`).
  expect('pendente' in (corpoEnviado as Record<string, unknown>)).toBe(false);

  // --- 2) A CONSEQUÊNCIA: aparece em "A pagar" (bloco 2 de Contas) ---
  // `/__preview/empresa-pagar` (deep link ANTIGO) é um redirect (Task 4) que,
  // desde a T23, leva à tela única de Contas na sub-aba certa — "A pagar"
  // deixou de ser uma tela própria, virou `?aba=pagar`.
  await page.goto('/__preview/empresa-pagar');
  await expect(page).toHaveURL(/\?aba=pagar#bloco-titulos$/);
  await expect(page.locator('[data-pendencias]')).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Pagar' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText('Aluguel de setembro')).toBeVisible(); // não fica "Nenhuma conta em aberto"
  await expect(page.getByTestId('total-a-pagar')).toHaveText('R$ 300,00');

  // --- 3) A CONSEQUÊNCIA: aparece em "Conferir" (bloco 2 de Contas) ---
  await page.goto('/__preview/empresa-conferencia');
  await expect(page).toHaveURL(/\?aba=conferir#bloco-titulos$/);
  await expect(page.locator('[data-pendencias]')).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Conferir' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText('Aluguel de setembro')).toBeVisible(); // não fica "Nada pendente de conferência"
  // Escopado ao painel da sub-aba (T23): a tela única tem outros blocos.
  await expect(page.locator('#painel-conferir').getByRole('button', { name: 'Conferir' })).toBeVisible();
});

test('sem marcar o checkbox, o lançamento continua liquidado — comportamento de sempre', async ({ page }) => {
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
        body: JSON.stringify({ id: 'novo-liquidado', ...corpo }),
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
  await linha.getByLabel('Categoria').selectOption(CATEGORIA.id);
  // O gatilho "Pendente" fica DESLIGADO — não tocamos nele: é o caminho de sempre.
  await linha.getByLabel('Valor').press('Enter');

  await expect.poll(() => corpoEnviado).not.toBeNull();
  expect(corpoEnviado).toMatchObject({ descricao: 'Papelaria', efetivada: true });
  expect('pendente' in (corpoEnviado as Record<string, unknown>)).toBe(false);
});
