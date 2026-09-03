/**
 * Metas de receita (fase Metas de receita, 02/09, microprocessos `1.2` metas
 * e budget / `2.6` orçado × realizado — ver `docs/MAPA-DE-PROCESSOS.md`) — o
 * orçamento passou a ter DOIS cartões (`OrcamentoPage.tsx`): "Tetos de gasto"
 * (o de sempre) e "Metas de receita" (novo). Decisão do dono (02/09): "testes
 * bem menores; o resto eu testo no browser" — **um** teste de FUMAÇA só, sem
 * Painel, sem formulário, sem arrasto. O resto (criar meta pela tela, "faltam
 * R$ X", linha no Painel) o dono valida à mão.
 *
 * Molde de mock de rede idêntico a `orcamento-centro.spec.ts` (mesma suíte):
 * `page.route` em categorias/setores/orcamentos/transacoes, `espaco_id`
 * `'usuario-mock'`, relógio congelado no mês dos mocks.
 *
 * ⚠️ Fase Projetos (03/09): os dois cartões deixaram de conviver na mesma
 * rolagem -- `OrcamentoPage` passou a ter três sub-abas (Gasto | Receita |
 * Projetos). O teste agora ancora no cartão de GASTO na carga (sub-aba padrão)
 * e chega ao de receita com UM clique. A afirmação antiga ("os dois visíveis ao
 * mesmo tempo") deixou de ser verdade por decisão de produto, não por defeito.
 */
import { expect, test } from 'playwright/test';

const MOMENTO_DOS_MOCKS = new Date('2026-08-15T12:00:00');
const MES_REFERENCIA = '2026-08';

const CATEGORIA_VENDAS = {
  id: 'cat-vendas',
  nome: 'Vendas',
  icone: 'trending-up',
  cor: '#1fbf8f',
  tipo: 'receita',
  arquivada: false,
  espaco_id: 'usuario-mock',
  criado_em: '',
  atualizado_em: '',
};

const META_VENDAS = {
  id: 'meta-vendas',
  categoria_id: CATEGORIA_VENDAS.id,
  mes_referencia: MES_REFERENCIA,
  limite: 1000,
  setor_id: null,
  espaco_id: 'usuario-mock',
  criado_em: '',
  atualizado_em: '',
};

const TRANSACAO_VENDA = {
  id: 't-venda',
  tipo: 'entrada',
  efetivada: true,
  valor: 1500, // acima da meta (1000) -- meta batida
  descricao: 'Venda grande',
  data: '2026-08-10',
  categoria_id: CATEGORIA_VENDAS.id,
  conta_id: 'c1',
  espaco_id: 'usuario-mock',
  setor_id: null,
  origem: 'manual',
  origem_metadata: null,
  boleto_url: null,
  criado_por: null,
  criado_em: '',
  atualizado_em: '',
};

test('Metas de receita: meta batida aparece na sub-aba Receita, com o cartão de gasto na carga (1.2/2.6)', async ({ page }) => {
  await page.clock.setFixedTime(MOMENTO_DOS_MOCKS);
  await page.route('**/rest/v1/categorias*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([CATEGORIA_VENDAS]) }),
  );
  await page.route('**/rest/v1/setores*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await page.route('**/rest/v1/orcamentos*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([META_VENDAS]) }),
  );
  await page.route('**/rest/v1/transacoes*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([TRANSACAO_VENDA]) }),
  );

  await page.goto('/__preview/empresa-orcamento');

  // Âncora positiva: na carga, a sub-aba padrão é "Gasto" e o cartão de gasto
  // (o de sempre) está de pé — a fase Projetos não trocou um pelo outro, só
  // separou os dois em sub-abas. Sem esta âncora, o teste passaria numa página
  // que não renderizou nada.
  await expect(page.getByTestId('orcado-realizado')).toBeVisible();

  // UM clique -- o teto do teste de fumaça (política do dono, 02/09).
  await page.getByRole('tab', { name: 'Receita' }).click();

  const cartaoMetas = page.getByTestId('metas-receita');
  await expect(cartaoMetas).toBeVisible();
  await expect(cartaoMetas).toContainText('meta batida');
});
