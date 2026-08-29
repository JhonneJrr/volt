/**
 * Task 6 do plano de polimento (2026-08-27): remove a duplicidade de
 * setor/cargo (texto solto + `<select>` com o mesmo valor logo abaixo),
 * troca o Badge "Desligada" de `neutral` para `negative`, e dá affordance
 * real (borda/fundo em repouso) aos botões Desligar/Remover — hoje um lê
 * como link de texto e o outro como ícone solto.
 *
 * ── RE-APONTADO em 2026-08-29 (portão de cobertura do corte das abas) ──────
 * As três proteções nasceram sobre `LinhaDeMembro` (a tabela da `PessoasPage`,
 * primeira aba da Hierarquia). O redesign de 29/08 deixou o alternador com
 * Grade | Lista, e as abas só são alcançáveis por quem tem
 * `volt.hierarquia.visao = 'abas'` gravado no `localStorage` — este arquivo
 * não semeia nada, então navegava para uma tela que não existe mais e as
 * três ficaram vermelhas.
 *
 * As três capacidades **existem no caminho novo**, em `PainelDePessoa.tsx`
 * (Tarefa 5 do plano A2): os dois `<select>` (`Trocar setor de X`/`Trocar
 * cargo de X`), o `Badge` de situação e o par Desligar/Remover, sob a MESMA
 * `podeAdministrar` de `LinhaDeMembro`. Os testes foram re-apontados para lá.
 * A única asserção que NÃO sobreviveu intacta é o fundo do botão Remover —
 * ver o comentário no teste, e o relatório
 * `.superpowers/sdd/2026-08-28-hierarquia-a3a-lista-criacao-corte/portao-abas-2-report.md`.
 *
 * Mock: `USUARIO_MOCK` é o DONO — o brief pede `podeAdministrar` verdadeiro
 * por essa via, e a linha do dono nunca tem `cargo_id`/`setor_id`.
 * `nivel` entrou nos cargos mockados (mesma correção de fidelidade do portão
 * anterior): `montarMatriz` deriva as FAIXAS de `cargos.nivel`, e sem ele a
 * Hierarquia desenharia "grau undefined" no nome acessível da pastilha.
 */
import { expect, test } from 'playwright/test';
import type { Page } from 'playwright/test';
import { interceptarPerfilAcesso, interceptarRest } from '../visual/helpers/mock-rest';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';

const EMPRESA_ID = 'empresa-pessoas-acoes';
const DONO_ID = 'dona-pessoas-acoes';
const CARLA_ID = 'colega-carla-pessoas-acoes';
const BRUNO_ID = 'colega-bruno-pessoas-acoes';

const SETOR_COMERCIAL = { id: 'setor-comercial-pa', nome: 'Comercial', cor: null, icone: null };

const CARGO_ANALISTA = {
  id: 'cargo-analista-pa',
  nome: 'Analista',
  escopo: 'proprios',
  permissoes: ['lancar'],
  nivel: 5,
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

/**
 * O caminho novo até as ações por pessoa: Grade → cartão da pessoa → o painel
 * único (`PainelHierarquia`, `role="dialog"` de nome "Pessoa"). Mesmo helper
 * de `painel-pessoa.spec.ts`, para os dois arquivos nunca divergirem sobre
 * como se chega lá.
 */
async function abrirPainelDaPessoa(page: Page, nome: string) {
  await page.goto('/empresa/pessoas');
  await page.getByRole('button', { name: 'Grade' }).click();
  await page.getByRole('button', { name: new RegExp(`^${nome} —`) }).click();
  return page.getByRole('dialog', { name: 'Pessoa' });
}

test('setor/cargo aparecem só uma vez (no select), sem texto duplicado acima', async ({ page }) => {
  const painel = await abrirPainelDaPessoa(page, 'Carla');
  // Só um elemento mostrando o setor: o <select>. Nenhum <span> de texto solto ao lado.
  await expect(painel.getByRole('combobox', { name: /Trocar setor/ })).toBeVisible();
  await expect(painel.locator('span:has-text("Comercial")')).toHaveCount(0);
});

test('badge "Desligada" usa a cor negativa, não a neutra', async ({ page }) => {
  // Bruno é o vínculo inativo do mock — o painel dele é onde o Badge de
  // situação cai no ramo `negative`.
  const painel = await abrirPainelDaPessoa(page, 'Bruno');
  const badge = painel.getByText('Desligada');
  const cor = await badge.evaluate((el) => getComputedStyle(el).color);
  // --negative do tema-empresa claro (index.css:235) é #c22a45 == rgb(194, 42, 69).
  expect(cor).toBe('rgb(194, 42, 69)');
});

/**
 * ── O ÚNICO (b) deste arquivo: o fundo do botão Remover ────────────────────
 * As duas metades da Task 6 sobrevivem intactas e continuam asseveradas
 * abaixo: Desligar tem BORDA em repouso, e Remover tem RÓTULO DE TEXTO (não
 * é mais um ícone solto com `aria-label`).
 *
 * O que mudou de contrato é o TOM DE RISCO do Remover. Na tabela ele era um
 * chip `border-negative/40 bg-negative-soft` inline, no meio de selects e
 * badges de dezenas de linhas — sem o tom, sumia. No caminho novo a ação
 * destrutiva é a ÚLTIMA do painel, sozinha abaixo de um `border-t`, e as
 * TRÊS painéis usam a mesma forma: `Button variant="ghost"`
 * (`PainelDeSetor.tsx:300` "Apagar setor", `PainelDeCargo.tsx:209` "Apagar
 * cargo", `PainelDePessoa.tsx:394` "Remover da empresa"). É desenho
 * deliberado do plano A2, não esquecimento — três painéis, um padrão só.
 *
 * O tom de risco não sumiu do fluxo: ele MUDOU DE PASSO, para o
 * `BotaoDestrutivo` do `ConfirmDialog` (`ConfirmDialog.tsx:31` —
 * `border-negative/50 bg-negative-soft`). Por isso a asserção de fundo não
 * foi apagada nem afrouxada: ela foi RE-APONTADA para onde o tom vive hoje,
 * e o botão em repouso ganha em troca a régua que continua valendo para ele
 * (piso de 44px, WCAG 2.5.3, cobrado de todo focável de `[data-hierarquia]`).
 */
test('Desligar e Remover têm affordance de botão em repouso, e o tom de risco vive na confirmação', async ({
  page,
}) => {
  const painel = await abrirPainelDaPessoa(page, 'Carla');
  const desligar = painel.getByRole('button', { name: /Desligar/ });
  const remover = painel.getByRole('button', { name: /Remover/ });
  await expect(desligar).toBeVisible();
  await expect(remover).toBeVisible();
  // Remover precisa de rótulo de TEXTO visível agora, não só aria-label num ícone.
  await expect(remover).toContainText('Remover');
  // Desligar ganha BORDA em repouso (border-border-glass) — intacto desde a
  // Task 6: não é mais texto/link solto.
  const bordaDesligar = await desligar.evaluate((el) => {
    const s = getComputedStyle(el);
    return { cor: s.borderColor, largura: s.borderWidth };
  });
  expect(bordaDesligar.cor).not.toBe('rgba(0, 0, 0, 0)');
  expect(bordaDesligar.largura).not.toBe('0px');
  // Remover em repouso: sem chip colorido, mas com alvo de dedo de verdade.
  const alturaRemover = (await remover.boundingBox())?.height ?? 0;
  expect(alturaRemover).toBeGreaterThanOrEqual(44);

  // O tom de risco, no passo em que ele hoje vive.
  await remover.click();
  const confirmacao = page.getByRole('dialog', { name: /^Remover Carla\?$/ });
  const confirmar = confirmacao.getByRole('button', { name: 'Remover', exact: true });
  const tomDeRisco = await confirmar.evaluate((el) => {
    const s = getComputedStyle(el);
    return { fundo: s.backgroundColor, borda: s.borderColor, largura: s.borderWidth };
  });
  expect(tomDeRisco.fundo).not.toBe('rgba(0, 0, 0, 0)');
  expect(tomDeRisco.borda).not.toBe('rgba(0, 0, 0, 0)');
  expect(tomDeRisco.largura).not.toBe('0px');
});
