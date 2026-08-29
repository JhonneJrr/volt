/**
 * O cartão "Categorias" da visão em Lista (`ListaHierarquia.tsx`,
 * `CartaoDeCategorias`) — a casa que as categorias SEM setor perderam quando o
 * redesign de 29/08 aposentou as abas.
 *
 * ── O que este arquivo protege ─────────────────────────────────────────────
 * 1. **As categorias sem setor voltaram a ser GERENCIÁVEIS.** Não basta
 *    aparecerem: o teste de criação confere o corpo do POST com
 *    `setor_id: null`, e o de exclusão confere o DELETE saindo. Uma lista
 *    somente-leitura passaria numa asserção de visibilidade e não fecharia o
 *    buraco.
 * 2. **As de setor só são ATALHADAS.** O cartão mostra a contagem e leva ao
 *    Painel do setor — onde elas já são gerenciadas. Duas telas editando o
 *    mesmo dado divergem, e por isso o teste afirma também as AUSÊNCIAS: nada
 *    de editar/apagar categoria de setor a partir do cartão.
 * 3. **A trava dono-só ESCONDE o gatilho, não o desabilita.** Espelho de
 *    `categorias_insert/update/delete` (0040 Bloco C), que isolam o ramo
 *    `setor_id is null` dentro de `espacos_meus_como_dono()` sem OR de escopo.
 *    A prova por mutação está registrada no relatório da tarefa: trocando
 *    `podeEscrever` de básica para `true` em `CategoriasDoSetor.tsx`, o
 *    cenário do gerente fica vermelho.
 * 4. **Piso de 44px e WCAG 2.5.3** em tudo que o cartão desenha — o cartão vive
 *    dentro de `[data-hierarquia]`, onde os dois valem.
 *
 * Mesma rede de contenção + guarda de rota dos outros arquivos de hierarquia:
 * `RotaHierarquia` exige dono OU `gerir_pessoas` (`espacos_onde_posso`) antes
 * de montar `HierarquiaPage`.
 */
import { expect, test } from 'playwright/test';
import type { Page } from 'playwright/test';
import { interceptarPerfilAcesso, interceptarRest } from '../visual/helpers/mock-rest';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';

const EMPRESA_ID = 'empresa-cartao-categorias';
const USUARIO_MOCK = 'usuario-cartao-categorias';

const SETOR_COMERCIAL = { id: 'set-com-cc', espaco_id: EMPRESA_ID, nome: 'Comercial', cor: null, icone: null };
const SETOR_OPERACOES = { id: 'set-ope-cc', espaco_id: EMPRESA_ID, nome: 'Operações', cor: null, icone: null };

const CARGO_GERENTE = {
  id: 'cargo-gerente-cc',
  espaco_id: EMPRESA_ID,
  nome: 'Gerente',
  escopo: 'setor',
  permissoes: ['lancar', 'gerir_pessoas', 'gerir_cargos'],
  nivel: 3,
};

function categoria(nome: string, setorId: string | null, id: string) {
  return {
    id,
    espaco_id: EMPRESA_ID,
    nome,
    setor_id: setorId,
    tipo: 'despesa',
    icone: 'house',
    cor: '#6d5efc',
    arquivada: false,
  };
}

const ALUGUEL = categoria('Aluguel', null, 'cat-aluguel-cc');
const ENERGIA = categoria('Energia', null, 'cat-energia-cc');
const COMISSAO = categoria('Comissão', SETOR_COMERCIAL.id, 'cat-comissao-cc');
const FROTA = categoria('Frota', SETOR_OPERACOES.id, 'cat-frota-cc');

test.beforeEach(async ({ page }) => {
  // Rede de contenção primeiro (LIFO: rota específica registrada depois vence).
  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await injetarSessaoFake(page, USUARIO_MOCK);
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [{ id: EMPRESA_ID, nome: 'Empresa Cartão Categorias', pessoal: false }]);
  await page.route('**/rest/v1/rpc/espacos_onde_posso*', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([EMPRESA_ID]) }),
  );
  await interceptarRest(page, 'setores', [SETOR_COMERCIAL, SETOR_OPERACOES]);
  await interceptarRest(page, 'cargos', [CARGO_GERENTE]);
});

async function comoDono(page: Page) {
  await interceptarRest(page, 'espaco_membros', [
    { usuario_id: USUARIO_MOCK, papel: 'dono', cargo_id: null, setor_id: null, ativo: true },
  ]);
}

async function irParaLista(page: Page) {
  await page.goto('/empresa/pessoas');
  await page.getByRole('button', { name: 'Lista', exact: true }).click();
}

function cartaoDe(page: Page) {
  return page.getByRole('region', { name: 'Categorias' });
}

// ── 1. As sem setor aparecem, e SÓ elas ────────────────────────────────────

test('o cartao lista as categorias SEM setor -- nenhuma de setor entra no bloco', async ({ page }) => {
  await comoDono(page);
  await interceptarRest(page, 'categorias', [ALUGUEL, ENERGIA, COMISSAO, FROTA]);

  await irParaLista(page);

  const cartao = cartaoDe(page);
  await expect(cartao).toBeVisible();
  const basicas = page.getByRole('group', { name: /Básicas da empresa/i });
  await expect(basicas.getByText('Aluguel')).toBeVisible();
  await expect(basicas.getByText('Energia')).toBeVisible();
  // O bloco das básicas é `setor_id is null` e nada mais -- se o filtro de
  // `CategoriasDoSetor` cair, estas duas acusam.
  await expect(basicas.getByText('Comissão')).toHaveCount(0);
  await expect(basicas.getByText('Frota')).toHaveCount(0);
});

// ── 2. Gerenciáveis de verdade: criar e apagar ─────────────────────────────

test('o dono cria categoria sem setor pelo cartao -- o POST sai com setor_id null', async ({ page }) => {
  await comoDono(page);
  await interceptarRest(page, 'categorias', []);

  let corpo: Record<string, unknown> | null = null;
  await page.route('**/rest/v1/categorias*', async (rota) => {
    if (rota.request().method() === 'POST') {
      corpo = rota.request().postDataJSON() as Record<string, unknown>;
      return rota.fulfill({ status: 201, contentType: 'application/json', body: '[]' });
    }
    return rota.fallback();
  });

  await irParaLista(page);

  await cartaoDe(page).getByRole('button', { name: /nova categoria básica/i }).click();
  // O popover de criação (`CriacaoInline.tsx`) tem `role="dialog"` PRÓPRIO --
  // escopar nele evita casar o campo/botão de qualquer outro formulário da
  // página.
  const popover = page.getByRole('dialog', { name: /categoria básica/i });
  await popover.getByRole('textbox', { name: /nome/i }).fill('Impostos');
  await popover.getByRole('button', { name: /salvar/i }).click();

  await expect.poll(() => corpo).not.toBeNull();
  const enviado = corpo as unknown as Record<string, unknown>;
  // O contrato do bloco: sem setor é `null`, nunca o id de um setor qualquer.
  expect(enviado.setor_id).toBeNull();
  expect(enviado.nome).toBe('Impostos');
});

test('o dono apaga categoria sem setor pelo cartao -- o DELETE sai de verdade', async ({ page }) => {
  await comoDono(page);
  await interceptarRest(page, 'categorias', [ALUGUEL]);

  let apagou = false;
  await page.route('**/rest/v1/categorias*', async (rota) => {
    if (rota.request().method() === 'DELETE') {
      apagou = true;
      return rota.fulfill({ status: 204, contentType: 'application/json', body: '' });
    }
    return rota.fallback();
  });

  await irParaLista(page);

  await cartaoDe(page).getByRole('button', { name: /excluir categoria aluguel/i }).click();
  await page.getByRole('button', { name: 'Excluir', exact: true }).click();

  await expect.poll(() => apagou).toBe(true);
});

test('o dono renomeia categoria sem setor pelo cartao -- o PATCH sai com o nome novo', async ({ page }) => {
  await comoDono(page);
  await interceptarRest(page, 'categorias', [ALUGUEL]);

  let corpo: Record<string, unknown> | null = null;
  await page.route('**/rest/v1/categorias*', async (rota) => {
    if (rota.request().method() === 'PATCH') {
      corpo = rota.request().postDataJSON() as Record<string, unknown>;
      return rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
    }
    return rota.fallback();
  });

  await irParaLista(page);

  await cartaoDe(page).getByRole('button', { name: /editar categoria aluguel/i }).click();
  const edicao = page.getByRole('dialog', { name: 'Editar categoria' });
  await edicao.getByRole('textbox', { name: /nome/i }).fill('Aluguel da sede');
  await edicao.getByRole('button', { name: /salvar/i }).click();

  await expect.poll(() => corpo).not.toBeNull();
  expect((corpo as unknown as Record<string, unknown>).nome).toBe('Aluguel da sede');
});

// ── 3. As de setor são ATALHO, não gestão ──────────────────────────────────

/**
 * A regra que define o escopo do cartão (decisão do dono, vendo o desenho): um
 * lugar só gerencia cada coisa. Aqui as de setor aparecem como CONTAGEM e um
 * caminho para o painel — nunca como item editável.
 */
test('as categorias de setor entram no cartao so como contagem -- sem editar nem apagar', async ({ page }) => {
  await comoDono(page);
  await interceptarRest(page, 'categorias', [ALUGUEL, COMISSAO, FROTA]);

  await irParaLista(page);
  const cartao = cartaoDe(page);

  // Âncora positiva: o atalho existe, com a contagem daquele setor.
  await expect(cartao.getByRole('button', { name: 'Comercial, 1 categoria' })).toBeVisible();
  await expect(cartao.getByRole('button', { name: 'Operações, 1 categoria' })).toBeVisible();

  // E nada de gestão: os controles de escrita da categoria de setor vivem SÓ
  // no painel do setor.
  await expect(cartao.getByRole('button', { name: /editar categoria comissão/i })).toHaveCount(0);
  await expect(cartao.getByRole('button', { name: /excluir categoria comissão/i })).toHaveCount(0);
  await expect(cartao.getByRole('button', { name: /nova categoria em Comercial/i })).toHaveCount(0);
});

test('a contagem por setor conta as daquele setor, nao um numero fixo', async ({ page }) => {
  await comoDono(page);
  await interceptarRest(page, 'categorias', [
    ALUGUEL,
    COMISSAO,
    categoria('Comissão extra', SETOR_COMERCIAL.id, 'cat-com2-cc'),
    categoria('Bônus', SETOR_COMERCIAL.id, 'cat-com3-cc'),
    FROTA,
  ]);

  await irParaLista(page);
  const cartao = cartaoDe(page);

  // Dois números DIFERENTES na mesma prova: com um só, uma contagem constante
  // (ou a contagem das básicas) passaria igual.
  await expect(cartao.getByRole('button', { name: 'Comercial, 3 categorias' })).toBeVisible();
  await expect(cartao.getByRole('button', { name: 'Operações, 1 categoria' })).toBeVisible();
});

test('o atalho do setor abre o painel DAQUELE setor', async ({ page }) => {
  await comoDono(page);
  await interceptarRest(page, 'categorias', [ALUGUEL, COMISSAO, FROTA]);

  await irParaLista(page);

  await cartaoDe(page).getByRole('button', { name: 'Operações, 1 categoria' }).click();

  const painel = page.getByRole('dialog', { name: 'Setor' });
  await expect(painel).toBeVisible();
  // O painel CERTO: a categoria de Operações dentro dele, e a de Comercial
  // fora -- sem este par, abrir sempre o primeiro setor passaria.
  await expect(painel.getByText('Frota')).toBeVisible();
  await expect(painel.getByText('Comissão')).toHaveCount(0);
  await expect(painel.getByRole('button', { name: /nova categoria em Operações/i })).toBeVisible();
});

// ── 4. A trava dono-só, e o que ela esconde ────────────────────────────────

/**
 * ⚠️ Este é o cenário da PROVA POR MUTAÇÃO da tarefa: com
 * `podeEscrever = ehBasica ? true : …` em `CategoriasDoSetor.tsx`, ele fica
 * vermelho (o gatilho e os dois ícones reaparecem para o gerente).
 *
 * A trava real é `categorias_insert`/`update`/`delete` da 0040 Bloco C: o ramo
 * `setor_id is null` vive dentro de `espacos_meus_como_dono()`, sem OR de
 * escopo. Nem `gerir_pessoas`, nem `gerir_cargos`, nem escopo `setor` chegam
 * lá -- só o dono. E a UI não pode OFERECER o que o servidor recusaria: o
 * gatilho não é renderizado, nunca `disabled` nem escondido por CSS.
 */
test('gerente NAO ve gatilho nenhum de escrita nas basicas -- mas LE as basicas', async ({ page }) => {
  await interceptarRest(page, 'espaco_membros', [
    { usuario_id: USUARIO_MOCK, papel: 'membro', cargo_id: CARGO_GERENTE.id, setor_id: SETOR_COMERCIAL.id, ativo: true },
  ]);
  await interceptarRest(page, 'categorias', [ALUGUEL, COMISSAO]);

  await irParaLista(page);

  // Âncoras POSITIVAS -- sem elas as ausências passariam numa tela vazia, que
  // é exatamente como esta guarda ficou vácua depois do corte das abas.
  const cartao = cartaoDe(page);
  await expect(cartao).toBeVisible();
  const basicas = page.getByRole('group', { name: /Básicas da empresa/i });
  // A leitura da básica é aberta a qualquer membro (a exceção do Bloco C).
  await expect(basicas.getByText('Aluguel')).toBeVisible();

  // Os TRÊS verbos, escondidos: criar, editar, apagar.
  await expect(page.getByRole('button', { name: /nova categoria básica/i })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /editar categoria aluguel/i })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /excluir categoria aluguel/i })).toHaveCount(0);
  // Nem escondido por CSS, nem `disabled`: o nó não existe.
  await expect(page.locator('button:has-text("Nova categoria básica")')).toHaveCount(0);
});

/**
 * O outro lado da mesma trava, para o teste acima não passar por "o cartão
 * inteiro sumiu": o DONO vê os três verbos no mesmo lugar, com a mesma
 * fixture.
 */
test('o dono ve os tres verbos das basicas no cartao', async ({ page }) => {
  await comoDono(page);
  await interceptarRest(page, 'categorias', [ALUGUEL, COMISSAO]);

  await irParaLista(page);
  const cartao = cartaoDe(page);

  await expect(cartao.getByRole('button', { name: /nova categoria básica/i })).toBeVisible();
  await expect(cartao.getByRole('button', { name: /editar categoria aluguel/i })).toBeVisible();
  await expect(cartao.getByRole('button', { name: /excluir categoria aluguel/i })).toBeVisible();
});

/**
 * O recorte por quem olha não pode vazar pelo cartão: o gerente do Comercial
 * não enxerga o setor Operações na matriz, e o atalho de categorias vem da
 * MESMA matriz -- se viesse da lista crua de setores, o cartão reintroduziria
 * o vazamento que `recortePorQuemOlha.ts` fecha.
 */
test('o cartao nao revela setor que o recorte escondeu', async ({ page }) => {
  await interceptarRest(page, 'espaco_membros', [
    { usuario_id: USUARIO_MOCK, papel: 'membro', cargo_id: CARGO_GERENTE.id, setor_id: SETOR_COMERCIAL.id, ativo: true },
  ]);
  await interceptarRest(page, 'categorias', [ALUGUEL, COMISSAO, FROTA]);

  await irParaLista(page);
  const cartao = cartaoDe(page);

  await expect(cartao.getByRole('button', { name: /^Comercial, / })).toBeVisible();
  await expect(cartao.getByRole('button', { name: /^Operações, / })).toHaveCount(0);
});

// ── 5. Piso do dedo e nome acessível ───────────────────────────────────────

test('todo alvo focavel do cartao respeita o piso de 44px', async ({ page }) => {
  await comoDono(page);
  await interceptarRest(page, 'categorias', [ALUGUEL, COMISSAO, FROTA]);

  await irParaLista(page);

  const focaveis = page.locator('[data-categorias-hierarquia] button');
  const total = await focaveis.count();
  // Âncora de contagem: 2 ícones da básica + 1 gatilho de criar + 2 atalhos de
  // setor. Sem ela, "0 alvos medidos" passaria como sucesso.
  expect(total, 'o cartão não desenhou o que a fixture manda -- o teste perdeu o alvo').toBe(5);
  for (let i = 0; i < total; i += 1) {
    const caixa = await focaveis.nth(i).boundingBox();
    const nome = (await focaveis.nth(i).getAttribute('aria-label')) ?? (await focaveis.nth(i).textContent()) ?? '(sem nome)';
    if (caixa === null) throw new Error(`alvo "${nome}" sem caixa tocável`);
    expect(caixa.height, `alvo "${nome.trim()}" abaixo de 44px`).toBeGreaterThanOrEqual(44);
  }
});

/**
 * WCAG 2.5.3 "Label in Name" (nível A) — o texto VISÍVEL de cada alvo tem de
 * caber no nome acessível, senão o comando de voz pelo que se lê na tela não
 * casa. `jsx-a11y` não pega isto: é comparação de string em runtime.
 *
 * A contagem do atalho é `aria-hidden` na tela (mesmo padrão do crachá
 * "Grau N" da pastilha de pessoa) e entra por extenso no `aria-label` -- então
 * o texto visível do alvo é só o nome do setor, e ele é PREFIXO do acessível.
 */
test('todo alvo do cartao tem o texto visivel contido no nome acessivel (WCAG 2.5.3)', async ({ page }) => {
  await comoDono(page);
  await interceptarRest(page, 'categorias', [ALUGUEL, COMISSAO, FROTA]);

  await irParaLista(page);

  const pares = await page.locator('[data-categorias-hierarquia] button').evaluateAll((els) =>
    els.map((el) => {
      // O que um vidente LÊ: o texto dos nós que não estão marcados como
      // decorativos.
      const clone = el.cloneNode(true) as HTMLElement;
      for (const oculto of Array.from(clone.querySelectorAll('[aria-hidden="true"]'))) oculto.remove();
      return {
        visivel: (clone.textContent ?? '').replace(/\s+/g, ' ').trim(),
        acessivel: (el.getAttribute('aria-label') ?? el.textContent ?? '').replace(/\s+/g, ' ').trim(),
      };
    }),
  );
  expect(pares.length, 'o cartão não desenhou os alvos -- o teste perdeu o alvo').toBe(5);

  const problemas = pares
    .filter((p) => p.visivel !== '' && !p.acessivel.toLowerCase().includes(p.visivel.toLowerCase()))
    .map((p) => `visível "${p.visivel}" não cabe no acessível "${p.acessivel}"`);
  expect(problemas, 'WCAG 2.5.3: comando de voz pelo texto da tela não casaria').toEqual([]);
});
