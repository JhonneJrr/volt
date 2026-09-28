/**
 * T16 rodada 1 (I-1): criar um lançamento PENDENTE em Lançamentos revalida a
 * Agenda do Painel -- sem recarregar a página.
 *
 * O defeito: desde a T16 a Agenda e a projeção do Painel leem a view
 * `titulos_em_aberto` (chave `['titulos', ...]`), mas o CRUD de transação só
 * invalidava `['transacoes', ...]`. Com `staleTime` de 30s, voltar ao Painel
 * pela navegação do app mostrava a Agenda VELHA (sem o título recém-criado),
 * incoerente com o hero ao lado. O conserto: `useTransacoes` passa
 * `CHAVES_DERIVADAS_DE_TRANSACOES` (`['titulos']`, `['financeiro']`) como
 * `chavesDerivadas` do CRUD.
 *
 * Navegação SÓ por clique no menu (SPA): um `page.goto` recarregaria o app e
 * zeraria o cache, e o teste passaria sem provar nada.
 *
 * Rede: catch-all `**\/rest/v1/**` → `[]` ANTES de tudo (nenhum pedido vai à
 * rede real), sessão falsa, e a view é projeção VIVA da mesma lista de
 * `transacoes` que o POST alimenta.
 */
import { expect, test } from 'playwright/test';
import { interceptarPerfilAcesso, interceptarRest } from '../visual/helpers/mock-rest';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';
import { mockarVinculoDoDono } from '../helpers/vinculoDoDono';
import { AGORA_DO_PAINEL, mockarPainel } from '../helpers/mockPainel';
import { resumoDeContasExemplo } from '../helpers/painelRespostas';

const USUARIO = 'usuario-teste';
const EMPRESA_ID = 'empresa-titulos-revalida';

type Linha = Record<string, unknown> & { id: string; tipo: string; efetivada: boolean; data: string; valor: number; descricao: string };

const CATEGORIA_RECEITA = {
  id: 'cat-vendas', nome: 'Vendas', icone: 'trending-up', cor: '#2e9e6d', tipo: 'receita',
  arquivada: false, espaco_id: EMPRESA_ID, criado_em: '', atualizado_em: '',
};
const CONTA = {
  id: 'c1', nome: 'Banco Empresa', tipo: 'banco', instituicao: null, cor: null, icone: null,
  saldo_inicial: 0, incluir_no_saldo_geral: true, arquivada: false, espaco_id: EMPRESA_ID,
  criado_em: '', atualizado_em: '',
};
const PENDENTE_ANTIGO: Linha = {
  id: 'ja-existia', tipo: 'saida', efetivada: false, valor: 250, descricao: 'Fornecedor antigo',
  data: '2026-09-30', categoria_id: null, conta_id: 'c1', espaco_id: EMPRESA_ID, setor_id: null,
  origem: 'manual', origem_metadata: null, boleto_url: null, criado_por: null, criado_em: '', atualizado_em: '',
};

test('criar um pendente em Lançamentos atualiza os próximos do Caixa sem recarregar (D-P4)', async ({ page }) => {
  await page.clock.setFixedTime(AGORA_DO_PAINEL);
  const itens: Linha[] = [PENDENTE_ANTIGO];

  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [{ id: EMPRESA_ID, nome: 'Empresa Revalida', pessoal: false }]);
  await interceptarRest(page, 'categorias', [CATEGORIA_RECEITA]);
  await interceptarRest(page, 'contas', [CONTA]);
  await mockarVinculoDoDono(page, USUARIO);

  let pedidosDoResumo = 0;
  await mockarPainel(page, {
    respostaDe: {
      //  Os próximos do Caixa saem dos pendentes do MESMO dataset (a RPC real
      //  soma no banco; aqui o mock reflete o estado para provar a revalidação).
      resumo_de_contas: () => {
        pedidosDoResumo += 1;
        return {
          ...resumoDeContasExemplo(),
          proximos: itens
            .filter((t) => !t.efetivada)
            .map((t) => ({ transacao_id: t.id, tipo: t.tipo === 'entrada' ? 'entrada' : 'saida', descricao: t.descricao, data: t.data, saldo_cent: Math.round(t.valor * 100) })),
        };
      },
    },
  });

  await page.route('**/rest/v1/transacoes*', async (rota) => {
    if (rota.request().method() === 'POST') {
      const corpo = rota.request().postDataJSON() as Record<string, unknown>;
      const criado = { id: 'nova-entrada', ...corpo } as Linha;
      itens.push(criado);
      await rota.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify(criado) });
      return;
    }
    const url = new URL(rota.request().url());
    const tipo = url.searchParams.get('tipo');
    const efetivada = url.searchParams.get('efetivada');
    const filtrados = itens.filter(
      (t) => (!tipo || `eq.${t.tipo}` === tipo) && (!efetivada || `eq.${t.efetivada}` === efetivada),
    );
    await rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(filtrados) });
  });
  await injetarSessaoFake(page, USUARIO);

  // 1) Painel: o Caixa já tem o pendente antigo (âncora: o resumo foi lido).
  await page.goto('/empresa');
  const caixa = page.locator('[data-bloco-painel="caixa"]');
  await expect(caixa.getByRole('link', { name: /Fornecedor antigo/ })).toBeVisible();
  await expect(caixa.getByRole('link', { name: /Venda nova/ })).toHaveCount(0);
  const pedidosAntes = pedidosDoResumo;
  expect(pedidosAntes).toBeGreaterThan(0);

  // 2) Lançamentos, pelo MENU: cria uma entrada pendente pela linha rápida.
  // Escopo em `[data-nav-empresa]`: o Painel novo também tem um bloco
  // "Últimos lançamentos" cujo título é link -- sem o escopo, o nome
  // acessível "Lançamentos" (substring) resolveria pros dois em modo estrito.
  await page.locator('[data-nav-empresa]').getByRole('link', { name: 'Lançamentos' }).click();
  await expect(page).toHaveURL(/\/empresa\/lancamentos$/);
  const linha = page.locator('[data-linha-rapida-lancamento]');
  await linha.getByRole('button', { name: 'Entrada' }).click();
  await linha.getByLabel('Valor').fill('50000');
  await linha.getByLabel('Descrição').fill('Venda nova');
  await linha.getByLabel('Categoria').selectOption(CATEGORIA_RECEITA.id);
  await linha.getByRole('switch', { name: 'Ainda não foi recebido' }).click();
  await linha.getByLabel('Valor').press('Enter');
  await expect.poll(() => itens.length).toBe(2);

  // 3) De volta ao Painel, pelo MENU: o Caixa mostra o título novo.
  await page.getByRole('link', { name: 'Painel' }).click();
  await expect(page).toHaveURL(/\/empresa$/);
  await expect(caixa.getByRole('link', { name: /Venda nova/ })).toBeVisible();
  await expect(caixa.getByRole('link', { name: /Fornecedor antigo/ })).toBeVisible();
  expect(pedidosDoResumo).toBeGreaterThan(pedidosAntes);
});
