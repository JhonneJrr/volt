/**
 * A visão em lista da Hierarquia -- Tarefa 1 do plano A3a ("lista, criação,
 * corte"). A grade não cabe em 390px (spec B5); a lista é o substituto que
 * cabe, e é o padrão no celular. Mesmos dados de `grade-hierarquia.spec.ts`
 * (sufixo `-lh` em vez de `-gh`), de propósito: os dois arquivos testam a
 * MESMA `matriz`, só desenhada diferente -- reusar a forma dos dados torna
 * "a lista mostra o mesmo que a grade" uma comparação de verdade, não uma
 * coincidência de fixture.
 */
import { expect, test } from 'playwright/test';
import { corDeFundoDe, corDoTextoPintadoDe, razaoDeContraste } from '../visual/helpers/contraste';
import { interceptarPerfilAcesso, interceptarRest } from '../visual/helpers/mock-rest';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';
// ⚠️ A chave vem de `visaoDaHierarquia.ts`, não mais de `ListaHierarquia.tsx`:
// desde que a Lista monta o cartão "Categorias", importar o COMPONENTE aqui
// arrastaria `lib/hooks` → `lib/supabase` para dentro do Node do runner, e
// `import.meta.env` é `undefined` lá (o arquivo inteiro morria antes do
// primeiro `test()`). Ver o docblock do módulo novo.
import { CHAVE_VISAO_HIERARQUIA } from '../../src/features/empresa/hierarquia/visaoDaHierarquia';

const EMPRESA_ID = 'empresa-lista-hierarquia';
const DONO_ID = 'dono-lista-hierarquia';

const SETOR_COMERCIAL = { id: 'setor-comercial-lh', nome: 'Comercial', cor: null, icone: null };
const SETOR_OPERACOES = { id: 'setor-operacoes-lh', nome: 'Operações', cor: null, icone: null };

const CARGO_GERENTE = {
  id: 'cargo-gerente-lh',
  nome: 'Gerente',
  escopo: 'setor',
  permissoes: ['lancar', 'gerir_pessoas'],
  nivel: 3,
};
const CARGO_ANALISTA = {
  id: 'cargo-analista-lh',
  nome: 'Analista',
  escopo: 'proprios',
  permissoes: ['lancar'],
  nivel: 7,
};

const BRUNO_ID = 'bruno-lh';
const DIEGO_ID = 'diego-lh';
const FERNANDA_ID = 'fernanda-lh';
const TIAGO_ID = 'tiago-lh';

test.beforeEach(async ({ page }) => {
  // Rede de contenção primeiro (LIFO: rota específica registrada depois vence)
  // -- mesmo padrão de `grade-hierarquia.spec.ts`.
  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await injetarSessaoFake(page, DONO_ID);
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [{ id: EMPRESA_ID, nome: 'Empresa Lista Hierarquia', pessoal: false }]);
  await page.route('**/rest/v1/rpc/espacos_onde_posso*', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([EMPRESA_ID]) }),
  );
  await interceptarRest(page, 'setores', [SETOR_COMERCIAL, SETOR_OPERACOES]);
  await interceptarRest(page, 'cargos', [CARGO_GERENTE, CARGO_ANALISTA]);
  await interceptarRest(page, 'espaco_membros', [
    { usuario_id: DONO_ID, papel: 'dono', cargo_id: null, setor_id: null, ativo: true },
    { usuario_id: BRUNO_ID, papel: 'membro', cargo_id: CARGO_GERENTE.id, setor_id: SETOR_COMERCIAL.id, ativo: true },
    { usuario_id: DIEGO_ID, papel: 'membro', cargo_id: CARGO_ANALISTA.id, setor_id: SETOR_COMERCIAL.id, ativo: true },
    {
      usuario_id: FERNANDA_ID,
      papel: 'membro',
      cargo_id: CARGO_ANALISTA.id,
      setor_id: SETOR_OPERACOES.id,
      ativo: true,
    },
    { usuario_id: TIAGO_ID, papel: 'membro', cargo_id: null, setor_id: null, ativo: true },
  ]);
  await interceptarRest(page, 'rpc/membros_do_espaco', [
    { usuario_id: DONO_ID, nome: 'Dono Teste', avatar_url: null, papel: 'dono' },
    { usuario_id: BRUNO_ID, nome: 'Bruno', avatar_url: null, papel: 'membro' },
    { usuario_id: DIEGO_ID, nome: 'Diego', avatar_url: null, papel: 'membro' },
    { usuario_id: FERNANDA_ID, nome: 'Fernanda', avatar_url: null, papel: 'membro' },
    { usuario_id: TIAGO_ID, nome: 'Tiago', avatar_url: null, papel: 'membro' },
  ]);
});

async function abrirLista(page: import('playwright/test').Page) {
  await page.goto('/empresa/pessoas');
  await page.getByRole('button', { name: 'Lista', exact: true }).click();
}

async function abrirGrade(page: import('playwright/test').Page) {
  await page.goto('/empresa/pessoas');
  await page.getByRole('button', { name: 'Grade', exact: true }).click();
}

// ── Step 6: mesmo recorte que a grade ───────────────────────────────────────

/**
 * Réplica do teste "recorte por quem olha" de `grade-hierarquia.spec.ts`,
 * agora contra a Lista: um gerente delegado (não-dono, `gerir_pessoas`,
 * lotado no Comercial) precisa ver o MESMO conjunto na Lista que veria na
 * Grade -- só colegas do PRÓPRIO setor. A Lista não filtra nada por conta
 * própria (docblock de `ListaHierarquia.tsx`); este teste prova que herdar a
 * MESMA `matriz` basta -- sem repetir o recorte, o resultado já é idêntico.
 */
test('a lista mostra o mesmo recorte que a grade -- gerente delegado nao ve colega de outro setor', async ({
  page,
}) => {
  const GERENTE_DELEGADO_ID = 'gerente-delegado-lh';
  const COLEGA_MESMO_SETOR_ID = 'colega-mesmo-setor-lh';
  const COLEGA_OUTRO_SETOR_ID = 'colega-outro-setor-lh';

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

  await abrirLista(page);

  // ⚠️ `— ` no fim do padrão: desde a Tarefa 6 (arrastar na Lista) a pastilha
  // de pessoa também tem uma ALÇA com `aria-label="Mover <nome>"` -- sem o
  // travessão, `/Colega Mesmo Setor/` casaria com os DOIS controles (a alça e
  // o botão que abre o painel), violação de modo estrito. Mesmo precedente já
  // usado em `grade-hierarquia.spec.ts` desde a Tarefa 2 do plano A3b.
  await expect(page.getByRole('button', { name: /Colega Mesmo Setor —/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Colega Outro Setor/ })).toHaveCount(0);
  // O mesmo recorte vale para o GRUPO do setor alheio -- não só para a
  // pessoa: `AbaSetores`/a Grade também escondem o setor que não é o do
  // chamador.
  await expect(page.locator('[data-grupo-setor="setor-operacoes-lh"]')).toHaveCount(0);
});

/**
 * ── O ALVO DA PROVA POR MUTAÇÃO DO RECORTE ──────────────────────────────────
 * Diferente do teste acima (que prova a herança do recorte da `matriz`), este
 * mira o código que SÓ existe dentro de `ListaHierarquia.tsx`: o agrupamento
 * por setor. `montarMatriz`/o recorte por quem olha nunca poderiam causar
 * este bug -- só um `pessoasEm(coluna.setorId, ...)` errado (ex.: trocado por
 * `pessoasEm(null, ...)`) faria Bruno (Comercial) aparecer também dentro do
 * grupo "Operações". A visão é do DONO (vê todo mundo) de propósito: com
 * recorte por quem olha no meio, um bug de agrupamento poderia ficar mascarado
 * atrás de "ele nem deveria ver esta pessoa mesmo".
 */
test('recorte por grupo: pessoa do Comercial nao aparece dentro do grupo Operacoes', async ({ page }) => {
  await abrirLista(page);

  const grupoComercial = page.locator('[data-grupo-setor="setor-comercial-lh"]');
  const grupoOperacoes = page.locator('[data-grupo-setor="setor-operacoes-lh"]');

  // Ver o docblock do teste anterior sobre o travessão -- desambigua a alça
  // (Tarefa 6) do botão que abre o painel.
  await expect(grupoComercial.getByRole('button', { name: /Bruno —/ })).toBeVisible();
  await expect(grupoOperacoes.getByRole('button', { name: /Bruno/ })).toHaveCount(0);

  await expect(grupoOperacoes.getByRole('button', { name: /Fernanda —/ })).toBeVisible();
  await expect(grupoComercial.getByRole('button', { name: /Fernanda/ })).toHaveCount(0);
});

test('quem nao tem cargo nem setor aparece na lista, nao some', async ({ page }) => {
  await abrirLista(page);
  await expect(
    page.locator('[data-grupo-setor="sem-setor"]').getByRole('button', { name: /Tiago —/ }),
  ).toBeVisible();
});

test('cada pessoa abre o painel de Pessoa, cada cabecalho o de Setor, cada cargo o de Cargo', async ({ page }) => {
  await abrirLista(page);

  await page.getByRole('button', { name: /Setor Comercial/ }).click();
  await expect(page.getByRole('dialog', { name: 'Setor' }).getByText('Comercial').first()).toBeVisible();
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'Cargo Gerente' }).click();
  await expect(page.getByRole('dialog', { name: 'Cargo' }).getByText('Gerente')).toBeVisible();
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: /^Bruno/ }).click();
  await expect(page.getByRole('dialog', { name: 'Pessoa' }).getByText('Bruno')).toBeVisible();
});

test('todo alvo focavel da lista respeita o piso de 44px', async ({ page }) => {
  await abrirLista(page);
  const focaveis = page.locator('[data-lista-hierarquia] button');
  const total = await focaveis.count();
  expect(total, 'a lista nao desenhou o que a fixture manda -- o teste perdeu o alvo').toBeGreaterThan(0);
  for (let i = 0; i < total; i += 1) {
    const caixa = await focaveis.nth(i).boundingBox();
    if (!caixa) continue;
    const texto = (await focaveis.nth(i).textContent())?.trim() ?? '(sem texto)';
    expect(caixa.height, `alvo "${texto}" abaixo de 44px`).toBeGreaterThanOrEqual(44);
  }
});

// ── Step 5: largura vs. escolha lembrada ────────────────────────────────────

test('em 390px, sem escolha guardada, a lista e o padrao -- nao a grade nem as abas', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto('/empresa/pessoas');

  await expect(page.locator('[data-lista-hierarquia]')).toBeVisible();
  await expect(page.getByRole('table', { name: /por setor e por grau/i })).toHaveCount(0);
  await expect(page.getByRole('tab', { name: 'Pessoas' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Lista', exact: true })).toHaveAttribute('aria-pressed', 'true');
});

/**
 * O critério do Step 5 (docblock de `useVisaoDaHierarquia`): abaixo do
 * tablet, a largura vence MESMO com uma escolha guardada de "grade" -- a
 * grade não cabe fisicamente em 390px, e reabri-la ali seria exatamente o
 * defeito que esta tarefa fecha.
 */
test('em 390px, a largura vence mesmo com "grade" guardado', async ({ page }) => {
  await page.addInitScript((chave) => window.localStorage.setItem(chave, 'grade'), CHAVE_VISAO_HIERARQUIA);
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto('/empresa/pessoas');

  await expect(page.locator('[data-lista-hierarquia]')).toBeVisible();
  await expect(page.getByRole('table', { name: /por setor e por grau/i })).toHaveCount(0);
});

test('a partir do tablet, a escolha guardada de "grade" volta a valer', async ({ page }) => {
  await page.addInitScript((chave) => window.localStorage.setItem(chave, 'grade'), CHAVE_VISAO_HIERARQUIA);
  await page.setViewportSize({ width: 1024, height: 800 });
  await page.goto('/empresa/pessoas');

  await expect(page.getByRole('table', { name: /por setor e por grau/i })).toBeVisible();
  await expect(page.locator('[data-lista-hierarquia]')).toHaveCount(0);
});

// ── Step 4: a escolha e lembrada (persistencia) ─────────────────────────────

/**
 * ── O ALVO DA PROVA POR MUTAÇÃO DA PERSISTÊNCIA ─────────────────────────────
 * Escolhe "Grade" clicando (acima do tablet, onde a escolha vale de
 * verdade), recarrega a página do zero (uma navegação nova, sem nenhum
 * estado de React sobrevivendo) e confere que a Grade continua lá sem
 * precisar clicar de novo -- só `gravarVisaoLembrada`/`lerVisaoLembrada`
 * (localStorage) explicam isso sobreviver a um reload.
 */
test('a escolha de "Grade" sobrevive a um reload', async ({ page }) => {
  await page.goto('/empresa/pessoas');
  await page.getByRole('button', { name: 'Grade', exact: true }).click();
  await expect(page.getByRole('table', { name: /por setor e por grau/i })).toBeVisible();

  await page.reload();

  await expect(page.getByRole('table', { name: /por setor e por grau/i })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Grade', exact: true })).toHaveAttribute('aria-pressed', 'true');
});

// ── Step 7: contraste AA medido, dois temas ─────────────────────────────────

const RENATA_ID = 'renata-desligada-lh';

/**
 * Todo texto que a lista desenha, e onde ele mora.
 *
 * ⚠️ Os seletores mudaram no redesign de 29/08 porque a MARCAÇÃO mudou: o
 * grupo virou um `<section>` com cartão, o cabeçalho ganhou a barra de cor e o
 * gasto, a pessoa virou uma pastilha com crachá de grau, e o cargo saiu de um
 * segundo `<button>` ao lado de cada pessoa para o painel lateral "Cargos por
 * grau". O que a lista GUARDA não mudou: todo texto visível continua medido em
 * pixel real, nos dois temas.
 */
const TEXTOS_DA_LISTA = [
  {
    nome: 'nome do setor no cabecalho do cartao',
    seletor: '[data-lista-hierarquia] section > div > button > span.truncate',
  },
  {
    nome: 'contagem de pessoas no cabecalho do cartao',
    seletor: '[data-lista-hierarquia] section > div > button > span.truncate + span',
  },
  {
    nome: 'nome do cartao "Sem setor"',
    seletor: '[data-grupo-setor="sem-setor"] > div > span > span:first-child',
  },
  {
    nome: 'contagem do cartao "Sem setor"',
    seletor: '[data-grupo-setor="sem-setor"] > div > span > span:last-child',
  },
  {
    nome: 'nome da pessoa ativa',
    seletor: '[data-lista-hierarquia] li li button:not(:has(span.text-negative)) span.text-text-primary',
  },
  {
    nome: 'cargo da pessoa ativa',
    seletor: '[data-lista-hierarquia] li li button:not(:has(span.text-negative)) span.text-text-primary + span',
  },
  {
    nome: 'nome da pessoa desligada',
    seletor: '[data-lista-hierarquia] li li button:has(span.text-negative) span.text-text-primary',
  },
  { nome: 'rotulo "Desligada" na pastilha', seletor: '[data-lista-hierarquia] li li button span.text-negative' },
  {
    // O crachá de grau, texto NOVO do redesign: era o dado que a lista antiga
    // não mostrava em lugar nenhum.
    nome: 'crachá "Grau N" na pastilha',
    seletor: '[data-lista-hierarquia] li li button > span.font-numero',
  },
  {
    // O cargo mudou de casa: virou o chip do painel lateral "Cargos por grau",
    // que é por onde se abre o painel de Cargo desde o redesign.
    nome: 'nome do cargo no chip do painel lateral',
    seletor: '[data-graus-hierarquia] button > span > span.truncate',
  },
  {
    nome: 'contagem de pessoas no chip do painel lateral',
    seletor: '[data-graus-hierarquia] button > span > span.font-numero',
  },
] as const;

for (const tema of ['claro', 'escuro'] as const) {
  test(`contraste AA (4,5:1) em todo texto da lista -- tema ${tema}`, async ({ page }) => {
    await page.addInitScript(
      (valor) => window.localStorage.setItem('theme', valor),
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

    await abrirLista(page);
    // Travessão: desambigua da alça (Tarefa 6) -- ver o docblock mais acima.
    await expect(page.getByRole('button', { name: /Renata —/ })).toBeVisible();

    const medidos: string[] = [];
    for (const alvo of TEXTOS_DA_LISTA) {
      await expect(
        page.locator(alvo.seletor).first(),
        `(${tema}) o alvo "${alvo.nome}" não existe na tela -- o teste perdeu o alvo`,
      ).toBeVisible();
      const fundo = await corDeFundoDe(page, alvo.seletor);
      const texto = await corDoTextoPintadoDe(page, alvo.seletor);
      const razao = razaoDeContraste(texto, fundo);
      medidos.push(`${alvo.nome}: ${razao.toFixed(2)}:1`);
      expect.soft(
        razao,
        `(${tema}) ${alvo.nome} -- rgb(${texto}) sobre rgb(${fundo}). ` +
          'Se reprovar, a alavanca é TROCAR A COR POR TOKEN, nunca esmaecer com opacity.',
      ).toBeGreaterThanOrEqual(4.5);
    }
    test.info().annotations.push({ type: `contraste-${tema}`, description: medidos.join(' | ') });
  });
}
