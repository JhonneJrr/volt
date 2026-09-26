/**
 * Task 11 — Paleta de comandos Ctrl+K: abre pelo botão da topbar e por
 * `Ctrl+K`, navega por teclado até uma ação de navegação, busca lançamentos
 * pelo nome, Esc fecha, e `?novo=1` (o contrato que "Novo lançamento" usa)
 * foca o primeiro campo da linha rápida em `LancamentosPage` — Task 2 tirou
 * o `AddGastoDialog` do caminho de criação (virou `LinhaRapidaLancamento`),
 * então o contrato de `?novo=1` mudou de "abrir diálogo" para "focar campo";
 * `PaletaComandos.tsx` continua só navegando, sem saber de nenhum dos dois.
 *
 * Rota REAL (não `__preview`), mesmo padrão de
 * `empresa-shell-item-ativo.spec.ts`: `TopbarEmpresa` (dona do botão
 * "Buscar ou comandar…") só monta no ramo "app funcionando" de
 * `AppShellEmpresa`, que exige sessão + `perfis` + um espaço de empresa de
 * verdade — as rotas `__preview/*` (sem sessão) ficam em `semSessao` e nunca
 * chegam lá.
 *
 * REGRA DURA DO PROJETO: sessão FALSA em `localStorage`, nenhuma rede real.
 */
import { expect, test } from 'playwright/test';
import { interceptarPerfilAcesso, interceptarRest } from '../visual/helpers/mock-rest';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';
import { VINCULO_QUE_VE_TUDO, itensParaNav } from '../../src/features/empresa/itensDeNavegacao';

// T23 (fase Contas, 16/09): a absorção de Pendências por Contas tirou um item
// do índice 2 da barra -- a lista caiu de 13/14 para 12/13 e TODO item depois
// de Lançamentos andou uma posição para cima. As contagens passam a derivar
// de `itensParaNav`; os índices contratados abaixo foram reescritos (um a
// menos cada), não relaxados. `VINCULO_QUE_VE_TUDO` casa com o `espaco_membros`
// de dono que `mockarSessaoDeEmpresa` mocka abaixo.
const SEM_HIERARQUIA = itensParaNav(false, VINCULO_QUE_VE_TUDO).length;
const COM_HIERARQUIA = itensParaNav(true, VINCULO_QUE_VE_TUDO).length;

const MOMENTO_DOS_MOCKS = new Date('2026-08-15T12:00:00');

const CATEGORIA = {
  id: 'cat-aluguel',
  nome: 'Aluguel',
  icone: 'house',
  cor: '#6d5efc',
  tipo: 'despesa',
  arquivada: false,
  espaco_id: 'empresa-paleta',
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
  espaco_id: 'empresa-paleta',
  criado_em: '',
  atualizado_em: '',
};

const LANCAMENTO = {
  id: 't1',
  tipo: 'saida',
  efetivada: true,
  valor: 90,
  descricao: 'Aluguel do escritório',
  data: '2026-08-10',
  categoria_id: CATEGORIA.id,
  conta_id: CONTA.id,
  espaco_id: 'empresa-paleta',
  setor_id: null,
  origem: 'manual',
  origem_metadata: null,
  boleto_url: null,
  criado_por: null,
  criado_em: '',
  atualizado_em: '',
};

async function mockarSessaoDeEmpresa(page: import('playwright/test').Page) {
  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [{ id: 'empresa-paleta', nome: 'Empresa Paleta', pessoal: false }]);
  // Fase Hierarquia (22/09): a barra passa a depender de `useMeuVinculo`. Este
  // arquivo prova a paleta (busca, teclado), não a permissão -- o vínculo de
  // dono mantém a barra completa nos dois cenários (com e sem Hierarquia).
  await interceptarRest(page, 'espaco_membros', [
    { usuario_id: 'usuario-teste', papel: 'dono', cargo_id: null, setor_id: null, ativo: true },
  ]);
  await injetarSessaoFake(page, 'usuario-teste');
  await page.clock.setFixedTime(MOMENTO_DOS_MOCKS);
  await interceptarRest(page, 'categorias', [CATEGORIA]);
  await interceptarRest(page, 'contas', [CONTA]);
  await interceptarRest(page, 'orcamentos', []);
  await interceptarRest(page, 'transacoes', [LANCAMENTO]);
}

test.beforeEach(async ({ page }) => {
  await mockarSessaoDeEmpresa(page);
  await page.setViewportSize({ width: 1280, height: 800 });
});

test('abre pelo botão da topbar, busca um lançamento pelo nome com valor assinado, navega por teclado e Enter chega na aba', async ({
  page,
}) => {
  await page.goto('/empresa/lancamentos');
  await expect(page.getByRole('heading', { name: 'Lançamentos' })).toBeVisible(); // âncora positiva

  await page.getByRole('button', { name: /Buscar ou comandar/ }).click();
  const paleta = page.getByRole('dialog', { name: 'Paleta de comandos' });
  await expect(paleta).toBeVisible();
  await expect(paleta.getByPlaceholder('Digite um comando ou busque um lançamento…')).toBeFocused();

  // Busca: filtra por descrição, valor assinado (saída = "−").
  await paleta.getByPlaceholder('Digite um comando ou busque um lançamento…').fill('Aluguel');
  await expect(paleta.getByRole('option', { name: /Aluguel do escritório/ })).toBeVisible();
  await expect(paleta.getByRole('option', { name: /Aluguel do escritório/ })).toContainText('− R$ 90,00');
  // As ações fixas continuam presentes quando o texto bate (nenhuma ação chamada "Aluguel", então some).
  await expect(paleta.getByRole('option', { name: 'Ir para DRE' })).toHaveCount(0);

  // Limpa a busca — volta a ver as ações fixas, na ordem do brief.
  await paleta.getByPlaceholder('Digite um comando ou busque um lançamento…').fill('');
  await expect(paleta.getByRole('option', { name: 'Ir para Painel' })).toBeVisible();
  await expect(paleta.getByRole('option', { name: 'Novo lançamento' })).toBeVisible();
  await expect(paleta.getByRole('option', { name: 'Alternar tema' })).toBeVisible();

  // Âncora, não contagem: cada fase nova (Comercial 03/09, Vendas 04/09,
  // Contratos 05/09...) insere um item no fim do grupo `operacao` e empurra
  // DRE uma posição -- um número fixo de `ArrowDown` já quebrou duas vezes
  // por isso (a última, Contratos). Em vez de recontar toda fase, desce até
  // a opção "Ir para DRE" ficar `aria-selected`, com um teto de segurança
  // (não um `while` sem fim) só para um teste de verdade quebrado falhar por
  // timeout em vez de travar a suíte.
  const alvoDRE = paleta.getByRole('option', { name: 'Ir para DRE' });
  const TETO_DE_SETAS = 20; // a lista real tem ~11-12 itens; a folga é só contra travar.
  for (let i = 0; i < TETO_DE_SETAS; i += 1) {
    if ((await alvoDRE.getAttribute('aria-selected')) === 'true') break;
    await page.keyboard.press('ArrowDown');
  }
  await expect(alvoDRE).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Enter');

  await expect(paleta).toHaveCount(0); // seleção fecha a paleta
  await expect(page).toHaveURL(/\/empresa\/dre$/);
});

test('Ctrl+K abre a paleta e Esc fecha, devolvendo o foco ao botão de busca', async ({ page }) => {
  await page.goto('/empresa/lancamentos');
  await expect(page.getByRole('heading', { name: 'Lançamentos' })).toBeVisible();

  const botaoBusca = page.getByRole('button', { name: /Buscar ou comandar/ });
  await botaoBusca.focus();
  await page.keyboard.press('Control+k');

  const paleta = page.getByRole('dialog', { name: 'Paleta de comandos' });
  await expect(paleta).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(paleta).toHaveCount(0);
  await expect(botaoBusca).toBeFocused();
});

test('clique no backdrop fecha a paleta', async ({ page }) => {
  await page.goto('/empresa/lancamentos');
  await expect(page.getByRole('heading', { name: 'Lançamentos' })).toBeVisible();

  await page.getByRole('button', { name: /Buscar ou comandar/ }).click();
  const paleta = page.getByRole('dialog', { name: 'Paleta de comandos' });
  await expect(paleta).toBeVisible();

  await page.getByRole('button', { name: 'Fechar paleta de comandos' }).click({ position: { x: 5, y: 5 } });
  await expect(paleta).toHaveCount(0);
});

test('?novo=1 foca o primeiro campo da linha rápida em Lançamentos e limpa o parâmetro da URL', async ({
  page,
}) => {
  await page.goto('/empresa/lancamentos?novo=1');
  await expect(page.getByRole('heading', { name: 'Lançamentos' })).toBeVisible();

  const linha = page.locator('[data-linha-rapida-lancamento]');
  await expect(linha.getByLabel('Descrição')).toBeFocused();
  await expect(page).not.toHaveURL(/novo=1/);
});

test('sem gerir_pessoas: a paleta lista todos os destinos da barra, na MESMA ordem do DOM real, e NÃO oferece Hierarquia', async ({
  page,
}) => {
  await page.goto('/empresa/lancamentos');
  await expect(page.getByRole('heading', { name: 'Lançamentos' })).toBeVisible();

  // A barra lateral é a referência — lida do DOM real, não escrita à mão:
  // Important 2 da revisão final. Um teste que comparasse a paleta contra uma
  // lista literal não travaria a invariante "barra e paleta na mesma ordem";
  // travaria só um valor congelado que pode divergir do real em silêncio se
  // alguém inserir um item no meio de um grupo.
  //
  // A âncora `toHaveCount` (auto-retentante) TEM que vir antes do
  // `allTextContents()` (que lê uma vez só): sem ela, sob RPC lenta, a leitura
  // pode acontecer antes dos 9 links existirem e devolver `[]` — corrida
  // medida na re-revisão do fix wave da revisão final (6/6 com RPC atrasada).
  const barraNaTela = page.locator('[data-nav-empresa] a');
  await expect(barraNaTela).toHaveCount(SEM_HIERARQUIA); // Hierarquia recolhida.
  const rotulosDaBarra = await barraNaTela.allTextContents();

  // A aba nova, pelo NOME e na posição contratada (fim do grupo `operacao`,
  // depois de Contas) — fase Comercial, 03/09. É aqui que "Comercial" ganha
  // prova em ROTA REAL: a rota de preview `/__preview/empresa-comercial` não
  // casa com `pathname.startsWith(item.para)` (`TopbarEmpresa.tsx:70-72`), então
  // o smoke da fase não consegue provar o título derivado da nav.
  // NÃO muda com a fase Contratos (05/09): Contratos entra DEPOIS de Vendas
  // (índice 6), não antes de Comercial — conferido item a item na spec da T10,
  // não presumido por simetria.
  expect(rotulosDaBarra[3]).toBe('Comercial');
  // Contratos, no índice contratado (fim do grupo `operacao`, depois de Vendas).
  expect(rotulosDaBarra[5]).toBe('Contratos');
  // Faturamento, no índice contratado (fim do grupo `operacao`, depois de
  // Contratos) -- fase Faturamento, 07/09. Prova de que nenhum item
  // existente mudou de posição: Comercial e Contratos continuam em [4]/[6]
  // (em [3]/[5] desde a T23, que tirou Pendências do índice 2).
  expect(rotulosDaBarra[6]).toBe('Faturamento');
  // T23: Contas subiu para o 3º lugar.
  expect(rotulosDaBarra[2]).toMatch(/^Contas/);

  await page.getByRole('button', { name: /Buscar ou comandar/ }).click();
  const paleta = page.getByRole('dialog', { name: 'Paleta de comandos' });
  await expect(paleta).toBeVisible();

  const destinos = paleta.getByRole('option', { name: /^Ir para / });
  await expect(destinos).toHaveCount(SEM_HIERARQUIA);
  const rotulosDaPaleta = (await destinos.allTextContents()).map((rotulo) => rotulo.replace(/^Ir para /, ''));
  expect(rotulosDaPaleta).toEqual(rotulosDaBarra);
  await expect(paleta.getByRole('option', { name: 'Ir para Hierarquia' })).toHaveCount(0);
});

test('com gerir_pessoas: a paleta ganha mais um destino, Hierarquia, no fim da lista, na MESMA ordem do DOM real', async ({
  page,
}) => {
  // Sobrescreve a RPC que o `beforeEach` deixou em `[]` — o veredito do BANCO
  // sobre "posso gerir pessoas aqui" (migration 0032), lido por
  // `useEspacosOndeGerencio`. Mesmo molde de `nav-por-permissao.spec.ts`.
  await page.route('**/rest/v1/rpc/espacos_onde_posso*', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(['empresa-paleta']) }),
  );

  await page.goto('/empresa/lancamentos');
  await expect(page.getByRole('heading', { name: 'Lançamentos' })).toBeVisible();

  // Âncora auto-retentante antes da leitura de um tiro só — mesma corrida do
  // teste acima, ver comentário lá.
  const barraNaTela = page.locator('[data-nav-empresa] a');
  await expect(barraNaTela).toHaveCount(COM_HIERARQUIA);
  const rotulosDaBarra = await barraNaTela.allTextContents();
  // Índice 13, não mais 12: a fase Suporte (14/09) inseriu um item ANTES de
  // Hierarquia (fim do grupo `operacao`, índice 8), empurrando-a mais uma
  // posição -- Comercial [4] e Contratos [6] NÃO andam. T23: Pendências saiu
  // do índice 2, e todos andaram uma casa para cima (Hierarquia [12]).
  expect(rotulosDaBarra[COM_HIERARQUIA - 1]).toBe('Hierarquia');
  expect(rotulosDaBarra[12]).toBe('Hierarquia');
  expect(rotulosDaBarra[5]).toBe('Contratos');
  expect(rotulosDaBarra[6]).toBe('Faturamento');

  await page.getByRole('button', { name: /Buscar ou comandar/ }).click();
  const paleta = page.getByRole('dialog', { name: 'Paleta de comandos' });
  const destinos = paleta.getByRole('option', { name: /^Ir para / });
  await expect(destinos).toHaveCount(COM_HIERARQUIA);
  const rotulosDaPaleta = (await destinos.allTextContents()).map((rotulo) => rotulo.replace(/^Ir para /, ''));
  expect(rotulosDaPaleta).toEqual(rotulosDaBarra);
  await expect(destinos.nth(12)).toHaveText('Ir para Hierarquia');
});

// ── Rodada 1 da T23: "Pendências" continua achável pela paleta ──────────────
//
// A absorção tirou "Pendências" da barra; quem digita a palavra antiga (ou
// "a pagar"/"a receber") acha os atalhos que levam ao bloco de títulos de
// Contas, na sub-aba certa, pelo MESMO destino dos deep links. Com a busca
// vazia eles NÃO aparecem: a lista vazia espelha a barra (teste acima).
test('T23: "pendências", "a pagar" e "a receber" levam ao bloco de títulos de Contas', async ({ page }) => {
  await page.goto('/empresa/lancamentos');
  await expect(page.getByRole('heading', { name: 'Lançamentos' })).toBeVisible();

  await page.getByRole('button', { name: /Buscar ou comandar/ }).click();
  const paleta = page.getByRole('dialog', { name: 'Paleta de comandos' });
  const campo = paleta.getByPlaceholder('Digite um comando ou busque um lançamento…');
  // Busca vazia: os atalhos não entram (âncora positiva: "Ir para Contas" está lá).
  await expect(paleta.getByRole('option', { name: /^Ir para Contas/ })).toBeVisible();
  await expect(paleta.getByRole('option', { name: /^Contas a (pagar|receber)$/ })).toHaveCount(0);

  // O sinônimo antigo acha os DOIS atalhos (sem acento também).
  for (const termo of ['pendências', 'Pendencias']) {
    await campo.fill(termo);
    await expect(paleta.getByRole('option', { name: 'Contas a pagar' })).toBeVisible();
    await expect(paleta.getByRole('option', { name: 'Contas a receber' })).toBeVisible();
  }
  // "a receber" acha só o de receber.
  await campo.fill('a receber');
  await expect(paleta.getByRole('option', { name: 'Contas a receber' })).toBeVisible();
  await expect(paleta.getByRole('option', { name: 'Contas a pagar' })).toHaveCount(0);

  // "a pagar" + Enter: vai para a lista de títulos, sub-aba Pagar, com âncora.
  await campo.fill('a pagar');
  await expect(paleta.getByRole('option', { name: 'Contas a pagar' })).toHaveAttribute('aria-selected', 'true');
  await campo.press('Enter');
  await expect(page).toHaveURL(/\/empresa\/contas\?aba=pagar#bloco-titulos$/);
  await expect(page.locator('#aba-pagar')).toHaveAttribute('aria-selected', 'true');
});

// ── Onda de conserto (24/09): os atalhos passam pelo portão do vínculo ──────
//
// 🔴 O DEFEITO ERA DE INTERFACE, COM A D1 VALENDO NO BANCO. `ATALHOS_DE_BUSCA`
// era montado sem olhar o vínculo, e os dois atalhos levam a `/empresa/contas`:
// quem não tem `ver_contas` digitava "pendências", via a opção, clicava e era
// jogado de volta ao Painel pela rota (`RotaPorModulo`) — oferecer o que vai ser
// recusado é a mesma mentira que a barra lateral já não conta.
test('Hierarquia: sem `ver_contas`, "pendências" NÃO oferece os dois atalhos de Contas', async ({
  page,
}) => {
  // O vínculo de um cargo sem `ver_contas` — e COM `ver_dre_analises`, para que
  // o cenário não fique vazio por outro motivo.
  await interceptarRest(page, 'setores', [{ id: 'setor-comercial', nome: 'Comercial' }]);
  await interceptarRest(page, 'cargos', [
    {
      id: 'cargo-analista',
      nome: 'Analista',
      escopo: 'tudo',
      permissoes: ['lancar', 'ver_dre_analises'],
    },
  ]);
  await interceptarRest(page, 'espaco_membros', [
    {
      usuario_id: 'usuario-teste',
      papel: 'membro',
      cargo_id: 'cargo-analista',
      setor_id: 'setor-comercial',
      ativo: true,
    },
  ]);

  await page.goto('/empresa/lancamentos');
  await expect(page.getByRole('heading', { name: 'Lançamentos' })).toBeVisible();

  await page.getByRole('button', { name: /Buscar ou comandar/ }).click();
  const paleta = page.getByRole('dialog', { name: 'Paleta de comandos' });
  const campo = paleta.getByPlaceholder('Digite um comando ou busque um lançamento…');

  // ÂNCORA POSITIVA DUPLA: a paleta abriu com conteúdo (o item que o verbo dele
  // permite está lá) e "Ir para Contas" NÃO está — o vínculo chegou de verdade.
  // Sem estas duas, o `toHaveCount(0)` abaixo ficaria verde numa paleta vazia.
  await expect(paleta.getByRole('option', { name: 'Ir para DRE' })).toBeVisible();
  await expect(paleta.getByRole('option', { name: /^Ir para Contas/ })).toHaveCount(0);

  // E o sinônimo antigo não traz nenhum dos dois atalhos.
  for (const termo of ['pendências', 'a pagar', 'a receber']) {
    await campo.fill(termo);
    await expect(paleta.getByRole('option', { name: 'Contas a pagar' })).toHaveCount(0);
    await expect(paleta.getByRole('option', { name: 'Contas a receber' })).toHaveCount(0);
  }
});

test('Hierarquia: COM `ver_contas`, "pendências" volta a oferecer os dois atalhos', async ({
  page,
}) => {
  //  O PAR DO CASO ACIMA, e não um duplicado do teste da T23: ali o ator é o
  // DONO (que passa por cima de tudo); aqui é um MEMBRO cujo cargo tem
  // `ver_contas` e nada mais. É este caso que prova que o filtro novo olha o
  // VERBO, e não o papel — um filtro escrito como `papel === 'dono'` deixaria o
  // caso negativo verde e este vermelho.
  await interceptarRest(page, 'setores', [{ id: 'setor-comercial', nome: 'Comercial' }]);
  await interceptarRest(page, 'cargos', [
    {
      id: 'cargo-financeiro',
      nome: 'Financeiro',
      escopo: 'tudo',
      permissoes: ['lancar', 'ver_contas'],
    },
  ]);
  await interceptarRest(page, 'espaco_membros', [
    {
      usuario_id: 'usuario-teste',
      papel: 'membro',
      cargo_id: 'cargo-financeiro',
      setor_id: 'setor-comercial',
      ativo: true,
    },
  ]);

  await page.goto('/empresa/lancamentos');
  await expect(page.getByRole('heading', { name: 'Lançamentos' })).toBeVisible();

  await page.getByRole('button', { name: /Buscar ou comandar/ }).click();
  const paleta = page.getByRole('dialog', { name: 'Paleta de comandos' });
  const campo = paleta.getByPlaceholder('Digite um comando ou busque um lançamento…');

  // ÂNCORA POSITIVA: com o verbo, a aba Contas está na lista vazia...
  await expect(paleta.getByRole('option', { name: /^Ir para Contas/ })).toBeVisible();
  // ...e os dois atalhos aparecem quando a palavra antiga é digitada.
  await campo.fill('pendências');
  await expect(paleta.getByRole('option', { name: 'Contas a pagar' })).toBeVisible();
  await expect(paleta.getByRole('option', { name: 'Contas a receber' })).toBeVisible();
});
