/**
 * Projetos -- ficha de investimento x retorno (fase 1, 03/09, microprocessos
 * `1.6` decisao de investimento e `7.7` encerramento e margem, ver
 * `docs/MAPA-DE-PROCESSOS.md`).
 *
 * UM teste de FUMAÇA só (política do dono, 02/09 — "testes bem menores"): a
 * sub-aba monta, a ficha calcula, e o selo de encerrado cai na linha certa. O
 * formulário, a linha viva enquanto digita e o rodapé consolidado o dono valida
 * à mão pelo roteiro do relatório final.
 *
 * Molde de mock de rede idêntico a `metas-de-receita.spec.ts` (mesma suíte),
 * mais `**\/rest/v1/projetos*`. `espaco_id` `'usuario-mock'` é o que a rota de
 * preview injeta (`router.tsx`, `previewEmpresaOrcamento`).
 *
 * UMA asserção a mais (conserto pós-revisão, 03/09): excluir projeto NUNCA é
 * direto no clique -- "Excluir projeto" só ABRE o `ConfirmDialog`, e a linha
 * continua na tabela até a confirmação. Precisa de mock de `espaco_membros`
 * (`papel: 'dono'`, `usuario_id: 'usuario-mock'` -- o mesmo id que
 * `useEspacoAtivo` injeta na rota de preview) E de `cargos` -- `useMeuVinculo`
 * lê as TRÊS (`vinculos`/`setores`/`cargos`); faltando qualquer uma, ele nunca
 * sai de `isPending` (medido: sem `cargos` mockada o clique trava 30s à toa) e
 * "Novo projeto"/a edição nem aparecem.
 */
import { expect, test } from 'playwright/test';

const MOMENTO_DOS_MOCKS = new Date('2026-09-15T12:00:00');

const PROJETO_ABERTO = {
  id: 'proj-aberto',
  nome: 'Obra Cliente Norte',
  valor_investido: 10000,
  receita_prevista: 25000,
  data_inicio: '2026-09-01',
  data_fim: null,
  espaco_id: 'usuario-mock',
  criado_em: '2026-09-02T10:00:00Z',
};

const PROJETO_ENCERRADO = {
  id: 'proj-encerrado',
  nome: 'Reforma da Matriz',
  valor_investido: 4000,
  receita_prevista: 5000,
  data_inicio: '2026-07-01',
  data_fim: '2026-08-31', // no passado em relação ao relógio congelado
  espaco_id: 'usuario-mock',
  criado_em: '2026-07-01T10:00:00Z',
};

test('Projetos: a ficha mostra saldo e margem, e o selo "encerrado" cai só na linha encerrada (1.6/7.7)', async ({
  page,
}) => {
  await page.clock.setFixedTime(MOMENTO_DOS_MOCKS);
  for (const tabela of ['categorias', 'setores', 'cargos', 'orcamentos', 'transacoes']) {
    await page.route(`**/rest/v1/${tabela}*`, (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
    );
  }
  await page.route('**/rest/v1/projetos*', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([PROJETO_ABERTO, PROJETO_ENCERRADO]),
    }),
  );
  // `useMeuVinculo` -- sem isto o dono nunca é reconhecido e "Excluir
  // projeto" nem chega a existir na tela.
  await page.route('**/rest/v1/espaco_membros*', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        {
          usuario_id: 'usuario-mock',
          papel: 'dono',
          cargo_id: null,
          setor_id: null,
          ativo: true,
          criado_em: '2026-01-01T00:00:00Z',
        },
      ]),
    }),
  );

  await page.goto('/__preview/empresa-orcamento');

  // UM clique -- o teto do teste de fumaça.
  await page.getByRole('tab', { name: 'Projetos' }).click();

  const painel = page.getByTestId('projetos');
  await expect(painel).toBeVisible();
  await expect(painel).toContainText('Obra Cliente Norte');

  // A conta: 25.000 - 10.000 = 15.000, margem 15.000/25.000 = 60,0%.
  await expect(painel).toContainText('R$ 15.000,00');
  await expect(painel).toContainText('60,0%');

  // O selo cai na linha ENCERRADA e NÃO na aberta. As duas linhas existem (as
  // duas âncoras positivas acima e abaixo), então "não contém" aqui é uma
  // afirmação sobre a linha certa, não sobre uma tela vazia.
  const linhaEncerrada = painel.getByRole('row').filter({ hasText: 'Reforma da Matriz' });
  const linhaAberta = painel.getByRole('row').filter({ hasText: 'Obra Cliente Norte' });
  await expect(linhaEncerrada).toContainText('encerrado');
  await expect(linhaAberta).toContainText('Obra Cliente Norte');
  await expect(linhaAberta).not.toContainText('encerrado');

  // Excluir NUNCA é direto: abre o projeto, clica "Excluir projeto" e o
  // ConfirmDialog aparece -- âncora positiva no texto de confirmação -- SEM
  // que a linha suma da tabela (ninguém confirmou nada ainda).
  await page.getByRole('button', { name: 'Obra Cliente Norte' }).click();
  await page.getByRole('button', { name: 'Excluir projeto' }).click();
  await expect(page.getByText('Excluir "Obra Cliente Norte"?')).toBeVisible();
  await expect(linhaAberta).toContainText('Obra Cliente Norte');
});
