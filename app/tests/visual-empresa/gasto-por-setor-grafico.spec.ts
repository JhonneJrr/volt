/**
 * Tarefa 5 (polimento visual): "Gasto por setor" (Painel Hub, microprocesso
 * `1.2`) troca as `<div>` de largura em % por um `BarChart` horizontal do
 * `recharts` -- mesmo padrão de `CascataDre.tsx` (Tarefa 4): tooltip real no
 * hover + tabela `sr-only` para leitor de tela.
 *
 * Risco nomeado no brief: `GastoPorSetor` inteiro é um `<Link>` que envolve
 * todo o conteúdo -- o teste de clique abaixo confirma empiricamente que o
 * `Tooltip` do Recharts (que só reage a hover) não intercepta o clique antes
 * do `<Link>`.
 */
import { expect, test } from 'playwright/test';
import { paths } from '../../src/routes/paths';
import { mockarVinculoDoDono } from '../helpers/vinculoDoDono';
import { interceptarPerfilAcesso, interceptarRest } from '../visual/helpers/mock-rest';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';

const EMPRESA_ID = 'empresa-gasto-setor-grafico';

test.beforeEach(async ({ page }) => {
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [{ id: EMPRESA_ID, nome: 'Empresa Setor Grafico', pessoal: false }]);
  await interceptarRest(page, 'setores', [
    { id: 's1', nome: 'Comercial', espaco_id: EMPRESA_ID },
    { id: 's2', nome: 'Operações', espaco_id: EMPRESA_ID },
  ]);
  // `data` (não só `criado_em`) é obrigatório em `Transacao` -- sem ele,
  // `serieMensal` (o RioFluxo, que também mora em `PainelPage`) quebra em
  // `t.data.slice(...)` antes mesmo do painel "por setor" renderizar. Achado
  // do Step 1 (RED): o mock do brief original não tinha esse campo.
  await interceptarRest(page, 'transacoes', [
    { id: 't1', tipo: 'saida', valor: 3000, setor_id: 's1', data: '2026-08-10', criado_em: new Date().toISOString() },
    { id: 't2', tipo: 'saida', valor: 1000, setor_id: 's2', data: '2026-08-11', criado_em: new Date().toISOString() },
  ]);
  await injetarSessaoFake(page, 'usuario-gasto-setor-grafico');
  // Fase Hierarquia (Task 10, D2): os blocos do Painel passaram a depender do
  // vínculo (`useMeuVinculo`) -- sem este mock, `espaco_membros`/`cargos`
  // ficam sem rota, o vínculo nunca resolve (fail-closed) e o bloco "Gasto por
  // setor" (atrás de `ver_dre_analises`, `veTendencia` em `PainelPage.tsx`)
  // some. Dono vê tudo (`podeVerModulo` curto-circuita em `papel === 'dono'`).
  await mockarVinculoDoDono(page, 'usuario-gasto-setor-grafico');
  await page.setViewportSize({ width: 1280, height: 800 });
});

test('o painel "por setor" mostra um gráfico de barras com tooltip, não divs de largura fixa', async ({ page }) => {
  // `/empresa/painel` era rota MORTA -- `paths.empresaPainel` é `/empresa`
  // desde antes desta fase (medido: `paths.ts` não muda entre `origin/master`
  // e este worktree). Defeito pré-existente do spec, achado na Task 10 (fase
  // Hierarquia) e consertado aqui (T13) -- ver dívida no fecho.
  await page.goto(paths.empresaPainel);
  const painel = page.getByTestId('gasto-por-setor');
  await expect(painel).toBeVisible();

  // Barras do recharts são <rect> dentro de um <svg>, não mais <div style="width">.
  // `svg rect` sozinho pegaria também o <rect> do <clipPath> em <defs> (nunca
  // renderizado, sempre "hidden") -- achado do Step 3: `.recharts-bar-rectangle`
  // é o grupo real de cada barra, o seletor específico que o brief sugeriu como
  // alternativa "svg rect" genérico não filtra.
  const barras = painel.locator('svg .recharts-bar-rectangle');
  await expect(barras.first()).toBeVisible();

  await barras.first().hover();
  await expect(page.locator('.recharts-tooltip-wrapper, [role="tooltip"]')).toBeVisible();
});

test('clicar no gráfico navega para a DRE (o card continua um link)', async ({ page }) => {
  await page.goto(paths.empresaPainel);
  const painel = page.getByTestId('gasto-por-setor');
  const barra = painel.locator('svg .recharts-bar-rectangle').first();
  await barra.click();
  await expect(page).toHaveURL(/\/empresa\/dre$/);
});
