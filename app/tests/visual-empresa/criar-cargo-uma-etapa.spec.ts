/**
 * Criar cargo em UMA ETAPA — redesign B, canvas `CriarCargo.dc.html`.
 *
 * ── O que este arquivo protege ─────────────────────────────────────────────
 * 1. **O cargo nasce com o que a pessoa escolheu**, não com o default do banco
 *    (`escopo: 'proprios'` + três verbos, 0030:80-87). Era o defeito de fluxo
 *    que o dono apontou: "criar um cargo para depois ter que clicar nele dnv
 *    para definir as coisas é estranho". A asserção é sobre o CORPO do POST,
 *    porque omitir `escopo`/`permissoes` é justamente o que reacende o default.
 * 2. **O grau vem da posição E pode ser mudado.** Duas faixas diferentes na
 *    mesma prova (senão um `nivel` constante passaria), mais a troca dentro do
 *    diálogo — que é o que permite criar num grau que ainda não existe.
 * 3. **⚠️ A TRAVA DO GRAU VALE PARA O VALOR ESCOLHIDO.** É o buraco que o
 *    fluxo de uma etapa abre: antes o grau era o da faixa e a trava valia por
 *    faixa; com o campo editável, um delegado do grau 3 abriria pela faixa 7
 *    (que ele alcança) e mudaria para 1. As três provas por MUTAÇÃO abaixo
 *    trocam só o cargo de quem olha.
 * 4. **A outorga.** Verbo que quem cria não tem, e escopo mais largo que o
 *    dele, não podem ser marcados — mirror da 0045/0047, o mesmo que
 *    `EditorDeCargo` já aplicava na edição e que a criação não tinha porque
 *    não havia o que escolher (mandava `permissoes: []`).
 * 5. **Piso de 44px e WCAG 2.5.3** dentro do diálogo.
 *
 * Dados: 2 setores; Diretora (grau 1), Gerente (grau 3) e Analista (grau 7).
 * O DELEGADO é o Gerente: `nivel = 3`, então `nivel > 3` — ele alcança 4 em
 * diante e NUNCA 1, 2 ou 3.
 */
import { expect, test, type Page } from 'playwright/test';
import { MODULOS } from '../../src/lib/permissoes';
import { interceptarPerfilAcesso, interceptarRest } from '../visual/helpers/mock-rest';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';

const EMPRESA_ID = 'empresa-criar-cargo-1etapa';
const DONO_ID = 'dono-criar-cargo-1etapa';
const DELEGADO_ID = 'delegado-criar-cargo-1etapa';

const SETOR_COMERCIAL = { id: 'setor-comercial-cc', nome: 'Comercial', cor: null, icone: null };
const SETOR_OPERACOES = { id: 'setor-operacoes-cc', nome: 'Operações', cor: null, icone: null };

const CARGO_DIRETORA = {
  id: 'cargo-diretora-cc',
  nome: 'Diretora',
  escopo: 'tudo',
  permissoes: ['lancar', 'anexar_nota', 'editar_proprio', 'gerir_pessoas', 'gerir_cargos'],
  nivel: 1,
};
/**
 * O cargo do DELEGADO. Repare no que ele NÃO tem: `anexar_nota` (verbo comum
 * que o default do banco marcaria) e escopo `tudo`. É isso que torna as travas
 * de outorga observáveis — com um cargo que tem tudo, elas passariam sem nunca
 * terem sido exercidas.
 */
const CARGO_GERENTE = {
  id: 'cargo-gerente-cc',
  nome: 'Gerente',
  escopo: 'setor',
  permissoes: ['lancar', 'editar_proprio', 'gerir_cargos', 'gerir_pessoas', 'gerir_categorias'],
  nivel: 3,
};
const CARGO_ANALISTA = {
  id: 'cargo-analista-cc',
  nome: 'Analista',
  escopo: 'proprios',
  permissoes: ['lancar'],
  nivel: 7,
};

test.beforeEach(async ({ page }) => {
  // Rede de contenção primeiro (LIFO: rota específica registrada depois vence).
  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await injetarSessaoFake(page, DONO_ID);
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [{ id: EMPRESA_ID, nome: 'Empresa Criar Cargo', pessoal: false }]);
  await page.route('**/rest/v1/rpc/espacos_onde_posso*', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([EMPRESA_ID]) }),
  );
  await interceptarRest(page, 'setores', [SETOR_COMERCIAL, SETOR_OPERACOES]);
  await interceptarRest(page, 'cargos', [CARGO_DIRETORA, CARGO_GERENTE, CARGO_ANALISTA]);
  await interceptarRest(page, 'espaco_membros', [
    { usuario_id: DONO_ID, papel: 'dono', cargo_id: null, setor_id: null, ativo: true },
  ]);
  await interceptarRest(page, 'rpc/membros_do_espaco', [
    { usuario_id: DONO_ID, nome: 'Dono Teste', avatar_url: null, papel: 'dono' },
  ]);
});

/** Captura os corpos de INSERT em `cargos` sem perder o GET da lista. */
async function capturarInsercoesDeCargo(page: Page, listaNoGet: unknown[]) {
  const corpos: Record<string, unknown>[] = [];
  await page.route('**/rest/v1/cargos*', (rota) => {
    const requisicao = rota.request();
    if (requisicao.method() === 'POST') {
      const cru: unknown = JSON.parse(requisicao.postData() ?? '{}');
      corpos.push((Array.isArray(cru) ? cru[0] : cru) as Record<string, unknown>);
      return rota.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({
          id: 'cargo-novo-cc',
          nome: 'Novo',
          escopo: 'proprios',
          permissoes: [],
          nivel: 4,
        }),
      });
    }
    return rota.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(listaNoGet),
    });
  });
  return corpos;
}

async function abrirGrade(page: Page) {
  await page.goto('/empresa/pessoas');
  await page.getByRole('button', { name: 'Grade' }).click();
  await expect(page.getByRole('button', { name: /Cargo Diretora, Grau 1,/ })).toBeVisible();
}

/**
 * Entra como o GERENTE (grau 3). `cargoDeQuemOlha` existe para as provas por
 * MUTAÇÃO: trocar SÓ este objeto é o que precisa deixar os testes de trava
 * vermelhos — se um deles continuar verde com o dono no lugar do delegado, ele
 * não estava alcançando a trava.
 */
async function entrarComoDelegado(page: Page, cargoDeQuemOlha = CARGO_GERENTE) {
  await injetarSessaoFake(page, DELEGADO_ID);
  await interceptarRest(page, 'cargos', [CARGO_DIRETORA, cargoDeQuemOlha, CARGO_ANALISTA]);
  await interceptarRest(page, 'espaco_membros', [
    {
      usuario_id: DELEGADO_ID,
      papel: 'membro',
      cargo_id: cargoDeQuemOlha.id,
      setor_id: SETOR_COMERCIAL.id,
      ativo: true,
    },
  ]);
  await interceptarRest(page, 'rpc/membros_do_espaco', [
    { usuario_id: DELEGADO_ID, nome: 'Delegado', avatar_url: null, papel: 'membro' },
  ]);
  await page.goto('/empresa/pessoas');
  await page.getByRole('button', { name: 'Grade' }).click();
  // Âncora: a grade do delegado desenhou mesmo.
  await expect(page.getByRole('button', { name: /Cargo Analista, Grau 7,/ })).toBeVisible();
}

// ── 1. O diálogo tem tudo, numa etapa ────────────────────────────────────────

/**
 * ⚠️ Reescrito na Task 12 (matriz por módulo, 23/09) sobre o teste original
 * ("...permissoes nos dois grupos"): os DOIS GRUPOS do canvas antigo
 * ("Lançamentos" / "Gestão e equipe") viraram uma linha por módulo de
 * `MODULOS`. A asserção nova prova MAIS, não menos — os DOZE módulos
 * nomeados, um a um, em vez de dois rótulos de grupo — e a contagem de
 * checkbox sobe de 19 para 27 porque esta fase (Hierarquia) já acrescentou os
 * oito `ver_<modulo>` a `PERMISSOES` antes desta tarefa (Task 1); o dialogo
 * sempre desenhou TODOS os verbos de `PERMISSOES`/`MODULOS`, então essa
 * contagem já estava desatualizada antes da matriz existir.
 */
test('o dialogo abre com nome, grau, escopo e a matriz de permissoes por modulo', async ({ page }) => {
  await abrirGrade(page);
  await page.getByRole('button', { name: 'Cargo novo neste grau, Grau 3' }).click();

  const dialogo = page.getByRole('dialog', { name: 'Criar cargo' });
  await expect(dialogo).toBeVisible();

  // A pill diz DE ONDE veio — sem ela o grau pré-preenchido é um número solto.
  await expect(dialogo.getByText('da faixa do grau 3')).toBeVisible();

  await expect(dialogo.getByLabel('Nome do cargo')).toBeVisible();
  await expect(dialogo.getByLabel('Grau', { exact: true })).toHaveValue('3');

  // "O que ela vê" e "O que ela pode fazer", separados — a mesma régua que
  // `hierarquia.spec.ts` cobra no painel de edição.
  await expect(dialogo.getByRole('group', { name: /o que ela v/i })).toBeVisible();
  await expect(dialogo.getByRole('group', { name: /o que ela pode fazer/i })).toBeVisible();
  // Os DOZE módulos da matriz, nomeados um a um -- "Gestão e equipe" não
  // existe mais, era um catch-all sem hierarquia.
  for (const modulo of MODULOS) {
    await expect(dialogo.getByRole('rowheader', { name: modulo.rotulo })).toBeVisible();
  }
  await expect(dialogo.getByText('Gestão e equipe')).toHaveCount(0);
  // Os vinte e sete verbos, nenhum a mais -- a soma de `ver`+`acoes` de todo
  // `MODULOS` (11 módulos com `ver` + 16 ações, o módulo BASE sem "Ver").
  await expect(dialogo.getByRole('checkbox')).toHaveCount(27);

  // O botão NOMEIA o contexto — é o pedido do canvas (`:131`).
  await expect(dialogo.getByRole('button', { name: 'Criar cargo no grau 3' })).toBeVisible();
});

/**
 * O foco tem de cair no NOME, não no "Fechar" do cabeçalho. Sem a preferência
 * `data-foco-inicial` que `Dialog` consulta, o primeiro focável do painel é o X
 * — e um diálogo de formulário abriria com o foco no botão de desistir.
 */
test('o foco entra no campo de nome ao abrir, nao no botao Fechar', async ({ page }) => {
  await abrirGrade(page);
  await page.getByRole('button', { name: 'Cargo novo neste grau, Grau 3' }).click();
  await expect(page.getByRole('dialog', { name: 'Criar cargo' })).toBeVisible();

  const focado = await page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    return { tag: el?.tagName ?? null, rotulo: el?.getAttribute('aria-label') ?? null, id: el?.id ?? null };
  });
  const idDoNome = await page.getByLabel('Nome do cargo').getAttribute('id');
  expect(focado.tag, 'o foco não caiu num campo de texto').toBe('INPUT');
  expect(focado.id, 'o foco não caiu no campo de nome').toBe(idDoNome);
});

// ── 2. O cargo nasce COM O QUE FOI ESCOLHIDO ─────────────────────────────────

/**
 * A prova central do redesign. Antes, o POST saía SEM `escopo` e SEM
 * `permissoes` — e era essa ausência que acionava o default do banco
 * (0030:80-87), obrigando a reabrir o Painel de Cargo para configurar.
 *
 * O teste escolhe valores DIFERENTES do default nos dois eixos: escopo `setor`
 * (o default é `proprios`) e um conjunto de verbos que não é o trio padrão
 * (tira `anexar_nota`, põe `gerir_categorias`). Se alguém voltar a omitir os
 * campos, ou a mandar um conjunto fixo, as duas asserções reprovam.
 */
test('o cargo nasce com o escopo e as permissoes ESCOLHIDOS, nao com o default do banco', async ({
  page,
}) => {
  const criados = await capturarInsercoesDeCargo(page, [CARGO_DIRETORA, CARGO_GERENTE, CARGO_ANALISTA]);
  await abrirGrade(page);

  await page.getByRole('button', { name: 'Cargo novo neste grau, Grau 3' }).click();
  const dialogo = page.getByRole('dialog', { name: 'Criar cargo' });
  await dialogo.getByLabel('Nome do cargo').fill('Coordenador de Operações');
  // Clique no TEXTO da linha, não no `<input>`: os controles são `sr-only` e o
  // que recebe o dedo é o `<label>` inteiro (é ele que carrega o alvo de 44px).
  // Um `.check()` no input escondido é interceptado pelo `<span>` do desenho.
  await dialogo.getByText('Vê só os lançamentos do setor dela', { exact: true }).click();
  await dialogo.getByText('Anexar nota fiscal', { exact: true }).click();
  await dialogo.getByText('Criar e apagar categorias do setor', { exact: true }).click();

  await expect(dialogo.getByLabel('Vê só os lançamentos do setor dela')).toBeChecked();
  await expect(dialogo.getByLabel('Anexar nota fiscal')).not.toBeChecked();
  await expect(dialogo.getByLabel('Criar e apagar categorias do setor')).toBeChecked();

  await dialogo.getByRole('button', { name: 'Criar cargo no grau 3' }).click();

  await expect(dialogo).toHaveCount(0);
  expect(criados).toHaveLength(1);
  expect(criados[0]).toMatchObject({
    espaco_id: EMPRESA_ID,
    nome: 'Coordenador de Operações',
    nivel: 3,
    escopo: 'setor',
  });
  // A ordem é a de `PERMISSOES` (a mesma do enum `public.permissao_cargo`),
  // nunca a ordem de marcação -- `permissoes.spec.ts` cobra o enum.
  expect(criados[0].permissoes).toEqual(['lancar', 'editar_proprio', 'gerir_categorias']);
});

test('nome vazio e recusado ANTES da rede -- nenhum POST dispara', async ({ page }) => {
  const criados = await capturarInsercoesDeCargo(page, [CARGO_DIRETORA, CARGO_GERENTE, CARGO_ANALISTA]);
  await abrirGrade(page);

  await page.getByRole('button', { name: 'Cargo novo neste grau, Grau 3' }).click();
  const dialogo = page.getByRole('dialog', { name: 'Criar cargo' });
  await dialogo.getByRole('button', { name: 'Criar cargo no grau 3' }).click();

  await expect(dialogo.getByRole('alert')).toContainText('Informe o nome do cargo.');
  await expect(dialogo, 'o diálogo fechou com o nome vazio').toBeVisible();
  expect(criados, 'um POST saiu com nome vazio').toHaveLength(0);
});

// ── 3. O grau vem da posição E é editável ────────────────────────────────────

/**
 * Duas metades na mesma prova, e as duas são necessárias:
 *  - a faixa 1 manda 1 e a faixa 7 manda 7 (senão um `nivel` constante em
 *    qualquer lugar do código passaria);
 *  - a terceira criação MUDA o grau dentro do diálogo para 4, que não é faixa
 *    nenhuma da fixture — é o "criar num grau que ainda não existe" que o dono
 *    pediu ("só tem 2 graus, não tem onde criar mais").
 */
test('o grau vem da faixa de origem e PODE ser mudado -- inclusive para um grau que nao existe', async ({
  page,
}) => {
  const criados = await capturarInsercoesDeCargo(page, [CARGO_DIRETORA, CARGO_GERENTE, CARGO_ANALISTA]);
  await abrirGrade(page);

  await page.getByRole('button', { name: 'Cargo novo neste grau, Grau 1' }).click();
  await page.getByLabel('Nome do cargo').fill('Presidente');
  await page.getByRole('button', { name: 'Criar cargo no grau 1' }).click();
  await expect(page.getByRole('dialog', { name: 'Criar cargo' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Cargo novo neste grau, Grau 7' }).click();
  await page.getByLabel('Nome do cargo').fill('Assistente');
  await page.getByRole('button', { name: 'Criar cargo no grau 7' }).click();
  await expect(page.getByRole('dialog', { name: 'Criar cargo' })).toHaveCount(0);

  // A terceira: abre pela faixa 7 e TROCA para 4 -- um grau que a matriz não
  // tem. O rótulo do botão acompanha, que é como quem clica sabe o que vai
  // acontecer.
  await page.getByRole('button', { name: 'Cargo novo neste grau, Grau 7' }).click();
  await page.getByLabel('Nome do cargo').fill('Coordenador');
  await page.getByLabel('Grau', { exact: true }).fill('4');
  await page.getByRole('button', { name: 'Criar cargo no grau 4' }).click();
  await expect(page.getByRole('dialog', { name: 'Criar cargo' })).toHaveCount(0);

  expect(criados).toHaveLength(3);
  expect(criados[0]).toMatchObject({ nome: 'Presidente', nivel: 1 });
  expect(criados[1]).toMatchObject({ nome: 'Assistente', nivel: 7 });
  expect(criados[2]).toMatchObject({ nome: 'Coordenador', nivel: 4 });
});

/** O stepper anda nos dois sentidos e o rótulo do botão acompanha o valor. */
test('o stepper muda o grau, e o botao de confirmar renomeia junto', async ({ page }) => {
  await abrirGrade(page);
  await page.getByRole('button', { name: 'Cargo novo neste grau, Grau 3' }).click();
  const dialogo = page.getByRole('dialog', { name: 'Criar cargo' });

  await dialogo.getByRole('button', { name: 'Cargo mais fraco' }).click();
  await expect(dialogo.getByLabel('Grau', { exact: true })).toHaveValue('4');
  await expect(dialogo.getByRole('button', { name: 'Criar cargo no grau 4' })).toBeVisible();

  await dialogo.getByRole('button', { name: 'Cargo mais forte' }).click();
  await expect(dialogo.getByLabel('Grau', { exact: true })).toHaveValue('3');
  await expect(dialogo.getByRole('button', { name: 'Criar cargo no grau 3' })).toBeVisible();
});

// ── 4. ⚠️ A TRAVA DO GRAU, CONTRA O VALOR ESCOLHIDO ──────────────────────────

/**
 * ⚠️ **O buraco que o grau editável abre, e a prova de que ele está fechado.**
 *
 * O delegado é o Gerente (grau 3), então `nivel > 3`: ele alcança 4 em diante.
 * Ele abre o diálogo pela faixa 7 — a única que a grade lhe oferece — e tenta
 * mudar o grau para 1. Se a trava valesse só para o grau DA ORIGEM (como valia
 * antes deste redesign), o servidor responderia 42501 e o usuário levaria um
 * erro no lugar de nunca ter tido a opção.
 *
 * PROVA POR MUTAÇÃO, medida em 29/08 (duas, da mais fraca para a decisiva):
 *
 *  - `entrarComoDelegado(page, CARGO_DIRETORA)` — quem olha passa a ter
 *    `nivel: 1`, e o piso desce de 4 para 2. Vermelho: *Received string:
 *    "Grau fora do seu alcance: você só cria cargo a partir do grau **2**."*
 *    Prova que o piso é DERIVADO de quem olha, não escrito na tela.
 *  - `entrarComoDelegado(page, { ...CARGO_GERENTE, nivel: 0 })` — o MESMO
 *    cargo, só que um degrau acima; o piso vira 1 e o grau 1 passa a ser
 *    legítimo. Vermelho: *waiting for ... getByRole('alert') — element(s) not
 *    found*: o aviso some inteiro, o botão fica habilitado e o POST sai. É a
 *    mutação decisiva — mata as três asserções pelo motivo exato pelo qual
 *    elas existem.
 */
test('TRAVA: o delegado do grau 3 nao consegue ESCOLHER o grau 1, mesmo abrindo pela faixa 7', async ({
  page,
}) => {
  // ⚠️ A captura vem DEPOIS de `entrarComoDelegado`: `page.route` é LIFO, e a
  // rota de `cargos` que aquele helper registra venceria esta se viesse depois.
  await entrarComoDelegado(page);
  const criados = await capturarInsercoesDeCargo(page, [CARGO_DIRETORA, CARGO_GERENTE, CARGO_ANALISTA]);

  await page.getByRole('button', { name: 'Cargo novo neste grau, Grau 7' }).click();
  const dialogo = page.getByRole('dialog', { name: 'Criar cargo' });
  await dialogo.getByLabel('Nome do cargo').fill('Tentativa');

  // O campo digitável é o caminho mais curto para pedir o que o servidor nega.
  await dialogo.getByLabel('Grau', { exact: true }).fill('1');

  await expect(
    dialogo.getByRole('alert'),
    'a UI aceitou em silêncio um grau que a 0045 recusa',
  ).toContainText('você só cria cargo a partir do grau 4');
  await expect(
    dialogo.getByRole('button', { name: /^Criar cargo no grau/ }),
    'o botão de confirmar continuou ativo com um grau fora do alcance',
  ).toBeDisabled();

  // E nada foi ao servidor -- a asserção que importa de verdade.
  expect(criados, 'um POST saiu com um grau fora do alcance de quem olha').toHaveLength(0);
});

/**
 * A outra metade da MESMA trava: o piso, no stepper. "De preferência sem
 * conseguir escolher" — o botão "mais forte" não anda abaixo do grau 4 porque
 * pergunta ao predicado se o valor que ele PRODUZIRIA é permitido.
 *
 * PROVA POR MUTAÇÃO: a mesma troca de `CARGO_GERENTE` por `CARGO_DIRETORA`
 * deixa o botão habilitado no grau 4 e as duas asserções reprovam.
 */
test('TRAVA: o stepper do delegado para no grau 4 -- o piso da 0045, nao um numero escrito na tela', async ({
  page,
}) => {
  await entrarComoDelegado(page);

  await page.getByRole('button', { name: 'Cargo novo neste grau, Grau 7' }).click();
  const dialogo = page.getByRole('dialog', { name: 'Criar cargo' });
  const campo = dialogo.getByLabel('Grau', { exact: true });
  const maisForte = dialogo.getByRole('button', { name: 'Cargo mais forte' });

  // 7 → 6 → 5 → 4, e para.
  for (const esperado of ['6', '5', '4']) {
    await expect(maisForte).toBeEnabled();
    await maisForte.click();
    await expect(campo).toHaveValue(esperado);
  }
  await expect(maisForte, 'o stepper deixou descer abaixo do piso da 0045').toBeDisabled();
  // O `min` é o espelho VISUAL da mesma régua.
  await expect(campo).toHaveAttribute('min', '4');
});

/**
 * O DONO é a âncora positiva das duas travas acima: sem ela, "o botão está
 * desabilitado" passaria igual se o stepper estivesse quebrado para todo mundo.
 */
test('o DONO nao tem piso: o stepper desce ate o grau 1', async ({ page }) => {
  await abrirGrade(page);
  await page.getByRole('button', { name: 'Cargo novo neste grau, Grau 3' }).click();
  const dialogo = page.getByRole('dialog', { name: 'Criar cargo' });
  const campo = dialogo.getByLabel('Grau', { exact: true });

  await dialogo.getByRole('button', { name: 'Cargo mais forte' }).click();
  await dialogo.getByRole('button', { name: 'Cargo mais forte' }).click();
  await expect(campo).toHaveValue('1');
  await expect(dialogo.getByRole('button', { name: 'Cargo mais forte' })).toBeDisabled();
  await expect(campo).toHaveAttribute('min', '1');
  await expect(dialogo.getByRole('alert')).toHaveCount(0);
});

// ── 5. A outorga: nem verbo nem escopo além do de quem cria ──────────────────

/**
 * A trava de outorga na CRIAÇÃO — que não existia antes deste diálogo porque
 * não havia o que escolher (o delegado mandava `permissoes: []`).
 *
 * PROVA POR MUTAÇÃO: troque `CARGO_GERENTE` por `CARGO_DIRETORA` (que tem
 * `anexar_nota` e escopo `tudo`). Os dois `toBeDisabled` reprovam, porque quem
 * olha passa a alcançar os dois.
 */
test('TRAVA: verbo e escopo fora do alcance de quem cria nao podem ser marcados', async ({ page }) => {
  await entrarComoDelegado(page);
  await page.getByRole('button', { name: 'Cargo novo neste grau, Grau 7' }).click();
  const dialogo = page.getByRole('dialog', { name: 'Criar cargo' });

  // O Gerente NÃO tem `anexar_nota` -- a contenção `permissoes <@` da 0045
  // recusaria um cargo com ele.
  await expect(
    dialogo.getByLabel('Anexar nota fiscal'),
    'a criação ofereceu um verbo que quem cria não tem',
  ).toBeDisabled();
  // ...e por isso ele também não vem MARCADO de partida, senão o POST sairia
  // com um verbo fora do alcance sem ninguém ter clicado em nada.
  await expect(dialogo.getByLabel('Anexar nota fiscal')).not.toBeChecked();
  // Os que ele tem continuam escolhíveis -- âncora positiva.
  await expect(dialogo.getByLabel('Lançar despesa e receita')).toBeEnabled();

  // Escopo: o Gerente vê `setor`, então `tudo` é mais largo (0047).
  await expect(
    dialogo.getByLabel('Vê os lançamentos de toda a empresa'),
    'a criação ofereceu um escopo mais largo que o de quem cria',
  ).toBeDisabled();
  await expect(dialogo.getByLabel('Vê só os lançamentos do setor dela')).toBeEnabled();
});

/**
 * O corolário do teste acima no CORPO do POST: um delegado sem `anexar_nota`
 * cria um cargo sem `anexar_nota`, sem ter mexido em nada. Antes do redesign
 * isso era garantido por `permissoes: []` (nasce mudo); agora é garantido pelo
 * filtro dos verbos de partida contra os de quem cria.
 */
test('o delegado cria com os verbos de partida INTERSECTADOS com os dele', async ({ page }) => {
  // Ver o comentário de ordem de rotas no teste da trava acima.
  await entrarComoDelegado(page);
  const criados = await capturarInsercoesDeCargo(page, [CARGO_DIRETORA, CARGO_GERENTE, CARGO_ANALISTA]);

  await page.getByRole('button', { name: 'Cargo novo neste grau, Grau 7' }).click();
  await page.getByLabel('Nome do cargo').fill('Auxiliar');
  await page.getByRole('button', { name: 'Criar cargo no grau 7' }).click();
  await expect(page.getByRole('dialog', { name: 'Criar cargo' })).toHaveCount(0);

  expect(criados).toHaveLength(1);
  // `anexar_nota` fica de fora: o Gerente não o tem. `escopo` sai no mais
  // estreito, que é o padrão de abertura do diálogo.
  expect(criados[0].permissoes).toEqual(['lancar', 'editar_proprio']);
  expect(criados[0]).toMatchObject({ nivel: 7, escopo: 'proprios' });
});

// ── 6. Piso de 44px e WCAG 2.5.3 dentro do diálogo ───────────────────────────

/**
 * O piso de dedo vale dentro do diálogo como vale no resto de
 * `[data-hierarquia]`. O "Fechar" do cabeçalho fica de fora da varredura: ele é
 * do `Dialog` compartilhado (36px em TODOS os diálogos do app desde sempre),
 * não uma superfície que esta tarefa acrescentou — mexer nele mudaria sete
 * telas de uma vez, e isso é outra tarefa.
 */
test('todo alvo do dialogo respeita o piso de 44px', async ({ page }) => {
  await abrirGrade(page);
  await page.getByRole('button', { name: 'Cargo novo neste grau, Grau 3' }).click();
  await expect(page.getByRole('dialog', { name: 'Criar cargo' })).toBeVisible();

  const alvos = page.locator(
    '[role="dialog"] input:not([type="radio"]):not([type="checkbox"]), ' +
      '[role="dialog"] label, ' +
      '[role="dialog"] button:not([aria-label="Fechar"])',
  );
  const total = await alvos.count();
  // Âncora: 2 campos de texto (nome, grau) + 2 rótulos de campo ("Nome do
  // cargo", "Grau") + 3 linhas de escopo + 27 linhas de verbo (a matriz da
  // Task 12 continua um `<label>` por verbo -- só a hierarquia visual mudou)
  // + 2 setas do stepper + "Criar cargo no grau 3" + "Cancelar" = 38.
  // ⚠️ Esta contagem também é preço de verbo novo: a 0056 acrescentou
  // `gerir_contratos` e ela subiu de 21 para 22; a 0059 acrescentou `faturar` e
  // `creditar_fatura` e ela subiu de 22 para 24; a 0061 acrescentou
  // `parametrizar_fiscal` e `gerir_clientes` e ela subiu de 24 para 26; a 0063
  // acrescentou `atender_chamados` e `gerir_suporte` e ela subiu de 26 para 28;
  // a 0066 (fase Contas) acrescentou `baixar_titulo` e `conciliar_banco` e ela
  // subiu de 28 para 30; a fase Hierarquia (Task 1, 22/09) acrescentou os oito
  // `ver_<modulo>` e ela subiu de 30 para 38 -- sempre junto com o
  // `toHaveCount` do teste anterior. ⚠️ Este `.toBe()` guarda a contagem numa
  // VARIÁVEL: nenhum `grep` de `toHaveCount` o encontra, e foi assim que ele
  // quase ficou para trás (de novo na fase Suporte: o plano não o listou).
  // Quem acrescentar o 28º verbo mexe nas DUAS linhas deste arquivo.
  expect(total, 'o diálogo não desenhou os campos -- o teste perdeu o alvo').toBe(38);
  for (let i = 0; i < total; i += 1) {
    const alvo = alvos.nth(i);
    const nome =
      (await alvo.getAttribute('aria-label')) ?? (((await alvo.textContent()) ?? '').trim() || '(campo)');
    const caixa = await alvo.boundingBox();
    if (caixa === null) throw new Error(`alvo "${nome}" sem caixa tocável`);
    // Os `<label>` de CAMPO ("Nome do cargo", "Grau") são texto de rótulo, não
    // alvo: o campo que eles rotulam fica ao lado e é ele que mede. Os
    // `<label>` das linhas de escopo e permissão SÃO o alvo (o `<input>` é
    // `sr-only`), e esses entram na medição.
    if (nome === 'Grau' || nome === 'Nome do cargo') continue;
    expect(caixa.height, `alvo "${nome}" abaixo de 44px`).toBeGreaterThanOrEqual(44);
  }
});

/**
 * WCAG 2.5.3 "Label in Name": quem usa comando de voz fala o que LÊ na tela.
 * `jsx-a11y` não pega isso — é comparação de duas strings em runtime.
 */
test('todo botao do dialogo tem o texto visivel CONTIDO no nome acessivel (WCAG 2.5.3)', async ({
  page,
}) => {
  await abrirGrade(page);
  await page.getByRole('button', { name: 'Cargo novo neste grau, Grau 3' }).click();
  await expect(page.getByRole('dialog', { name: 'Criar cargo' })).toBeVisible();

  const pares = await page.locator('[role="dialog"] button').evaluateAll((els) =>
    els.map((el) => ({
      visivel: (el.textContent ?? '').replace(/\s+/g, ' ').trim(),
      acessivel: (el.getAttribute('aria-label') ?? el.textContent ?? '').replace(/\s+/g, ' ').trim(),
    })),
  );
  expect(pares.length, 'o diálogo não desenhou botão nenhum').toBeGreaterThanOrEqual(4);

  const problemas = pares
    .filter((p) => p.visivel !== '' && !p.acessivel.toLowerCase().includes(p.visivel.toLowerCase()))
    .map((p) => `visível "${p.visivel}" não cabe no acessível "${p.acessivel}"`);
  expect(problemas, 'WCAG 2.5.3: comando de voz pelo texto da tela não casaria').toEqual([]);
});

/**
 * O caso que saiu de `estados-hierarquia.spec.ts` quando criar cargo deixou de
 * ser popover ancorado: o diálogo é modal, mas continua tendo de caber num
 * telefone de 375px — a Lista é a ÚNICA visão abaixo de 640px.
 */
test('em 375px o dialogo cabe na tela, sem estourar de lado', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto('/empresa/pessoas');
  await expect(page.locator('[data-lista-hierarquia]')).toBeVisible();

  await page.getByRole('button', { name: 'Cargo novo neste grau, Grau 3' }).click();
  await expect(page.getByRole('dialog', { name: 'Criar cargo' })).toBeVisible();

  const estouro = await page.evaluate(() => {
    const painel = document.querySelector('[role="dialog"][aria-modal="true"]');
    if (painel === null) throw new Error('o diálogo não está no DOM');
    const p = painel.getBoundingClientRect();
    const largura = document.documentElement.clientWidth;
    return {
      esquerda: Math.max(0, Math.round(0 - p.left)),
      direita: Math.max(0, Math.round(p.right - largura)),
    };
  });
  expect(estouro, 'o diálogo saiu da tela num telefone de 375px').toEqual({ esquerda: 0, direita: 0 });
});
