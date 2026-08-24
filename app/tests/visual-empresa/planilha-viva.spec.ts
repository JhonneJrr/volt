/**
 * Task 2 (Onda A, "planilha viva" — spec §5, decisão e): a criação de um
 * lançamento deixa de ser um diálogo modal e vira digitação corrida — uma
 * linha SEMPRE visível acima da lista (`LinhaRapidaLancamento.tsx`), montada
 * em `LancamentosPage.tsx` no lugar do antigo botão "Novo lançamento" +
 * `AddGastoDialog` em modo criação.
 *
 * Mesmo padrão de mock de rede dos vizinhos (`paleta.spec.ts`): rota REAL
 * (`/empresa/lancamentos`, não `__preview`), sessão FALSA via
 * `injetarSessaoFake`/`interceptarPerfilAcesso`, `interceptarRest` para as
 * listas que não mudam no teste. `transacoes` ganha uma rota própria para
 * capturar o corpo do POST — prova por MUTAÇÃO, não só "a linha limpou".
 *
 * Locators escopados em `[data-linha-rapida-lancamento]`: `FiltrosGastos`
 * (reaproveitado, logo abaixo na mesma página) também tem um
 * `role="group" aria-label="Filtrar por categoria"`, e "Categoria" sozinho
 * bateria nos dois — medido, não hipótese (a primeira versão deste arquivo
 * quebrou exatamente nisso).
 *
 * REGRA DURA DO PROJETO: sessão FALSA em `localStorage`, nenhuma rede real.
 */
import { expect, test } from 'playwright/test';
import type { Locator, Page } from 'playwright/test';
import { interceptarPerfilAcesso, interceptarRest } from '../visual/helpers/mock-rest';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';

const MOMENTO_DOS_MOCKS = new Date('2026-08-15T12:00:00');

const CATEGORIA_DESPESA = {
  id: 'cat-mercado',
  nome: 'Mercado',
  icone: 'shopping-cart',
  cor: '#6d5efc',
  tipo: 'despesa',
  arquivada: false,
  espaco_id: 'empresa-planilha-viva',
  criado_em: '',
  atualizado_em: '',
};

const CATEGORIA_RECEITA = {
  id: 'cat-vendas',
  nome: 'Vendas',
  icone: 'trending-up',
  cor: '#2e9e6d',
  tipo: 'receita',
  arquivada: false,
  espaco_id: 'empresa-planilha-viva',
  criado_em: '',
  atualizado_em: '',
};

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
  espaco_id: 'empresa-planilha-viva',
  criado_em: '',
  atualizado_em: '',
};

type CorpoPost = Record<string, unknown>;

async function montarPagina(
  page: Page,
  opcoes: { onPost?: (corpo: CorpoPost) => void } = {},
): Promise<Locator> {
  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [
    { id: 'empresa-planilha-viva', nome: 'Empresa Planilha Viva', pessoal: false },
  ]);
  await injetarSessaoFake(page, 'usuario-teste');
  await page.clock.setFixedTime(MOMENTO_DOS_MOCKS);
  await interceptarRest(page, 'categorias', [CATEGORIA_DESPESA, CATEGORIA_RECEITA]);
  await interceptarRest(page, 'contas', [CONTA]);
  await interceptarRest(page, 'orcamentos', []);

  let proximoId = 1;
  await page.route('**/rest/v1/transacoes*', async (route) => {
    if (route.request().method() === 'POST') {
      const corpo = route.request().postDataJSON() as CorpoPost;
      const criado = { id: `novo-${proximoId}`, ...corpo };
      proximoId += 1;
      await route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify(criado) });
      opcoes.onPost?.(corpo);
      return;
    }
    await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
  });

  await page.goto('/empresa/lancamentos');
  await expect(page.getByRole('heading', { name: 'Lançamentos' })).toBeVisible(); // âncora positiva

  return page.locator('[data-linha-rapida-lancamento]');
}

test('preencher descrição/valor/categoria e Enter grava a linha, com o corpo certo (§5 decisão e)', async ({
  page,
}) => {
  const corpos: CorpoPost[] = [];
  const linha = await montarPagina(page, { onPost: (corpo) => corpos.push(corpo) });

  await linha.getByLabel('Descrição').fill('Combustível');
  await linha.getByLabel('Valor').fill('5000'); // máscara de centavos: 5000 → R$ 50,00
  await linha.getByLabel('Categoria').selectOption(CATEGORIA_DESPESA.id);
  await linha.getByLabel('Valor').press('Enter');

  await expect.poll(() => corpos.length).toBe(1);
  expect(corpos[0]).toMatchObject({
    valor: 50,
    tipo: 'saida',
    efetivada: true,
    descricao: 'Combustível',
    categoria_id: CATEGORIA_DESPESA.id,
    conta_id: CONTA.id,
  });
});

test('depois do Enter, o foco volta ao primeiro campo (Descrição) e a DATA é mantida — lançamento em lote', async ({
  page,
}) => {
  const corpos: CorpoPost[] = [];
  const linha = await montarPagina(page, { onPost: (corpo) => corpos.push(corpo) });

  const campoData = linha.getByLabel('Data');
  const dataAntes = await campoData.inputValue();
  expect(dataAntes).toBe('2026-08-15'); // hojeLocalISO() sob o relógio congelado

  await linha.getByLabel('Descrição').fill('Papelaria');
  await linha.getByLabel('Valor').fill('1200');
  await linha.getByLabel('Categoria').selectOption(CATEGORIA_DESPESA.id);
  await linha.getByLabel('Valor').press('Enter');

  await expect.poll(() => corpos.length).toBe(1);

  // Lote: a data continua a mesma, o foco volta para o campo de digitação —
  // pronto para o PRÓXIMO lançamento do mesmo dia, sem tocar no mouse.
  await expect(campoData).toHaveValue(dataAntes);
  await expect(linha.getByLabel('Descrição')).toBeFocused();
  await expect(linha.getByLabel('Descrição')).toHaveValue(''); // a linha limpou
});

test('o toggle +/− alterna o tipo gravado no corpo', async ({ page }) => {
  const corpos: CorpoPost[] = [];
  const linha = await montarPagina(page, { onPost: (corpo) => corpos.push(corpo) });

  // Default nasce em "− Saída".
  await expect(linha.getByRole('button', { name: 'Saída' })).toHaveAttribute('aria-pressed', 'true');
  await expect(linha.getByRole('button', { name: 'Entrada' })).toHaveAttribute('aria-pressed', 'false');

  await linha.getByRole('button', { name: 'Entrada' }).click();
  await expect(linha.getByRole('button', { name: 'Entrada' })).toHaveAttribute('aria-pressed', 'true');

  // Trocar de tipo limpa a categoria escolhida (pertencia ao outro conjunto,
  // despesa) — só RECEITA fica disponível agora.
  await expect(linha.getByLabel('Categoria')).toHaveValue('');
  await linha.getByLabel('Descrição').fill('Venda de setembro');
  await linha.getByLabel('Valor').fill('50000'); // 50000 → R$ 500,00
  await linha.getByLabel('Categoria').selectOption(CATEGORIA_RECEITA.id);
  await linha.getByLabel('Valor').press('Enter');

  await expect.poll(() => corpos.length).toBe(1);
  expect(corpos[0]).toMatchObject({
    tipo: 'entrada',
    valor: 500,
    categoria_id: CATEGORIA_RECEITA.id,
  });
});

test('Esc limpa a linha sem gravar nada', async ({ page }) => {
  const corpos: CorpoPost[] = [];
  const linha = await montarPagina(page, { onPost: (corpo) => corpos.push(corpo) });

  await linha.getByLabel('Descrição').fill('Vai ser apagado');
  await linha.getByLabel('Descrição').press('Escape');

  await expect(linha.getByLabel('Descrição')).toHaveValue('');
  expect(corpos.length).toBe(0);
});

test('Enter sem categoria não grava e foca o campo Categoria', async ({ page }) => {
  const corpos: CorpoPost[] = [];
  const linha = await montarPagina(page, { onPost: (corpo) => corpos.push(corpo) });

  await linha.getByLabel('Descrição').fill('Sem categoria');
  await linha.getByLabel('Valor').fill('1000');
  await linha.getByLabel('Valor').press('Enter');

  expect(corpos.length).toBe(0);
  await expect(linha.getByLabel('Categoria')).toBeFocused();
});
