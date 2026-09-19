/**
 * Task 7 (Onda 2, `12.2`/`12.6`, dívida 24) — Pendências agrupa por FAIXA de
 * aging (`agruparPorFaixa`, `lib/aging.ts`, extraído de `AgendaVencimentos`
 * na Task 6) e ganha edição inline (`ListaDeLancamentos.edicaoInline`, a
 * mesma prop que `LancamentosPage` já usa desde a Fase 3).
 *
 * T23 (fase Contas, 16/09): Pendências virou o bloco 2 de `ContasPage`, a
 * tela única do Financeiro. As provas deste arquivo são AS MESMAS (faixas,
 * rótulos, contagem, soma, esqueleto, `useMesAtivo`), na rota nova. O que
 * mudou por baixo, e só isso mudou aqui: o bloco lê a VIEW
 * `titulos_em_aberto` e a RPC `titulos_por_faixa` (o total da faixa vem do
 * banco, sobre o SALDO), não mais `transacoes` pendente; e o interruptor de
 * pendência é BAIXA TOTAL por `baixar_titulo` (spec §6.3), não mais
 * `PATCH efetivada: true`.
 *
 * Rota REAL (`/empresa/contas`), sessão FALSA — mesmo padrão de
 * `anexo-nota.spec.ts`: `injetarSessaoFake`/`interceptarPerfilAcesso`/
 * `interceptarRest`, nenhuma rede real. REGRA DURA do projeto: nenhum teste
 * cria usuário real.
 *
 * Mock filtro-aware, mesmo padrão de `pendencias.spec.ts`: um mock que
 * devolvesse a mesma lista pra qualquer query string não provaria que cada
 * sub-aba pede o filtro certo.
 *
 * DESVIOS do texto literal do brief (`task-7-brief.md`), verificados contra
 * o código-fonte já congelado (não é escolha desta task mexer nele):
 *  1) o rótulo real da faixa "vencido há até 30 dias" (`lib/aging.ts:41`,
 *     Task 6, já revisada) é "Vencido há até 30 dias", não "Vencido 1–30
 *     dias" — o teste abaixo usa o texto REAL.
 *  2) o switch de pendência em `ListaDeLancamentos.tsx:463` tem
 *     `aria-label` "Ainda não foi pago"/"Ainda não foi recebido" (Fase 3
 *     Task 10 + FIX ROUND 24/08), não "marcar como efetivada" — o teste
 *     abaixo usa o texto REAL.
 * Ambos preservam a INTENÇÃO do brief (rótulo com contagem/soma; clicar o
 * switch de pendência dispara a escrita — desde a T23, a baixa total).
 */
import { expect, test } from 'playwright/test';
import type { Page } from 'playwright/test';
import {
  interceptarPerfilAcesso,
  interceptarRest,
  interceptarTitulosEmAberto,
  interceptarTitulosPorFaixa,
} from '../visual/helpers/mock-rest';
import type { TituloEmAbertoDoMock } from '../visual/helpers/mock-rest';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';
import { mockarVinculoDoDono } from '../helpers/vinculoDoDono';

const HOJE = new Date('2026-08-25T12:00:00');
const HOJE_ISO = '2026-08-25';

const CATEGORIA_DESPESA = {
  id: 'cat-aluguel',
  nome: 'Aluguel',
  icone: 'house',
  cor: '#6d5efc',
  tipo: 'despesa',
  arquivada: false,
  espaco_id: 'empresa-aging',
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
  espaco_id: 'empresa-aging',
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
  espaco_id: 'empresa-aging',
  criado_em: '',
  atualizado_em: '',
};

type Transacao = Record<string, unknown> & { tipo: string; efetivada: boolean; data: string };

function baseTransacao(overrides: Partial<Transacao> & { id: string; tipo: string; data: string }): Transacao {
  return {
    efetivada: false,
    valor: 10,
    descricao: 'Título',
    categoria_id: overrides.tipo === 'entrada' ? CATEGORIA_RECEITA.id : CATEGORIA_DESPESA.id,
    conta_id: CONTA.id,
    espaco_id: 'empresa-aging',
    setor_id: null,
    origem: 'manual',
    origem_metadata: null,
    boleto_url: null,
    criado_por: null,
    criado_em: '',
    atualizado_em: '',
    ...overrides,
  };
}

// -- Faixas relativas a HOJE (2026-08-25): vencido_60_mais / vencido_30 (2x) / a_vencer.
// `vencido_60` e `vence_em_5` ficam vazias de propósito, para provar que
// faixa vazia NÃO aparece (`ORDEM_FAIXAS.filter` em `lib/aging.ts`).
const SAIDA_VENCIDA_60_MAIS = baseTransacao({
  id: 'saida-60-mais',
  tipo: 'saida',
  data: '2026-06-01', // 85 dias atrás
  valor: 100,
  descricao: 'Aluguel de junho',
});

const SAIDA_VENCIDA_30_A = baseTransacao({
  id: 'saida-30-a',
  tipo: 'saida',
  data: '2026-08-10', // 15 dias atrás
  valor: 50,
  descricao: 'Internet',
});

const SAIDA_VENCIDA_30_B = baseTransacao({
  id: 'saida-30-b',
  tipo: 'saida',
  data: '2026-08-20', // 5 dias atrás
  valor: 70,
  descricao: 'Água',
});

const SAIDA_A_VENCER = baseTransacao({
  id: 'saida-a-vencer',
  tipo: 'saida',
  data: '2026-09-15', // 21 dias no futuro
  valor: 200,
  descricao: 'Aluguel de setembro',
});

/** A linha da VIEW a partir da transação do teste (mesmo id, tipo, data, face e descrição). */
function comoTitulo(t: Transacao): TituloEmAbertoDoMock {
  return {
    id: t.id as string,
    tipo: t.tipo as 'entrada' | 'saida',
    data: t.data,
    valor: t.valor as number,
    descricao: t.descricao as string,
    conta_id: t.conta_id as string,
    efetivada: t.efetivada,
  };
}

async function montarPagina(
  page: Page,
  itens: Transacao[],
  opcoes: {
    /** A escrita do interruptor: `rpc/baixar_titulo` (T23). */
    onBaixa?: (rota: import('playwright/test').Route) => Promise<void> | void;
    /** Achado da revisão: atraso artificial na apuração, para provar que o
     *  skeleton de carregamento aparece ANTES do conteúdo -- sem isto, o
     *  mock resolve rápido demais para pegar a regressão (o "vazio" piscando
     *  antes do conteúdo real). */
    delayMs?: number;
  } = {},
): Promise<void> {
  await page.route('**/rest/v1/**', (rota) => rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [{ id: 'empresa-aging', nome: 'Empresa Aging', pessoal: false }]);
  await injetarSessaoFake(page, 'usuario-teste');
  // Ajustes pós-teste (02/09): a edição inline só é OFERECIDA a quem pode
  // alterar a linha -- quem olha aqui é o dono.
  await mockarVinculoDoDono(page, 'usuario-teste');
  await page.clock.setFixedTime(HOJE);
  await interceptarRest(page, 'categorias', [CATEGORIA_DESPESA, CATEGORIA_RECEITA]);
  await interceptarRest(page, 'contas', [CONTA]);
  await interceptarRest(page, 'orcamentos', []);
  await interceptarRest(page, 'setores', []);
  // O hoje do espaço (a guarda de período conciliado da baixa o lê).
  await page.route('**/rest/v1/calendarios_expediente*', (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ fuso: 'America/Sao_Paulo' }) }),
  );

  // O bloco 2: as linhas da VIEW (filtro-aware por `tipo` e `efetivada`) e os
  // baldes da RPC, apurados dos MESMOS títulos.
  const titulos = itens.map(comoTitulo);
  await interceptarTitulosEmAberto(page, titulos);
  await interceptarTitulosPorFaixa(page, titulos, HOJE_ISO, opcoes.delayMs ?? 0);
  await page.route('**/rest/v1/rpc/baixar_titulo*', async (rota) => {
    if (opcoes.onBaixa) return opcoes.onBaixa(rota);
    return rota.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ baixa_id: 'b1', saldo_restante: '0.00', efetivada: true }),
    });
  });
}

/** O h1 da Topbar é "Contas" (com o LED de em desenvolvimento, sr-only). */
const TITULO_DA_TELA = { level: 1, name: /^Contas/ } as const;

test('as tres sub-abas agrupam por faixa, com contagem e soma no cabecalho', async ({ page }) => {
  await montarPagina(page, [SAIDA_VENCIDA_60_MAIS, SAIDA_VENCIDA_30_A, SAIDA_VENCIDA_30_B, SAIDA_A_VENCER]);

  await page.goto('/empresa/contas?aba=pagar');
  await expect(page.getByRole('heading', TITULO_DA_TELA)).toBeVisible();

  // Filtra pelo nome: `ListaDeLancamentos` também emite `<h3>` por DIA dentro
  // de cada faixa (`agruparPorDia`) -- sem o filtro, `nth()` pegaria esses
  // cabeçalhos de data no meio dos de faixa.
  const faixas = page.getByRole('heading', { level: 3, name: /^(Vencido|Vence em|A vencer)/ });
  // Rótulo real de `lib/aging.ts` -- ver "DESVIOS" no topo do arquivo.
  await expect(faixas.nth(0)).toHaveText(/Vencido há mais de 60 dias · 1 título · R\$/);
  await expect(faixas.nth(1)).toHaveText(/Vencido há até 30 dias · 2 títulos · R\$/);
  await expect(faixas.nth(2)).toHaveText(/A vencer/);
});

test('faixa sem titulo NAO aparece', async ({ page }) => {
  // Uma única entrada, a vencer -- prova que "Vencido..." não aparece quando
  // nenhum título está em nenhuma faixa vencida.
  const ENTRADA_A_VENCER = baseTransacao({
    id: 'entrada-a-vencer',
    tipo: 'entrada',
    data: '2026-09-01',
    valor: 500,
    descricao: 'Consultoria a receber',
  });
  await montarPagina(page, [ENTRADA_A_VENCER]);

  await page.goto('/empresa/contas?aba=receber');
  await expect(page.getByRole('heading', TITULO_DA_TELA)).toBeVisible();
  await expect(page.getByText('Consultoria a receber')).toBeVisible();
  await expect(page.getByRole('heading', { level: 3, name: /Vencido/ })).toHaveCount(0);
});

test('A pagar e a receber tem edicao inline -- dar baixa sem trocar de aba (dívida 24)', async ({ page }) => {
  let baixa: Record<string, unknown> | null = null;
  await montarPagina(page, [SAIDA_VENCIDA_30_A], {
    onBaixa: async (rota) => {
      baixa = rota.request().postDataJSON() as Record<string, unknown>;
      await rota.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ baixa_id: 'b1', saldo_restante: '0.00', efetivada: true }),
      });
    },
  });

  await page.goto('/empresa/contas?aba=pagar');
  await expect(page.getByText('Internet')).toBeVisible();

  // Rótulo real do switch (`ListaDeLancamentos.tsx`) -- ver "DESVIOS" acima:
  // "Ainda não foi pago" (saída) / "Ainda não foi recebido" (entrada), não
  // "marcar como efetivada".
  await page.getByRole('switch', { name: /ainda não foi pago|ainda não foi recebido/i }).first().click();
  // T23 (spec §6.3): dar baixa pelo interruptor é BAIXA TOTAL da linha certa
  // -- o saldo, na conta do título, com data nula (o banco resolve o hoje do
  // espaço) --, nunca `efetivada: true` gravado na mão.
  await expect.poll(() => baixa, 'a baixa deveria ter saído').not.toBeNull();
  expect(baixa).toMatchObject({ p_transacao: 'saida-30-a', p_valor: 50, p_data: null, p_conta: 'c1' });
});

test('mostra "Carregando" antes do conteudo -- nunca pisca a mensagem de vazio (achado da revisão)', async ({
  page,
}) => {
  // 1.5s de atraso artificial na apuração do bloco 2 -- margem folgada para
  // a asserção abaixo pegar a janela entre o primeiro paint (`page.goto` não
  // espera a SPA hidratar, só o `load` do documento) e a resposta resolver,
  // sem depender de sorte de timing.
  await montarPagina(page, [SAIDA_VENCIDA_30_A], { delayMs: 1500 });

  await page.goto('/empresa/contas?aba=pagar');
  await expect(page.getByRole('heading', TITULO_DA_TELA)).toBeVisible();

  // Durante o atraso: skeleton de carregamento visível, NUNCA a mensagem de
  // "vazio" (que antes do fix desta revisão aparecia por engano, porque
  // `itensPreCarregados` sempre é passado -- ver `EstadoDaBusca` em
  // `TitulosPorFaixa.tsx`). Escopado ao bloco 2 (T23): a tela única tem
  // outros blocos, cada um com o próprio esqueleto.
  const bloco2 = page.locator('[data-bloco="titulos"]');
  await expect(bloco2.locator('[role="status"][aria-live="polite"]').first()).toBeVisible();
  await expect(page.getByText('Nenhuma conta em aberto')).toHaveCount(0);
  await expect(page.getByText('Internet')).toHaveCount(0);

  // Depois do atraso: o conteúdo real chega, o skeleton some.
  await expect(page.getByText('Internet')).toBeVisible();
  await expect(bloco2.locator('[role="status"][aria-live="polite"]')).toHaveCount(0);
});

test('trocar o mes na topbar NAO esvazia A pagar e a receber -- pendencia e atemporal', async ({ page }) => {
  await montarPagina(page, [SAIDA_VENCIDA_60_MAIS, SAIDA_VENCIDA_30_A, SAIDA_VENCIDA_30_B, SAIDA_A_VENCER]);

  await page.goto('/empresa/contas?aba=pagar');
  // Âncora positiva de conteúdo carregado -- sem isto, `count()` (que não
  // reespera rede, ao contrário de `expect(...).toHaveText`) pode correr
  // antes do fetch de `transacoes` resolver e contar 0 por corrida.
  await expect(page.getByText('Aluguel de junho')).toBeVisible();
  // Escopado ao bloco 2 (T23): a tela única tem outras listas (índice de
  // blocos, contas, posição) que nada têm com a pendência.
  const itensDoBloco2 = page.locator('[data-bloco="titulos"]').getByRole('listitem');
  const antes = await itensDoBloco2.count();
  expect(antes).toBeGreaterThan(0);

  await page.getByRole('button', { name: /mês anterior/i }).click();
  await expect(itensDoBloco2).toHaveCount(antes);
});

test('rodada 1 da T23: com a VIEW titulos_em_aberto atrasada, o bloco mostra "Carregando" -- nunca o vazio', async ({
  page,
}) => {
  // O teste acima atrasa a RPC dos baldes; este atrasa as LINHAS (a view), a
  // outra metade do que o bloco espera. Registrado DEPOIS de `montarPagina`,
  // tem prioridade: segura 1.5s e devolve ao mock filtro-aware (`fallback`).
  await montarPagina(page, [SAIDA_VENCIDA_30_A]);
  await page.route('**/rest/v1/titulos_em_aberto*', async (rota) => {
    await new Promise((resolver) => setTimeout(resolver, 1500));
    await rota.fallback();
  });
  // Vigia de TODO o carregamento, não só de dois instantes: se o texto de
  // vazio aparecer por um único quadro, a flag fica de pé.
  await page.addInitScript(() => {
    const w = window as unknown as { __viuVazio: boolean; __viuLinha: boolean };
    w.__viuVazio = false;
    w.__viuLinha = false;
    new MutationObserver(() => {
      const texto = document.body?.textContent ?? '';
      if (texto.includes('Nenhuma conta em aberto')) w.__viuVazio = true;
      if (texto.includes('Internet')) w.__viuLinha = true;
    }).observe(document, { childList: true, subtree: true, characterData: true });
  });

  await page.goto('/empresa/contas?aba=pagar');
  await expect(page.getByRole('heading', TITULO_DA_TELA)).toBeVisible();

  const bloco2 = page.locator('[data-bloco="titulos"]');
  await expect(bloco2.locator('[role="status"][aria-live="polite"]').first()).toBeVisible();
  await expect(bloco2.getByText('Nenhuma conta em aberto')).toHaveCount(0);
  await expect(bloco2.getByText('Internet')).toHaveCount(0);

  // Chegou: a linha aparece, o esqueleto some, e o vazio nunca apareceu.
  await expect(bloco2.getByText('Internet')).toBeVisible();
  await expect(bloco2.locator('[role="status"][aria-live="polite"]')).toHaveCount(0);
  await expect(bloco2.getByText('Nenhuma conta em aberto')).toHaveCount(0);
  const vigia = await page.evaluate(() => {
    const w = window as unknown as { __viuVazio: boolean; __viuLinha: boolean };
    return { __viuVazio: w.__viuVazio, __viuLinha: w.__viuLinha };
  });
  expect(vigia.__viuLinha).toBe(true); // âncora: o vigia enxerga o texto do bloco
  expect(vigia.__viuVazio).toBe(false);
});
