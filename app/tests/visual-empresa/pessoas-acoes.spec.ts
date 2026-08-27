/**
 * Task 6 do plano de polimento (2026-08-27): remove a duplicidade de
 * setor/cargo (texto solto + `<select>` com o mesmo valor logo abaixo),
 * troca o Badge "Desligada" de `neutral` para `negative`, e dá affordance
 * real (borda/fundo em repouso) aos botões Desligar/Remover — hoje um lê
 * como link de texto e o outro como ícone solto.
 *
 * Mock copiado de `hierarquia-autoridade.spec.ts` (rede de contenção +
 * `liberarRotaHierarquia`), com `USUARIO_MOCK` como DONO — o brief pede
 * `podeAdministrar` verdadeiro por essa via, e a linha do dono nunca tem
 * `cargo_id`/`setor_id` (docblock de `LinhaDeMembro`, `PessoasPage.tsx`).
 */
import { expect, test } from 'playwright/test';
import { interceptarPerfilAcesso, interceptarRest } from '../visual/helpers/mock-rest';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';

const EMPRESA_ID = 'empresa-pessoas-acoes';
const DONO_ID = 'dona-pessoas-acoes';
const CARLA_ID = 'colega-carla-pessoas-acoes';
const BRUNO_ID = 'colega-bruno-pessoas-acoes';

const SETOR_COMERCIAL = { id: 'setor-comercial-pa', nome: 'Comercial' };

const CARGO_ANALISTA = {
  id: 'cargo-analista-pa',
  nome: 'Analista',
  escopo: 'proprios',
  permissoes: ['lancar'],
};

test.beforeEach(async ({ page }) => {
  // Rede de contenção primeiro (LIFO: rota específica registrada depois vence).
  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await injetarSessaoFake(page, DONO_ID);
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [{ id: EMPRESA_ID, nome: 'Empresa Pessoas Ações', pessoal: false }]);
  // Deixa a guarda de rota (`RotaHierarquia`) passar: dono OU `gerir_pessoas`.
  await page.route('**/rest/v1/rpc/espacos_onde_posso*', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([EMPRESA_ID]) }),
  );
  await interceptarRest(page, 'setores', [SETOR_COMERCIAL]);
  await interceptarRest(page, 'cargos', [CARGO_ANALISTA]);
  await interceptarRest(page, 'espaco_membros', [
    { usuario_id: DONO_ID, papel: 'dono', cargo_id: null, setor_id: null, ativo: true },
    { usuario_id: CARLA_ID, papel: 'membro', cargo_id: CARGO_ANALISTA.id, setor_id: SETOR_COMERCIAL.id, ativo: true },
    { usuario_id: BRUNO_ID, papel: 'membro', cargo_id: CARGO_ANALISTA.id, setor_id: SETOR_COMERCIAL.id, ativo: false },
  ]);
  await interceptarRest(page, 'rpc/membros_do_espaco', [
    { usuario_id: DONO_ID, nome: 'Dona Teste', avatar_url: null, papel: 'dono' },
    { usuario_id: CARLA_ID, nome: 'Carla', avatar_url: null, papel: 'membro' },
    { usuario_id: BRUNO_ID, nome: 'Bruno', avatar_url: null, papel: 'membro' },
  ]);
});

test('setor/cargo aparecem só uma vez (no select), sem texto duplicado acima', async ({ page }) => {
  await page.goto('/empresa/pessoas');
  const linha = page.getByRole('row', { name: /Carla/ });
  // Só um elemento mostrando o setor: o <select>. Nenhum <span> de texto solto ao lado.
  await expect(linha.getByRole('combobox', { name: /Trocar setor/ })).toBeVisible();
  await expect(linha.locator('span:has-text("Comercial")')).toHaveCount(0);
});

test('badge "Desligada" usa a cor negativa, não a neutra', async ({ page }) => {
  await page.goto('/empresa/pessoas');
  const badge = page.getByText('Desligada');
  const cor = await badge.evaluate((el) => getComputedStyle(el).color);
  // --negative do tema-empresa claro (index.css:235) é #c22a45 == rgb(194, 42, 69).
  expect(cor).toBe('rgb(194, 42, 69)');
});

test('Desligar e Remover têm borda/fundo visíveis em repouso, com rótulo de texto', async ({ page }) => {
  await page.goto('/empresa/pessoas');
  const linha = page.getByRole('row', { name: /Carla/ });
  const desligar = linha.getByRole('button', { name: /Desligar/ });
  const remover = linha.getByRole('button', { name: /Remover/ });
  await expect(desligar).toBeVisible();
  await expect(remover).toBeVisible();
  // Remover precisa de rótulo de TEXTO visível agora, não só aria-label num ícone.
  await expect(remover).toContainText('Remover');
  // Desligar ganha BORDA em repouso (border-border-glass) — o par
  // Remover ganha borda E fundo (border-negative/40 + bg-negative-soft).
  // "borda/fundo" no título do teste é "borda OU fundo", conferido no par
  // que a Task 6 de fato entrega: nenhum dos dois é mais texto/link solto.
  const bordaDesligar = await desligar.evaluate((el) => {
    const s = getComputedStyle(el);
    return { cor: s.borderColor, largura: s.borderWidth };
  });
  expect(bordaDesligar.cor).not.toBe('rgba(0, 0, 0, 0)');
  expect(bordaDesligar.largura).not.toBe('0px');
  const bgRemover = await remover.evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(bgRemover).not.toBe('rgba(0, 0, 0, 0)');
});
