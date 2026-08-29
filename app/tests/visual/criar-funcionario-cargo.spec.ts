/**
 * Setor e Cargo na criação de conta de funcionário (Task 5, Fase Empresa 2B).
 *
 * O que estes testes provam, e é MECANISMO, não texto: os dois campos existem
 * alimentados pelo cadastro do espaço, o que o admin escolhe chega ao corpo do
 * `POST /criar-funcionario` em `snake_case`, quem PULA os dois manda `null`
 * (spec D7 — todo passo da entrevista é pulável), e o "+ Novo" cria de verdade
 * na tabela `setores` em vez de só abrir um campo bonito.
 *
 * ── O CAMINHO MUDOU; A PROTEÇÃO É A MESMA (portão do corte das abas, 29/08) ──
 * Estes 9 testes chegavam ao formulário pela ABA "Pessoas" da Hierarquia
 * (`getByRole('heading', { name: 'Pessoas' })` era a âncora). O redesign
 * aprovado tirou "Abas" do alternador — sobraram **Grade | Lista** — e a
 * `PessoasPage` deixou de ser alcançável pelo padrão do produto.
 *
 * O gatilho de criar conta NÃO morreu, mudou de casa: é o "Pessoa nova em
 * <setor>" que `ListaHierarquia` (`hierarquia/ListaHierarquia.tsx:413-432`)
 * desenha no cabeçalho de CADA cartão de setor, e que `GradeHierarquia`
 * (`:564-575`) desenha na célula vazia. Os dois abrem o MESMO
 * `DialogoCriarFuncionario`, montado uma vez em `HierarquiaPage`, com o setor
 * (e o cargo, na grade) da POSIÇÃO já preenchidos. A trava de autoridade é a
 * MESMA fórmula de antes — `autoridadeDeCriacao(souDono, meuCargo).pessoa`,
 * que é literalmente o `possoCriarFuncionario` que vivia em `PessoasPage`.
 *
 * Por isso os testes foram RE-APONTADOS, não afrouxados: cada `expect` continua
 * o mesmo; só o caminho até o diálogo é o do produto de hoje.
 *
 * ── DUAS ARMADILHAS DO CAMINHO NOVO, MEDIDAS ────────────────────────────────
 * 1. **Tudo que é do diálogo é consultado DENTRO do diálogo.** `Dialog.tsx` não
 *    usa portal nem `inert`/`aria-hidden` no fundo: a Hierarquia continua na
 *    árvore de acessibilidade atrás do modal. E ela tem `aria-label`s que
 *    COLIDEM por substring com os do formulário — `Setor Comercial, 2 pessoas`
 *    casa com `getByLabel('Setor')`, `Cargo Analista, Grau 5` casa com
 *    `getByLabel('Cargo')`, e o "Novo setor" da lista casa com
 *    `/novo setor/i`. Daí o `page.getByRole('dialog')` em tudo.
 * 2. **Abrir pelo cartão "Sem setor" é a posição que NÃO pré-preenche nada** —
 *    é ela que preserva o sentido do teste do `null` (pular os dois campos).
 *    Abrir por "Comercial" já traz o setor escolhido, de propósito.
 */
import { expect, test } from 'playwright/test';
import type { Locator, Page } from 'playwright/test';

const ID_SETOR = '11111111-1111-4111-8111-111111111111';
const ID_CARGO = '22222222-2222-4222-8222-222222222222';
const ID_SETOR_NOVO = '44444444-4444-4444-8444-444444444444';
const ID_CARGO_NOVO = '55555555-5555-4555-8555-555555555555';

test.beforeEach(async ({ page }) => {
  await page.route('**/auth/v1/**', (rota) => rota.fulfill({ status: 200, body: '{}' }));
  // CATCH-ALL PRIMEIRO. Sem ele, chamadas não previstas (`rpc/membros_do_espaco`,
  // por exemplo) saem para a REDE — e `app/.env.local` aponta para o Supabase de
  // PRODUÇÃO. Não viola a regra dura (é leitura sem sessão, 401), mas é tráfego
  // do CI para produção e fonte de flake. As rotas específicas vêm depois e
  // ganham precedência por serem registradas mais tarde.
  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await page.route('**/rest/v1/setores*', (rota) =>
    rota.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([{ id: ID_SETOR, nome: 'Comercial' }]),
    }),
  );
  // `nivel` entrou no mock com o caminho novo: `listarCargos` sempre selecionou
  // a coluna (`lib/services/hierarquia.ts:227`), mas a aba Pessoas nunca a
  // usava. `montarMatriz` deriva as FAIXAS de `cargos.nivel` — sem ele a
  // Hierarquia desenharia uma faixa `undefined` ("grau undefined" no nome
  // acessível da pastilha). É fidelidade de mock, não afrouxamento.
  await page.route('**/rest/v1/cargos*', (rota) =>
    rota.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        { id: ID_CARGO, nome: 'Analista', escopo: 'setor', permissoes: ['lancar'], nivel: 5 },
      ]),
    }),
  );
  // Vínculo do DONO (achado Importante 4 da revisão da Task 7): desde que
  // `DialogoCriarFuncionario` passou a recortar o que oferece pelo vínculo de
  // quem está olhando (`useVinculos`), sem isto o viewer virava um NÃO-dono
  // sem cargo/setor — o caso mais restritivo — e os dois seletores ficavam
  // vazios. `usuario-mock` é o `usuarioId` fixo da rota `/__preview/empresa-
  // pessoas` (ver `router.tsx`).
  await page.route('**/rest/v1/espaco_membros*', (rota) =>
    rota.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        { usuario_id: 'usuario-mock', papel: 'dono', cargo_id: null, setor_id: null, ativo: true },
      ]),
    }),
  );
});

/**
 * A Hierarquia abre em GRADE (`useVisaoDaHierarquia`, padrão desde o redesign
 * de 29/08). Estes testes usam a LISTA porque lá o gatilho "Pessoa nova em X"
 * existe em TODO cartão de setor; na grade ele só aparece na célula VAZIA
 * (spec B4), o que amarraria os testes ao estado de povoamento da matriz.
 */
async function abrirHierarquiaEmLista(page: Page) {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/__preview/empresa-pessoas');
  await page.getByRole('button', { name: 'Lista', exact: true }).click();
}

/**
 * Abre o diálogo de conta de funcionário pelo gatilho da POSIÇÃO e devolve o
 * `role="dialog"` — TODA consulta do formulário passa por ele (ver a armadilha
 * 1 no docblock do arquivo).
 *
 * `setor` é o nome do cartão de onde o clique parte: "Sem setor" (o padrão) é a
 * coluna que `montarMatriz` sempre acrescenta e a única posição que não
 * pré-preenche campo nenhum.
 */
async function abrirDialogo(page: Page, setor = 'Sem setor'): Promise<Locator> {
  await abrirHierarquiaEmLista(page);
  await page.getByRole('button', { name: `Pessoa nova em ${setor}` }).click();
  const dialogo = page.getByRole('dialog');
  await expect(dialogo).toBeVisible();
  return dialogo;
}

async function preencherPessoa(dialogo: Locator) {
  await dialogo.getByLabel('Nome completo').fill('Carla Souza');
  await dialogo.getByLabel('E-mail').fill('carla@acme.local');
  await dialogo.getByLabel('CPF').fill('11144477735');
  await dialogo.getByLabel('Nascimento').fill('1990-05-10');
}

/** Captura o corpo do POST à Edge Function e responde como ela responde. */
async function interceptarCriacao(page: Page): Promise<() => Record<string, unknown> | null> {
  let corpo: Record<string, unknown> | null = null;
  await page.route('**/functions/v1/criar-funcionario', async (rota) => {
    corpo = JSON.parse(rota.request().postData() ?? '{}') as Record<string, unknown>;
    // snake_case: é o que `funcionarios.ts:51-54` LÊ. Um mock em camelCase faz
    // o service cair no fallback e o teste NUNCA fica verde.
    await rota.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        usuario_id: '33333333-3333-4333-8333-333333333333',
        senha_provisoria: 'Abc12345xyz!',
      }),
    });
  });
  return () => corpo;
}

test('o formulario oferece Setor e Cargo com os valores do espaco', async ({ page }) => {
  const dialogo = await abrirDialogo(page, 'Comercial');

  await expect(dialogo.getByLabel('Setor')).toBeVisible();
  await expect(dialogo.getByLabel('Cargo')).toBeVisible();
  await expect(dialogo.getByRole('option', { name: 'Comercial' })).toBeAttached();
  await expect(dialogo.getByRole('option', { name: 'Analista' })).toBeAttached();
});

test('o corpo enviado leva setor_id e cargo_id', async ({ page }) => {
  const corpo = await interceptarCriacao(page);

  // Abre pela posição NEUTRA ("Sem setor") de propósito: quem escolhe os dois
  // valores é o teste, pelos `<select>` — é isso que o `expect` abaixo prova.
  const dialogo = await abrirDialogo(page);
  await preencherPessoa(dialogo);
  await dialogo.getByLabel('Setor').selectOption({ label: 'Comercial' });
  await dialogo.getByLabel('Cargo').selectOption({ label: 'Analista' });
  await dialogo.getByRole('button', { name: 'Criar conta' }).click();

  await expect(dialogo.getByText(/Conta de Carla criada/i)).toBeVisible();
  expect(corpo()).toMatchObject({ setor_id: ID_SETOR, cargo_id: ID_CARGO });
});

/**
 * O par NEGATIVO do teste acima, pelo MESMO caminho (o corpo capturado): pular
 * os dois campos manda `null`, não string vazia nem o campo ausente. É a
 * promessa D7 ("todo passo da entrevista é pulável") amarrada ao mecanismo —
 * `cargo_id` nulo é o menor privilégio, a pessoa entra sem poder nada.
 *
 * ⚠️ Abrir pelo cartão "Sem setor" é o que mantém isto sendo um teste de PULAR.
 * Pelo cartão de um setor real o diálogo já nasce com aquele setor escolhido —
 * comportamento desejado do spec A3 ("a posição é o dado"), e que tornaria este
 * teste uma tautologia sobre o pré-preenchimento em vez de sobre o nulo.
 */
test('quem PULA setor e cargo manda null nos dois — nao string vazia', async ({ page }) => {
  const corpo = await interceptarCriacao(page);

  const dialogo = await abrirDialogo(page);
  await preencherPessoa(dialogo);
  await dialogo.getByRole('button', { name: 'Criar conta' }).click();

  await expect(dialogo.getByText(/Conta de Carla criada/i)).toBeVisible();
  expect(corpo()).toMatchObject({ setor_id: null, cargo_id: null });
});

test('o "+ Novo" cria o setor de verdade e ja o deixa escolhido', async ({ page }) => {
  const setores = [{ id: ID_SETOR, nome: 'Comercial' }];
  let corpoCriacao: Record<string, unknown> | null = null;

  // Sobrescreve a rota do beforeEach (a última registrada ganha): o GET passa a
  // enxergar o que o POST criou, como o banco de verdade enxergaria.
  await page.route('**/rest/v1/setores*', async (rota) => {
    if (rota.request().method() === 'POST') {
      corpoCriacao = JSON.parse(rota.request().postData() ?? '{}') as Record<string, unknown>;
      const novo = { id: ID_SETOR_NOVO, nome: 'Financeiro' };
      setores.push(novo);
      // `.single()` pede um OBJETO (Accept: vnd.pgrst.object+json), não array.
      await rota.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify(novo) });
      return;
    }
    await rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(setores) });
  });

  const dialogo = await abrirDialogo(page);
  // Escopo obrigatório: a LISTA atrás do modal tem o próprio "Novo setor"
  // (`ListaHierarquia.tsx:722`), que casa com o mesmo regex. São dois caminhos
  // de criação distintos, e este teste é sobre o de DENTRO do diálogo.
  await dialogo.getByRole('button', { name: /novo setor/i }).click();
  await dialogo.getByLabel('Nome do setor').fill('Financeiro');
  await dialogo.getByRole('button', { name: 'Salvar setor' }).click();

  // Foi à tabela `setores` com o nome digitado — sem isto, o botão seria só um
  // campo de texto que some.
  await expect(dialogo.getByRole('option', { name: 'Financeiro' })).toBeAttached();
  expect(corpoCriacao).toMatchObject({ nome: 'Financeiro' });
  // E o recém-criado já vem escolhido: quem acabou de criar não precisa procurar.
  await expect(dialogo.getByLabel('Setor')).toHaveValue(ID_SETOR_NOVO);
});

/**
 * Item 2 da onda de correção (achado da revisão): o cargo criado inline não
 * pode nascer sem poder nada. Antes desta correção o diálogo mandava
 * `permissoes: []` explícito — MAIS restritivo que o default do banco
 * (`escopo: 'proprios'`, `permissoes: {lancar,anexar_nota,editar_proprio}`,
 * migration 0030:80-87) e um beco sem saída para quem só quer lançar o
 * próprio gasto. O que este teste prova é MECANISMO: o corpo do `POST
 * /rest/v1/cargos` manda `nome`/`espaco_id` e NÃO manda `escopo` nem
 * `permissoes` — é o banco quem decide o valor, não o cliente.
 *
 * ── ⚠️ ESTE CONTRATO NÃO FOI ABANDONADO, E O ARQUIVO DIZ POR QUÊ ────────────
 * O commit `3340a58` ("criar cargo em UMA etapa") mudou o oposto disto — lá o
 * usuário ESCOLHE escopo e permissões e o corpo os manda explícitos. Mas aquele
 * é OUTRO caminho de criação: `DialogoCriarCargo`
 * (`hierarquia/DialogoCriarCargo.tsx`), aberto pela grade, pela lista e pela
 * faixa de primeiro uso. O "+ Novo cargo" que ESTE teste exercita vive dentro
 * de `DialogoCriarFuncionario` (`components/DialogoCriarFuncionario.tsx:613`),
 * segue chamando `criarCargo.mutateAsync({ nome })` e segue deixando o banco
 * decidir. São dois contratos convivendo de propósito (o de dentro do
 * cadastro-relâmpago de pessoa é o de menor cerimônia), e este teste é o guarda
 * do primeiro. Ver o relatório do portão para o inventário completo.
 */
test('o "+ Novo cargo" manda nome/espaco_id e NAO manda escopo nem permissoes — o banco aplica o default', async ({
  page,
}) => {
  const cargosExistentes = [
    { id: ID_CARGO, nome: 'Analista', escopo: 'setor', permissoes: ['lancar'], nivel: 5 },
  ];
  let corpoCriacao: Record<string, unknown> | null = null;

  // Sobrescreve a rota do beforeEach (a última registrada ganha): o GET passa
  // a enxergar o que o POST criou, como o banco de verdade enxergaria.
  await page.route('**/rest/v1/cargos*', async (rota) => {
    if (rota.request().method() === 'POST') {
      corpoCriacao = JSON.parse(rota.request().postData() ?? '{}') as Record<string, unknown>;
      // A resposta simula o BANCO aplicando o default — não é o cliente quem
      // decide esses valores, mas a resposta precisa de algo válido para o
      // `<select>` conseguir exibir a opção recém-criada.
      const novo = {
        id: ID_CARGO_NOVO,
        nome: 'Estagiário',
        escopo: 'proprios',
        permissoes: ['lancar', 'anexar_nota', 'editar_proprio'],
        nivel: 5,
      };
      cargosExistentes.push(novo);
      await rota.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify(novo) });
      return;
    }
    await rota.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(cargosExistentes),
    });
  });

  const dialogo = await abrirDialogo(page);
  await dialogo.getByRole('button', { name: /novo cargo/i }).click();
  await dialogo.getByLabel('Nome do cargo').fill('Estagiário');
  await dialogo.getByRole('button', { name: 'Salvar cargo' }).click();

  // Foi à tabela `cargos` de verdade e o recém-criado já vem escolhido.
  await expect(dialogo.getByRole('option', { name: 'Estagiário' })).toBeAttached();
  await expect(dialogo.getByLabel('Cargo')).toHaveValue(ID_CARGO_NOVO);

  expect(corpoCriacao).not.toBeNull();
  expect(corpoCriacao).toMatchObject({ nome: 'Estagiário' });
  expect(corpoCriacao).toHaveProperty('espaco_id');
  // Prova por mutação (regra 1.8 do projeto): reintroduzir `permissoes: []`
  // no `.insert()` de `lib/services/hierarquia.ts` deixa este teste vermelho.
  expect(corpoCriacao, 'o corpo não deveria mandar escopo — o banco decide').not.toHaveProperty(
    'escopo',
  );
  expect(
    corpoCriacao,
    'o corpo não deveria mandar permissoes — o banco decide (e "[]" seria MAIS restritivo que o default)',
  ).not.toHaveProperty('permissoes');
});

/**
 * Achado Importante 4 da revisão da Task 7: o seletor precisa recortar pelo
 * vínculo de quem está olhando — um gerente (não-dono) não pode ver, no
 * `<select>`, um cargo maior que o dele nem um setor que não é o dele.
 * Testa nos DOIS sentidos (restrição global do projeto): o cargo/setor MENOR
 * (o próprio) continua ofertado; o MAIOR desaparece.
 */
test('GERENTE (nao-dono): o seletor NAO oferece um cargo maior nem um setor alheio', async ({ page }) => {
  const ID_SETOR_ALHEIO = '66666666-6666-4666-8666-666666666666';
  const ID_CARGO_GRANDE = '77777777-7777-4777-8777-777777777777';

  // Sobrescreve as rotas do beforeEach: espaço com DOIS setores, o gerente
  // tem cargo próprio (escopo `setor`, `lancar` + `gerir_pessoas` -- item 2 da
  // onda de correção da revisão ampla exige o verbo para SEQUER abrir este
  // diálogo, ver `autoridadeDeCriacao(...).pessoa`, hoje lido por
  // `criacao.podeCriarPessoa` na grade e na lista) e existe um cargo MAIOR
  // (escopo `tudo`) que ele não deveria ver -- filtrado pelo ESCOPO (não pelas
  // permissões, que aqui são as mesmas dos dois lados).
  await page.route('**/rest/v1/setores*', (rota) =>
    rota.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        { id: ID_SETOR, nome: 'Comercial' },
        { id: ID_SETOR_ALHEIO, nome: 'Financeiro' },
      ]),
    }),
  );
  await page.route('**/rest/v1/cargos*', (rota) =>
    rota.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        { id: ID_CARGO, nome: 'Analista', escopo: 'setor', permissoes: ['lancar', 'gerir_pessoas'], nivel: 5 },
        {
          id: ID_CARGO_GRANDE,
          nome: 'Diretor Financeiro',
          escopo: 'tudo',
          permissoes: ['lancar', 'gerir_pessoas'],
          nivel: 1,
        },
      ]),
    }),
  );
  await page.route('**/rest/v1/espaco_membros*', (rota) =>
    rota.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        {
          usuario_id: 'usuario-mock',
          papel: 'membro',
          cargo_id: ID_CARGO,
          setor_id: ID_SETOR,
          ativo: true,
        },
      ]),
    }),
  );

  // Abre pelo cartão do PRÓPRIO setor: é o único que a lista mostra a este
  // gerente (`setoresVisiveis`, o mesmo recorte de sempre) — o que já é meia
  // prova; a outra metade são as `<option>` conferidas abaixo.
  const dialogo = await abrirDialogo(page, 'Comercial');

  // O próprio cargo/setor do gerente continua ofertado.
  await expect(dialogo.getByRole('option', { name: 'Comercial' })).toBeAttached();
  await expect(dialogo.getByRole('option', { name: 'Analista' })).toBeAttached();

  // O setor alheio e o cargo maior NÃO aparecem no seletor.
  await expect(dialogo.getByRole('option', { name: 'Financeiro' })).toHaveCount(0);
  await expect(dialogo.getByRole('option', { name: 'Diretor Financeiro' })).toHaveCount(0);
});

/**
 * Item 1 da onda de correção (achado CRÍTICO da revisão ampla): a criação de
 * funcionário só invalidava `CHAVE_MEMBROS`, nunca `CHAVE_VINCULOS` — e é
 * `CHAVE_VINCULOS` (`useVinculos`) que carrega `cargo_id`/`setor_id`.
 *
 * Mock COM ESTADO (mesmo padrão de `hierarquia.spec.ts:388-407,555-563`): o
 * POST à Edge Function `criar-funcionario` grava o novo membro nas DUAS
 * listas que a tela lê de fato (`rpc/membros_do_espaco` e `espaco_membros`),
 * e o teste espera o refetch — SEM reload — mostrar o cargo escolhido. É o
 * ciclo mutação→invalidação→refetch que prova o defeito; um teste que só
 * conferisse "a tela não quebrou" não pegaria a invalidação faltando.
 *
 * ── A ASSERÇÃO MUDOU DE SUPERFÍCIE, NÃO DE MECANISMO ────────────────────────
 * Antes o alvo era a célula "Cargo" da linha de Carla na tabela da aba Pessoas
 * (um `<select>` cujo `value` tinha de virar `ID_CARGO`). Sem as abas, quem
 * mostra a pessoa recém-criada é a PASTILHA da lista, e o cargo dela entra no
 * nome acessível (`ListaHierarquia.tsx:261-278`: `<nome> — <cargo>, grau N,
 * <setor>`). A prova é a mesma e pela mesma razão: `montarMatriz` só sabe o
 * cargo de Carla lendo `vinculo.cargo_id` — ou seja, `CHAVE_VINCULOS`. Se só
 * `CHAVE_MEMBROS` fosse invalidada, Carla apareceria como "sem cargo", que é
 * exatamente o defeito original ("presa em Sem cargo atribuído") na gramática
 * nova.
 */
test('apos criar funcionario com cargo, a linha nova mostra o cargo -- nao fica presa em "Sem cargo atribuido"', async ({
  page,
}) => {
  const NOVO_USUARIO_ID = '33333333-3333-4333-8333-333333333333';

  const membrosRpc: Record<string, unknown>[] = [
    { usuario_id: 'usuario-mock', nome: 'Dona Teste', avatar_url: null, papel: 'dono' },
  ];
  await page.route('**/rest/v1/rpc/membros_do_espaco*', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(membrosRpc) }),
  );

  const vinculos: Record<string, unknown>[] = [
    { usuario_id: 'usuario-mock', papel: 'dono', cargo_id: null, setor_id: null, ativo: true },
  ];
  // Sobrescreve a rota do `beforeEach` (a última registrada ganha).
  await page.route('**/rest/v1/espaco_membros*', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(vinculos) }),
  );

  // A Edge Function de verdade GRAVA a linha no banco; o mock imita isso
  // mutando as DUAS listas acima, para o refetch (disparado pela invalidação
  // que este teste está provando) enxergar o membro novo já com o cargo.
  await page.route('**/functions/v1/criar-funcionario', async (rota) => {
    const corpo = JSON.parse(rota.request().postData() ?? '{}') as Record<string, unknown>;
    membrosRpc.push({ usuario_id: NOVO_USUARIO_ID, nome: corpo.nome, avatar_url: null, papel: 'membro' });
    vinculos.push({
      usuario_id: NOVO_USUARIO_ID,
      papel: 'membro',
      cargo_id: corpo.cargo_id ?? null,
      setor_id: corpo.setor_id ?? null,
      ativo: true,
    });
    await rota.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ usuario_id: NOVO_USUARIO_ID, senha_provisoria: 'Abc12345xyz!' }),
    });
  });

  const dialogo = await abrirDialogo(page);
  await preencherPessoa(dialogo);
  await dialogo.getByLabel('Cargo').selectOption({ label: 'Analista' });
  await dialogo.getByRole('button', { name: 'Criar conta' }).click();

  await expect(dialogo.getByText(/Conta de Carla criada/i)).toBeVisible();
  await dialogo.getByRole('button', { name: 'Concluir' }).click();

  // Carla foi criada SEM setor (só o cargo foi escolhido), então ela aparece no
  // cartão "Sem setor" — e a pastilha tem de anunciar "Analista", nunca
  // "sem cargo".
  await expect(page.getByRole('button', { name: /^Carla Souza — Analista/ })).toBeVisible();
});

/**
 * Item 2 da onda de correção (achado Importante da revisão ampla): o gatilho de
 * criar conta de funcionário era gated só por `espacoId &&` — o verbo
 * `gerir_pessoas` nunca era consultado no FRONTEND. Qualquer membro ativo
 * chegava à tela, via o botão e preenchia o formulário inteiro só para levar
 * 403 da Edge Function no envio — o mesmo defeito ("oferecer o que o
 * servidor recusa") que Novo cargo/Novo setor/os dois `<select>`/Desligar-
 * Religar já corrigem nesta mesma tela.
 *
 * Os dois testes abaixo cobrem os dois lados pelo MESMO caminho (a presença do
 * gatilho). O gatilho mudou de forma — era o `Button` "Criar conta de
 * funcionário" no topo da aba Pessoas, hoje é o "Pessoa nova em <setor>" do
 * cabeçalho de cada cartão da lista —, mas a TRAVA é literalmente a mesma
 * função: `autoridadeDeCriacao(souDono, meuCargo).pessoa`
 * (`hierarquia/autoridadeDeCriacao.ts:56`), lida como `criacao.podeCriarPessoa`
 * por `ListaHierarquia` e por `GradeHierarquia`. Era o `possoCriarFuncionario`
 * de `PessoasPage`; mudou de casa na Tarefa 2 do A3a, não de conteúdo.
 */
const ID_CARGO_SEM_GERIR = '88888888-8888-4888-8888-888888888888';
const ID_CARGO_COM_GERIR = '99999999-9999-4999-8999-999999999999';

test('MEMBRO comum (sem gerir_pessoas) NAO ve o botao de criar conta de funcionario', async ({ page }) => {
  await page.route('**/rest/v1/cargos*', (rota) =>
    rota.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        { id: ID_CARGO_SEM_GERIR, nome: 'Analista', escopo: 'setor', permissoes: ['lancar'], nivel: 5 },
      ]),
    }),
  );
  await page.route('**/rest/v1/espaco_membros*', (rota) =>
    rota.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        {
          usuario_id: 'usuario-mock',
          papel: 'membro',
          cargo_id: ID_CARGO_SEM_GERIR,
          setor_id: ID_SETOR,
          ativo: true,
        },
      ]),
    }),
  );

  await abrirHierarquiaEmLista(page);
  // Âncora positiva — a Hierarquia REALMENTE renderizou para este membro (era
  // o `heading "Pessoas"` da aba; hoje é o cabeçalho do cartão de setor, o
  // equivalente estrutural na lista). Sem ela, "o botão não existe" seria
  // verdade também numa tela quebrada.
  await expect(page.getByRole('button', { name: /^Setor Comercial/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Pessoa nova em/ })).toHaveCount(0);
});

test('MEMBRO com gerir_pessoas VE o botao de criar conta de funcionario', async ({ page }) => {
  await page.route('**/rest/v1/cargos*', (rota) =>
    rota.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        {
          id: ID_CARGO_COM_GERIR,
          nome: 'Gerente de Setor',
          escopo: 'setor',
          permissoes: ['lancar', 'gerir_pessoas'],
          nivel: 5,
        },
      ]),
    }),
  );
  await page.route('**/rest/v1/espaco_membros*', (rota) =>
    rota.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        {
          usuario_id: 'usuario-mock',
          papel: 'membro',
          cargo_id: ID_CARGO_COM_GERIR,
          setor_id: ID_SETOR,
          ativo: true,
        },
      ]),
    }),
  );

  await abrirHierarquiaEmLista(page);
  await expect(page.getByRole('button', { name: /^Setor Comercial/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Pessoa nova em Comercial' })).toBeVisible();
});
