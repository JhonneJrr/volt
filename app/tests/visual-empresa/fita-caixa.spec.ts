/**
 * Fase FitaCaixa (02/09, `13.1`, nota `docs/superpowers/specs/2026-09-02-fita-caixa-arrastar.md`).
 * UM teste de FUMAÇA só (política do dono: "testes bem menores; o resto eu
 * testo no browser"): a fita mostra a DATA do lançamento e o selo pendente,
 * e clicar num item leva a Lançamentos com a linha certa destacada. Arrasto,
 * pausa no hover e retomada NÃO são simulados aqui — roteiro manual no
 * RETOMAR-AQUI.
 */
import { expect, test } from 'playwright/test';
import { mockarVinculoDoDono } from '../helpers/vinculoDoDono';
import { mockarPainel } from '../helpers/mockPainel';

const HOJE_DO_MOCK = new Date('2026-08-15T12:00:00');

const TRANSACOES = [
  { id: 'fita-1', tipo: 'entrada', efetivada: true, valor: 1200, descricao: 'Venda balcão', data: '2026-08-12', criado_em: '2026-08-12T09:12:00Z' },
  { id: 'fita-2', tipo: 'saida', efetivada: false, valor: 300, descricao: 'Boleto da luz', data: '2026-08-14', criado_em: '2026-08-14T10:00:00Z' },
].map((t) => ({
  ...t,
  categoria_id: null,
  conta_id: 'c1',
  espaco_id: 'usuario-mock',
  setor_id: null,
  origem: 'manual',
  origem_metadata: null,
  boleto_url: null,
  criado_por: null,
  atualizado_em: '',
}));

const CONTA = {
  id: 'c1',
  nome: 'Banco Empresa',
  tipo: 'banco',
  instituicao: null,
  cor: null,
  icone: null,
  saldo_inicial: 0,
  incluir_no_saldo_geral: true,
  arquivada: false,
  espaco_id: 'usuario-mock',
  criado_em: '',
  atualizado_em: '',
};

test('fita mostra a data do lançamento e o clique leva à linha certa em Lançamentos (13.1)', async ({ page }) => {
  await page.clock.setFixedTime(HOJE_DO_MOCK);
  // Catch-all vazio para tudo que o Painel/Lançamentos consultam além de
  // transações e contas; as rotas específicas abaixo vencem por serem
  // registradas depois.
  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await mockarPainel(page);
  await page.route('**/rest/v1/contas*', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([CONTA]) }),
  );
  await page.route('**/rest/v1/transacoes*', async (rota) => {
    const url = new URL(rota.request().url());
    let filtrados = TRANSACOES;
    const tipo = url.searchParams.get('tipo');
    const efetivada = url.searchParams.get('efetivada');
    if (tipo) filtrados = filtrados.filter((t) => `eq.${t.tipo}` === tipo);
    if (efetivada) filtrados = filtrados.filter((t) => `eq.${t.efetivada}` === efetivada);
    for (const d of url.searchParams.getAll('data')) {
      if (d.startsWith('gte.')) filtrados = filtrados.filter((t) => t.data >= d.slice(4));
      if (d.startsWith('lte.')) filtrados = filtrados.filter((t) => t.data <= d.slice(4));
    }
    await rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(filtrados) });
  });
  //  Fase Hierarquia (Task 10, D2): a fita mora atrás de `ver_dre_analises` --
  // sem um vínculo que resolva, o bloco não monta. Dono vê tudo.
  await mockarVinculoDoDono(page);

  await page.goto('/__preview/empresa');
  await expect(page.locator('[data-painel]')).toBeVisible();

  const fita = page.locator('[aria-label="Últimos lançamentos"]');
  await expect(fita).toBeVisible();
  // Âncora positiva: data do LANÇAMENTO ("12 AGO"), descrição e selo pendente.
  await expect(fita).toContainText('12 AGO');
  await expect(fita).toContainText('Venda balcão');
  await expect(fita).toContainText('pendente');
  // Hora de registro não aparece mais.
  await expect(fita).not.toContainText('09:12');

  // O item é um link real para Lançamentos, com `?item=`. (Não se clica aqui:
  // `/empresa/*` exige sessão, que o preview não tem — o destino é provado
  // pela rota de preview dele, com o mesmo parâmetro.)
  const item = fita.getByRole('link', { name: /Venda balcão/ }).first();
  await expect(item).toHaveAttribute('href', '/empresa/lancamentos?item=fita-1');

  await page.goto('/__preview/empresa-lancamentos?item=fita-1');
  // Chegou em Lançamentos: a linha certa existe e ganhou o destaque; o
  // parâmetro é limpo da URL depois.
  await expect(page.locator('[data-lancamentos]')).toBeVisible();
  const linha = page.locator('[data-lancamentos-lista] [data-id="fita-1"]');
  await expect(linha).toBeVisible();
  await expect(linha).toHaveAttribute('data-destacado', 'true');
  await expect(page).not.toHaveURL(/item=/);
});
