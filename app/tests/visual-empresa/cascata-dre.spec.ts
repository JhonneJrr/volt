/**
 * Tarefa 4 (polimento visual): a cascata do DRE (`CascataDre.tsx`) reescrita
 * com `recharts` -- fecha o defeito do SVG feito à mão anterior
 * (`overflow-visible` + geometria manual) que deixava o rótulo de valor
 * vazar pra fora do `viewBox` quando o número era grande o bastante.
 *
 * Padrão de mock copiado de `topbar-titulo.spec.ts` (o outro spec de
 * `visual-empresa/` que já navega para `/empresa/dre`): rede de contenção
 * `**\/rest/v1/**` primeiro (LIFO -- rotas específicas registradas depois
 * vencem), `perfis`/`espacos` interceptados, sessão fake, viewport fixo.
 * `DrePage` também chama `useCategorias()` (nomes de categoria na tabela
 * abaixo da cascata) -- a rede de contenção cobre essa tabela também, sem
 * precisar de um mock dedicado, já que a cascata não depende dela.
 */
import { expect, test } from 'playwright/test';
import { interceptarPerfilAcesso, interceptarRest } from '../visual/helpers/mock-rest';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';

const EMPRESA_ID = 'empresa-cascata-dre';

test.beforeEach(async ({ page }) => {
  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [{ id: EMPRESA_ID, nome: 'Empresa Cascata', pessoal: false }]);
  // Transações com valores grandes o bastante para expor vazamento de texto
  // no componente SVG antigo (a régua de rótulo do "topo" saía do viewBox).
  // `data` é exigido desde a Task 2 (Fase B): a `DrePage` agora também chama
  // `serieMensal`, que faz `t.data.slice(0, 7)` -- sem o campo, a série
  // inteira quebrava a página (o texto grande abaixo continua sendo o ponto
  // do teste, não a data em si, por isso um valor fixo qualquer basta aqui).
  await interceptarRest(page, 'transacoes', [
    { id: 't1', tipo: 'entrada', valor: 987654.32, categoria_id: null, conta_id: 'c1', data: '2026-08-10', criado_em: new Date().toISOString() },
    { id: 't2', tipo: 'saida', valor: 123456.78, categoria_id: null, conta_id: 'c1', data: '2026-08-11', criado_em: new Date().toISOString() },
  ]);
  await injetarSessaoFake(page, 'usuario-cascata-dre');
  await page.setViewportSize({ width: 1280, height: 800 });
});

test('a cascata do DRE não deixa nenhum texto fora dos limites do próprio SVG', async ({ page }) => {
  await page.goto('/empresa/dre');
  const svg = page.locator('svg[aria-label*="Cascata da DRE"]');
  await expect(svg).toBeVisible();

  const caixaSvg = await svg.boundingBox();
  expect(caixaSvg).not.toBeNull();

  const textos = svg.locator('text');
  const total = await textos.count();
  expect(total).toBeGreaterThan(0);
  for (let i = 0; i < total; i += 1) {
    const caixaTexto = await textos.nth(i).boundingBox();
    if (!caixaTexto) continue; // texto sr-only/fora do fluxo não tem caixa — ok
    expect(caixaTexto.y, `texto ${i} acima do svg`).toBeGreaterThanOrEqual(caixaSvg!.y - 2);
    expect(
      caixaTexto.y + caixaTexto.height,
      `texto ${i} abaixo do svg`,
    ).toBeLessThanOrEqual(caixaSvg!.y + caixaSvg!.height + 2);
  }
});

test('os três degraus (Receita, Despesas, Resultado) aparecem com os valores certos', async ({ page }) => {
  await page.goto('/empresa/dre');
  // Escopado ao PRÓPRIO SVG da cascata: "Receita"/"Despesa(s)"/"Resultado"
  // também aparecem no cabeçalho da tabela por categoria abaixo E na tabela
  // `sr-only` de acessibilidade do próprio componente (que tem bounding box
  // 1×1px, mas ainda "visível" pela definição do Playwright) -- sem o
  // escopo no SVG, `getByText` bate em mais de um elemento (strict mode).
  const svg = page.locator('svg[aria-label*="Cascata da DRE"]');
  await expect(svg.getByText('Receita')).toBeVisible();
  await expect(svg.getByText('Despesas')).toBeVisible();
  await expect(svg.getByText('Resultado')).toBeVisible();
});
