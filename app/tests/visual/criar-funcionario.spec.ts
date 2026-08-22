import { expect, test } from 'playwright/test';

test.beforeEach(async ({ page }) => {
  await page.route('**/auth/v1/**', (rota) => rota.fulfill({ status: 200, body: '{}' }));
  // Catch-all PRIMEIRO — rota específica registrada depois ganha precedência.
  await page.route('**/rest/v1/**', (rota) => rota.fulfill({ status: 200, body: '[]' }));
  // Vínculo do DONO (item 2 da onda de correção da revisão ampla): desde que
  // "Criar conta de funcionário" passou a ser gated por `souDono ||
  // gerir_pessoas` em `PessoasPage.tsx`, o catch-all `[]` acima (nenhum
  // vínculo para `usuario-mock`) escondia o botão e todo teste deste arquivo
  // — que testa o FORMULÁRIO/fluxo de criação, não permissão — travava
  // esperando um botão que nunca aparecia. Este arquivo sempre operou como o
  // dono (nenhum destes testes mexe em cargo/setor do chamador).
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

async function preencherFormulario(page: import('playwright/test').Page) {
  await page.getByRole('button', { name: /criar conta de funcion/i }).click();
  await page.getByLabel('Nome completo').fill('Carla Souza');
  await page.getByLabel('E-mail').fill('carla@empresa.com.br');
  await page.getByLabel('CPF').fill('11144477735');
  await page.getByLabel('Nascimento').fill('1994-03-14');
}

test('a senha aparece depois de criar, e é copiável', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/__preview/empresa-pessoas');

  await page.getByRole('button', { name: /criar conta de funcion/i }).click();
  await page.getByLabel('Nome completo').fill('Carla Souza');
  await page.getByLabel('E-mail').fill('carla@empresa.com.br');
  await page.getByLabel('CPF').fill('11144477735');
  await page.getByLabel('Nascimento').fill('1994-03-14');
  await page.getByRole('button', { name: /criar conta/i }).click();

  await expect(page.getByText('t7Kq-9wvR-2Lmz')).toBeVisible();
  await expect(page.getByRole('button', { name: /copiar/i })).toBeVisible();
});

test('a senha NÃO aparece antes de a conta existir', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/__preview/empresa-pessoas');
  await page.getByRole('button', { name: /criar conta de funcion/i }).click();

  await expect(page.getByText(/senha provis/i)).toHaveCount(0);
});

test('CPF com dígito verificador errado é barrado antes da rede', async ({ page }) => {
  let chamou = false;
  await page.route('**/functions/v1/criar-funcionario', (rota) => {
    chamou = true;
    return rota.fulfill({ status: 200, body: '{}' });
  });

  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/__preview/empresa-pessoas');
  await page.getByRole('button', { name: /criar conta de funcion/i }).click();
  await page.getByLabel('Nome completo').fill('Carla Souza');
  await page.getByLabel('E-mail').fill('carla@empresa.com.br');
  await page.getByLabel('CPF').fill('11111111111');
  await page.getByLabel('Nascimento').fill('1994-03-14');
  await page.getByRole('button', { name: /criar conta/i }).click();

  await expect(page.getByText(/cpf/i)).toBeVisible();
  expect(chamou, 'não deveria ter ido à rede com CPF inválido').toBe(false);
});

// ── Foco: piso de acessibilidade da T7 ──────────────────────────────────────
// O `Dialog` compartilhado foca o primeiro elemento FOCÁVEL DO PAINEL INTEIRO
// (o botão "Fechar" do cabeçalho, que vem antes do formulário no DOM) — sem a
// correção específica deste diálogo, o requisito "foco no primeiro campo"
// falharia mesmo com o teste genérico do `Dialog` passando em outro lugar.

test('o foco vai para o primeiro campo ao abrir, e volta para o botão ao fechar', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/__preview/empresa-pessoas');

  const botaoAbrir = page.getByRole('button', { name: /criar conta de funcion/i });
  await botaoAbrir.click();
  await expect(page.getByLabel('Nome completo')).toBeFocused();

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

  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/__preview/empresa-pessoas');
  await preencherFormulario(page);
  await page.getByRole('button', { name: /criar conta/i }).click();

  await expect(page.getByText('Já existe uma conta com este e-mail.')).toBeVisible();
});

test('409 de CPF já cadastrado mostra a mensagem específica', async ({ page }) => {
  await page.route('**/functions/v1/criar-funcionario', (rota) =>
    rota.fulfill({
      status: 409,
      contentType: 'application/json',
      body: JSON.stringify({ erro: 'Este CPF já está cadastrado no Volt. Confira o número ou fale com o suporte.' }),
    }),
  );

  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/__preview/empresa-pessoas');
  await preencherFormulario(page);
  await page.getByRole('button', { name: /criar conta/i }).click();

  await expect(
    page.getByText('Este CPF já está cadastrado no Volt. Confira o número ou fale com o suporte.'),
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

  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/__preview/empresa-pessoas');
  await preencherFormulario(page);
  await page.getByRole('button', { name: /criar conta/i }).click();

  await expect(
    page.getByText('Muitas contas criadas para este espaço na última hora. Tente novamente daqui a pouco.'),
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

  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/__preview/empresa-pessoas');
  await preencherFormulario(page);
  await page.getByRole('button', { name: /criar conta/i }).click();

  await expect(page.getByText('Você não tem permissão para criar contas nesta empresa.')).toBeVisible();
});

// ── A senha nunca é persistida ──────────────────────────────────────────────
// Prova por evidência, não por promessa: depois de criada a conta, o valor da
// senha não pode estar em NENHUMA chave de localStorage nem sessionStorage.

test('a senha não fica em localStorage nem em sessionStorage', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/__preview/empresa-pessoas');
  await preencherFormulario(page);
  await page.getByRole('button', { name: /criar conta/i }).click();
  await expect(page.getByText('t7Kq-9wvR-2Lmz')).toBeVisible();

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

test('fechar e reabrir limpa o formulário e a senha da criação anterior', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/__preview/empresa-pessoas');

  // Cria a conta da Carla e vê a senha dela.
  await preencherFormulario(page);
  await page.getByRole('button', { name: /criar conta/i }).click();
  await expect(page.getByText('t7Kq-9wvR-2Lmz')).toBeVisible();

  // Fecha o diálogo pelo botão "Concluir".
  await page.getByRole('button', { name: /concluir/i }).click();

  // Reabre para cadastrar outra pessoa.
  await page.getByRole('button', { name: /criar conta de funcion/i }).click();

  // O formulário volta em branco...
  await expect(page.getByLabel('Nome completo')).toHaveValue('');
  await expect(page.getByLabel('E-mail')).toHaveValue('');
  await expect(page.getByLabel('CPF')).toHaveValue('');
  await expect(page.getByLabel('Nascimento')).toHaveValue('');

  // ...e a senha da Carla não está em lugar nenhum do DOM — nem escondida,
  // ausente de verdade.
  await expect(page.getByText('t7Kq-9wvR-2Lmz')).toHaveCount(0);
});
