/**
 * O DIÁLOGO de criar conta de funcionário (Task 7, Fase Empresa 2B).
 *
 * O que estes testes provam é o DIÁLOGO, não a tela que o abre: CPF barrado
 * antes da rede, foco no primeiro campo ao abrir e de volta no gatilho ao
 * fechar, as quatro mensagens que a Edge Function devolve de verdade, a senha
 * provisória que aparece só depois de a conta existir e nunca é persistida, e o
 * ciclo fechar→reabrir que não pode deixar a senha anterior sobreviver.
 *
 * ── O CAMINHO MUDOU; A PROTEÇÃO É A MESMA (portão do corte das abas, 29/08) ──
 * Estes testes abriam o diálogo pelo `Button` "Criar conta de funcionário" do
 * topo da aba Pessoas da Hierarquia. O redesign aprovado tirou "Abas" do
 * alternador — sobraram **Grade | Lista** — e a `PessoasPage` deixou de ser
 * alcançável pelo padrão do produto, junto com aquele botão.
 *
 * O gatilho NÃO morreu, mudou de casa: é o "Pessoa nova em <setor>" que
 * `ListaHierarquia` (`hierarquia/ListaHierarquia.tsx:413-432`) desenha no
 * cabeçalho de CADA cartão de setor, e que `GradeHierarquia` (`:564-575`)
 * desenha na célula vazia. Os dois abrem o MESMO `DialogoCriarFuncionario`,
 * montado uma vez em `HierarquiaPage.tsx:556`. A trava de autoridade é a MESMA
 * fórmula — `autoridadeDeCriacao(souDono, meuCargo).pessoa`, que é literalmente
 * o `possoCriarFuncionario` que vivia em `PessoasPage`.
 *
 * É o MESMO caminho que `tests/visual/criar-funcionario-cargo.spec.ts` já usa
 * desde a 1ª leva do portão — de propósito: os dois arquivos exercitam o mesmo
 * diálogo e divergir na porta de entrada é como se perde a comparabilidade
 * entre eles. Os `expect` deste arquivo continuam byte a byte os de antes.
 *
 * ── AS ARMADILHAS DO CAMINHO NOVO, MEDIDAS ─────────────────────────────────
 * 1. **Tudo que é do diálogo é consultado DENTRO do diálogo.** `Dialog.tsx`
 *    (`features/gastos/components/Dialog.tsx`) não usa portal nem
 *    `inert`/`aria-hidden` no fundo: a Hierarquia continua na árvore de
 *    acessibilidade atrás do modal, e os `aria-label` dela colidem por
 *    SUBSTRING com os do formulário. Daí o `page.getByRole('dialog')` em tudo
 *    que é campo, botão ou mensagem do formulário.
 * 2. **"Sem setor" é a coluna que `montarMatriz` SEMPRE acrescenta**
 *    (`montarMatriz.ts:116-122`), inclusive num espaço com zero setores — que é
 *    o caso deste arquivo, cujo catch-all devolve `[]` para tudo. É por isso
 *    que o gatilho tem nome fixo aqui, sem depender de cadastro nenhum.
 * 3. **Com zero cargos a Hierarquia entra em PRIMEIRO USO**
 *    (`hierarquiaEmPrimeiroUso`, `EstadosDaHierarquia.tsx:121`), e as duas
 *    visões passam a desenhar `FaixaDePrimeiroUso` + `ListaHierarquia`. O
 *    clique em "Lista" fica assim mesmo: ele é o que torna a porta EXPLÍCITA
 *    (e o que grava `volt.hierarquia.visao`, usado como âncora no teste da
 *    senha em `localStorage`).
 */
import { expect, test } from 'playwright/test';
import type { Locator, Page } from 'playwright/test';

test.beforeEach(async ({ page }) => {
  await page.route('**/auth/v1/**', (rota) => rota.fulfill({ status: 200, body: '{}' }));
  // Catch-all PRIMEIRO — rota específica registrada depois ganha precedência.
  await page.route('**/rest/v1/**', (rota) => rota.fulfill({ status: 200, body: '[]' }));
  // Vínculo do DONO (item 2 da onda de correção da revisão ampla): desde que o
  // gatilho de criar conta passou a ser gated por `souDono || gerir_pessoas`, o
  // catch-all `[]` acima (nenhum vínculo para `usuario-mock`) escondia o botão e
  // todo teste deste arquivo — que testa o FORMULÁRIO/fluxo de criação, não
  // permissão — travava esperando um gatilho que nunca aparecia. Este arquivo
  // sempre operou como o dono (nenhum destes testes mexe em cargo/setor do
  // chamador). Quem cobre os DOIS lados da permissão é
  // `criar-funcionario-cargo.spec.ts`, com `criacao.podeCriarPessoa`.
  await page.route('**/rest/v1/espaco_membros*', (rota) =>
    rota.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        { usuario_id: 'usuario-mock', papel: 'dono', cargo_id: null, setor_id: null, ativo: true },
      ]),
    }),
  );
  await page.route('**/functions/v1/criar-funcionario', (rota) =>
    rota.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ usuario_id: 'uid-teste', senha_provisoria: 't7Kq-9wvR-2Lmz' }),
    }),
  );
});

async function abrirHierarquiaEmLista(page: Page) {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/__preview/empresa-pessoas');
  await page.getByRole('button', { name: 'Lista', exact: true }).click();
}

/** O gatilho que substituiu o botão "Criar conta de funcionário" — ver o
 *  docblock do arquivo. Nome fixo porque "Sem setor" é coluna garantida. */
function gatilhoDeCriarPessoa(page: Page): Locator {
  return page.getByRole('button', { name: 'Pessoa nova em Sem setor' });
}

/** Abre o diálogo e devolve o `role="dialog"` — TODA consulta do formulário
 *  passa por ele (armadilha 1 do docblock). */
async function abrirDialogo(page: Page): Promise<Locator> {
  await abrirHierarquiaEmLista(page);
  await gatilhoDeCriarPessoa(page).click();
  const dialogo = page.getByRole('dialog');
  await expect(dialogo).toBeVisible();
  return dialogo;
}

async function preencherFormulario(dialogo: Locator) {
  await dialogo.getByLabel('Nome completo').fill('Carla Souza');
  await dialogo.getByLabel('E-mail').fill('carla@empresa.com.br');
  await dialogo.getByLabel('CPF').fill('11144477735');
  await dialogo.getByLabel('Nascimento').fill('1994-03-14');
}

test('a senha aparece depois de criar, e é copiável', async ({ page }) => {
  const dialogo = await abrirDialogo(page);
  await preencherFormulario(dialogo);
  await dialogo.getByRole('button', { name: /criar conta/i }).click();

  await expect(dialogo.getByText('t7Kq-9wvR-2Lmz')).toBeVisible();
  await expect(dialogo.getByRole('button', { name: /copiar/i })).toBeVisible();
});

test('a senha NÃO aparece antes de a conta existir', async ({ page }) => {
  const dialogo = await abrirDialogo(page);

  // Âncora positiva antes da ausência: o FORMULÁRIO está mesmo na tela. Sem
  // ela, "não há senha" também seria verdade num diálogo que não abriu — e
  // este teste passaria verde vigiando nada.
  await expect(dialogo.getByLabel('Nome completo')).toBeVisible();
  await expect(dialogo.getByRole('button', { name: /criar conta/i })).toBeVisible();

  await expect(dialogo.getByText(/senha provis/i)).toHaveCount(0);
});

test('CPF com dígito verificador errado é barrado antes da rede', async ({ page }) => {
  let chamou = false;
  await page.route('**/functions/v1/criar-funcionario', (rota) => {
    chamou = true;
    return rota.fulfill({ status: 200, body: '{}' });
  });

  const dialogo = await abrirDialogo(page);
  await dialogo.getByLabel('Nome completo').fill('Carla Souza');
  await dialogo.getByLabel('E-mail').fill('carla@empresa.com.br');
  await dialogo.getByLabel('CPF').fill('11111111111');
  await dialogo.getByLabel('Nascimento').fill('1994-03-14');
  await dialogo.getByRole('button', { name: /criar conta/i }).click();

  // Âncora positiva do `expect(chamou).toBe(false)` abaixo: a validação
  // REPROVOU o número, em vez de a rede simplesmente não ter sido tentada. O
  // `getByText(/cpf/i)` original é o rótulo do campo — a mensagem de DV, por
  // decisão do produto (`DialogoCriarFuncionario.tsx:389-394`), NÃO repete a
  // palavra "CPF" justamente para não competir com o `<label>` em buscas por
  // texto. As duas asserções ficam: a primeira é a do erro de verdade.
  await expect(
    dialogo.getByText(/esse número não confere/i),
    'o DV reprovado precisa aparecer — senão "não foi à rede" pode ser só um clique perdido',
  ).toBeVisible();
  await expect(dialogo.getByText(/cpf/i)).toBeVisible();
  expect(chamou, 'não deveria ter ido à rede com CPF inválido').toBe(false);
});

// ── Foco: piso de acessibilidade da T7 ──────────────────────────────────────
// O `Dialog` compartilhado foca o primeiro elemento FOCÁVEL DO PAINEL INTEIRO
// (o botão "Fechar" do cabeçalho, que vem antes do formulário no DOM) — sem a
// correção específica deste diálogo, o requisito "foco no primeiro campo"
// falharia mesmo com o teste genérico do `Dialog` passando em outro lugar.
// A restauração ao fechar (`Dialog.tsx:59,106`) devolve o foco ao elemento que
// estava ativo na abertura: era o botão do topo da aba Pessoas, hoje é o
// "Pessoa nova em Sem setor" do cartão. Mesmo mecanismo, gatilho novo.

test('o foco vai para o primeiro campo ao abrir, e volta para o botão ao fechar', async ({ page }) => {
  await abrirHierarquiaEmLista(page);

  const botaoAbrir = gatilhoDeCriarPessoa(page);
  await botaoAbrir.click();
  await expect(page.getByRole('dialog').getByLabel('Nome completo')).toBeFocused();

  await page.keyboard.press('Escape');
  await expect(botaoAbrir).toBeFocused();
});

// ── Erros que a Edge Function devolve de verdade, cada um com mensagem própria ──
// Ver supabase/functions/criar-funcionario/index.ts — as quatro mensagens
// abaixo são exatamente as que a function escreve, propagadas por
// `lib/services/funcionarios.ts` (padrão de `lerNota.ts`/`cotacoes.ts`: ler o
// corpo do `Response` em `error.context`, senão elas colapsam num genérico).

test('409 de e-mail já existente mostra a mensagem específica', async ({ page }) => {
  await page.route('**/functions/v1/criar-funcionario', (rota) =>
    rota.fulfill({
      status: 409,
      contentType: 'application/json',
      body: JSON.stringify({ erro: 'Já existe uma conta com este e-mail.' }),
    }),
  );

  const dialogo = await abrirDialogo(page);
  await preencherFormulario(dialogo);
  await dialogo.getByRole('button', { name: /criar conta/i }).click();

  await expect(dialogo.getByText('Já existe uma conta com este e-mail.')).toBeVisible();
});

test('409 de CPF já cadastrado mostra a mensagem específica', async ({ page }) => {
  await page.route('**/functions/v1/criar-funcionario', (rota) =>
    rota.fulfill({
      status: 409,
      contentType: 'application/json',
      body: JSON.stringify({ erro: 'Este CPF já está cadastrado no Volt. Confira o número ou fale com o suporte.' }),
    }),
  );

  const dialogo = await abrirDialogo(page);
  await preencherFormulario(dialogo);
  await dialogo.getByRole('button', { name: /criar conta/i }).click();

  await expect(
    dialogo.getByText('Este CPF já está cadastrado no Volt. Confira o número ou fale com o suporte.'),
  ).toBeVisible();
});

test('429 de teto por hora avisa para tentar mais tarde', async ({ page }) => {
  await page.route('**/functions/v1/criar-funcionario', (rota) =>
    rota.fulfill({
      status: 429,
      contentType: 'application/json',
      body: JSON.stringify({
        erro: 'Muitas contas criadas para este espaço na última hora. Tente novamente daqui a pouco.',
      }),
    }),
  );

  const dialogo = await abrirDialogo(page);
  await preencherFormulario(dialogo);
  await dialogo.getByRole('button', { name: /criar conta/i }).click();

  await expect(
    dialogo.getByText('Muitas contas criadas para este espaço na última hora. Tente novamente daqui a pouco.'),
  ).toBeVisible();
});

// A mensagem do 403 mudou na Task 5 (Empresa 2B): quem tem o verbo
// `gerir_pessoas` também cria conta, então "só o administrador pode" descreveria
// uma regra que a function já não aplica. O texto aqui espelha o que ela
// escreve hoje — ver `criar-funcionario/index.ts`.
test('403 de quem não tem permissão mostra a mensagem específica', async ({ page }) => {
  await page.route('**/functions/v1/criar-funcionario', (rota) =>
    rota.fulfill({
      status: 403,
      contentType: 'application/json',
      body: JSON.stringify({ erro: 'Você não tem permissão para criar contas nesta empresa.' }),
    }),
  );

  const dialogo = await abrirDialogo(page);
  await preencherFormulario(dialogo);
  await dialogo.getByRole('button', { name: /criar conta/i }).click();

  await expect(dialogo.getByText('Você não tem permissão para criar contas nesta empresa.')).toBeVisible();
});

// ── A senha nunca é persistida ──────────────────────────────────────────────
// Prova por evidência, não por promessa: depois de criada a conta, o valor da
// senha não pode estar em NENHUMA chave de localStorage nem sessionStorage.
//
// ⚠️ ÂNCORA CONTRA VERDE FALSO — duas, e as duas são necessárias.
// `Object.values(storage).some(...)` é `false` também num storage VAZIO, e
// `.some` sobre `[]` nunca falha. Por isso o teste (1) exige a senha VISÍVEL
// antes de olhar o storage — sem conta criada não há o que vazar — e (2) exige
// que o `localStorage` tenha ALGUMA chave: o clique em "Lista" grava
// `volt.hierarquia.visao` (`ListaHierarquia.tsx:92-98`), então a varredura roda
// sobre um objeto povoado de verdade. Sem (2), um dia em que a app parasse de
// escrever qualquer coisa (ou o storage fosse bloqueado) deixaria este teste
// verde sem ter vigiado nada.

test('a senha não fica em localStorage nem em sessionStorage', async ({ page }) => {
  const dialogo = await abrirDialogo(page);
  await preencherFormulario(dialogo);
  await dialogo.getByRole('button', { name: /criar conta/i }).click();
  await expect(dialogo.getByText('t7Kq-9wvR-2Lmz')).toBeVisible();

  const chavesEmLocalStorage = await page.evaluate(() => Object.keys(localStorage).length);
  expect(
    chavesEmLocalStorage,
    'a varredura precisa rodar sobre um localStorage POVOADO — senão o `some` é vacuamente falso',
  ).toBeGreaterThan(0);

  const achadaEmLocalStorage = await page.evaluate(() =>
    Object.values(localStorage).some((v) => v.includes('t7Kq-9wvR-2Lmz')),
  );
  const achadaEmSessionStorage = await page.evaluate(() =>
    Object.values(sessionStorage).some((v) => v.includes('t7Kq-9wvR-2Lmz')),
  );

  expect(achadaEmLocalStorage, 'a senha não deveria estar em localStorage').toBe(false);
  expect(achadaEmSessionStorage, 'a senha não deveria estar em sessionStorage').toBe(false);
});

// ── Fechar e reabrir não pode deixar a senha anterior sobreviver ───────────
// Achado da revisão da T7 (Importante 1): o efeito que zera o estado rodava
// SÓ ao abrir (`if (!open) return;`). Criar a conta da Carla, fechar e
// reabrir para cadastrar o Pedro deixava `criado` (com a senha da Carla)
// vivo até o efeito de ABERTURA rodar — depois da primeira pintura da
// reabertura. Corrigido zerando o estado nas DUAS transições de `open`. Este
// teste prova o ciclo inteiro, não só a abertura isolada.
//
// ⚠️ ÂNCORA CONTRA VERDE FALSO: o `toHaveCount(0)` final seria verdade também
// num diálogo que não reabriu. As asserções positivas que vêm antes é que
// sustentam a negativa — os quatro `toHaveValue('')` exigem os campos
// EXISTINDO, e o "Criar conta" visível prova que o diálogo voltou ao passo do
// FORMULÁRIO, não ficou no passo da senha.

test('fechar e reabrir limpa o formulário e a senha da criação anterior', async ({ page }) => {
  // Cria a conta da Carla e vê a senha dela.
  const dialogo = await abrirDialogo(page);
  await preencherFormulario(dialogo);
  await dialogo.getByRole('button', { name: /criar conta/i }).click();
  await expect(dialogo.getByText('t7Kq-9wvR-2Lmz')).toBeVisible();

  // Fecha o diálogo pelo botão "Concluir".
  await dialogo.getByRole('button', { name: /concluir/i }).click();

  // Reabre para cadastrar outra pessoa.
  await gatilhoDeCriarPessoa(page).click();
  const reaberto = page.getByRole('dialog');
  await expect(reaberto).toBeVisible();

  // O diálogo voltou ao passo do FORMULÁRIO...
  await expect(reaberto.getByRole('button', { name: /criar conta/i })).toBeVisible();

  // ...em branco...
  await expect(reaberto.getByLabel('Nome completo')).toHaveValue('');
  await expect(reaberto.getByLabel('E-mail')).toHaveValue('');
  await expect(reaberto.getByLabel('CPF')).toHaveValue('');
  await expect(reaberto.getByLabel('Nascimento')).toHaveValue('');

  // ...e a senha da Carla não está em lugar nenhum do DOM — nem escondida,
  // ausente de verdade.
  await expect(page.getByText('t7Kq-9wvR-2Lmz')).toHaveCount(0);
});
