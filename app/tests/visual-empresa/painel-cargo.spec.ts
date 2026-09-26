/**
 * O painel de Cargo (Tarefa 4 do plano "Hierarquia A2: painéis e abas
 * somem", spec B4) — o conteúdo real que entra na região única do painel
 * (Tarefa 2) quando alguém clica na placa de um cargo: nome/grau/escopo/
 * matriz de permissões (`EditorDeCargo`, reaproveitado por inteiro),
 * duplicar e apagar.
 *
 * Dados: 3 cargos --
 * - Gerente (nível 3, `gerir_cargos`) — o cargo do DONO nos testes de
 *   conteúdo/salvar/duplicar/apagar, e o cargo do próprio DELEGADO nos
 *   testes de recorte de autoridade (abrir o PRÓPRIO cargo é o caso mais
 *   comum de "visível, mas não editável" -- nível não estritamente abaixo
 *   do dele, `HierarquiaPage.tsx:150-156`).
 * - Assistente (nível 5) — abaixo do Gerente, para provar que o MESMO
 *   delegado EDITA um cargo dentro do alcance dele (contraste com o
 *   próprio cargo, acima).
 * - 1 pessoa (Bruno, cargo Gerente) — para o texto de "apagar afeta N
 *   pessoas" (mesmo cálculo de `AbaCargos.apagar`).
 */
import { expect, test } from 'playwright/test';
import type { Page, Route } from 'playwright/test';
import { interceptarPerfilAcesso, interceptarRest } from '../visual/helpers/mock-rest';
import { medirAlvosTocaveis } from '../visual/helpers/piso';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';

const EMPRESA_ID = 'empresa-painel-cargo';
const DONO_ID = 'dono-painel-cargo';
const DELEGADO_ID = 'delegado-painel-cargo';
const BRUNO_ID = 'bruno-pc';

const CARGO_GERENTE = {
  id: 'cargo-gerente-pc',
  nome: 'Gerente',
  escopo: 'setor',
  permissoes: ['lancar', 'gerir_pessoas', 'gerir_cargos'],
  nivel: 3,
};
const CARGO_ASSISTENTE = {
  id: 'cargo-assistente-pc',
  nome: 'Assistente',
  escopo: 'proprios',
  permissoes: ['lancar'],
  nivel: 5,
};

test.beforeEach(async ({ page }) => {
  // `prefers-reduced-motion` -- `PainelHierarquia.tsx` desliga a transição de
  // entrada (`motion-reduce:transition-none`) com isto ligado, então a
  // folha do cargo já nasce na posição final (sem `translate-y-full`
  // residual — spec 2026-09-24-tela-de-cargo-folha §4.4). Sem
  // isto, medir a caixa logo depois de abrir (via `page.evaluate`, que NÃO
  // espera a animação como os métodos de `Locator` esperam) mede o painel a
  // meio caminho de fora da tela -- é exatamente o que `medirAlvosTocaveis`
  // pegou aqui (x>1280 num viewport de 1280), mesmo instrumento que
  // `contraste-tokens.spec.ts` já usa pelo mesmo motivo.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  // Rede de contenção primeiro (LIFO: rota específica registrada depois
  // vence) -- mesmo padrão de `painel-setor.spec.ts`.
  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await interceptarRest(page, 'cargos', [CARGO_GERENTE, CARGO_ASSISTENTE]);
  // Deixa a guarda de rota (`RotaHierarquia`) passar: dono OU `gerir_pessoas`.
  await page.route('**/rest/v1/rpc/espacos_onde_posso*', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([EMPRESA_ID]) }),
  );
  await interceptarRest(page, 'espacos', [{ id: EMPRESA_ID, nome: 'Empresa Painel Cargo', pessoal: false }]);
});

async function comoDono(page: Page) {
  await injetarSessaoFake(page, DONO_ID);
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espaco_membros', [
    { usuario_id: DONO_ID, papel: 'dono', cargo_id: null, setor_id: null, ativo: true },
    { usuario_id: BRUNO_ID, papel: 'membro', cargo_id: CARGO_GERENTE.id, setor_id: null, ativo: true },
  ]);
  await interceptarRest(page, 'rpc/membros_do_espaco', [
    { usuario_id: DONO_ID, nome: 'Dono Teste', avatar_url: null, papel: 'dono' },
    { usuario_id: BRUNO_ID, nome: 'Bruno', avatar_url: null, papel: 'membro' },
  ]);
}

/** Sessão de um GERENTE DELEGADO: o próprio vínculo tem o cargo Gerente
 *  (nível 3, `gerir_cargos`) -- não é dono, mas `RotaHierarquia` deixa
 *  passar porque `gerir_pessoas` está entre os verbos do cargo. */
async function comoDelegado(page: Page) {
  await injetarSessaoFake(page, DELEGADO_ID);
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espaco_membros', [
    { usuario_id: DELEGADO_ID, papel: 'membro', cargo_id: CARGO_GERENTE.id, setor_id: null, ativo: true },
    { usuario_id: BRUNO_ID, papel: 'membro', cargo_id: CARGO_GERENTE.id, setor_id: null, ativo: true },
  ]);
  await interceptarRest(page, 'rpc/membros_do_espaco', [
    { usuario_id: DELEGADO_ID, nome: 'Delegado Teste', avatar_url: null, papel: 'membro' },
    { usuario_id: BRUNO_ID, nome: 'Bruno', avatar_url: null, papel: 'membro' },
  ]);
}

async function abrirGrade(page: Page) {
  await page.goto('/empresa/pessoas');
  await page.getByRole('button', { name: 'Grade' }).click();
}

async function abrirPainelDoCargo(page: Page, nomeCargo: string) {
  await abrirGrade(page);
  await page.getByRole('button', { name: new RegExp(`Cargo ${nomeCargo},`) }).click();
  return page.getByRole('dialog', { name: 'Cargo' });
}

// ── Conteúdo -- EditorDeCargo reaproveitado, não empobrecido ───────────────

test('abrir a placa do cargo abre o painel do cargo certo', async ({ page }) => {
  await comoDono(page);
  const painel = await abrirPainelDoCargo(page, 'Gerente');
  await expect(painel).toBeVisible();
  await expect(painel.getByText('Gerente').first()).toBeVisible();
  await expect(painel.getByRole('textbox', { name: 'Nome do cargo' })).toHaveValue('Gerente');
  await expect(painel.getByRole('spinbutton', { name: 'Grau' })).toHaveValue('3');
});

test('a matriz de permissoes aparece -- EditorDeCargo inteiro, nao uma casca vazia', async ({ page }) => {
  await comoDono(page);
  const painel = await abrirPainelDoCargo(page, 'Gerente');
  // Os três radios de escopo (dentro da linha de Lançamentos, grupo "O que
  // ela vê") e pelo menos um checkbox de permissão (matriz "O que ela pode
  // fazer") -- prova de que o editor está inteiro aqui, não recortado.
  await expect(painel.getByRole('radio', { name: 'Vê os lançamentos de toda a empresa' })).toBeVisible();
  await expect(painel.getByRole('radio', { name: 'Vê só os lançamentos do setor dela', exact: true })).toBeChecked();
  await expect(painel.getByRole('checkbox', { name: 'Lançar despesa e receita' })).toBeChecked();
  await expect(painel.getByRole('checkbox', { name: 'Criar e apagar cargos abaixo do dela' })).toBeChecked();
  // O aviso de `anexar_nota` (achado da Fase 6 Task 7) também reaproveitado.
  await expect(painel.getByText('Ainda sem controle no banco')).toBeVisible();
});

// ── Editar -- grava por atualizarCargo ──────────────────────────────────────

test('editar o nome e o grau grava por atualizarCargo', async ({ page }) => {
  await comoDono(page);
  let corpoRecebido: Record<string, unknown> | null = null;
  await page.route('**/rest/v1/cargos*', async (rota: Route) => {
    if (rota.request().method() !== 'PATCH') return rota.fallback();
    corpoRecebido = rota.request().postDataJSON();
    await rota.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ...CARGO_GERENTE, nome: 'Gerente Novo', nivel: 2 }),
    });
  });

  const painel = await abrirPainelDoCargo(page, 'Gerente');
  await painel.getByRole('textbox', { name: 'Nome do cargo' }).fill('Gerente Novo');
  await painel.getByRole('spinbutton', { name: 'Grau' }).fill('2');
  await painel.getByRole('button', { name: 'Salvar' }).click();

  await expect(page.locator('[data-avisos] [role="status"]')).toContainText('Cargo atualizado');
  expect(corpoRecebido, 'o PATCH chegou com nome e grau').not.toBeNull();
  expect((corpoRecebido as unknown as Record<string, unknown>).nome).toBe('Gerente Novo');
  expect((corpoRecebido as unknown as Record<string, unknown>).nivel).toBe(2);

  // Achado 2 da revisão final de branch inteiro (Task 7): o toast fica FORA
  // do `role="dialog" aria-modal="true"` do painel, e leitor de tela
  // tipicamente suprime conteúdo fora do modal focado -- este `sr-only`
  // DENTRO do painel é a confirmação que sobra para quem usa AT.
  // `toBeVisible()` não serve para `sr-only` (é intencionalmente invisível);
  // e `getByRole(..., { name })` não serve aqui porque o algoritmo de
  // accname do Chromium não conta texto de um `sr-only` (clip a 0×0) como
  // nome, mesmo com o elemento no DOM e lido de verdade por leitor de tela
  // -- por isso o alvo é `role="status"` sem filtro de nome, com o texto
  // conferido por `toHaveText` (lê `textContent`, não o accname).
  await expect(painel.locator('[role="status"].sr-only')).toHaveText('Cargo salvo.');
});

/**
 * ── GUARDA 1 -- GATE DE NOME VAZIO ANTES DA REDE ─────────────────────────
 * Mesma disciplina de `painel-setor.spec.ts` ("nome vazio e recusado ANTES
 * de ir a rede"): o PATCH tem de FALHAR de propósito (500) para provar que
 * a rejeição acontece ANTES dele -- se `salvar()` (em `PainelDeCargo.tsx`)
 * chamasse `atualizarCargo.mutateAsync` mesmo com nome vazio, este handler
 * dispararia e a mensagem na tela seria a do servidor (500), não a do gate.
 *
 * `EditorDeCargo.salvar()` (`components/EditorDeCargo.tsx:230-239`) NÃO faz
 * esta checagem -- ela mora em `PainelDeCargo.salvar()` (o `aoSalvar` que o
 * painel passa para o editor). Prova de mutação rodada e revertida: ver o
 * relatório desta tarefa para os dois comandos e as duas saídas (comentar o
 * `if (nomeTrim === '')` em `PainelDeCargo.tsx`).
 */
test('nome vazio e recusado ANTES de ir a rede -- nenhum PATCH dispara', async ({ page }) => {
  await comoDono(page);
  let patchDisparou = false;
  await page.route('**/rest/v1/cargos*', async (rota: Route) => {
    if (rota.request().method() !== 'PATCH') return rota.fallback();
    patchDisparou = true;
    await rota.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"nao deveria chegar aqui"}' });
  });

  const painel = await abrirPainelDoCargo(page, 'Gerente');
  await painel.getByRole('textbox', { name: 'Nome do cargo' }).fill('   '); // só espaço -- trim vira vazio
  await painel.getByRole('button', { name: 'Salvar' }).click();

  await expect(painel.getByText('Informe o nome do cargo.')).toBeVisible();
  await expect(painel.getByText('nao deveria chegar aqui')).toHaveCount(0);
  expect(patchDisparou, 'nenhum PATCH deveria ter disparado para um nome vazio').toBe(false);
});

/**
 * ── GUARDA 2 -- CAMPO QUE NÃO MUDOU NÃO É CORROMPIDO ─────────────────────
 * Diferente do ícone de Setor (que tinha um valor-DEFAULT substituto quando
 * "não escolhido"), `EditorDeCargo` inicializa `escopo`/`nivel`/`permissoes`
 * sempre a partir do PRÓPRIO `cargo` (nunca de um sentinela) -- ver o
 * docblock de `PainelDeCargo.tsx`. Editar só o nome ainda assim tem de
 * devolver os valores REAIS do cargo no PATCH, não um valor incorreto.
 * Prova de mutação rodada e revertida (ver o relatório): trocar o
 * encaminhamento de `entrada` em `PainelDeCargo.salvar()` por um spread
 * condicional (o padrão do ícone de Setor, aplicado errado aqui) faz este
 * teste reprovar -- `escopo`/`nivel`/`permissoes` sairiam do corpo do PATCH.
 */
test('editar so o nome preserva escopo, grau e permissoes originais no PATCH', async ({ page }) => {
  await comoDono(page);
  let corpoRecebido: Record<string, unknown> | null = null;
  await page.route('**/rest/v1/cargos*', async (rota: Route) => {
    if (rota.request().method() !== 'PATCH') return rota.fallback();
    corpoRecebido = rota.request().postDataJSON();
    await rota.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ...CARGO_GERENTE, nome: 'Gerente Novo' }),
    });
  });

  const painel = await abrirPainelDoCargo(page, 'Gerente');
  await painel.getByRole('textbox', { name: 'Nome do cargo' }).fill('Gerente Novo');
  await painel.getByRole('button', { name: 'Salvar' }).click();

  await expect(page.locator('[data-avisos] [role="status"]')).toContainText('Cargo atualizado');
  expect(corpoRecebido, 'o PATCH chegou').not.toBeNull();
  const corpo = corpoRecebido as unknown as Record<string, unknown>;
  expect(corpo.escopo, 'escopo nao deveria ter mudado').toBe(CARGO_GERENTE.escopo);
  expect(corpo.nivel, 'nivel nao deveria ter mudado').toBe(CARGO_GERENTE.nivel);
  expect(corpo.permissoes, 'permissoes nao deveriam ter mudado').toEqual(CARGO_GERENTE.permissoes);
});

// ── Duplicar ─────────────────────────────────────────────────────────────

test('duplicar cria um cargo novo com o mesmo escopo/grau/permissoes', async ({ page }) => {
  await comoDono(page);
  let corpoRecebido: Record<string, unknown> | null = null;
  await page.route('**/rest/v1/cargos*', async (rota: Route) => {
    if (rota.request().method() !== 'POST') return rota.fallback();
    corpoRecebido = rota.request().postDataJSON();
    await rota.fulfill({
      status: 201,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'cargo-gerente-copia-pc',
        nome: 'Gerente (cópia)',
        escopo: CARGO_GERENTE.escopo,
        permissoes: CARGO_GERENTE.permissoes,
        nivel: CARGO_GERENTE.nivel,
      }),
    });
  });

  const painel = await abrirPainelDoCargo(page, 'Gerente');
  await painel.getByRole('button', { name: 'Duplicar' }).click();

  expect(corpoRecebido, 'o POST de duplicar chegou').not.toBeNull();
  const corpo = corpoRecebido as unknown as Record<string, unknown>;
  expect(corpo.nome).toBe('Gerente (cópia)');
  expect(corpo.escopo).toBe(CARGO_GERENTE.escopo);
  expect(corpo.nivel).toBe(CARGO_GERENTE.nivel);
  expect(corpo.permissoes).toEqual(CARGO_GERENTE.permissoes);
});

// ── Apagar -- mostra quantas pessoas ficam sem cargo ────────────────────────

test('apagar um cargo com pessoas mostra quantas ficam sem cargo', async ({ page }) => {
  await comoDono(page);
  await page.route('**/rest/v1/cargos*', async (rota: Route) => {
    if (rota.request().method() !== 'DELETE') return rota.fallback();
    await rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([{ id: CARGO_GERENTE.id }]) });
  });

  const painel = await abrirPainelDoCargo(page, 'Gerente');
  await painel.getByRole('button', { name: 'Apagar cargo' }).click();
  // Bruno (o único vínculo com este cargo no mock) ficaria sem cargo.
  await expect(
    page.getByRole('dialog', { name: /Apagar/ }).getByText(/1 pessoa ficará sem cargo nenhum/),
  ).toBeVisible();
  await page.getByRole('dialog', { name: /Apagar/ }).getByRole('button', { name: 'Apagar cargo' }).click();

  await expect(page.getByRole('dialog')).toHaveCount(0);
});

// ── O RECORTE DE AUTORIDADE -- a prova de mutação vive aqui ────────────────

/**
 * Um GERENTE DELEGADO que abre o PRÓPRIO cargo (Gerente, nível 3 -- o dele
 * mesmo) vê SOMENTE LEITURA: `possoMexerEm` (`HierarquiaPage.tsx:158-163`)
 * exige `cargo.nivel` ESTRITAMENTE menor que `meuNivel` -- o próprio cargo
 * nunca passa (`nivel <= meuNivel`). Sem este recorte, um gerente
 * conseguiria promover/rebaixar A SI MESMO ou marcar verbos que ele nem tem
 * hoje -- o Critical da Fase 6 Task 7 que este painel não pode repetir.
 *
 * Prova de mutação rodada e revertida (ver o relatório): forçar
 * `const editavel = true;` em `PainelDeCargo.tsx` (ignorando `possoMexerEm`)
 * faz este teste reprovar -- "Salvar"/"Duplicar"/"Apagar cargo" apareceriam
 * para um cargo que o RLS (`cargos_update`, 0045) recusaria.
 */
test('um gerente delegado abre o PROPRIO cargo e ve so leitura -- sem Salvar, Duplicar ou Apagar', async ({
  page,
}) => {
  await comoDelegado(page);
  const painel = await abrirPainelDoCargo(page, 'Gerente');

  await expect(painel.getByText('Gerente').first()).toBeVisible();
  await expect(painel.getByRole('textbox', { name: 'Nome do cargo' })).toHaveCount(0);
  await expect(painel.getByRole('button', { name: 'Salvar' })).toHaveCount(0);
  await expect(painel.getByRole('button', { name: 'Duplicar' })).toHaveCount(0);
  await expect(painel.getByRole('button', { name: 'Apagar cargo' })).toHaveCount(0);
  // A leitura ainda mostra o que o cargo PODE -- só não deixa mexer.
  // `exact: true` porque a Task 5 pôs `FaixaDeResumo` no topo desta mesma
  // tela, e a frase dela repete estas duas expressões dentro de uma sentença
  // maior -- sem `exact`, `getByText` bate nos DOIS lugares (strict mode).
  await expect(painel.getByText('Vê só os lançamentos do setor dela', { exact: true })).toBeVisible();
  await expect(painel.getByText('Criar e apagar cargos abaixo do dela', { exact: true })).toBeVisible();
});

/** Contraste com o teste acima: o MESMO delegado edita um cargo ABAIXO do
 *  dele (Assistente, nível 5 > 3) -- prova que o recorte é por NÍVEL, não
 *  "delegado nunca edita nada". */
test('o mesmo gerente delegado EDITA um cargo abaixo do dele', async ({ page }) => {
  await comoDelegado(page);
  const painel = await abrirPainelDoCargo(page, 'Assistente');

  await expect(painel.getByRole('textbox', { name: 'Nome do cargo' })).toHaveValue('Assistente');
  await expect(painel.getByRole('button', { name: 'Salvar' })).toBeVisible();
  await expect(painel.getByRole('button', { name: 'Apagar cargo' })).toBeVisible();

  // E o mirror dos OUTROS dois eixos (0045/0047) continua valendo aqui: o
  // delegado (verbos `lancar,gerir_pessoas,gerir_cargos`, escopo `setor`)
  // não pode marcar um verbo que ele mesmo não tem, nem um escopo mais largo
  // que o dele -- `EditorDeCargo` já desabilita essas opções (achado
  // Critical da Fase 6 Task 7); este painel só passa `permissoesPermitidas`/
  // `escoposPermitidos` adiante, sem recalcular.
  await expect(painel.getByRole('checkbox', { name: 'Apagar lançamento' })).toBeDisabled();
  await expect(painel.getByRole('radio', { name: 'Vê os lançamentos de toda a empresa' })).toBeDisabled();
});

// ── Piso de 44px (constraint global) ────────────────────────────────────────

/**
 * `medirAlvosTocaveis` (não `boundingBox()` cru): os radios/checkboxes de
 * `EditorDeCargo` são `<input class="sr-only">` com o `<label>` como caixa
 * clicável de verdade (`components/EditorDeCargo.tsx:69-73`) -- medir o
 * `<input>` direto mede 1px e reprova pelo motivo ERRADO. O helper já sabe
 * disso (regra 3 do docblock de `piso.ts`) -- é o mesmo instrumento que o
 * resto da suíte usa.
 */
test('os alvos tocaveis novos do painel passam do piso de 44px', async ({ page }) => {
  await comoDono(page);
  await abrirPainelDoCargo(page, 'Gerente');

  const alvos = await medirAlvosTocaveis(page, '[role="dialog"][aria-modal="true"]');
  // "Salvar alterações", e não "Salvar": o canvas do redesign
  // (`PainelCargo.dc.html:133`) põe a ação principal num rodapé fixo, com o
  // rótulo dizendo o que ela salva. `medirAlvosTocaveis` casa o nome EXATO.
  const nomeados = ['Salvar alterações', 'Duplicar', 'Apagar cargo'];
  for (const nome of nomeados) {
    const alvo = alvos.find((a) => a.nome === nome);
    expect(alvo, `botão "${nome}" não foi medido`).toBeTruthy();
    expect(alvo?.temCaixa, `"${nome}" sem caixa tocável`).toBe(true);
    expect(alvo?.alturaTocavel ?? 0, `"${nome}": altura`).toBeGreaterThanOrEqual(44);
  }

  // Só os radios/checkboxes da matriz -- exclui os `<input type="text|number">`
  // (Nome do cargo, Grau), que não são o alvo deste teste.
  const radiosECheckboxes = alvos.filter(
    (a) => a.tag === 'input' && a.temCaixa && a.nome !== 'Nome do cargo' && a.nome !== 'Grau',
  );
  expect(radiosECheckboxes.length, 'nenhum radio/checkbox medido').toBeGreaterThan(0);
  for (const a of radiosECheckboxes) {
    expect(a.alturaTocavel, `célula "${a.nome}": altura`).toBeGreaterThanOrEqual(44);
    expect(a.larguraTocavel, `célula "${a.nome}": largura`).toBeGreaterThanOrEqual(44);
  }
});
