/**
 * A grade (matriz setor × grau) ao lado das abas -- Tarefa 6 do plano
 * "Hierarquia A1: a fundação e a grade". Ela é uma VISÃO ALTERNATIVA: as
 * abas continuam sendo o padrão (primeiro teste), e a grade só aparece
 * depois de clicar em "Grade". Nenhum teste aqui deve precisar mexer em
 * `hierarquia.spec.ts`/`hierarquia-autoridade.spec.ts` -- se precisasse, a
 * grade teria vazado para a tela velha.
 *
 * Dados: 2 setores (Comercial, Operações), 3 cargos (Gerente grau 3,
 * Gerente de Ops grau 3 -- mesmo grau, setores diferentes --, Analista grau
 * 7) e 4 pessoas -- Bruno (Comercial/Gerente), Diego e Marcos
 * (Comercial/Analista, para provar o empilhamento na mesma célula) e Tiago
 * (sem setor, sem cargo, para provar que ausência não é sumiço).
 */
import { expect, test } from 'playwright/test';
import { corDeFundoDe, corDoTextoPintadoDe, razaoDeContraste } from '../visual/helpers/contraste';
import { interceptarPerfilAcesso, interceptarRest } from '../visual/helpers/mock-rest';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';

const EMPRESA_ID = 'empresa-grade-hierarquia';
const DONO_ID = 'dono-grade-hierarquia';

const SETOR_COMERCIAL = { id: 'setor-comercial-gh', nome: 'Comercial', cor: null, icone: null };
const SETOR_OPERACOES = { id: 'setor-operacoes-gh', nome: 'Operações', cor: null, icone: null };

const CARGO_GERENTE = {
  id: 'cargo-gerente-gh',
  nome: 'Gerente',
  escopo: 'setor',
  permissoes: ['lancar', 'gerir_pessoas'],
  nivel: 3,
};
const CARGO_GERENTE_OPS = {
  id: 'cargo-gerente-ops-gh',
  nome: 'Gerente de Ops',
  escopo: 'setor',
  permissoes: ['lancar'],
  nivel: 3,
};
const CARGO_ANALISTA = {
  id: 'cargo-analista-gh',
  nome: 'Analista',
  escopo: 'proprios',
  permissoes: ['lancar'],
  nivel: 7,
};

const CARGO_DIRETORA = {
  id: 'cargo-diretora-gh',
  nome: 'Diretora',
  escopo: 'tudo',
  permissoes: ['lancar', 'gerir_pessoas', 'apagar_lancamento'],
  nivel: 1,
};

const BRUNO_ID = 'bruno-gh';
const DIEGO_ID = 'diego-gh';
const MARCOS_ID = 'marcos-gh';
const TIAGO_ID = 'tiago-gh';

test.beforeEach(async ({ page }) => {
  // Rede de contenção primeiro (LIFO: rota específica registrada depois vence)
  // -- mesmo padrão de `hierarquia-autoridade.spec.ts`.
  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await injetarSessaoFake(page, DONO_ID);
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [{ id: EMPRESA_ID, nome: 'Empresa Grade Hierarquia', pessoal: false }]);
  // Deixa a guarda de rota (`RotaHierarquia`) passar: dono OU `gerir_pessoas`.
  await page.route('**/rest/v1/rpc/espacos_onde_posso*', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([EMPRESA_ID]) }),
  );
  await interceptarRest(page, 'setores', [SETOR_COMERCIAL, SETOR_OPERACOES]);
  await interceptarRest(page, 'cargos', [CARGO_GERENTE, CARGO_GERENTE_OPS, CARGO_ANALISTA]);
  await interceptarRest(page, 'espaco_membros', [
    { usuario_id: DONO_ID, papel: 'dono', cargo_id: null, setor_id: null, ativo: true },
    { usuario_id: BRUNO_ID, papel: 'membro', cargo_id: CARGO_GERENTE.id, setor_id: SETOR_COMERCIAL.id, ativo: true },
    { usuario_id: DIEGO_ID, papel: 'membro', cargo_id: CARGO_ANALISTA.id, setor_id: SETOR_COMERCIAL.id, ativo: true },
    { usuario_id: MARCOS_ID, papel: 'membro', cargo_id: CARGO_ANALISTA.id, setor_id: SETOR_COMERCIAL.id, ativo: true },
    { usuario_id: TIAGO_ID, papel: 'membro', cargo_id: null, setor_id: null, ativo: true },
  ]);
  await interceptarRest(page, 'rpc/membros_do_espaco', [
    { usuario_id: DONO_ID, nome: 'Dono Teste', avatar_url: null, papel: 'dono' },
    { usuario_id: BRUNO_ID, nome: 'Bruno', avatar_url: null, papel: 'membro' },
    { usuario_id: DIEGO_ID, nome: 'Diego', avatar_url: null, papel: 'membro' },
    { usuario_id: MARCOS_ID, nome: 'Marcos', avatar_url: null, papel: 'membro' },
    { usuario_id: TIAGO_ID, nome: 'Tiago', avatar_url: null, papel: 'membro' },
  ]);
});

async function abrirGrade(page: import('playwright/test').Page) {
  await page.goto('/empresa/pessoas');
  await page.getByRole('button', { name: 'Grade' }).click();
}

/**
 * ── O PADRÃO VIROU A GRADE (redesign de 29/08) ─────────────────────────────
 * Este teste dizia o contrário ("as abas continuam sendo o padrão"), e essa
 * era a verdade enquanto o alternador tinha três opções. O canvas aprovado
 * desenha DUAS (Grade e Lista) e abre na Grade -- o dono aposentou as abas
 * antigas. O código delas não foi apagado: `BarraDeAbas`/`AbaCargos`/
 * `AbaSetores` continuam em `HierarquiaPage`, alcançáveis só por uma escolha
 * `'abas'` já gravada em `localStorage` (é assim que `tests/visual/
 * hierarquia.spec.ts` continua exercitando aquele código).
 *
 * O que a asserção guarda agora é a decisão que o desenho tomou: quem abre a
 * Hierarquia pela primeira vez cai na Grade, e o alternador não oferece uma
 * terceira porta.
 */
test('a grade e o padrao, e o alternador oferece so Grade e Lista', async ({ page }) => {
  await page.goto('/empresa/pessoas');
  await expect(page.getByRole('table', { name: /por setor e por grau/i })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Grade', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: 'Abas', exact: true })).toHaveCount(0);
  await expect(page.getByRole('tab', { name: 'Pessoas' })).toHaveCount(0);
});

test('a grade tem uma coluna por setor mais "Sem setor"', async ({ page }) => {
  await abrirGrade(page);
  await expect(page.getByRole('button', { name: /Setor Comercial/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Setor Operações/ })).toBeVisible();
  await expect(page.getByText('Sem setor')).toBeVisible();
});

test('uma faixa por grau, com os cargos daquele grau', async ({ page }) => {
  await abrirGrade(page);
  // O regex vai até o segmento do GRAU (achado da revisão: `/Cargo Gerente,/`
  // sozinho para antes disso e não checa o agrupamento que o nome do teste
  // promete -- passaria igual se Gerente e Analista caíssem na mesma faixa).
  await expect(page.getByRole('button', { name: /Cargo Gerente, Grau 3,/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Cargo Gerente de Ops, Grau 3,/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Cargo Analista, Grau 7,/ })).toBeVisible();
});

test('duas pessoas do mesmo setor e grau empilham', async ({ page }) => {
  await abrirGrade(page);
  // Escopado à MESMA célula (achado da revisão): checar só "os dois cartões
  // existem em algum lugar" passaria igual se `pessoasEm` os pusesse em
  // células diferentes -- os dois continuariam visíveis na página.
  // `— ` (o separador do nome acessível do CARTÃO, `CartaoDePessoa.tsx`)
  // desambigua do `role="button"` da ALÇA ("Mover Diego") que a Tarefa 2 do
  // plano A3b acrescentou -- os dois casam por `/Diego/` sozinho.
  const celulaDeDiego = page.locator('td').filter({ has: page.getByRole('button', { name: /Diego —/ }) });
  await expect(celulaDeDiego.getByRole('button', { name: /Marcos —/ })).toBeVisible();
});

test('quem nao tem cargo aparece, nao some', async ({ page }) => {
  await abrirGrade(page);
  // `— ` desambigua da alça ("Mover Tiago") -- ver o comentário acima.
  await expect(page.getByRole('button', { name: /Tiago —/ })).toBeVisible();
  await expect(page.getByText('Sem cargo definido')).toBeVisible();
});

test('o cartao de pessoa leva setor e cargo no nome acessivel, nao so na cor', async ({ page }) => {
  await abrirGrade(page);
  // `— ` desambigua da alça ("Mover Bruno") -- ver o comentário acima.
  const rotulo = await page.getByRole('button', { name: /Bruno —/ }).getAttribute('aria-label');
  expect(rotulo).toMatch(/Gerente/);
  expect(rotulo).toMatch(/Comercial/);
});

test('todo alvo focavel da grade respeita o piso de 44px', async ({ page }) => {
  await abrirGrade(page);
  // Escopado à TABELA (achado Minor 4 da revisão final): `[data-hierarquia]
  // button` pegava também os botões "Abas"/"Grade" do alternador, que vivem
  // FORA do branch da grade -- com a grade renderizando nada, `total` seria 2
  // e a sentinela `> 0` passaria verde num teste que promete a grade.
  //
  // ⚠️ Correção da rodada 1 de revisão da Tarefa 2 (plano A3b): a ALÇA de
  // arrastar (`CartaoDePessoa.tsx`) é `<span role="button" tabindex="0">`, não
  // `<button>` nem `<a>` -- sem `[role="button"]` neste locator, os cinco
  // alvos alcançáveis por teclado que ela acrescentou eram INVISÍVEIS para
  // esta guarda, e a contagem exata (20) continuava batendo por estar 5
  // curta, não por estar certa. Isso incluiria uma alça abaixo de 44px sem
  // vermelho nenhum -- a mesma classe de furo que a contagem exata existe
  // para fechar.
  const focaveis = page.locator(
    '[data-hierarquia] table button, [data-hierarquia] table a, [data-hierarquia] table [role="button"]',
  );
  const total = await focaveis.count();
  // E a contagem é EXATA contra a fixture, não `> 0`: 2 cabeçalhos de setor
  // (Comercial e Operações -- "Sem setor" é <div>, não botão) + 3 placas de
  // cargo (Gerente e Gerente de Ops no grau 3, Analista no grau 7) + 5
  // cartões de pessoa (Dono Teste, Bruno, Diego, Marcos, Tiago) + 5 ALÇAS
  // (uma por pessoa, inclusive a do Dono Teste -- `aria-disabled`, mas ainda
  // `role="button" tabindex="0"`) = 15, mais os TRÊS pontos de criação da
  // Tarefa 2 do A3a, que quem olha aqui (o dono) alcança todos: 1 "Novo
  // setor" (coluna fantasma) + 2 "Novo cargo neste grau" (faixas 3 e 7 -- a
  // faixa "Sem cargo definido" não é grau e não recebe gatilho) + 6 "Pessoa"
  // (as 6 células VAZIAS das 9 da matriz: ocupadas são Comercial×3,
  // Comercial×7 e Sem setor×sem cargo), mais o QUARTO ponto de criação que o
  // redesign de 29/08 acrescentou: 1 "Novo grau", a faixa tracejada que fecha
  // a grade.
  expect(total, 'a grade não desenhou o que a fixture manda -- o teste perdeu o alvo').toBe(25);
  for (let i = 0; i < total; i += 1) {
    const caixa = await focaveis.nth(i).boundingBox();
    if (!caixa) continue;
    const texto = (await focaveis.nth(i).textContent())?.trim() ?? '(sem texto)';
    expect(caixa.height, `alvo "${texto}" abaixo de 44px`).toBeGreaterThanOrEqual(44);
  }
});

/**
 * Achado da revisão: com só 2 setores + "Sem setor", `min-w-[860px]` já cabe
 * em ~960px de área útil a 1024px -- o teste original passaria igual com o
 * `overflow-x-auto` do wrapper APAGADO, porque nunca havia nada para
 * estourar. Este teste força uma tabela genuinamente mais larga que a tela
 * (8 setores) e prova as DUAS metades: a página não rola, e é porque o
 * WRAPPER da tabela está rolando de verdade -- não porque o conteúdo coube
 * por acaso.
 */
test('a grade nao estoura a largura da pagina em 1024px -- o overflow fica contido no wrapper', async ({ page }) => {
  const muitosSetores = Array.from({ length: 8 }, (_, i) => ({
    id: `setor-largura-${i}-gh`,
    nome: `Setor ${i + 1}`,
    cor: null,
    icone: null,
  }));
  await interceptarRest(page, 'setores', muitosSetores);

  await page.setViewportSize({ width: 1024, height: 800 });
  await abrirGrade(page);

  const paginaEstoura = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  );
  expect(paginaEstoura, 'a pagina nao rola na horizontal').toBe(false);

  const wrapperRolaDeVerdade = await page.evaluate(() => {
    const wrapper = document.querySelector('[data-hierarquia] .overflow-x-auto');
    return wrapper !== null && wrapper.scrollWidth > wrapper.clientWidth;
  });
  expect(wrapperRolaDeVerdade, 'o wrapper da tabela precisa estar rolando de verdade, nao so coubendo por acaso').toBe(
    true,
  );
});

/**
 * Densidade (realinhamento ao mockup de 28/08, divergência #2): o dono
 * reclamou de "muito espaço morto" -- a célula tinha `min-height:52px` e
 * `padding:4px`, contra os `min-height:56px`/`padding:5px` EXATOS do mockup
 * aprovado (`matriz-v2.html:98`, `.cell`). A diferença é pequena em número,
 * mas a guarda aqui não é "bateu com 56" -- é não deixar a célula VOLTAR a
 * inchar (um `p-2`/`min-h-16` reintroduzido por engano já reprovaria). Célula
 * VAZIA de propósito: com gente dentro, `min-height` deixa de valer sozinho
 * e a altura passaria a depender do cartão, não da densidade da célula.
 *
 * "Operações" na faixa do grau 3 é a célula vazia da fixture do
 * `beforeEach` -- ninguém está lotado lá em grau nenhum.
 */
test('a celula vazia da grade nao incha -- guarda a densidade do mockup', async ({ page }) => {
  await abrirGrade(page);
  const linhaGrau3 = page.locator('[data-hierarquia] tbody tr').filter({ hasText: 'Grau 3' });
  // 2ª `<td>` da linha = coluna "Operações" (ordem da fixture: Comercial,
  // depois Operações -- ver `SETOR_COMERCIAL`/`SETOR_OPERACOES` no topo do
  // arquivo). Pega o `<div>` que carrega a densidade, não o `<td>` em volta.
  const celulaVazia = linhaGrau3.locator('td').nth(1).locator('> div');
  await expect(celulaVazia).toBeVisible();
  // Confirma que está mesmo vazia DE GENTE. Desde a Tarefa 2 do A3a a célula
  // vazia hospeda o gatilho "Nova pessoa" (spec B4, "célula vazia oferece
  // '+ pessoa'"), então "zero botões" deixou de ser o sinal de vazio -- o
  // sinal é não haver cartão de pessoa, e o único botão ser o convite.
  await expect(celulaVazia.getByRole('button')).toHaveCount(1);
  await expect(celulaVazia.getByRole('button', { name: /^Pessoa nova em / })).toBeVisible();
  // E o gatilho de 44px cabe nos 56px do mockup sem inchar a célula -- é
  // exatamente isso que as duas medidas abaixo continuam guardando.
  const caixa = await celulaVazia.boundingBox();
  if (caixa === null) throw new Error('caixa nao encontrada -- celula vazia sem boundingBox');
  expect(caixa.height, 'a celula vazia inchou alem dos 56px do mockup').toBeLessThanOrEqual(58);
  expect(caixa.height, 'a celula vazia encolheu abaixo dos 56px do mockup').toBeGreaterThanOrEqual(54);
});

/**
 * Largura do "Sem setor" (divergência #6): no mockup, as colunas de dado
 * (setor real ou "Sem setor") compartilham a MESMA classe `.set`, com
 * `min-width:172px` (`matriz-v2.html:69`) -- por isso saem sempre do mesmo
 * tamanho. Na implementação são dois ramos (`<button>` para setor real,
 * `<div>` para "Sem setor"), então o número só se garante comparando o
 * `min-width` computado dos dois -- comparar a largura FINAL renderizada
 * seria mais frágil (o layout `auto` da tabela pode distribuir espaço extra
 * de forma desigual mesmo com o mesmo piso).
 */
test('a coluna "Sem setor" tem o mesmo min-width das colunas de setor real', async ({ page }) => {
  await abrirGrade(page);
  const botaoComercial = page.getByRole('button', { name: /Setor Comercial/ });
  const divSemSetor = page.locator('[data-hierarquia] thead th').filter({ hasText: 'Sem setor' }).locator('> div');
  await expect(botaoComercial).toBeVisible();
  await expect(divSemSetor).toBeVisible();
  const minWidthComercial = await botaoComercial.evaluate((el) => getComputedStyle(el).minWidth);
  const minWidthSemSetor = await divSemSetor.evaluate((el) => getComputedStyle(el).minWidth);
  expect(minWidthSemSetor, '"Sem setor" tem um min-width diferente da coluna de setor real').toBe(minWidthComercial);
  expect(minWidthSemSetor).toBe('172px');
});

/**
 * "+ Novo setor" (divergência #7): a coluna fantasma e o botão, no piso do
 * mockup (`.plus`, `matriz-v2.html:75` -- 44px, borda tracejada).
 *
 * Nasceu `disabled` na tarefa de realinhamento visual (28/08) e a Tarefa 2 do
 * A3a o LIGOU -- por isso a asserção de `disabled` saiu daqui: o que ela
 * protegia ("nenhum ponto de criação funcional foi construído na tarefa de
 * design") é uma verdade daquela tarefa, não do produto, e o comportamento
 * ligado é agora coberto por `criacao-na-grade.spec.ts` (o gatilho abre o
 * formulário, cria de verdade e só aparece para o dono). O que ficou aqui é a
 * geometria, que continua sendo desta suíte.
 */
test('a coluna "+ Novo setor" existe, no piso de 44px', async ({ page }) => {
  await abrirGrade(page);
  const botaoNovoSetor = page.getByRole('button', { name: 'Novo setor' });
  await expect(botaoNovoSetor).toBeVisible();
  const caixa = await botaoNovoSetor.boundingBox();
  if (caixa === null) throw new Error('caixa nao encontrada -- botao "Novo setor" sem boundingBox');
  expect(caixa.height, 'o botao "Novo setor" abaixo do piso de 44px').toBeGreaterThanOrEqual(44);
  expect(caixa.width, 'o botao "Novo setor" abaixo do piso de 44px').toBeGreaterThanOrEqual(44);
});

/**
 * Os dois eixos, rotulados (redesign de 29/08). O dono disse que o canto
 * "Grau ↓ · Setor →" "não faz sentido" -- uma etiqueta única com setas, longe
 * do que ela rotulava. O canvas aprovado troca por DOIS rótulos, cada um
 * colado no seu eixo: "Setores" numa linha de legenda que flui por cima dos
 * cartões de setor, e "Graus" no CANTO, na mesma linha e altura dos cartões,
 * imediatamente acima do primeiro numeral de grau.
 *
 * O que o teste guarda não mudou: os dois eixos continuam NOMEADOS na tela, e
 * quem chega sabe o que a linha e a coluna significam. O que mudou foi o texto
 * e a posição, que são o desenho aprovado.
 */
test('o cabecalho nomeia os dois eixos -- "Setores" em cima e "Graus" no canto', async ({ page }) => {
  await abrirGrade(page);
  const canto = page.locator('[data-hierarquia] thead th:first-child');
  await expect(canto).toHaveText('Graus');
  await expect(page.locator('[data-hierarquia] thead th[scope="colgroup"]')).toHaveText('Setores');
  // O canto fica na MESMA linha dos cartões de setor (é o que "colado no que
  // rotula" quer dizer), nunca numa faixa própria acima deles.
  const caixaCanto = await canto.boundingBox();
  const caixaSetor = await page.getByRole('button', { name: /Setor Comercial/ }).boundingBox();
  if (caixaCanto === null || caixaSetor === null) throw new Error('caixa nao encontrada -- canto ou cartao de setor');
  expect(
    Math.abs(caixaCanto.y + caixaCanto.height / 2 - (caixaSetor.y + caixaSetor.height / 2)),
    '"Graus" saiu da linha dos cartões de setor',
  ).toBeLessThanOrEqual(12);
});

/**
 * Opacidade da barra em cinco degraus, não quatro (divergência #4): o mockup
 * varia `g1..g9` em CINCO valores (`matriz-v2.html:83-84`). Antes desta
 * tarefa, `escalaDaFaixa` só tinha quatro baldes -- com cinco graus ou mais
 * numa matriz real, o rank 4 e o rank 5+ caíam no MESMO balde (opacidade 30
 * para os dois), que é exatamente o "uniforme" que o dono apontou. A guarda
 * é estrutural: cinco graus distintos precisam sair com cinco opacidades
 * distintas -- se dois colapsarem de novo, o `Set` encolhe e o teste
 * reprova.
 */
test('a barra da faixa varia em cinco opacidades distintas quando ha cinco graus', async ({ page }) => {
  const CARGOS_CINCO_GRAUS = [
    { id: 'cg-grau1-opac', nome: 'Grau Um', escopo: 'tudo', permissoes: ['lancar'], nivel: 1 },
    { id: 'cg-grau3-opac', nome: 'Grau Tres', escopo: 'setor', permissoes: ['lancar'], nivel: 3 },
    { id: 'cg-grau5-opac', nome: 'Grau Cinco', escopo: 'setor', permissoes: ['lancar'], nivel: 5 },
    { id: 'cg-grau7-opac', nome: 'Grau Sete', escopo: 'proprios', permissoes: ['lancar'], nivel: 7 },
    { id: 'cg-grau9-opac', nome: 'Grau Nove', escopo: 'proprios', permissoes: ['lancar'], nivel: 9 },
  ];
  await interceptarRest(page, 'cargos', CARGOS_CINCO_GRAUS);
  await abrirGrade(page);

  // Filtra pelas linhas de GRAU numerado -- a fixture do `beforeEach` inclui
  // Tiago (sem cargo, sem setor), que soma uma 6ª faixa ("Sem cargo
  // definido") irrelevante para esta guarda.
  const linhasDeGrau = page
    .locator('[data-hierarquia] tbody tr')
    .filter({ has: page.locator('th[aria-label^="Grau "]') });
  const barras = linhasDeGrau.locator('th > div > span:first-child');
  await expect(barras).toHaveCount(5);
  const opacidades = await barras.evaluateAll((els) => els.map((el) => getComputedStyle(el).opacity));
  expect(
    new Set(opacidades).size,
    `cinco graus deviam dar cinco opacidades distintas, veio [${opacidades.join(', ')}]`,
  ).toBe(5);
});

/**
 * Bug 1 (polimento 28/08): a contagem e o gasto do cabeçalho de coluna eram
 * dois `<span>` INLINE sem separador nenhum, NOS DOIS RAMOS (coluna "Sem
 * setor" e coluna com setor real) -- em coluna estreita quebravam de linha
 * por ACIDENTE de largura (parecia certo), em coluna larga cabiam na mesma
 * linha e colavam ("1 pessoaR$ 2.301.296", visto pelo dono na coluna "Sem
 * setor"). Nenhum teste de TEXTO pegava isso -- o texto sempre esteve
 * correto, só o layout que dependia de quebra acidental.
 *
 * Reproduz a condição "coluna larga" para os DOIS ramos ao mesmo tempo: só
 * UM setor cadastrado, então a tabela tem só 2 colunas de dados (o setor +
 * "Sem setor") e cada uma herda boa parte da largura da tabela (`w-full`) --
 * exatamente a largura generosa que colava as duas linhas antes do conserto.
 *
 * ⚠️ **O EIXO DA PROVA MUDOU no redesign de 29/08, o que ela protege não.** O
 * canvas aprovado (`Main.dc.html:72-76`) põe contagem e gasto na MESMA linha,
 * empurrados para as pontas do cartão por um espaçador `flex-1` -- então
 * "cada um na sua linha" deixou de ser o desenho. O defeito continua sendo o
 * mesmo (os dois textos ENCOSTANDO um no outro), e é ele que a asserção mede
 * agora: o `x` do gasto tem de começar depois de onde a contagem TERMINA, nos
 * dois ramos. Com o espaçador no meio isso é estrutural; sem ele, volta a
 * colar e o teste reprova, como reprovava antes.
 */
test('a contagem e o gasto do cabecalho nao colam mesmo em coluna larga -- cada um fica na sua linha, nos dois ramos', async ({
  page,
}) => {
  await interceptarRest(page, 'setores', [SETOR_COMERCIAL]); // só 1 setor -- colunas largas nos dois ramos.
  await interceptarRest(page, 'transacoes', [
    {
      id: 'saida-grande-comercial-gh',
      tipo: 'saida',
      efetivada: true,
      valor: 1845213.5,
      descricao: 'Saida grande do Comercial',
      data: '2026-08-10',
      categoria_id: null,
      conta_id: null,
      espaco_id: EMPRESA_ID,
      setor_id: SETOR_COMERCIAL.id,
      origem: 'manual',
      origem_metadata: null,
      boleto_url: null,
      criado_por: null,
      criado_em: '',
      atualizado_em: '',
    },
    {
      id: 'saida-grande-sem-setor-gh',
      tipo: 'saida',
      efetivada: true,
      valor: 2301296.13,
      descricao: 'Saida grande sem setor',
      data: '2026-08-10',
      categoria_id: null,
      conta_id: null,
      espaco_id: EMPRESA_ID,
      setor_id: null,
      origem: 'manual',
      origem_metadata: null,
      boleto_url: null,
      criado_por: null,
      criado_em: '',
      atualizado_em: '',
    },
  ]);
  await page.setViewportSize({ width: 1400, height: 900 });
  await abrirGrade(page);

  // Ramo do `<div>` -- coluna "Sem setor".
  const colunaSemSetor = page.locator('[data-hierarquia] thead th').filter({ hasText: 'Sem setor' });
  const contagemSemSetor = colunaSemSetor.locator('div > span > span > span').first();
  const gastoSemSetor = colunaSemSetor.locator('div > span > span > span').last();
  await expect(contagemSemSetor).toBeVisible();
  await expect(gastoSemSetor, 'a coluna "Sem setor" nao desenhou o gasto -- o teste perdeu o alvo').toBeVisible();
  await expect(gastoSemSetor).toContainText('R$');
  const caixaContagemSemSetor = await contagemSemSetor.boundingBox();
  const caixaGastoSemSetor = await gastoSemSetor.boundingBox();
  if (caixaContagemSemSetor === null || caixaGastoSemSetor === null) {
    throw new Error('caixa nao encontrada -- contagem ou gasto de "Sem setor" sem boundingBox');
  }
  expect(
    caixaGastoSemSetor.x,
    '"Sem setor": o gasto colou na contagem em coluna larga',
  ).toBeGreaterThan(caixaContagemSemSetor.x + caixaContagemSemSetor.width);

  // Ramo do `<button>` -- coluna com setor real.
  const botaoComercial = page.getByRole('button', { name: /Setor Comercial/ });
  const contagemComercial = botaoComercial.locator('span.truncate + span > span').first();
  const gastoComercial = botaoComercial.locator('span.truncate + span > span').last();
  await expect(contagemComercial).toBeVisible();
  await expect(gastoComercial, 'a coluna Comercial nao desenhou o gasto -- o teste perdeu o alvo').toBeVisible();
  await expect(gastoComercial).toContainText('R$');
  const caixaContagemComercial = await contagemComercial.boundingBox();
  const caixaGastoComercial = await gastoComercial.boundingBox();
  if (caixaContagemComercial === null || caixaGastoComercial === null) {
    throw new Error('caixa nao encontrada -- contagem ou gasto do Comercial sem boundingBox');
  }
  expect(
    caixaGastoComercial.x,
    'Comercial: o gasto colou na contagem em coluna larga',
  ).toBeGreaterThan(caixaContagemComercial.x + caixaContagemComercial.width);
});

/**
 * Recorte por quem olha (correção pós-review): a Grade é uma visão
 * ALTERNATIVA às abas, não um escape delas -- um gerente delegado (não-dono,
 * com `gerir_pessoas`, lotado no Comercial) precisa ver o MESMO conjunto na
 * Grade que veria na aba Pessoas: só colegas do PRÓPRIO setor. Sem o
 * recorte, a Grade mostraria a empresa inteira para quem as abas já
 * recortam -- a UI passaria a expor mais do que expunha ontem, sem o dono
 * ter decidido isso.
 */
test('recorte por quem olha: gerente delegado nao ve pessoa nem setor de fora do proprio', async ({ page }) => {
  const GERENTE_DELEGADO_ID = 'gerente-delegado-gh';
  const COLEGA_MESMO_SETOR_ID = 'colega-mesmo-setor-gh';
  const COLEGA_OUTRO_SETOR_ID = 'colega-outro-setor-gh';

  // Sobrescreve a sessão e os dados dependentes de identidade do beforeEach
  // (LIFO -- a rota registrada por último vence, mesmo padrão de
  // `hierarquia-autoridade.spec.ts`); `setores`/`cargos`/`espacos` do
  // beforeEach continuam valendo, pois não dependem de quem olha.
  await injetarSessaoFake(page, GERENTE_DELEGADO_ID);
  await interceptarRest(page, 'espaco_membros', [
    {
      usuario_id: GERENTE_DELEGADO_ID,
      papel: 'membro',
      cargo_id: CARGO_GERENTE.id,
      setor_id: SETOR_COMERCIAL.id,
      ativo: true,
    },
    {
      usuario_id: COLEGA_MESMO_SETOR_ID,
      papel: 'membro',
      cargo_id: CARGO_ANALISTA.id,
      setor_id: SETOR_COMERCIAL.id,
      ativo: true,
    },
    {
      usuario_id: COLEGA_OUTRO_SETOR_ID,
      papel: 'membro',
      cargo_id: CARGO_ANALISTA.id,
      setor_id: SETOR_OPERACOES.id,
      ativo: true,
    },
  ]);
  await interceptarRest(page, 'rpc/membros_do_espaco', [
    { usuario_id: GERENTE_DELEGADO_ID, nome: 'Gerente Delegado', avatar_url: null, papel: 'membro' },
    { usuario_id: COLEGA_MESMO_SETOR_ID, nome: 'Colega Mesmo Setor', avatar_url: null, papel: 'membro' },
    { usuario_id: COLEGA_OUTRO_SETOR_ID, nome: 'Colega Outro Setor', avatar_url: null, papel: 'membro' },
  ]);

  await abrirGrade(page);

  // `— ` desambigua da alça ("Mover Colega Mesmo Setor") -- ver o comentário
  // no topo do arquivo sobre a alça da Tarefa 2 do plano A3b.
  await expect(page.getByRole('button', { name: /Colega Mesmo Setor —/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Colega Outro Setor/ })).toHaveCount(0);
  // O mesmo recorte vale para a COLUNA do setor alheio -- não só para a
  // pessoa: `AbaSetores` também esconde o setor que não é o do chamador.
  await expect(page.getByRole('button', { name: /Setor Operações/ })).toHaveCount(0);
});

/**
 * Correção pós-review (rodada 2): o recorte de CARGO é sobre o que dá para
 * GERENCIAR (`cargosVisiveis`, usada por `AbaCargos`), não sobre o que dá
 * para LER -- `montarMatriz` recebe a lista CHEIA de cargos, o mesmo que
 * `PessoasPage.textoDaCelulaDeCargo` já fazia. Um gerente delegado de grau
 * 3 que tem uma colega Diretora (grau 1, mais forte que ele) no MESMO setor
 * precisa ver o cargo real dela na grade -- jogá-la em "Sem cargo definido"
 * seria pior que não mostrar nada: a tela mentiria sobre o cargo dela.
 */
test('colega com cargo mais forte que o do gerente delegado aparece com o cargo real, nao "sem cargo"', async ({
  page,
}) => {
  const GERENTE_DELEGADO_ID = 'gerente-delegado-cargo-forte-gh';
  const COLEGA_DIRETORA_ID = 'colega-diretora-gh';

  await injetarSessaoFake(page, GERENTE_DELEGADO_ID);
  // `cargos` do beforeEach não traz "Diretora" -- sobrescreve para incluir o
  // cargo mais forte que o do gerente delegado (LIFO, mesmo padrão acima).
  await interceptarRest(page, 'cargos', [CARGO_GERENTE, CARGO_ANALISTA, CARGO_DIRETORA]);
  await interceptarRest(page, 'espaco_membros', [
    {
      usuario_id: GERENTE_DELEGADO_ID,
      papel: 'membro',
      cargo_id: CARGO_GERENTE.id,
      setor_id: SETOR_COMERCIAL.id,
      ativo: true,
    },
    {
      usuario_id: COLEGA_DIRETORA_ID,
      papel: 'membro',
      cargo_id: CARGO_DIRETORA.id,
      setor_id: SETOR_COMERCIAL.id,
      ativo: true,
    },
  ]);
  await interceptarRest(page, 'rpc/membros_do_espaco', [
    { usuario_id: GERENTE_DELEGADO_ID, nome: 'Gerente Delegado', avatar_url: null, papel: 'membro' },
    { usuario_id: COLEGA_DIRETORA_ID, nome: 'Colega Diretora', avatar_url: null, papel: 'membro' },
  ]);

  await abrirGrade(page);

  // `— ` desambigua da alça ("Mover Colega Diretora") -- ver o comentário
  // no topo do arquivo sobre a alça da Tarefa 2 do plano A3b.
  const cartao = page.getByRole('button', { name: /Colega Diretora —/ });
  await expect(cartao).toBeVisible();
  const rotulo = await cartao.getAttribute('aria-label');
  expect(rotulo).toMatch(/Diretora/);
  // A faixa/placa do cargo real também aparece -- a linha não colapsou.
  await expect(page.getByRole('button', { name: /Cargo Diretora,/ })).toBeVisible();
  await expect(page.getByText('Sem cargo definido')).toHaveCount(0);
});

/**
 * Correção pós-review (rodada 4): a ruling acima ("lista cheia para
 * rótulo") tinha um buraco -- `montarMatriz` cria faixa para TODO grau que
 * QUALQUER cargo usa, inclusive um cargo que ninguém visível ocupa. Sem o
 * segundo filtro (`cargosVisiveis` OU ocupado por alguém em
 * `membrosParaGrade`), um gerente delegado veria na grade uma placa
 * "Diretora · 0" que a aba Cargos já esconde dele -- reabrindo o mesmo
 * vazamento, agora para um cargo vazio em vez de ocupado. Este teste prova
 * a METADE que o teste anterior não cobre: "Diretora" existe no cadastro
 * de cargos, mas ninguém visível a ocupa neste espaço, então ela some da
 * grade.
 */
test('cargo que ninguem visivel ocupa, e que o gerente delegado nao pode gerenciar, fica fora da grade', async ({
  page,
}) => {
  const GERENTE_DELEGADO_ID = 'gerente-delegado-cargo-vazio-gh';
  const COLEGA_ID = 'colega-cargo-vazio-gh';

  await injetarSessaoFake(page, GERENTE_DELEGADO_ID);
  // "Diretora" existe no cadastro de cargos, mas NINGUÉM a ocupa abaixo.
  await interceptarRest(page, 'cargos', [CARGO_GERENTE, CARGO_ANALISTA, CARGO_DIRETORA]);
  await interceptarRest(page, 'espaco_membros', [
    {
      usuario_id: GERENTE_DELEGADO_ID,
      papel: 'membro',
      cargo_id: CARGO_GERENTE.id,
      setor_id: SETOR_COMERCIAL.id,
      ativo: true,
    },
    {
      usuario_id: COLEGA_ID,
      papel: 'membro',
      cargo_id: CARGO_ANALISTA.id,
      setor_id: SETOR_COMERCIAL.id,
      ativo: true,
    },
  ]);
  await interceptarRest(page, 'rpc/membros_do_espaco', [
    { usuario_id: GERENTE_DELEGADO_ID, nome: 'Gerente Delegado', avatar_url: null, papel: 'membro' },
    { usuario_id: COLEGA_ID, nome: 'Colega Analista', avatar_url: null, papel: 'membro' },
  ]);

  await abrirGrade(page);

  // `— ` desambigua da alça ("Mover Colega Analista") -- ver o comentário
  // no topo do arquivo sobre a alça da Tarefa 2 do plano A3b.
  await expect(page.getByRole('button', { name: /Colega Analista —/ })).toBeVisible();
  // "Diretora" não tem ninguém visível ocupando E é maior que o grau do
  // gerente delegado -- nem `cargosVisiveis` nem "ocupado" a autorizam.
  await expect(page.getByRole('button', { name: /Cargo Diretora,/ })).toHaveCount(0);

  // E a LINHA inteira do grau 1 some junto (achado Important 3 da revisão
  // final): a asserção acima só cobria a PLACA, e `montarMatriz` deriva
  // `niveisUsados` da lista CHEIA de cargos -- o grau 1, usado só por
  // "Diretora", continuava desenhando barra, numeral e células vazias. Uma
  // faixa sem cargo e sem gente é ruído puro, e o gerente delegado a via
  // sempre, no topo da grade.
  // Filtrado por `th[aria-label^="Grau "]`, e não `tbody tr` cru: desde o
  // redesign de 29/08 o `tbody` termina com a faixa tracejada "+ Novo grau",
  // que não é uma faixa de dado. Contar linhas cruas passaria a contar o
  // gatilho junto -- o alvo desta guarda é a faixa VAZIA que não devia
  // aparecer, não a linha de criação.
  const faixas = page
    .locator('[data-hierarquia] tbody tr')
    .filter({ has: page.locator('th[aria-label^="Grau "]') });
  await expect(faixas.filter({ hasText: 'Grau 1' }), 'a faixa vazia do grau 1 continua na tela').toHaveCount(0);
  // Âncoras positivas: sem elas, "não há linha do grau 1" passaria igual com
  // a grade inteira vazia. Sobram exatamente as duas faixas que têm conteúdo.
  await expect(faixas.filter({ hasText: 'Grau 3' })).toHaveCount(1);
  await expect(faixas.filter({ hasText: 'Grau 7' })).toHaveCount(1);
  await expect(faixas).toHaveCount(2);
});

/**
 * Contraste AA MEDIDO -- o spec (Parte A, item A6) diz "conferido por medição,
 * nunca por estimativa" e "não se negocia", e nenhum teste da grade media
 * nada (achado Important 2 da revisão final).
 *
 * A medida usa `corDoTextoPintadoDe`, não `corDoTextoDe`: esta última devolve
 * `getComputedStyle().color`, que IGNORA `opacity`. Era o que deixava passar
 * os dois defeitos que este teste existe para travar -- `opacity-60` na
 * contagem da placa de cargo e `opacity-55` no cartão da pessoa desligada.
 * Medindo o pixel REALMENTE pintado, esmaecer texto com `opacity` volta a
 * reprovar aqui.
 *
 * Fixture própria e mínima: uma pessoa ATIVA e uma DESLIGADA no mesmo setor,
 * para os dois estados do cartão entrarem na mesma tela.
 */
const RENATA_ID = 'renata-desligada-gh';

/** Todo texto que a grade desenha, e onde ele mora. */
const TEXTOS_DA_GRADE = [
  // `tbody`, não `table`: no `thead` o primeiro `th button > span` é a barra
  // de cor do setor -- um span DECORATIVO, sem texto, cuja medida não
  // significa nada (e que passava por acaso no tema claro).
  // O chip de cargo virou `button > span.chip > span.truncate` (nome) +
  // `> span.font-numero` (contagem) -- o nome ganhou o próprio `<span>` para
  // poder truncar dentro do chip de 28px sem empurrar a contagem para fora.
  { nome: 'nome do cargo na placa', seletor: '[data-hierarquia] tbody th button > span > span.truncate' },
  { nome: 'contagem de pessoas na placa', seletor: '[data-hierarquia] tbody th button > span > span.font-numero' },
  { nome: 'rotulo "Graus" do canto', seletor: '[data-hierarquia] thead th:first-child span' },
  { nome: 'rotulo "Setores" da legenda', seletor: '[data-hierarquia] thead th[scope="colgroup"] span' },
  { nome: 'nome do setor no cabecalho da coluna', seletor: '[data-hierarquia] thead button span.truncate' },
  {
    // Estrutural, não pela classe sob teste: o span da contagem é sempre o
    // irmao seguinte ao nome do setor (`.truncate`), qualquer que seja o
    // token de cor usado nele.
    nome: 'contagem de pessoas no cabecalho da coluna',
    seletor: '[data-hierarquia] thead button span.truncate + span',
  },
  {
    nome: 'gasto do periodo no cabecalho da coluna',
    seletor: '[data-hierarquia] thead button span.truncate + span > span.font-numero',
  },
  { nome: 'nome da coluna "Sem setor"', seletor: '[data-hierarquia] thead th > div > span > span:first-child' },
  {
    nome: 'contagem da coluna "Sem setor"',
    seletor: '[data-hierarquia] thead th > div > span > span:nth-child(2) > span:first-child',
  },
  {
    nome: 'nome da pessoa ativa',
    seletor: '[data-hierarquia] td button:not(:has(span.text-negative)) span.text-text-primary',
  },
  {
    // Estrutural: o span do cargo e sempre o irmao seguinte ao nome
    // (`.text-text-primary`) dentro do botao SEM o rotulo "Desligada" -- a
    // mesma logica de `:not(:has(span.text-negative))` que ja distingue a
    // pessoa ativa da desligada acima, sem depender da classe sob teste.
    nome: 'cargo da pessoa ativa',
    seletor: '[data-hierarquia] td button:not(:has(span.text-negative)) span.text-text-primary + span',
  },
  {
    nome: 'nome da pessoa desligada',
    seletor: '[data-hierarquia] td button:has(span.text-negative) span.text-text-primary',
  },
  { nome: 'rotulo "Desligada" no cartao', seletor: '[data-hierarquia] td button span.text-negative' },
] as const;

for (const tema of ['claro', 'escuro'] as const) {
  test(`contraste AA (4,5:1) em todo texto da grade -- tema ${tema}`, async ({ page }) => {
    // O tema vai ANTES do primeiro paint, como em `helpers/gastos.ts`: o
    // script anti-flash de `index.html` lê a chave "theme" do localStorage.
    await page.addInitScript(
      (valor) => {
        window.localStorage.setItem('theme', valor);
      },
      tema === 'escuro' ? 'dark' : 'light',
    );
    await interceptarRest(page, 'espaco_membros', [
      {
        usuario_id: BRUNO_ID,
        papel: 'membro',
        cargo_id: CARGO_GERENTE.id,
        setor_id: SETOR_COMERCIAL.id,
        ativo: true,
      },
      {
        usuario_id: RENATA_ID,
        papel: 'membro',
        cargo_id: CARGO_ANALISTA.id,
        setor_id: SETOR_COMERCIAL.id,
        ativo: false,
      },
      { usuario_id: DONO_ID, papel: 'dono', cargo_id: null, setor_id: null, ativo: true },
    ]);
    await interceptarRest(page, 'rpc/membros_do_espaco', [
      { usuario_id: DONO_ID, nome: 'Dono Teste', avatar_url: null, papel: 'dono' },
      { usuario_id: BRUNO_ID, nome: 'Bruno', avatar_url: null, papel: 'membro' },
      { usuario_id: RENATA_ID, nome: 'Renata', avatar_url: null, papel: 'membro' },
    ]);

    await abrirGrade(page);
    // Âncora de que a fixture chegou: sem ela, um seletor que não casa nada
    // faria o teste morrer por timeout em vez de dizer o que faltou.
    // `— ` desambigua da alça ("Mover Renata") -- ver o comentário no topo
    // do arquivo sobre a alça da Tarefa 2 do plano A3b.
    await expect(page.getByRole('button', { name: /Renata —/ })).toBeVisible();

    const medidos: string[] = [];
    for (const alvo of TEXTOS_DA_GRADE) {
      await expect(
        page.locator(alvo.seletor).first(),
        `(${tema}) o alvo "${alvo.nome}" não existe na tela -- o teste perdeu o alvo`,
      ).toBeVisible();
      const fundo = await corDeFundoDe(page, alvo.seletor);
      const texto = await corDoTextoPintadoDe(page, alvo.seletor);
      const razao = razaoDeContraste(texto, fundo);
      medidos.push(`${alvo.nome}: ${razao.toFixed(2)}:1`);
      // `soft`: uma bateria de medições que para na primeira reprovação
      // esconde as outras, e quem for consertar precisa da lista inteira de
      // uma vez. O teste continua reprovando no fim -- soft não perdoa nada.
      expect.soft(
        razao,
        `(${tema}) ${alvo.nome} -- rgb(${texto}) sobre rgb(${fundo}). ` +
          'Se reprovar, a alavanca é TROCAR A COR POR TOKEN, nunca esmaecer com opacity: ' +
          'opacity apaga o texto e é medida aqui como a cor que ela de fato pinta.',
      ).toBeGreaterThanOrEqual(4.5);
    }
    // Sai no relatório do runner -- é o número medido, que o spec A6 exige
    // reportar em vez de estimar.
    test.info().annotations.push({ type: `contraste-${tema}`, description: medidos.join(' | ') });
  });
}
