/**
 * A FOLHA QUE SOBE (spec 2026-09-24-tela-de-cargo-folha, §4) -- o painel de
 * CARGO deixa de ser gaveta lateral e sobe de baixo; setor e pessoa continuam
 * laterais (decisão D5 do dono: o teste começa só no cargo).
 *
 * Dados: 1 setor (Comercial), 1 cargo (Gerente, grau 3) e 1 pessoa (Bruno) --
 * o mesmo mínimo de `painel-hierarquia.spec.ts`.
 */
import { expect, test } from 'playwright/test';
import type { Locator, Page } from 'playwright/test';
import { PERMISSOES } from '../../src/lib/permissoes';
import { interceptarPerfilAcesso, interceptarRest } from '../visual/helpers/mock-rest';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';

const EMPRESA_ID = 'empresa-folha-cargo';
const DONO_ID = 'dono-folha-cargo';
const BRUNO_ID = 'bruno-fc';
const SETOR_COMERCIAL = { id: 'setor-comercial-fc', nome: 'Comercial', cor: null, icone: null };
const CARGO_GERENTE = {
  id: 'cargo-gerente-fc',
  nome: 'Gerente',
  escopo: 'setor',
  permissoes: ['lancar', 'gerir_pessoas'],
  nivel: 3,
};
/** A5 -- um delegado que abre O PRÓPRIO cargo (nível não estritamente menor
 *  que o dele, `HierarquiaPage.possoMexerEm`) vê `DetalheCargoSomenteLeitura`.
 *  TODOS os verbos marcados garantem que a lista passe da altura do miolo a
 *  1280×720. */
const DELEGADO_ID = 'delegado-folha-cargo';
const CARGO_CHEIO = {
  id: 'cargo-cheio-fc',
  nome: 'Diretor Geral',
  escopo: 'tudo' as const,
  permissoes: [...PERMISSOES],
  nivel: 2,
};

test.beforeEach(async ({ page }) => {
  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await injetarSessaoFake(page, DONO_ID);
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [{ id: EMPRESA_ID, nome: 'Empresa Folha Cargo', pessoal: false }]);
  await page.route('**/rest/v1/rpc/espacos_onde_posso*', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([EMPRESA_ID]) }),
  );
  await interceptarRest(page, 'setores', [SETOR_COMERCIAL]);
  await interceptarRest(page, 'cargos', [CARGO_GERENTE]);
  await interceptarRest(page, 'espaco_membros', [
    { usuario_id: DONO_ID, papel: 'dono', cargo_id: null, setor_id: null, ativo: true },
    { usuario_id: BRUNO_ID, papel: 'membro', cargo_id: CARGO_GERENTE.id, setor_id: SETOR_COMERCIAL.id, ativo: true },
  ]);
  await interceptarRest(page, 'rpc/membros_do_espaco', [
    { usuario_id: DONO_ID, nome: 'Dono Teste', avatar_url: null, papel: 'dono' },
    { usuario_id: BRUNO_ID, nome: 'Bruno', avatar_url: null, papel: 'membro' },
  ]);
});

async function abrirGrade(page: Page) {
  await page.goto('/empresa/pessoas');
  await page.getByRole('button', { name: 'Grade' }).click();
}

async function abrirCargo(page: Page): Promise<{ folha: Locator; placa: Locator }> {
  await abrirGrade(page);
  const placa = page.getByRole('button', { name: /Cargo Gerente,/ });
  await placa.click();
  const folha = page.getByRole('dialog', { name: 'Cargo' });
  await expect(folha).toBeVisible();
  return { folha, placa };
}

async function caixaDe(alvo: Locator) {
  const caixa = await alvo.boundingBox();
  if (caixa === null) throw new Error('o alvo não tem caixa na tela');
  return caixa;
}

/** Espera a subida terminar: o topo da folha chega aos 48px. */
async function esperarSubida(folha: Locator) {
  await expect.poll(async () => Math.round((await folha.boundingBox())?.y ?? -1)).toBe(48);
}

/** Clica em "Fechar" DENTRO da página e lê o DOM no quadro seguinte -- a janela
 *  da descida é de 200ms, curta demais para uma ida e volta do Playwright. */
async function fecharELerNoQuadroSeguinte(page: Page) {
  return page.evaluate(async () => {
    const painel = document.querySelector<HTMLElement>('[data-painel-hierarquia]');
    const botoes = Array.from(painel?.querySelectorAll('button') ?? []);
    const fechar = botoes.find((b) => b.textContent?.trim() === 'Fechar');
    if (fechar === undefined) throw new Error('botão Fechar não encontrado');
    fechar.click();
    await new Promise((resolver) => requestAnimationFrame(() => resolver(null)));
    const depois = document.querySelector<HTMLElement>('[data-painel-hierarquia]');
    return { montada: depois !== null, saindo: depois?.getAttribute('data-saindo') ?? null };
  });
}

test.describe('geometria -- com movimento reduzido a folha já nasce na posição final', () => {
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
  });

  test('o cargo abre na FOLHA: presa embaixo, topo em 48px, centrada e com 1120px no desktop', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    const { folha } = await abrirCargo(page);
    await expect(folha).toHaveAttribute('data-forma', 'folha');
    const c = await caixaDe(folha);
    expect(Math.round(c.y)).toBe(48);
    expect(Math.round(c.y + c.height)).toBe(720);
    expect(Math.round(c.width)).toBe(1120);
    expect(Math.round(c.x)).toBe(80);
  });

  test('no celular (390px) a folha vai de borda a borda', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const { folha } = await abrirCargo(page);
    const c = await caixaDe(folha);
    expect(Math.round(c.x)).toBe(0);
    expect(Math.round(c.width)).toBe(390);
    expect(Math.round(c.y)).toBe(48);
    expect(Math.round(c.y + c.height)).toBe(844);
  });

  test('o SETOR continua na lateral -- a folha é só do cargo', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await abrirGrade(page);
    await page.getByRole('button', { name: /Setor Comercial/ }).click();
    const painel = page.getByRole('dialog', { name: 'Setor' });
    await expect(painel).toHaveAttribute('data-forma', 'lateral');
    const c = await caixaDe(painel);
    expect(Math.round(c.x + c.width)).toBe(1280);
    expect(c.width).toBeLessThanOrEqual(384);
  });

  test('B10 -- clicar no véu (a faixa de 48px do topo) fecha a folha, como Esc e Fechar', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    const { folha } = await abrirCargo(page);
    await expect(folha, 'ancora: a folha esta aberta antes do clique').toBeVisible();
    // Dentro da faixa de 48px do topo (o véu), fora da folha (que começa em y=48).
    await page.mouse.click(640, 24);
    await expect(page.getByRole('dialog', { name: 'Cargo' })).toHaveCount(0);
  });

  test('em tela baixa o rodapé fica à vista e quem rola é o miolo, nunca a página', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 600 });
    const { folha } = await abrirCargo(page);
    const salvar = folha.getByRole('button', { name: 'Salvar alterações' });
    await expect(salvar).toBeVisible();
    const c = await caixaDe(salvar);
    expect(c.y + c.height).toBeLessThanOrEqual(600);

    const miolo = page.locator('[data-miolo-da-folha]');
    const rolou = await miolo.evaluate((el) => {
      el.scrollTop = el.scrollHeight;
      return el.scrollTop > 0;
    });
    expect(rolou, 'o miolo da folha não rola -- o conteúdo não passou da altura?').toBe(true);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
  });

  test('com movimento reduzido não há descida: Fechar tira a folha na hora', async ({ page }) => {
    await abrirCargo(page);
    expect(await fecharELerNoQuadroSeguinte(page)).toEqual({ montada: false, saindo: null });
  });
});

test.describe('a descida -- movimento normal', () => {
  /**
   * O SENSOR dos tokens de movimento (achado 3.2 da auditoria externa de
   * 24/09): sem ele, uma folha que perdesse a transição e aparecesse já na
   * posição final passaria em todos os outros testes. Lê o valor COMPUTADO,
   * que é determinístico — nada de medir posição no meio do caminho.
   */
  test('a subida dura 400ms na curva do sistema, e a descida 200ms na curva de saída', async ({ page }) => {
    const { folha } = await abrirCargo(page);
    await esperarSubida(folha);
    expect(await folha.evaluate((el) => getComputedStyle(el).transitionDuration)).toBe('0.4s');
    expect(await folha.evaluate((el) => getComputedStyle(el).transitionTimingFunction)).toBe(
      'cubic-bezier(0.16, 1, 0.3, 1)',
    );

    const descida = await page.evaluate(async () => {
      const painel = document.querySelector<HTMLElement>('[data-painel-hierarquia]');
      const fechar = Array.from(painel?.querySelectorAll('button') ?? []).find(
        (b) => b.textContent?.trim() === 'Fechar',
      );
      if (fechar === undefined) throw new Error('botão Fechar não encontrado');
      fechar.click();
      await new Promise((resolver) => requestAnimationFrame(() => resolver(null)));
      const depois = document.querySelector<HTMLElement>('[data-painel-hierarquia]');
      if (depois === null) return null;
      const estilo = getComputedStyle(depois);
      return { duracao: estilo.transitionDuration, curva: estilo.transitionTimingFunction };
    });
    expect(descida).toEqual({ duracao: '0.2s', curva: 'cubic-bezier(0.3, 0, 0.8, 0.15)' });
  });

  test('Fechar: a folha DESCE montada e só depois sai; o foco volta à placa', async ({ page }) => {
    const { folha, placa } = await abrirCargo(page);
    await esperarSubida(folha);
    expect(await fecharELerNoQuadroSeguinte(page)).toEqual({ montada: true, saindo: 'true' });
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(placa, 'o foco não voltou para a placa que abriu a folha').toBeFocused();
  });

  test('Esc repetido na descida fecha uma vez só, e a folha reabre e fecha de novo normalmente', async ({ page }) => {
    const { folha, placa } = await abrirCargo(page);
    await esperarSubida(folha);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(placa).toBeFocused();

    // Reabrir o MESMO cargo: sem resto de "saindo" da vez anterior.
    await placa.click();
    await expect(folha).toBeVisible();
    await expect(folha).not.toHaveAttribute('data-saindo', 'true');
    await esperarSubida(folha);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  test('Apagar cargo: Esc fecha SÓ a confirmação -- a folha continua, sem descer', async ({ page }) => {
    const { folha } = await abrirCargo(page);
    await esperarSubida(folha);
    await folha.getByRole('button', { name: 'Apagar cargo' }).click();
    const confirmar = page.getByRole('dialog', { name: /Apagar/ });
    await expect(confirmar).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(confirmar).toHaveCount(0);
    await expect(folha).toBeVisible();
    await expect(folha).not.toHaveAttribute('data-saindo', 'true');
  });
});

test.describe('A5 -- so-leitura na folha: o teclado precisa rolar o miolo', () => {
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
  });

  /**
   * Achado A5 da onda final: na só-leitura o único focável era "Fechar"
   * (fora de `[data-miolo-da-folha]`), então `Tab` sempre voltava a ele e as
   * setas não rolavam nada (nenhum ancestral focado rolava). Um cargo com
   * muitos verbos passa da altura do miolo a 1280×720 e ficava inalcançável
   * por teclado -- `CARGO_CHEIO` tem TODOS os verbos marcados de propósito.
   *
   * O delegado abre o PRÓPRIO cargo (nível não estritamente menor que o
   * dele) -- o mesmo caminho para "visível, mas não editável" que
   * `painel-cargo.spec.ts` já usa (`HierarquiaPage.possoMexerEm`).
   */
  test('cargo só-leitura com muitos verbos a 1280×720: PageDown rola o miolo, "Fechar" continua no mesmo topo', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await injetarSessaoFake(page, DELEGADO_ID);
    await interceptarRest(page, 'cargos', [CARGO_CHEIO]);
    await interceptarRest(page, 'espaco_membros', [
      { usuario_id: DELEGADO_ID, papel: 'membro', cargo_id: CARGO_CHEIO.id, setor_id: null, ativo: true },
    ]);
    await interceptarRest(page, 'rpc/membros_do_espaco', [
      { usuario_id: DELEGADO_ID, nome: 'Delegado Teste', avatar_url: null, papel: 'membro' },
    ]);

    await abrirGrade(page);
    await page.getByRole('button', { name: new RegExp(`Cargo ${CARGO_CHEIO.nome},`) }).click();
    const folha = page.getByRole('dialog', { name: 'Cargo' });
    await expect(folha).toBeVisible();
    // Ancora: é a versão SÓ-LEITURA (sem Salvar) que estamos testando.
    await expect(folha.getByRole('button', { name: 'Salvar alterações' })).toHaveCount(0);

    const fechar = folha.getByRole('button', { name: 'Fechar' });
    await expect(fechar, 'ancora: o foco inicial vai para Fechar').toBeFocused();
    const yAntes = Math.round((await fechar.boundingBox())?.y ?? -1);

    const miolo = folha.locator('[data-miolo-da-folha]');
    expect(await miolo.evaluate((el) => el.scrollTop), 'ancora: o miolo comeca no topo').toBe(0);

    await page.keyboard.press('PageDown');
    await expect.poll(() => miolo.evaluate((el) => el.scrollTop), 'PageDown precisa rolar o miolo').toBeGreaterThan(0);

    await expect(fechar, 'topo fixo: Fechar continua visível depois de rolar').toBeVisible();
    const yDepois = Math.round((await fechar.boundingBox())?.y ?? -1);
    expect(yDepois, 'Fechar precisa continuar no MESMO y (sticky top-0)').toBe(yAntes);
  });
});
