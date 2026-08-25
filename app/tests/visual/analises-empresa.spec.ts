/**
 * Análises no espaço de empresa (Task 12, microprocesso `2.4` rentabilidade
 * por contrato — ver `docs/MAPA-DE-PROCESSOS.md`). Gêmea de
 * `meta-empresa.spec.ts` (Task 11), mesma forma: `AnalisesPage` NÃO tem aba
 * própria no Volt Empresa, é a tela `/analises` do app pessoal vista com o
 * espaço ativo trocado para a empresa (`EspacosCard`, Ajustes) — por isso o
 * teste mora aqui, em `visual/` (porta 5183), na rota
 * `/__preview/analises-empresa` (`ehPessoal: false`), não em `visual-empresa/`.
 *
 * O QUE ESTE TESTE PROVA: o "recorte por setor" é do RLS (0032/0037/0038), não
 * de código nesta tela — `useAnalisesData` só consome `useTransacoes`/
 * `useCategorias`/`useMetas`/`useAportes`, que devolvem o que o banco já
 * filtrou. A rede aqui simula exatamente esse recorte (só as transações que um
 * funcionário `escopo: setor` já teria visto) e o teste confere que o
 * indicador soma EXATAMENTE o que a rede devolveu — nem mais (não busca dado
 * extra) nem menos (não filtra de novo no cliente). Se alguém acrescentar um
 * `if (escopo === ...)` nesta tela, um recorte cliente-side divergente do que
 * a rede manda faria este número não bater.
 */
import { expect, test } from 'playwright/test';
import { interceptarRest } from './helpers/mock-rest';

const CATEGORIA_COMERCIAL = {
  id: 'cat-comercial',
  nome: 'Comercial',
  icone: 'briefcase',
  cor: '#6d5efc',
  tipo: 'despesa',
  arquivada: false,
  espaco_id: 'usuario-mock',
  criado_em: '2026-01-01T00:00:00Z',
  atualizado_em: '2026-01-01T00:00:00Z',
};

const CATEGORIA_OPERACIONAL = {
  ...CATEGORIA_COMERCIAL,
  id: 'cat-operacional',
  nome: 'Operacional',
  icone: 'wrench',
  cor: '#22c55e',
};

function transacao(sobrescreve: Record<string, unknown>) {
  return {
    id: 't', tipo: 'saida', efetivada: true, valor: 0, descricao: '', data: '2026-08-01',
    categoria_id: null, conta_id: 'c1', espaco_id: 'usuario-mock', setor_id: 'setor-comercial',
    origem: 'manual', origem_metadata: null, boleto_url: null, criado_por: null,
    criado_em: '', atualizado_em: '',
    ...sobrescreve,
  };
}

test('no espaço de empresa, o indicador "Média de gasto mensal" soma exatamente o recorte que a rede devolve (2.4)', async ({
  page,
}) => {
  // Simula o que o RLS já teria filtrado para um funcionário `escopo: setor`:
  // só as duas transações do setor dele chegam à página — nada além disso.
  await interceptarRest(page, 'transacoes', [
    transacao({ id: 't1', valor: 120, categoria_id: CATEGORIA_COMERCIAL.id, data: '2026-08-05', descricao: 'Combustível da frota' }),
    transacao({ id: 't2', valor: 30, categoria_id: CATEGORIA_OPERACIONAL.id, data: '2026-08-12', descricao: 'Material de escritório' }),
  ]);
  await interceptarRest(page, 'categorias', [CATEGORIA_COMERCIAL, CATEGORIA_OPERACIONAL]);
  await interceptarRest(page, 'metas', []);
  await interceptarRest(page, 'aportes', []);

  await page.goto('/__preview/analises-empresa');

  // Âncora positiva antes de qualquer coisa mais específica.
  await expect(page.getByRole('heading', { name: 'Análises' })).toBeVisible();

  // 120 + 30 = 150, único mês na série → a média do período é o total do mês.
  // Escopado ao CARD do indicador (não à página inteira): o mesmo valor
  // também aparece no centro do donut de categorias, então um `getByText`
  // solto na página bateria em mais de um elemento.
  const tileMedia = page.locator('.rounded-glass', { hasText: 'Média de gasto mensal' });
  await expect(tileMedia).toHaveCount(1);
  await expect(tileMedia).toContainText('R$ 150,00');
});

// Minor da revisão da Task 12: o teste acima só olha o RENDER — `interceptarRest`
// ignora query string, então um `if (escopo === ...)` que acrescentasse um
// filtro no PEDIDO (não só no que a tela desenha) passaria pelo teste de cima
// sem ser pego. Este fecha o outro lado: captura a URL de verdade que
// `useTransacoes()` manda e prova que ela é a query GENÉRICA de sempre — só
// `espaco_id` e ordenação, nenhum parâmetro de setor/escopo. Se algum dia
// alguém acrescentar `setor_id=eq....` ao pedido desta tela, fica vermelho
// aqui, mesmo que o número renderizado continue certo por coincidência.
test('a query de transações desta tela não carrega parâmetro de setor/escopo — o recorte é só do RLS (2.4)', async ({
  page,
}) => {
  let urlCapturada: string | null = null;
  await page.route('**/rest/v1/transacoes*', (route) => {
    urlCapturada = route.request().url();
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([transacao({ id: 't1', valor: 10, data: '2026-08-05' })]),
    });
  });
  await interceptarRest(page, 'categorias', []);
  await interceptarRest(page, 'metas', []);
  await interceptarRest(page, 'aportes', []);

  await page.goto('/__preview/analises-empresa');
  await expect(page.getByRole('heading', { name: 'Análises' })).toBeVisible();

  await expect.poll(() => urlCapturada).not.toBeNull();
  const url = new URL(urlCapturada as unknown as string);
  expect(url.searchParams.get('espaco_id')).toBe('eq.usuario-mock');
  expect(url.searchParams.has('setor_id')).toBe(false);
  expect(url.searchParams.has('escopo')).toBe(false);
});
