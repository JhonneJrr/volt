/**
 * A aba Hierarquia (Task 7) — três abas (Pessoas | Cargos | Setores) sob
 * `paths.empresaPessoas` / `/__preview/empresa-hierarquia`.
 *
 * ── O que este arquivo NÃO copia do brief ao pé da letra ────────────────────
 * O Step 1 do brief chega direto a `page.getByRole('button', {name:'Analista'})`
 * sem clicar em nenhuma aba antes — mas a "DECISÃO DE ESTRUTURA" do próprio
 * brief (achado G1) manda três ABAS, e o cargo "Analista" mora na aba Cargos,
 * não na Pessoas (a primeira/default). Os testes abaixo clicam em "Cargos"
 * primeiro — sem isso o botão nunca existiria para o clique original alcançar.
 *
 * Os dois defeitos que a seção 3/4 do brief aponta no Step 1 original também
 * não foram copiados:
 *  - o teste de 44px usava `boundingBox()` cru, que devolve `null` (e o
 *    `if (caixa)` pulava) justo no alvo colapsado que deveria reprovar — aqui
 *    usa `medirAlvosTocaveis` (`helpers/piso.ts`), que MEDE o alvo mesmo
 *    colapsado e falha se ele não tiver caixa;
 *  - os três `toHaveCount(0)` (não promete aprovação/DRE/conciliação) tinham
 *    âncora positiva nenhuma — uma rota que não renderiza nada também passaria.
 *    Aqui a âncora ("Hierarquia" visível) vem antes.
 */
import { expect, test } from 'playwright/test';
import { MODULOS, PERMISSOES, ROTULO_PERMISSAO } from '../../src/lib/permissoes';
import type { Escopo } from '../../src/lib/permissoes';
import { fraseDoResumo, resumoDoCargo } from '../../src/lib/resumoDoCargo';
import { interceptarRest } from './helpers/mock-rest';
import { medirAlvosTocaveis } from './helpers/piso';

const CARGO_ANALISTA = {
  id: '22222222-2222-4222-8222-222222222222',
  nome: 'Analista',
  escopo: 'setor',
  nivel: 5,
  permissoes: ['lancar'],
};

const CARGO_GERENTE = {
  id: '33333333-3333-4333-8333-333333333333',
  nome: 'Gerente de Setor',
  escopo: 'setor',
  permissoes: ['lancar', 'gerir_pessoas'],
};

/** Maior que `CARGO_GERENTE` nos dois eixos: escopo `tudo` (> `setor`) E um
 *  verbo (`apagar_lancamento`) que o gerente não tem — não pode aparecer no
 *  seletor de quem não é dono (brief da Task 7, seção 8, ponto 2). */
const CARGO_GRANDE = {
  id: '99999999-9999-4999-8999-999999999999',
  nome: 'Diretor Financeiro',
  escopo: 'tudo',
  permissoes: ['lancar', 'gerir_pessoas', 'apagar_lancamento'],
};

const SETOR_COMERCIAL = { id: '11111111-1111-4111-8111-111111111111', nome: 'Comercial' };
const SETOR_FINANCEIRO = { id: '44444444-4444-4444-8444-444444444444', nome: 'Financeiro' };

const USUARIO_MOCK = 'usuario-mock'; // fixo pela rota `/__preview/empresa-hierarquia` (router.tsx).

/**
 * ── POR QUE ESTES TESTES GRAVAM "abas" ANTES DE NAVEGAR (redesign de 29/08) ──
 * O alternador da Hierarquia passou a ter DUAS opções (Grade e Lista) e o
 * padrão de uma sessão nova virou **Grade** — é o que o canvas aprovado
 * desenha. O código das abas (`BarraDeAbas`, `AbaCargos`, `AbaSetores`, a
 * `PessoasPage` embutida) **não foi apagado**: ficou inalcançável pelo
 * alternador enquanto o inventário estrutural do corte não roda.
 *
 * Os testes abaixo exercitam exatamente esse código, e continuam valendo — o
 * que mudou não foi a capacidade, foi o caminho até ela. Gravar a escolha
 * `'abas'` em `localStorage` (o MESMO mecanismo de preferência que a tela usa,
 * `CHAVE_VISAO_HIERARQUIA` em `ListaHierarquia.tsx`) reabre esse caminho sem
 * afrouxar asserção nenhuma.
 *
 * O teste do piso de 44px é a exceção deliberada: ele passou a medir a GRADE e
 * o painel de Cargo, que são as superfícies que o redesign refez. Ver o
 * comentário dele.
 */
async function forcarVisao(page: import('playwright/test').Page, visao: 'abas' | 'grade' | 'lista') {
  await page.addInitScript((v) => {
    try {
      window.localStorage.setItem('volt.hierarquia.visao', v);
    } catch {
      // Safari em navegação privada lança no próprio acessor — o teste que
      // depender disso falharia por si, não vale derrubar a suíte aqui.
    }
  }, visao);
}

test.beforeEach(async ({ page }) => {
  await forcarVisao(page, 'abas');
  await page.route('**/auth/v1/**', (r) => r.fulfill({ status: 200, body: '{}' }));
  // Catch-all PRIMEIRO — rota específica registrada depois ganha precedência
  // (regra dura do projeto; ver `criar-funcionario-cargo.spec.ts`).
  await page.route('**/rest/v1/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));

  await interceptarRest(page, 'setores', [SETOR_COMERCIAL]);
  await interceptarRest(page, 'cargos', [CARGO_ANALISTA]);

  // Vínculo padrão: DONO, sem cargo nem setor (0029/0032 — a linha do dono
  // nunca tem os dois). É o cenário que os testes que não mencionam "gerente"
  // rodam sob — o mesmo papel de quem escreveu o Step 1 original, testando o
  // PRÓPRIO cadastro de cargos da empresa.
  await interceptarRest(page, 'espaco_membros', [
    { usuario_id: USUARIO_MOCK, papel: 'dono', cargo_id: null, setor_id: null, ativo: true },
  ]);
  await interceptarRest(page, 'rpc/membros_do_espaco', [
    { usuario_id: USUARIO_MOCK, nome: 'Dona Teste', avatar_url: null, papel: 'dono' },
  ]);
});

async function abrirCargosEclicarAnalista(page: import('playwright/test').Page) {
  await page.goto('/__preview/empresa-hierarquia');
  // `/__preview/*` monta a casca sem sessão -- a Topbar (Tarefa 3) não monta
  // aí, e `HierarquiaPage` não desenha mais o próprio <h1>. `[data-hierarquia]`
  // (raiz da página) é a âncora "carregou" que sobra.
  await expect(page.locator('[data-hierarquia]')).toBeVisible(); // âncora positiva
  await page.getByRole('tab', { name: 'Cargos' }).click();
  await page.getByRole('button', { name: 'Analista' }).click();
}

/** A matriz B (24/09) só monta as ações de um módulo depois do "Ver" ligado.
 *  Liga os onze, clicando no TEXTO de cada rótulo (o `<input>` é `sr-only`). */
async function ligarTodosOsModulos(page: import('playwright/test').Page) {
  for (const modulo of MODULOS) {
    if (modulo.ver === null) continue;
    await page
      .getByRole('group', { name: modulo.rotulo, exact: true })
      .getByText(ROTULO_PERMISSAO[modulo.ver], { exact: true })
      .click();
  }
}

test('o editor lista TODOS os verbos de PERMISSOES, um checkbox por verbo, e nenhum a mais', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await abrirCargosEclicarAnalista(page);
  await ligarTodosOsModulos(page);

  // Fase Hierarquia (22/09): a matriz por módulo (`MatrizDoCargo`) desenha UM
  // checkbox por verbo de `PERMISSOES` -- a "Ver" de cada módulo (`MODULOS`)
  // mais as ações dele -- e nenhum verbo fica de fora (`permissoes.spec.ts`
  // cobra isso do lado do enum). Com os onze módulos ligados, a contagem crava
  // só o TAMANHO de `PERMISSOES` (27 hoje), nunca um número solto: verbo novo
  // acrescentado à lista faz este teste continuar verde sozinho.
  const caixas = page.getByRole('group', { name: 'O que ela pode fazer' }).getByRole('checkbox');
  await expect(caixas).toHaveCount(PERMISSOES.length);
  // Âncora POSITIVA da contagem: sem ela, `toHaveCount(PERMISSOES.length)`
  // passaria com quaisquer checkboxes. Os verbos de fase nova chegam à tela
  // sozinhos -- `MatrizDoCargo` monta as linhas a partir de `MODULOS` --,
  // e estes rótulos são a prova de que chegaram: `faturar` (0059, fase
  // Faturamento) e `gerir_clientes` (0061, fase Fiscal).
  await expect(page.getByLabel('Emitir faturas')).toBeVisible();
  await expect(page.getByLabel('Cadastrar e editar clientes')).toBeVisible();
  // Ancora POSITIVA dos dois verbos da fase Suporte.
  await expect(page.getByLabel('Atender chamados de suporte')).toBeVisible();
  // Ancora POSITIVA dos dois verbos da fase Contas (0066): `baixar_titulo` e
  // `conciliar_banco`.
  await expect(page.getByLabel('Dar baixa em título a pagar ou a receber')).toBeVisible();
  await expect(page.getByLabel('Importar extrato e conciliar com o banco')).toBeVisible();
  // Ancora POSITIVA dos oito verbos `ver_<modulo>` desta fase (Hierarquia,
  // 22/09) -- os rótulos que a matriz nova acrescentou.
  await expect(page.getByLabel('Ver contas, saldos e títulos')).toBeVisible();
  await expect(page.getByLabel('Ver contratos')).toBeVisible();
  await expect(page.getByLabel('Lançar despesa e receita')).toBeChecked();
  await expect(page.getByLabel('Apagar lançamento')).not.toBeChecked();
});

test('a tela so promete aprovacao e conciliacao onde o verbo e real, nunca DRE', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  // Achado Importante 3 da revisão: a âncora sozinha ("Hierarquia" visível)
  // não bastava — como cada `tabpanel` é DESMONTADO enquanto a aba dele não
  // está ativa (ver `HierarquiaPage.tsx`), o `EditorDeCargo` (o único lugar
  // onde um checkbox "Aprovar pagamento" poderia reaparecer) nunca estava no
  // DOM quando as três asserções abaixo rodavam — elas vasculhavam a tabela
  // de Pessoas, que nunca conteria esses textos, e passariam verdes mesmo
  // que a Divergência 2 regredisse. `abrirCargosEclicarAnalista` garante que
  // o editor está montado ANTES das três asserções.
  await abrirCargosEclicarAnalista(page);
  await ligarTodosOsModulos(page);

  // Escopado a `main` (o CONTEÚDO desta aba): a navegação lateral de
  // `AppShellEmpresa` tem um item placeholder literalmente chamado "DRE"
  // (`paths.empresaDre`, fora de escopo desta task) — sem o escopo, o teste
  // reprovaria por causa de uma tela que esta task nem toca.
  const conteudo = page.getByRole('main');
  const matriz = page.getByRole('group', { name: 'O que ela pode fazer' });
  // O RESUMO do cargo (Task 5 acrescenta `[data-resumo-do-cargo]`) é o ÚNICO
  // outro lugar da página onde repetir o rótulo de um verbo real é legítimo
  // -- hoje o seletor não bate com nada (contagem 0), então as três guardas
  // abaixo valem como se `resumo` nem existisse ainda.
  const resumo = page.locator('[data-resumo-do-cargo]');

  // A REGRESSÃO REAL, e por que a asserção mudou (não afrouxou): a fase
  // Vendas (04/09) deu ao verbo `aprovar_desconto` um RLS/RPC de verdade
  // (migrations 0053/0054) — não é mais vaporware, é a única promessa de
  // aprovação que esta tela pode fazer honestamente hoje. `toHaveCount(0)`
  // no `/aprovar/i` cego passou a reprovar a FEATURE, não a falta dela. O que
  // este teste existe para provar continua provado, só que de forma
  // específica: nenhuma OUTRA promessa de aprovação aparece — nem uma
  // segunda entrada de "aprovar" nem o "Aprovar pagamento" genérico que a
  // Divergência 2 original temia.
  //
  // ⚠️ E SÃO DUAS desde a fase Contratos (05/09), pelo MESMO motivo: a 0056/0057
  // deu ao verbo `gerir_contratos` policies e RPCs de verdade, e o rótulo dele é
  // "Criar e aprovar contratos". As duas promessas de aprovação desta tela são
  // as duas que o banco cumpre, e as duas estão NOMEADAS logo abaixo — é isso
  // que impede a contagem de virar um número solto que qualquer texto novo
  // satisfaz. Quem acrescentar um verbo cujo rótulo diga "aprovar" vem aqui.
  await expect(matriz.getByText(/aprovar/i)).toHaveCount(2);
  await expect(page.getByLabel('Aprovar pedido com desconto')).toBeVisible();
  await expect(page.getByLabel('Criar e aprovar contratos')).toBeVisible();
  // 🔴 GUARDA DE PÁGINA INTEIRA (achado Importante da revisão da Task 4,
  // rodada 1): as duas asserções acima só olham DENTRO da matriz -- um
  // "Aprovar pagamento" solto em outro canto de `main` passaria por elas
  // sem ser notado. Esta conta a página INTEIRA e exige que ela bata com
  // matriz + resumo: uma ocorrência a mais fora dos dois reprova.
  await expect(conteudo.getByText(/aprovar/i)).toHaveCount(
    (await matriz.getByText(/aprovar/i).count()) + (await resumo.getByText(/aprovar/i).count()),
  );
  // "DRE" DEIXOU de ser vaporware na fase Hierarquia (22/09, achado da T13):
  // `ver_dre_analises` ganhou ponto de aplicação real na 0071 (as policies de
  // `transacoes` e a concessão do BLOCO E) -- a matriz por módulo
  // (`MatrizDoCargo`) passou a mostrar o módulo "DRE e Análises" como uma
  // linha LEGÍTIMA (o nome do módulo, `[data-nome-do-modulo]`, mais o rótulo
  // "Ver DRE e análises" da caixa "Ver"), não uma promessa falsa de CÁLCULO.
  // `toHaveCount(0)` reprovaria a feature; a contagem dentro da matriz passa
  // a ser exatamente as duas ocorrências estruturais dela, e a guarda de
  // página inteira logo abaixo é quem continua reprovando uma terceira (um
  // "Aprovar a DRE" solto fora da matriz, por exemplo) -- como sempre
  // reprovou, só que agora contra a página toda, não só contra `main` cego.
  await expect(matriz.getByText(/DRE/)).toHaveCount(2);
  await expect(matriz.getByRole('group', { name: 'DRE e Análises', exact: true })).toBeVisible();
  await expect(page.getByLabel('Ver DRE e análises')).toBeVisible();
  await expect(conteudo.getByText(/DRE/)).toHaveCount(
    (await matriz.getByText(/DRE/).count()) + (await resumo.getByText(/DRE/).count()),
  );
  // "Conciliação" DEIXOU de ser vaporware na fase Contas (0066/0067):
  // `conciliar_banco` agora tem mecanismo real (BLOCO 9 da 0067), e o rótulo
  // "Importar extrato e conciliar com o banco" é a promessa que o banco
  // cumpre — não o "Conciliar banco" genérico do mockup `aba-hierarquia.html`
  // que este teste sempre reprovou. A intenção original (nenhuma promessa de
  // conciliação SEM mecanismo) continua provada: a contagem dentro da matriz
  // cai para 1, presa ao ÚNICO texto "concilia" que pode existir ali, o
  // rótulo exato do verbo real -- e a guarda de página inteira garante que
  // nenhuma segunda ocorrência exista fora da matriz e do resumo.
  await expect(matriz.getByText(/concilia/i)).toHaveCount(1);
  await expect(page.getByLabel('Importar extrato e conciliar com o banco')).toBeVisible();
  await expect(conteudo.getByText(/concilia/i)).toHaveCount(
    (await matriz.getByText(/concilia/i).count()) + (await resumo.getByText(/concilia/i).count()),
  );

  // A intenção original, na página INTEIRA: nenhuma das promessas falsas do
  // mockup `aba-hierarquia.html` aparece -- nem no resumo, nem fora da matriz.
  await expect(conteudo.getByText(/aprovar pagamento|conciliar banco|ver a DRE/i)).toHaveCount(0);
});

test('"ve" e "pode" continuam nomeados na tela', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await abrirCargosEclicarAnalista(page);

  await expect(page.getByRole('radiogroup', { name: 'O que ela vê' })).toBeVisible();
  await expect(page.getByRole('group', { name: 'O que ela pode fazer' })).toBeVisible();
});

test('anexar_nota diz, na propria tela, que ainda nao impede nada (seção 5 do brief)', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await abrirCargosEclicarAnalista(page);

  await expect(page.getByText(/qualquer pessoa logada consegue anexar nota/i)).toBeVisible();
});

test('nao estoura a largura em 1024px e todo alvo tem 44px de dedo', async ({ page }) => {
  // A4 (onda final): sem isto, o cargo abre na FOLHA (translateY de 400ms) e a
  // medição corre logo depois do `toBeVisible()` do campo "Nome do cargo" --
  // que fica satisfeito NO MEIO da subida, não só no fim. `44 - 2⁻¹⁴` é o ULP
  // de float32 de um retângulo transformado em voo: com movimento reduzido a
  // folha nasce direto na posição final (`PainelHierarquia.tsx`,
  // `motion-reduce:transition-none`), sem essa janela.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1024, height: 800 });
  // ⚠️ Este é o ÚNICO teste do arquivo que NÃO roda sobre as abas — de
  // propósito. O piso de 44px tem de proteger a superfície que as pessoas de
  // fato usam, e desde o redesign de 29/08 ela é a GRADE mais o painel de
  // Cargo. Medir só as abas (inalcançáveis pelo alternador) deixaria os chips
  // de cargo de 28px, o stepper de grau e as linhas de permissão do painel
  // novo sem rede nenhuma.
  //
  // O painel de Cargo ABERTO antes de medir, pela MESMA razão que o editor
  // precisava estar aberto antes: com ele fechado, checkboxes/radios/stepper
  // nem existem no DOM e o teste mediria meia tela.
  await forcarVisao(page, 'grade');
  await page.goto('/__preview/empresa-hierarquia');
  await expect(page.locator('[data-hierarquia]')).toBeVisible(); // âncora positiva
  await page.getByRole('button', { name: /^Cargo Analista/ }).click();
  await expect(page.getByLabel('Nome do cargo')).toBeVisible();

  const larguras = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    cliente: document.documentElement.clientWidth,
  }));
  expect(larguras.scroll).toBeLessThanOrEqual(larguras.cliente);

  const alvos = await medirAlvosTocaveis(page, '[data-hierarquia]');
  const semCaixa = alvos.filter((a) => !a.temCaixa);
  expect(semCaixa.map((a) => `${a.tag} "${a.nome}"`), 'alvo no DOM sem caixa tocável').toEqual([]);
  for (const a of alvos) {
    expect(a.alturaTocavel, `"${a.nome}": altura`).toBeGreaterThanOrEqual(44);
  }
});

test('a barra de abas mantém "Pessoas" como aba inicial, e a tabela de Pessoas continua de pé', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/__preview/empresa-hierarquia');

  await expect(page.getByRole('tab', { name: 'Pessoas', selected: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Pessoas' })).toBeVisible();
});

// ── Seção 8 do brief: a Hierarquia é RECORTADA por quem olha ────────────────
//
// "Prove nos DOIS sentidos": dono vê a empresa toda e o seletor completo;
// gerente de um setor vê só o dele e um seletor que NÃO contém o cargo maior.

test('DONO: ve a empresa toda — os 2 setores, os 2 cargos e as 3 pessoas', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await interceptarRest(page, 'setores', [SETOR_COMERCIAL, SETOR_FINANCEIRO]);
  await interceptarRest(page, 'cargos', [CARGO_ANALISTA, CARGO_GERENTE, CARGO_GRANDE]);
  await interceptarRest(page, 'espaco_membros', [
    { usuario_id: USUARIO_MOCK, papel: 'dono', cargo_id: null, setor_id: null, ativo: true },
    { usuario_id: 'colega-comercial', papel: 'membro', cargo_id: CARGO_ANALISTA.id, setor_id: SETOR_COMERCIAL.id, ativo: true },
    { usuario_id: 'colega-financeiro', papel: 'membro', cargo_id: null, setor_id: SETOR_FINANCEIRO.id, ativo: true },
  ]);
  await interceptarRest(page, 'rpc/membros_do_espaco', [
    { usuario_id: USUARIO_MOCK, nome: 'Dona Teste', avatar_url: null, papel: 'dono' },
    { usuario_id: 'colega-comercial', nome: 'Carla Comercial', avatar_url: null, papel: 'membro' },
    { usuario_id: 'colega-financeiro', nome: 'Felipe Financeiro', avatar_url: null, papel: 'membro' },
  ]);

  await page.goto('/__preview/empresa-hierarquia');

  // Pessoas: as 3, sem recorte.
  await expect(page.getByText('3 pessoas têm acesso a este espaço.')).toBeVisible();
  await expect(page.getByText('Carla Comercial')).toBeVisible();
  await expect(page.getByText('Felipe Financeiro')).toBeVisible();

  // Achado Importante 2 da revisão: o brief manda a asserção ser sobre o
  // TEXTO da célula de cargo — o coração da seção 2, incluindo o caso do
  // dono ("Dono · vê e faz tudo" em vez do "—" que ele estranhava). Sem
  // isto, `textoDaCelulaDeCargo` (`PessoasPage.tsx`) nasceu sem rede: nada
  // aqui provava que a coluna "Vê" de fato dobrou dentro da célula de Cargo.
  //
  // A linha do DONO nunca é administrável (nem pela própria dona, nem por
  // ninguém) — continua um `<span>` de texto puro, "Dono · vê e faz tudo".
  await expect(page.getByText('Dono · vê e faz tudo')).toBeVisible();
  // Fix round 1 (revisão da Tarefa 7): a Task 6 fez o `<select>` SUBSTITUIR
  // o `<span>` de texto solto para QUALQUER linha que a DONA administra —
  // Carla e Felipe incluídos (dedup intencional, já aprovado; ver o
  // docblock de `LinhaDeMembro` em `PessoasPage.tsx`). O texto "Analista ·
  // vê só os lançamentos do setor dela"/"Sem cargo atribuído" só existe
  // mais para quem NÃO administra — aqui a prova é o VALOR selecionado.
  // colega-comercial tem CARGO_ANALISTA.
  await expect(page.getByLabel('Trocar cargo de Carla Comercial')).toHaveValue(CARGO_ANALISTA.id);
  // colega-financeiro tem `cargo_id: null` — a opção placeholder "Sem cargo".
  await expect(page.getByLabel('Trocar cargo de Felipe Financeiro')).toHaveValue('');

  // Cargos: o seletor COMPLETO, cargo maior incluído.
  await page.getByRole('tab', { name: 'Cargos' }).click();
  await expect(page.getByRole('button', { name: 'Analista' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Gerente de Setor' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Diretor Financeiro' })).toBeVisible();

  // Setores: os dois. `exact: true` (Task 14): sem ele, "Financeiro" também
  // casaria por substring com o botão "Nova categoria em Financeiro" que
  // `CategoriasDoSetor` agora embute no mesmo card.
  //
  // Escopado a `#painel-setores` (achado da T13, fase Hierarquia): sem o
  // escopo, `getByText('Comercial', { exact: true })` casa DUAS vezes -- o
  // link da nav lateral ("Comercial", sempre presente) e o rowheader do
  // módulo "Comercial" da matriz nova (`CamposDeCargo.tsx`), que a T12
  // mediu continuar no DOM depois de trocar da aba Cargos para a aba
  // Setores. A T12 registrou isso como suspeita de bug pré-existente de
  // desmontagem de aba em `HierarquiaPage.tsx` (dívida do fecho) -- este
  // teste prova só o que ele sempre provou (os dois setores aparecem na
  // aba Setores), sem depender de esse bug estar corrigido.
  await page.getByRole('tab', { name: 'Setores' }).click();
  const painelSetores = page.locator('#painel-setores');
  await expect(painelSetores.getByText('Comercial', { exact: true })).toBeVisible();
  await expect(painelSetores.getByText('Financeiro', { exact: true })).toBeVisible();
});

test('GERENTE (nao-dono): ve so o proprio setor, e um seletor de cargo SEM o cargo maior', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await interceptarRest(page, 'setores', [SETOR_COMERCIAL, SETOR_FINANCEIRO]);
  await interceptarRest(page, 'cargos', [CARGO_ANALISTA, CARGO_GERENTE, CARGO_GRANDE]);
  await interceptarRest(page, 'espaco_membros', [
    { usuario_id: USUARIO_MOCK, papel: 'membro', cargo_id: CARGO_GERENTE.id, setor_id: SETOR_COMERCIAL.id, ativo: true },
    { usuario_id: 'colega-comercial', papel: 'membro', cargo_id: CARGO_ANALISTA.id, setor_id: SETOR_COMERCIAL.id, ativo: true },
    { usuario_id: 'colega-financeiro', papel: 'membro', cargo_id: null, setor_id: SETOR_FINANCEIRO.id, ativo: true },
  ]);
  await interceptarRest(page, 'rpc/membros_do_espaco', [
    { usuario_id: USUARIO_MOCK, nome: 'Gerente Teste', avatar_url: null, papel: 'membro' },
    { usuario_id: 'colega-comercial', nome: 'Carla Comercial', avatar_url: null, papel: 'membro' },
    { usuario_id: 'colega-financeiro', nome: 'Felipe Financeiro', avatar_url: null, papel: 'membro' },
  ]);

  await page.goto('/__preview/empresa-hierarquia');

  // Pessoas: só quem está no MESMO setor (o próprio gerente + a colega do
  // Comercial) — nunca Felipe, que está no Financeiro.
  // Achado Importante 8 da revisão: a frase muda para 'no seu setor' quando
  // a lista é RECORTADA — 'acesso a este espaço' seria falso aqui (a empresa
  // tem 3, não 2).
  await expect(page.getByText('2 pessoas têm acesso no seu setor.')).toBeVisible();
  await expect(page.getByText('Carla Comercial')).toBeVisible();
  await expect(page.getByText('Felipe Financeiro')).toHaveCount(0);

  // Cargos: o próprio (Gerente de Setor) e um menor (Analista) aparecem; o
  // maior (Diretor Financeiro, escopo `tudo` + `apagar_lancamento`) NÃO.
  await page.getByRole('tab', { name: 'Cargos' }).click();
  await expect(page.getByRole('button', { name: 'Analista' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Gerente de Setor' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Diretor Financeiro' })).toHaveCount(0);
  // Sem controle para criar cargo: `cargos_insert` é privilégio do dono — não
  // oferecer o que o servidor recusaria.
  await expect(page.getByRole('button', { name: /novo cargo/i })).toHaveCount(0);

  // Setores: só o Comercial. `exact: true` pela mesma razão do teste do
  // DONO acima — "Comercial" também casaria com "Nova categoria em Comercial".
  await page.getByRole('tab', { name: 'Setores' }).click();
  await expect(page.getByText('Comercial', { exact: true })).toBeVisible();
  await expect(page.getByText('Financeiro')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /novo setor/i })).toHaveCount(0);
});

test('B9 -- visão Abas: o PRÓPRIO cargo do gerente (só-leitura) mostra o resumo', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await interceptarRest(page, 'cargos', [CARGO_ANALISTA, CARGO_GERENTE]);
  await interceptarRest(page, 'espaco_membros', [
    { usuario_id: USUARIO_MOCK, papel: 'membro', cargo_id: CARGO_GERENTE.id, setor_id: SETOR_COMERCIAL.id, ativo: true },
  ]);
  await interceptarRest(page, 'rpc/membros_do_espaco', [
    { usuario_id: USUARIO_MOCK, nome: 'Gerente Teste', avatar_url: null, papel: 'membro' },
  ]);

  await page.goto('/__preview/empresa-hierarquia');
  await page.getByRole('tab', { name: 'Cargos' }).click();
  await page.getByRole('button', { name: 'Gerente de Setor' }).click();

  // Ancora: o nome do cargo visível, na versão SÓ-LEITURA (sem Salvar) -- o
  // gerente sem `gerir_cargos` nunca mexe no próprio cargo.
  await expect(page.getByRole('heading', { name: 'Gerente de Setor' })).toBeVisible();
  await expect(page.getByLabel('Nome do cargo')).toHaveCount(0);

  const resumo = page.locator('[data-resumo-do-cargo]');
  await expect(resumo).toBeVisible();
  await expect(resumo.locator('[data-frase-do-resumo]')).toHaveText(
    fraseDoResumo(resumoDoCargo(CARGO_GERENTE.escopo as Escopo, CARGO_GERENTE.permissoes)),
  );
});

// ── Delegação de cargo (Task 7, fix do achado Critical da revisão) ─────────
// Os dois testes de GERENTE acima só provam o recorte de LEITURA (o seletor
// não oferece um cargo maior). Faltava provar que um NÃO-DONO com
// `gerir_cargos` de fato EDITA/DUPLICA/APAGA pela tela (não só que o
// seletor esconde certas linhas) -- e que o editor nunca oferece marcar um
// verbo que o próprio editor não tem, que é o terceiro eixo da 0045
// (`permissoes <@ verbos_do_meu_cargo`) que `possoMexerEm` inicialmente
// esqueceu de espelhar.

const CARGO_DIRETOR = {
  id: '55555555-5555-4555-8555-555555555555',
  nome: 'Diretor Regional',
  escopo: 'tudo',
  nivel: 2,
  permissoes: ['lancar', 'gerir_cargos', 'gerir_pessoas'],
};

test('GERENTE DELEGADO (gerir_cargos) edita e duplica um cargo mais fraco -- fluxo positivo da 0045', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await interceptarRest(page, 'cargos', [CARGO_ANALISTA, CARGO_DIRETOR]);
  await interceptarRest(page, 'espaco_membros', [
    { usuario_id: USUARIO_MOCK, papel: 'membro', cargo_id: CARGO_DIRETOR.id, setor_id: null, ativo: true },
  ]);
  await interceptarRest(page, 'rpc/membros_do_espaco', [
    { usuario_id: USUARIO_MOCK, nome: 'Diretor Teste', avatar_url: null, papel: 'membro' },
  ]);

  let corpoPatch: Record<string, unknown> | null = null;
  let corpoPost: Record<string, unknown> | null = null;
  await page.route('**/rest/v1/cargos*', async (route) => {
    const req = route.request();
    if (req.method() === 'PATCH') {
      corpoPatch = JSON.parse(req.postData() ?? '{}') as Record<string, unknown>;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ...CARGO_ANALISTA, nome: 'Analista Sênior' }),
      });
      return;
    }
    if (req.method() === 'POST') {
      corpoPost = JSON.parse(req.postData() ?? '{}') as Record<string, unknown>;
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({ ...CARGO_ANALISTA, id: 'copia-analista', nome: 'Analista (cópia)' }),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([CARGO_ANALISTA, CARGO_DIRETOR]),
    });
  });

  await page.goto('/__preview/empresa-hierarquia');
  await page.getByRole('tab', { name: 'Cargos' }).click();
  await page.getByRole('button', { name: 'Analista' }).click();

  // O editor não é mais dono-only: `gerir_cargos` + nível mais fraco +
  // permissões cabendo abrem o MESMO painel que o dono via.
  await expect(page.getByLabel('Nome do cargo')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Apagar cargo' })).toBeVisible();

  await page.getByLabel('Nome do cargo').fill('Analista Sênior');
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.locator('[data-avisos] [role="status"]')).toContainText('Cargo atualizado');
  expect(corpoPatch).toMatchObject({ nome: 'Analista Sênior' });

  // Duplicar herda o NÍVEL do original (Step 2.3 da Task 7) -- não o
  // default 5 do banco, que poderia deixar a cópia mais forte que o original.
  await page.getByRole('button', { name: 'Duplicar' }).click();
  await expect.poll(() => corpoPost).not.toBeNull();
  expect(corpoPost).toMatchObject({ nivel: CARGO_ANALISTA.nivel });
});

test('GERENTE DELEGADO apaga um cargo mais fraco -- DELETE vai para o alvo certo, e desligados nao contam nos afetados', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await interceptarRest(page, 'cargos', [CARGO_ANALISTA, CARGO_DIRETOR]);
  await interceptarRest(page, 'espaco_membros', [
    { usuario_id: USUARIO_MOCK, papel: 'membro', cargo_id: CARGO_DIRETOR.id, setor_id: null, ativo: true },
    // Único vínculo com este cargo está DESLIGADO -- a contagem de afetados
    // (Important da revisão: `v.ativo` faltava no filtro) não deve contar
    // esta pessoa, então o diálogo cai no texto SEM número.
    { usuario_id: 'colega-desligado', papel: 'membro', cargo_id: CARGO_ANALISTA.id, setor_id: null, ativo: false },
  ]);
  await interceptarRest(page, 'rpc/membros_do_espaco', [
    { usuario_id: USUARIO_MOCK, nome: 'Diretor Teste', avatar_url: null, papel: 'membro' },
    { usuario_id: 'colega-desligado', nome: 'Ex Colega', avatar_url: null, papel: 'membro' },
  ]);

  let idApagado: string | null = null;
  await page.route('**/rest/v1/cargos*', async (route) => {
    const req = route.request();
    if (req.method() === 'DELETE') {
      idApagado = new URL(req.url()).searchParams.get('id');
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([{ id: CARGO_ANALISTA.id }]),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([CARGO_ANALISTA, CARGO_DIRETOR]),
    });
  });

  await page.goto('/__preview/empresa-hierarquia');
  await page.getByRole('tab', { name: 'Cargos' }).click();
  await page.getByRole('button', { name: 'Analista' }).click();

  await page.getByRole('button', { name: 'Apagar cargo' }).click();
  const dialogo = page.getByRole('dialog');
  await expect(
    dialogo.getByText(
      'As pessoas que têm este cargo ficarão sem cargo nenhum e perderão todas as permissões até você dar outro a elas. Ninguém é removido da empresa.',
    ),
  ).toBeVisible();

  await dialogo.getByRole('button', { name: 'Apagar cargo' }).click();
  await expect.poll(() => idApagado).not.toBeNull();
  expect(idApagado).toBe(`eq.${CARGO_ANALISTA.id}`);
});

test('apagar cargo RECARREGA os vinculos -- a aba Pessoas nao fica com o cargo apagado na tela', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await interceptarRest(page, 'cargos', [CARGO_ANALISTA, CARGO_DIRETOR]);
  await interceptarRest(page, 'rpc/membros_do_espaco', [
    { usuario_id: USUARIO_MOCK, nome: 'Diretor Teste', avatar_url: null, papel: 'membro' },
  ]);

  // A FK de `espaco_membros` é `on delete set null (cargo_id)` (0031) — quem
  // tinha o cargo apagado fica sem cargo NO BANCO na mesma hora. Sem invalidar
  // esta chave, a leitura em cache continuaria mostrando o cargo morto
  // (Important da revisão final). Contamos as leituras: tem de haver uma
  // DEPOIS do DELETE.
  let leiturasDeVinculo = 0;
  await page.route('**/rest/v1/espaco_membros*', async (route) => {
    leiturasDeVinculo += 1;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        { usuario_id: USUARIO_MOCK, papel: 'membro', cargo_id: CARGO_DIRETOR.id, setor_id: null, ativo: true },
      ]),
    });
  });
  await page.route('**/rest/v1/cargos*', async (route) => {
    if (route.request().method() === 'DELETE') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([{ id: CARGO_ANALISTA.id }]),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([CARGO_ANALISTA, CARGO_DIRETOR]),
    });
  });

  await page.goto('/__preview/empresa-hierarquia');
  await page.getByRole('tab', { name: 'Cargos' }).click();
  await page.getByRole('button', { name: 'Analista' }).click();
  await expect(page.getByRole('button', { name: 'Apagar cargo' })).toBeVisible();

  const antes = leiturasDeVinculo;
  await page.getByRole('button', { name: 'Apagar cargo' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Apagar cargo' }).click();

  await expect.poll(() => leiturasDeVinculo).toBeGreaterThan(antes);
});

test('EditorDeCargo desabilita verbos fora do alcance de um gerente delegado (mirror completo da 0045)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await interceptarRest(page, 'cargos', [CARGO_ANALISTA, CARGO_DIRETOR]);
  await interceptarRest(page, 'espaco_membros', [
    { usuario_id: USUARIO_MOCK, papel: 'membro', cargo_id: CARGO_DIRETOR.id, setor_id: null, ativo: true },
  ]);
  await interceptarRest(page, 'rpc/membros_do_espaco', [
    { usuario_id: USUARIO_MOCK, nome: 'Diretor Teste', avatar_url: null, papel: 'membro' },
  ]);

  await page.goto('/__preview/empresa-hierarquia');
  await page.getByRole('tab', { name: 'Cargos' }).click();
  await page.getByRole('button', { name: 'Analista' }).click();

  // O diretor delegado NÃO tem `apagar_lancamento` -- o checkbox correspondente
  // fica desabilitado, para a tela nunca oferecer marcar um verbo que a 0045
  // (`permissoes <@ verbos_do_meu_cargo`) recusaria no próximo Salvar.
  await expect(page.getByLabel('Apagar lançamento')).toBeDisabled();
  // O que ele TEM continua editável -- `lancar` está nos verbos do diretor.
  await expect(page.getByLabel('Lançar despesa e receita')).toBeEnabled();
});

// ── Escopo: o quarto eixo (0047, achado Critical da revisão final) ─────────
// O `CARGO_DIRETOR` acima tem escopo `tudo`, o mais largo que existe — dele
// não dá para alargar nada, e por isso nenhum teste desta suíte pegava o
// buraco. Um delegado de escopo `setor` tem um degrau ACIMA para tentar
// alcançar, e é ele que os dois testes abaixo usam.

const CARGO_GERENTE_SETOR = {
  id: '66666666-6666-4666-8666-666666666666',
  nome: 'Gerente Comercial',
  escopo: 'setor',
  nivel: 3,
  permissoes: ['lancar', 'gerir_cargos'],
};

async function comoGerenteDeSetor(page: import('playwright/test').Page) {
  await interceptarRest(page, 'espaco_membros', [
    { usuario_id: USUARIO_MOCK, papel: 'membro', cargo_id: CARGO_GERENTE_SETOR.id, setor_id: SETOR_COMERCIAL.id, ativo: true },
  ]);
  await interceptarRest(page, 'rpc/membros_do_espaco', [
    { usuario_id: USUARIO_MOCK, nome: 'Gerente Teste', avatar_url: null, papel: 'membro' },
  ]);
}

test('EditorDeCargo desabilita o escopo mais largo que o de um gerente delegado (mirror da 0047)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await interceptarRest(page, 'cargos', [CARGO_ANALISTA, CARGO_GERENTE_SETOR]);
  await comoGerenteDeSetor(page);

  await page.goto('/__preview/empresa-hierarquia');
  await page.getByRole('tab', { name: 'Cargos' }).click();
  await page.getByRole('button', { name: 'Analista' }).click();

  // "toda a empresa" (`tudo`) é MAIS LARGO que o `setor` do gerente — a 0047
  // recusaria o Salvar, então a tela nem oferece a escolha.
  await expect(page.getByLabel('Vê os lançamentos de toda a empresa')).toBeDisabled();
  // Os dois que ele alcança continuam escolhíveis (`<=`, não `<`: empatar em
  // visibilidade não concede nada novo).
  await expect(page.getByLabel('Vê só os lançamentos do setor dela')).toBeEnabled();
  await expect(page.getByLabel('Vê só os lançamentos que ela mesma fez')).toBeEnabled();
});

test('GERENTE DELEGADO cria cargo: o POST leva "nivel" e "permissoes" explicitos, senao o RLS recusa 100% das vezes', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await comoGerenteDeSetor(page);

  let corpoPost: Record<string, unknown> | null = null;
  await page.route('**/rest/v1/cargos*', async (route) => {
    const req = route.request();
    if (req.method() === 'POST') {
      corpoPost = JSON.parse(req.postData() ?? '{}') as Record<string, unknown>;
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({ id: 'cargo-novo', nome: 'Assistente', escopo: 'proprios', nivel: 4, permissoes: [] }),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([CARGO_ANALISTA, CARGO_GERENTE_SETOR]),
    });
  });

  await page.goto('/__preview/empresa-hierarquia');
  await page.getByRole('tab', { name: 'Cargos' }).click();
  await page.getByRole('button', { name: 'Novo cargo' }).click();
  // `.first()`: o formulário inline de criação e o `EditorDeCargo` do cargo
  // já selecionado usam o MESMO rótulo "Nome do cargo" e convivem na tela — o
  // da criação é o da coluna da esquerda, renderizada antes.
  await page.getByLabel('Nome do cargo').first().fill('Assistente');
  await page.getByRole('button', { name: 'Salvar cargo' }).click();

  await expect.poll(() => corpoPost).not.toBeNull();
  // Sem `nivel` explícito, o default do banco (5, do backfill conservador da
  // 0044) empataria com o nível do gerente e `nivel > meu_nivel` recusaria
  // TODA criação por delegação. Sem `permissoes` explícitas, o default da
  // 0030 traz três verbos e a contenção `permissoes <@` recusaria qualquer
  // gerente que não tenha os três (Important 1 da revisão final).
  expect(corpoPost).toMatchObject({ nome: 'Assistente', nivel: 4, permissoes: [] });
});

// ── atualizarCargo: consumidor real, com sucesso E falha visíveis ──────────
// Achados Importante 5 e 6 da revisão da Task 7: `atualizarCargo`
// (`lib/services/hierarquia.ts`) nunca teve consumidor nem teste antes desta
// task, e o comentário dela prometia algo que o `.single()` não faz (0
// linhas vira erro PGRST116, não um retorno mudo). Os dois testes abaixo
// exercitam o consumidor de verdade (o botão Salvar do `EditorDeCargo`),
// nos dois sentidos: sucesso mostra confirmação, falha mostra erro — nenhum
// dos dois em silêncio.

test('atualizarCargo: Salvar de fato atualiza o cargo, e a tela confirma', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  let corpoPatch: Record<string, unknown> | null = null;
  await page.route('**/rest/v1/cargos*', async (r) => {
    if (r.request().method() === 'PATCH') {
      corpoPatch = JSON.parse(r.request().postData() ?? '{}') as Record<string, unknown>;
      await r.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ...CARGO_ANALISTA, nome: 'Analista Sênior' }),
      });
      return;
    }
    await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([CARGO_ANALISTA]) });
  });

  await abrirCargosEclicarAnalista(page);
  await page.getByLabel('Nome do cargo').fill('Analista Sênior');
  await page.getByRole('button', { name: 'Salvar' }).click();

  await expect(page.locator('[data-avisos] [role="status"]')).toContainText('Cargo atualizado');
  expect(corpoPatch).toMatchObject({ nome: 'Analista Sênior' });
});

// ── Grau (Task 6) ─────────────────────────────────────────────────────────
// Achado Important da revisão: o campo "Grau" ganhou implementação sem
// nenhum teste cobrindo o que ele muda de comportamento — o Salvar precisa
// habilitar sozinho quando só o Grau muda (nivelMudou), o valor precisa
// chegar no PATCH de verdade (nivel não pode ficar preso ao estado local),
// e o `min` do input precisa espelhar `nivelMinimo` (a defesa visual da
// policy 0045, mesmo a de verdade sendo o RLS).

test('atualizarCargo: mudar so o Grau habilita Salvar e manda "nivel" no PATCH; o campo respeita nivelMinimo', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  let corpoPatch: Record<string, unknown> | null = null;
  await page.route('**/rest/v1/cargos*', async (r) => {
    if (r.request().method() === 'PATCH') {
      corpoPatch = JSON.parse(r.request().postData() ?? '{}') as Record<string, unknown>;
      await r.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ...CARGO_ANALISTA, nivel: 3 }),
      });
      return;
    }
    await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([CARGO_ANALISTA]) });
  });

  await abrirCargosEclicarAnalista(page);

  const botaoSalvar = page.getByRole('button', { name: 'Salvar' });
  await expect(botaoSalvar).toBeDisabled(); // nada mudou ainda

  const campoGrau = page.getByLabel('Grau');
  // `nivelMinimo={1}` é o placeholder provisório de HierarquiaPage.tsx
  // (Tarefa 7 troca por `meuNivel + 1`/1 conforme quem está logado) — o
  // `min` do input tem de espelhar o que a página passa, seja qual for.
  await expect(campoGrau).toHaveAttribute('min', '1');

  await campoGrau.fill('3');
  await expect(botaoSalvar).toBeEnabled(); // só o Grau mudou — nivelMudou sozinho habilita

  await botaoSalvar.click();

  await expect(page.locator('[data-avisos] [role="status"]')).toContainText('Cargo atualizado');
  expect(corpoPatch).toMatchObject({ nivel: 3 });
});

test('atualizarCargo: uma falha (PGRST116, o "0 linhas" que o .single() transforma em erro) NAO fica em silencio', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.route('**/rest/v1/cargos*', async (r) => {
    if (r.request().method() === 'PATCH') {
      // O caso que o comentário de `atualizarCargo` (lib/services/hierarquia.ts)
      // agora descreve corretamente: 0 linhas visíveis ao chamador vira ESTE
      // erro, não um retorno mudo — e quem chama (EditorDeCargo) precisa
      // mostrar isso, não engolir.
      await r.fulfill({
        status: 406,
        contentType: 'application/json',
        body: JSON.stringify({
          code: 'PGRST116',
          message: 'JSON object requested, multiple (or no) rows returned',
        }),
      });
      return;
    }
    await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([CARGO_ANALISTA]) });
  });

  await abrirCargosEclicarAnalista(page);
  await page.getByLabel('Nome do cargo').fill('Analista Sênior');
  await page.getByRole('button', { name: 'Salvar' }).click();

  await expect(page.getByRole('alert')).toBeVisible(); // mantém — âncora positiva já existente
  await expect(page.locator('[data-avisos] [role="status"]')).toHaveCount(0);
});

// ── Zero cargos não pode esconder o gatilho de criação (rodada 2, achado 1) ─
// Produção tem 0 cargos criados hoje (ROADMAP-EMPRESA.md, PARTE 2) — é
// literalmente o estado em que o dono vai encontrar esta tela na demonstração
// de 25/08. "Nos dois sentidos", como o achado pede: dono com zero cargos
// PRECISA do gatilho; não-dono sem nenhum cargo ao alcance NÃO pode ter um
// (cargos_insert, 0030, é privilégio do dono).

test('DONO com ZERO cargos ve o gatilho "Novo cargo" e consegue abrir o formulario', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await interceptarRest(page, 'cargos', []); // o estado real de produção hoje.
  await page.goto('/__preview/empresa-hierarquia');
  await page.getByRole('tab', { name: 'Cargos' }).click();

  await expect(page.getByText(/Nenhum cargo cadastrado ainda/i)).toBeVisible();
  await page.getByRole('button', { name: 'Novo cargo' }).click();
  await expect(page.getByLabel('Nome do cargo')).toBeVisible();
});

test('NAO-dono sem NENHUM cargo ao alcance ve a mensagem e NAO ve o gatilho de criar cargo', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  // Existe cargo no espaço (CARGO_ANALISTA, escopo `setor`), mas o viewer não
  // tem cargo nenhum (`cargo_id: null` → `meuCargo = null`, o caso mais
  // restrito de `cargoNaoMaiorQue`) — `todos.length > 0` e `visiveis.length
  // === 0` ao mesmo tempo, o ramo que este teste existe para cobrir.
  await interceptarRest(page, 'cargos', [CARGO_ANALISTA]);
  await interceptarRest(page, 'espaco_membros', [
    { usuario_id: USUARIO_MOCK, papel: 'membro', cargo_id: null, setor_id: null, ativo: true },
  ]);
  await page.goto('/__preview/empresa-hierarquia');
  await page.getByRole('tab', { name: 'Cargos' }).click();

  await expect(page.getByText('Você não tem nenhum cargo ao seu alcance para ver aqui.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Novo cargo' })).toHaveCount(0);
});

test('NAO-dono SEM setor definido: a contagem nao inventa "seu setor" (achado 3, rodada 2)', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await interceptarRest(page, 'espaco_membros', [
    { usuario_id: USUARIO_MOCK, papel: 'membro', cargo_id: null, setor_id: null, ativo: true },
    { usuario_id: 'outro-sem-setor', papel: 'membro', cargo_id: null, setor_id: null, ativo: true },
  ]);
  await interceptarRest(page, 'rpc/membros_do_espaco', [
    { usuario_id: USUARIO_MOCK, nome: 'Gerente Sem Setor', avatar_url: null, papel: 'membro' },
    { usuario_id: 'outro-sem-setor', nome: 'Colega Sem Setor', avatar_url: null, papel: 'membro' },
  ]);

  await page.goto('/__preview/empresa-hierarquia');

  await expect(page.getByText('2 pessoas têm acesso, sem setor definido.')).toBeVisible();
  await expect(page.getByText('2 pessoas têm acesso no seu setor.')).toHaveCount(0);
});

// ── Trocar cargo/setor de quem já está dentro (Task 6, achado C2) ──────────
// A migration 0035 abriu o único caminho de escrita que faltava. Os testes
// abaixo provam a ponta de UI: o `<select>` de `LinhaDeMembro`
// (`PessoasPage.tsx`) chama `definir_cargo_do_membro` com o corpo certo, a
// tela reflete a troca depois do refetch, quem NÃO é dono nunca vê o
// controle (a RPC recusaria com 42501 de qualquer forma — não oferecer o
// que o servidor recusa, mesmo princípio da seção 8), e uma falha mostra
// `role="alert"`, nunca silêncio.

test('DONO troca o cargo/setor de um colega -- a RPC recebe o corpo certo e a tela reflete a troca', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await interceptarRest(page, 'setores', [SETOR_COMERCIAL, SETOR_FINANCEIRO]);
  await interceptarRest(page, 'cargos', [CARGO_ANALISTA, CARGO_GERENTE]);

  // Mock COM ESTADO: a RPC (abaixo) atualiza esta lista, e o refetch que a
  // invalidação de `useDefinirCargoDoMembro` dispara lê o valor JÁ trocado —
  // é o que prova que a tela reflete a mutação, não só que a rede foi chamada.
  const membros: Record<string, unknown>[] = [
    { usuario_id: USUARIO_MOCK, papel: 'dono', cargo_id: null, setor_id: null, ativo: true },
    { usuario_id: 'colega-comercial', papel: 'membro', cargo_id: null, setor_id: SETOR_COMERCIAL.id, ativo: true },
  ];
  await page.route('**/rest/v1/espaco_membros*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(membros) }),
  );
  await interceptarRest(page, 'rpc/membros_do_espaco', [
    { usuario_id: USUARIO_MOCK, nome: 'Dona Teste', avatar_url: null, papel: 'dono' },
    { usuario_id: 'colega-comercial', nome: 'Carla Comercial', avatar_url: null, papel: 'membro' },
  ]);

  let corpo: Record<string, unknown> | null = null;
  await page.route('**/rest/v1/rpc/definir_cargo_do_membro*', async (route) => {
    corpo = JSON.parse(route.request().postData() ?? '{}') as Record<string, unknown>;
    const alvo = membros.find((m) => m.usuario_id === corpo?.p_usuario);
    if (alvo) {
      alvo.cargo_id = corpo?.p_cargo ?? null;
      alvo.setor_id = corpo?.p_setor ?? null;
    }
    await route.fulfill({ status: 200, contentType: 'application/json', body: 'null' });
  });

  await page.goto('/__preview/empresa-hierarquia');
  // Fix round 1 (revisão da Tarefa 7): a DONA administra Carla, então esta
  // célula sempre foi o `<select>` (dedup da Task 6, intencional e já
  // aprovado) — o "Sem cargo atribuído" que este teste checava antes de
  // interagir era sempre a leitura de quem NÃO administra, que não é o caso
  // aqui. O placeholder "Sem cargo" (`value=""`) é o equivalente no
  // `<select>`.
  await expect(page.getByLabel('Trocar cargo de Carla Comercial')).toHaveValue('');

  await page.getByLabel('Trocar cargo de Carla Comercial').selectOption({ label: 'Analista' });

  // `toHaveValue` faz polling (auto-retry) — é o que prova o ciclo
  // mutação→invalidação→refetch, não só que `selectOption` mexeu no DOM na
  // hora: o `<select>` é CONTROLADO por `vinculo?.cargo_id` (a query), então
  // um re-render antes do refetch reverteria o valor de volta a "" se a
  // mutação não tivesse de fato acontecido no servidor mockado.
  await expect(page.getByLabel('Trocar cargo de Carla Comercial')).toHaveValue(CARGO_ANALISTA.id);

  expect(corpo).toMatchObject({
    p_espaco: USUARIO_MOCK,
    p_usuario: 'colega-comercial',
    p_cargo: CARGO_ANALISTA.id,
    p_setor: SETOR_COMERCIAL.id,
  });
});

test('quem NAO e dono nao ve o seletor de trocar cargo/setor -- nem na propria linha', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await interceptarRest(page, 'setores', [SETOR_COMERCIAL]);
  await interceptarRest(page, 'cargos', [CARGO_ANALISTA]);
  await interceptarRest(page, 'espaco_membros', [
    { usuario_id: USUARIO_MOCK, papel: 'membro', cargo_id: CARGO_ANALISTA.id, setor_id: SETOR_COMERCIAL.id, ativo: true },
    { usuario_id: 'colega-comercial', papel: 'membro', cargo_id: null, setor_id: SETOR_COMERCIAL.id, ativo: true },
  ]);
  await interceptarRest(page, 'rpc/membros_do_espaco', [
    { usuario_id: USUARIO_MOCK, nome: 'Gerente Teste', avatar_url: null, papel: 'membro' },
    { usuario_id: 'colega-comercial', nome: 'Carla Comercial', avatar_url: null, papel: 'membro' },
  ]);

  await page.goto('/__preview/empresa-hierarquia');

  await expect(page.getByText('Carla Comercial')).toBeVisible();
  // A RPC recusaria com 42501 de qualquer forma (só o dono muda cargo) -- não
  // oferecer o controle a quem o servidor recusaria.
  await expect(page.getByRole('combobox')).toHaveCount(0);
});

test('a troca de cargo FALHA e a tela mostra o erro -- nao fica em silencio', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await interceptarRest(page, 'setores', [SETOR_COMERCIAL]);
  await interceptarRest(page, 'cargos', [CARGO_ANALISTA]);
  await interceptarRest(page, 'espaco_membros', [
    { usuario_id: USUARIO_MOCK, papel: 'dono', cargo_id: null, setor_id: null, ativo: true },
    { usuario_id: 'colega-comercial', papel: 'membro', cargo_id: null, setor_id: SETOR_COMERCIAL.id, ativo: true },
  ]);
  await interceptarRest(page, 'rpc/membros_do_espaco', [
    { usuario_id: USUARIO_MOCK, nome: 'Dona Teste', avatar_url: null, papel: 'dono' },
    { usuario_id: 'colega-comercial', nome: 'Carla Comercial', avatar_url: null, papel: 'membro' },
  ]);
  await page.route('**/rest/v1/rpc/definir_cargo_do_membro*', (route) =>
    route.fulfill({
      status: 403,
      contentType: 'application/json',
      body: JSON.stringify({ code: '42501', message: 'apenas o administrador da empresa muda cargo' }),
    }),
  );

  await page.goto('/__preview/empresa-hierarquia');
  await page.getByLabel('Trocar cargo de Carla Comercial').selectOption({ label: 'Analista' });

  await expect(page.getByRole('alert')).toBeVisible();
  // Fix round 1 (revisão da Tarefa 7): a DONA administra Carla, então esta
  // célula é o `<select>` (dedup da Task 6, intencional) -- "Sem cargo
  // atribuído" não é mais o que este caminho renderiza. A troca não "pegou"
  // na tela: sem invalidação (a RPC falhou, `mutateAsync` nunca resolveu), o
  // `<select>` CONTROLADO volta a refletir `vinculo?.cargo_id` (ainda
  // `null`) -- o placeholder "Sem cargo" (`value=""`).
  await expect(page.getByLabel('Trocar cargo de Carla Comercial')).toHaveValue('');
});

// ── Título explicando os estados nulos de Setor/Cargo (achado 1 da revisão) ─
// O Step 5.1 do brief da Task 6 não tinha chegado: o "—" de Setor e o "Sem
// cargo atribuído" precisam de `title` explicando a consequência -- sem
// isso, "faltou preencher" foi a primeira coisa que o dono estranhou ao
// abrir o próprio app (`docs/ROADMAP-EMPRESA.md`, PARTE 4). O texto de Cargo
// NÃO é o do brief ao pé da letra: o brief supunha "lança e edita só o que
// ela mesma fez", mas `0032:526-541` prova que sem `cargo_id` a pessoa fica
// MUDA (nenhum verbo, nenhuma visibilidade além da própria autoria) -- o
// title usa o comportamento real, não a frase antiga do brief.
test('celulas nulas de Setor e Cargo tem title explicando o estado -- achado 1 da revisao', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await interceptarRest(page, 'setores', [SETOR_COMERCIAL]);
  await interceptarRest(page, 'cargos', [CARGO_ANALISTA]);
  await interceptarRest(page, 'espaco_membros', [
    { usuario_id: USUARIO_MOCK, papel: 'dono', cargo_id: null, setor_id: null, ativo: true },
    { usuario_id: 'colega-sem-nada', papel: 'membro', cargo_id: null, setor_id: null, ativo: true },
  ]);
  await interceptarRest(page, 'rpc/membros_do_espaco', [
    { usuario_id: USUARIO_MOCK, nome: 'Dona Teste', avatar_url: null, papel: 'dono' },
    { usuario_id: 'colega-sem-nada', nome: 'Colega Sem Nada', avatar_url: null, papel: 'membro' },
  ]);

  await page.goto('/__preview/empresa-hierarquia');

  // Fix round 1 (revisão da Tarefa 7): a DONA administra "Colega Sem Nada",
  // então as duas células são `<select>` (dedup da Task 6, intencional) —
  // não há mais `<span>` nenhum para carregar o `title`. O `title`
  // explicativo (achado 1 desta mesma revisão) MUDOU DE LUGAR, não
  // desapareceu: os dois `<select>` de `LinhaDeMembro` (`PessoasPage.tsx`)
  // agora recebem o MESMO `title` que o `<span>` só-leitura sempre teve —
  // ver o "Fix round 1" no docblock de `LinhaDeMembro`.
  const linha = page.getByRole('row', { name: /Colega Sem Nada/ });
  await expect(linha.getByLabel('Trocar setor de Colega Sem Nada')).toHaveAttribute(
    'title',
    'Ninguém atribuiu esta pessoa a um setor ainda.',
  );
  await expect(linha.getByLabel('Trocar cargo de Colega Sem Nada')).toHaveAttribute(
    'title',
    'Sem cargo: esta pessoa ainda não pode lançar nem editar nada. Um cargo libera o acesso.',
  );

  // A linha do DONO nunca ganha esse title -- "Dono · vê e faz tudo" não
  // depende de cargo nenhum (0029/0032), então não há "estado nulo" para
  // explicar ali.
  const linhaDono = page.getByRole('row', { name: /Dona Teste/ });
  await expect(linhaDono.getByText('Dono · vê e faz tudo')).not.toHaveAttribute('title');
});

// ── Desligar/Religar (Task 8) ────────────────────────────────────────────────
// Migration 0036: `definir_ativo_do_membro`. Espelha os três testes da ação
// irmã da Task 6 acima (corpo da RPC + reflexo na tela; recorte por quem não
// é dono; erro que não fica em silêncio). Faltavam nesta suíte -- só as
// migrations (`migration-0036.spec.ts`) provavam a RPC; nenhum teste provava
// o CLIQUE, e "17 passed" nos testes acima era ausência de regressão, não
// cobertura do que nasceu na Task 8.

test('DONO desliga um colega -- a RPC recebe o corpo certo, a linha fica esmaecida e o botao vira Religar', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await interceptarRest(page, 'setores', [SETOR_COMERCIAL]);
  await interceptarRest(page, 'cargos', [CARGO_ANALISTA]);

  // Mock COM ESTADO, mesmo padrão do teste de troca de cargo acima: o
  // refetch que a invalidação de `useDefinirAtivoDoMembro` dispara lê o
  // `ativo` JÁ trocado -- é o que prova que a tela reflete a mutação, não só
  // que a rede foi chamada.
  const membros: Record<string, unknown>[] = [
    { usuario_id: USUARIO_MOCK, papel: 'dono', cargo_id: null, setor_id: null, ativo: true },
    { usuario_id: 'colega-comercial', papel: 'membro', cargo_id: CARGO_ANALISTA.id, setor_id: SETOR_COMERCIAL.id, ativo: true },
  ];
  await page.route('**/rest/v1/espaco_membros*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(membros) }),
  );
  await interceptarRest(page, 'rpc/membros_do_espaco', [
    { usuario_id: USUARIO_MOCK, nome: 'Dona Teste', avatar_url: null, papel: 'dono' },
    { usuario_id: 'colega-comercial', nome: 'Carla Comercial', avatar_url: null, papel: 'membro' },
  ]);

  let corpo: Record<string, unknown> | null = null;
  await page.route('**/rest/v1/rpc/definir_ativo_do_membro*', async (route) => {
    corpo = JSON.parse(route.request().postData() ?? '{}') as Record<string, unknown>;
    const alvo = membros.find((m) => m.usuario_id === corpo?.p_usuario);
    if (alvo) alvo.ativo = corpo?.p_ativo;
    await route.fulfill({ status: 200, contentType: 'application/json', body: 'null' });
  });

  await page.goto('/__preview/empresa-hierarquia');

  const linhaCarla = page.getByRole('row', { name: /Carla Comercial/ });
  const linhaDona = page.getByRole('row', { name: /Dona Teste/ });

  // A linha do PRÓPRIO dono nunca ganha o botão -- a RPC recusaria (22023,
  // ver o cabeçalho de `supabase/migrations/0036_desligar_membro.sql`).
  await expect(linhaDona.getByRole('button', { name: 'Desligar' })).toHaveCount(0);
  await expect(linhaDona.getByRole('button', { name: 'Religar' })).toHaveCount(0);

  await expect(linhaCarla.getByText('Ativa')).toBeVisible();
  const botao = linhaCarla.getByRole('button', { name: 'Desligar' });
  // "Desligar não apaga" -- o texto que o brief exige (Step 5) vive no
  // `title`, mesmo precedente de `tituloDoSetor`/`tituloDoCargo` nesta
  // mesma tela.
  await expect(botao).toHaveAttribute(
    'title',
    'Desligar não apaga — os lançamentos permanecem com a autoria de quem lançou.',
  );
  // Antes do clique, a linha NÃO está esmaecida -- `getComputedStyle`, não
  // `className` (`cn()` não usa tailwind-merge; comparar classe não prova
  // estilo aplicado).
  expect(await linhaCarla.evaluate((el) => getComputedStyle(el).opacity)).toBe('1');

  await botao.click();

  // `click()` só espera o evento do DOM, não a promessa assíncrona que
  // `alternarAtivo` dispara (`mutateAsync` → rede → invalidação → refetch)
  // -- por isso a asserção que ESPERA (`toBeVisible`, com polling) vem antes
  // da leitura síncrona de `corpo` logo abaixo, mesmo cuidado do teste de
  // troca de cargo acima.
  await expect(linhaCarla.getByText('Desligada')).toBeVisible();
  await expect(linhaCarla.getByRole('button', { name: 'Religar' })).toBeVisible();
  await expect(linhaCarla.getByRole('button', { name: 'Desligar' })).toHaveCount(0);

  // Depois do clique, a linha fica esmaecida -- opacity-55 é `.55` de
  // verdade no CSS compilado (Tailwind v4; conferido em `dist/*.css`), não
  // só uma classe presente sem efeito.
  expect(await linhaCarla.evaluate((el) => getComputedStyle(el).opacity)).toBe('0.55');

  expect(corpo).toMatchObject({
    p_espaco: USUARIO_MOCK,
    p_usuario: 'colega-comercial',
    p_ativo: false,
  });
});

test('quem NAO e dono nao ve o botao Desligar/Religar -- nem na propria linha, nem na de um colega', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await interceptarRest(page, 'setores', [SETOR_COMERCIAL]);
  await interceptarRest(page, 'cargos', [CARGO_ANALISTA]);
  await interceptarRest(page, 'espaco_membros', [
    { usuario_id: USUARIO_MOCK, papel: 'membro', cargo_id: CARGO_ANALISTA.id, setor_id: SETOR_COMERCIAL.id, ativo: true },
    { usuario_id: 'colega-comercial', papel: 'membro', cargo_id: null, setor_id: SETOR_COMERCIAL.id, ativo: true },
  ]);
  await interceptarRest(page, 'rpc/membros_do_espaco', [
    { usuario_id: USUARIO_MOCK, nome: 'Gerente Teste', avatar_url: null, papel: 'membro' },
    { usuario_id: 'colega-comercial', nome: 'Carla Comercial', avatar_url: null, papel: 'membro' },
  ]);

  await page.goto('/__preview/empresa-hierarquia');

  await expect(page.getByText('Carla Comercial')).toBeVisible();
  // A RPC recusaria com 42501 de qualquer forma (só o dono desliga/religa)
  // -- não oferecer o controle a quem o servidor recusaria, mesmo princípio
  // da seção 8 do brief da Task 7 já provado para o seletor de cargo/setor.
  await expect(page.getByRole('button', { name: 'Desligar' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Religar' })).toHaveCount(0);
});

test('desligar FALHA e a tela mostra o erro -- nao fica em silencio, a situacao nao muda', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await interceptarRest(page, 'setores', [SETOR_COMERCIAL]);
  await interceptarRest(page, 'cargos', [CARGO_ANALISTA]);
  await interceptarRest(page, 'espaco_membros', [
    { usuario_id: USUARIO_MOCK, papel: 'dono', cargo_id: null, setor_id: null, ativo: true },
    { usuario_id: 'colega-comercial', papel: 'membro', cargo_id: null, setor_id: SETOR_COMERCIAL.id, ativo: true },
  ]);
  await interceptarRest(page, 'rpc/membros_do_espaco', [
    { usuario_id: USUARIO_MOCK, nome: 'Dona Teste', avatar_url: null, papel: 'dono' },
    { usuario_id: 'colega-comercial', nome: 'Carla Comercial', avatar_url: null, papel: 'membro' },
  ]);
  await page.route('**/rest/v1/rpc/definir_ativo_do_membro*', (route) =>
    route.fulfill({
      status: 403,
      contentType: 'application/json',
      body: JSON.stringify({ code: '42501', message: 'apenas o administrador da empresa desliga ou religa membros' }),
    }),
  );

  await page.goto('/__preview/empresa-hierarquia');
  const linhaCarla = page.getByRole('row', { name: /Carla Comercial/ });
  await linhaCarla.getByRole('button', { name: 'Desligar' }).click();

  await expect(page.getByRole('alert')).toBeVisible();
  // A situação não "pegou" na tela -- continua Ativa, o botão continua
  // "Desligar" (nunca virou "Religar" por engano).
  await expect(linhaCarla.getByText('Ativa')).toBeVisible();
  await expect(linhaCarla.getByRole('button', { name: 'Desligar' })).toBeVisible();
});
