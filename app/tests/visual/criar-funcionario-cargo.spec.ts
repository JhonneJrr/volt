/**
 * Setor e Cargo na criação de conta de funcionário (Task 5, Fase Empresa 2B).
 *
 * O que estes testes provam, e é MECANISMO, não texto: os dois campos existem
 * alimentados pelo cadastro do espaço, o que o admin escolhe chega ao corpo do
 * `POST /criar-funcionario` em `snake_case`, quem PULA os dois manda `null`
 * (spec D7 — todo passo da entrevista é pulável), e o "+ Novo" cria de verdade
 * na tabela `setores` em vez de só abrir um campo bonito.
 */
import { expect, test } from 'playwright/test';
import type { Page } from 'playwright/test';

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
  await page.route('**/rest/v1/cargos*', (rota) =>
    rota.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        { id: ID_CARGO, nome: 'Analista', escopo: 'setor', permissoes: ['lancar'] },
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

async function abrirDialogo(page: Page) {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/__preview/empresa-pessoas');
  await page.getByRole('button', { name: /criar conta de funcion/i }).click();
}

async function preencherPessoa(page: Page) {
  await page.getByLabel('Nome completo').fill('Carla Souza');
  await page.getByLabel('E-mail').fill('carla@acme.local');
  await page.getByLabel('CPF').fill('11144477735');
  await page.getByLabel('Nascimento').fill('1990-05-10');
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
  await abrirDialogo(page);

  await expect(page.getByLabel('Setor')).toBeVisible();
  await expect(page.getByLabel('Cargo')).toBeVisible();
  await expect(page.getByRole('option', { name: 'Comercial' })).toBeAttached();
  await expect(page.getByRole('option', { name: 'Analista' })).toBeAttached();
});

test('o corpo enviado leva setor_id e cargo_id', async ({ page }) => {
  const corpo = await interceptarCriacao(page);

  await abrirDialogo(page);
  await preencherPessoa(page);
  await page.getByLabel('Setor').selectOption({ label: 'Comercial' });
  await page.getByLabel('Cargo').selectOption({ label: 'Analista' });
  await page.getByRole('button', { name: 'Criar conta' }).click();

  await expect(page.getByText(/Conta de Carla criada/i)).toBeVisible();
  expect(corpo()).toMatchObject({ setor_id: ID_SETOR, cargo_id: ID_CARGO });
});

/**
 * O par NEGATIVO do teste acima, pelo MESMO caminho (o corpo capturado): pular
 * os dois campos manda `null`, não string vazia nem o campo ausente. É a
 * promessa D7 ("todo passo da entrevista é pulável") amarrada ao mecanismo —
 * `cargo_id` nulo é o menor privilégio, a pessoa entra sem poder nada.
 */
test('quem PULA setor e cargo manda null nos dois — nao string vazia', async ({ page }) => {
  const corpo = await interceptarCriacao(page);

  await abrirDialogo(page);
  await preencherPessoa(page);
  await page.getByRole('button', { name: 'Criar conta' }).click();

  await expect(page.getByText(/Conta de Carla criada/i)).toBeVisible();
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

  await abrirDialogo(page);
  await page.getByRole('button', { name: /novo setor/i }).click();
  await page.getByLabel('Nome do setor').fill('Financeiro');
  await page.getByRole('button', { name: 'Salvar setor' }).click();

  // Foi à tabela `setores` com o nome digitado — sem isto, o botão seria só um
  // campo de texto que some.
  await expect(page.getByRole('option', { name: 'Financeiro' })).toBeAttached();
  expect(corpoCriacao).toMatchObject({ nome: 'Financeiro' });
  // E o recém-criado já vem escolhido: quem acabou de criar não precisa procurar.
  await expect(page.getByLabel('Setor')).toHaveValue(ID_SETOR_NOVO);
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
 */
test('o "+ Novo cargo" manda nome/espaco_id e NAO manda escopo nem permissoes — o banco aplica o default', async ({
  page,
}) => {
  const cargosExistentes = [
    { id: ID_CARGO, nome: 'Analista', escopo: 'setor', permissoes: ['lancar'] },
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

  await abrirDialogo(page);
  await page.getByRole('button', { name: /novo cargo/i }).click();
  await page.getByLabel('Nome do cargo').fill('Estagiário');
  await page.getByRole('button', { name: 'Salvar cargo' }).click();

  // Foi à tabela `cargos` de verdade e o recém-criado já vem escolhido.
  await expect(page.getByRole('option', { name: 'Estagiário' })).toBeAttached();
  await expect(page.getByLabel('Cargo')).toHaveValue(ID_CARGO_NOVO);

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
  // diálogo, ver `possoCriarFuncionario` em `PessoasPage.tsx`) e existe um
  // cargo MAIOR (escopo `tudo`) que ele não deveria ver -- filtrado pelo
  // ESCOPO (não pelas permissões, que aqui são as mesmas dos dois lados).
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
        { id: ID_CARGO, nome: 'Analista', escopo: 'setor', permissoes: ['lancar', 'gerir_pessoas'] },
        { id: ID_CARGO_GRANDE, nome: 'Diretor Financeiro', escopo: 'tudo', permissoes: ['lancar', 'gerir_pessoas'] },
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

  await abrirDialogo(page);

  // O próprio cargo/setor do gerente continua ofertado.
  await expect(page.getByRole('option', { name: 'Comercial' })).toBeAttached();
  await expect(page.getByRole('option', { name: 'Analista' })).toBeAttached();

  // O setor alheio e o cargo maior NÃO aparecem no seletor.
  await expect(page.getByRole('option', { name: 'Financeiro' })).toHaveCount(0);
  await expect(page.getByRole('option', { name: 'Diretor Financeiro' })).toHaveCount(0);
});

/**
 * Item 1 da onda de correção (achado CRÍTICO da revisão ampla): a criação de
 * funcionário só invalidava `CHAVE_MEMBROS`, nunca `CHAVE_VINCULOS` — e desde
 * a Task 7 é `CHAVE_VINCULOS` (`useVinculos`) que a `PessoasPage` lê para
 * Setor/Cargo/Situação. A linha nova ficava presa em "Sem cargo atribuído"
 * até recarregar a página inteira (o observador de `useVinculos` continuava
 * montado, `staleTime` de 30s não deixava nada disparar sozinho).
 *
 * Mock COM ESTADO (mesmo padrão de `hierarquia.spec.ts:388-407,555-563`): o
 * POST à Edge Function `criar-funcionario` grava o novo membro nas DUAS
 * listas que a tela lê de fato (`rpc/membros_do_espaco` e `espaco_membros`),
 * e o teste espera o refetch — SEM reload — mostrar o cargo escolhido. É o
 * ciclo mutação→invalidação→refetch que prova o defeito; um teste que só
 * conferisse "a tela não quebrou" não pegaria a invalidação faltando.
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

  await abrirDialogo(page);
  await preencherPessoa(page);
  await page.getByLabel('Cargo').selectOption({ label: 'Analista' });
  await page.getByRole('button', { name: 'Criar conta' }).click();

  await expect(page.getByText(/Conta de Carla criada/i)).toBeVisible();
  await page.getByRole('button', { name: 'Concluir' }).click();

  // Fix round 1 (revisão da Tarefa 7): a Task 6 fez o `<select>` SUBSTITUIR o
  // `<span>` de texto solto para quem administra (dedup intencional, já
  // aprovado) — a DONA vendo Carla é exatamente esse caso, então a célula de
  // Cargo é um `<select>`, não mais o texto "Analista · vê só os
  // lançamentos do setor dela". A prova de que a invalidação funcionou (o
  // motivo deste teste existir) passa a ser o VALOR do `<select>`, não um
  // texto que este caminho nunca mais renderiza.
  const linhaCarla = page.getByRole('row', { name: /Carla Souza/ });
  await expect(linhaCarla.getByLabel('Trocar cargo de Carla Souza')).toHaveValue(ID_CARGO);
});

/**
 * Item 2 da onda de correção (achado Importante da revisão ampla): o botão
 * "Criar conta de funcionário" era gated só por `espacoId &&` — o verbo
 * `gerir_pessoas` nunca era consultado no FRONTEND. Qualquer membro ativo
 * chegava à aba, via o botão e preenchia o formulário inteiro só para levar
 * 403 da Edge Function no envio — o mesmo defeito ("oferecer o que o
 * servidor recusa") que Novo cargo/Novo setor/os dois `<select>`/Desligar-
 * Religar já corrigem nesta mesma tela.
 *
 * Os dois testes abaixo cobrem os dois lados pelo MESMO caminho (a presença
 * do botão): membro comum sem o verbo não o vê; membro com o verbo vê.
 */
const ID_CARGO_SEM_GERIR = '88888888-8888-4888-8888-888888888888';
const ID_CARGO_COM_GERIR = '99999999-9999-4999-8999-999999999999';

test('MEMBRO comum (sem gerir_pessoas) NAO ve o botao de criar conta de funcionario', async ({ page }) => {
  await page.route('**/rest/v1/cargos*', (rota) =>
    rota.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        { id: ID_CARGO_SEM_GERIR, nome: 'Analista', escopo: 'setor', permissoes: ['lancar'] },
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

  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/__preview/empresa-pessoas');
  await expect(page.getByRole('heading', { name: 'Pessoas' })).toBeVisible(); // âncora positiva
  await expect(page.getByRole('button', { name: /criar conta de funcion/i })).toHaveCount(0);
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

  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/__preview/empresa-pessoas');
  await expect(page.getByRole('heading', { name: 'Pessoas' })).toBeVisible();
  await expect(page.getByRole('button', { name: /criar conta de funcion/i })).toBeVisible();
});
