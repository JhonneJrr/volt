/**
 * FUMACA do Painel novo (spec 2026-09-26-painel-novo 10.3) -- microprocessos
 * `12.5` e `2.5`. UM teste de browser para a fase (regra do dono, 02/09).
 *
 * Rede mockada inteira (`route.fulfill`, nunca `route.continue`), sessao
 * FALSA, movimento reduzido (deterministico). Nada de arrasto, ponteiro ou
 * hover: o fino e do roteiro manual do dono (10.5).
 *
 * O registro das RPCs chamadas vale para os quatro passos: e a prova da D3
 * (bloco sem verbo nao busca; o gasto por setor vem de `totais_do_painel`).
 */
import { expect, test } from 'playwright/test';
import type { Page } from 'playwright/test';
import { formatarCentavos } from '../../src/features/empresa/components/painel/formatacaoDoPainel';
import { IDS_DOS_BLOCOS } from '../../src/features/empresa/components/painel/registroDeBlocos';
import { interceptarPerfilAcesso, interceptarRest } from '../visual/helpers/mock-rest';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';
import { mockarVinculoDoDono } from '../helpers/vinculoDoDono';
import { AGORA_DO_PAINEL, mockarPainel } from '../helpers/mockPainel';
import { fluxoExemplo, totaisExemplo } from '../helpers/painelRespostas';

const UID = 'usuario-painel-novo';
const EMPRESA_ID = 'empresa-painel-novo';

async function prepararCasca(page: Page) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.clock.setFixedTime(AGORA_DO_PAINEL);
  await page.route('**/rest/v1/**', (rota) => rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [{ id: EMPRESA_ID, nome: 'Empresa Painel Novo', pessoal: false }]);
  await injetarSessaoFake(page, UID);
}

function chamado(i: number) {
  return {
    id: `ch-${i}`, numero: 100 + i, titulo: `Chamado ${i}`, status: 'em_atendimento', status_efetivo: 'em_atendimento',
    prioridade: 'alta', nivel: 'n1', responsavel_id: null, setor_id: 'setor-operacoes', cliente_id: 'cli-1', contrato_id: null,
    contato_id: null, origem: 'email', categoria: null, criado_em: '2026-09-20T10:00:00Z',
    primeira_resposta_vence_em: '2026-09-20T12:00:00Z', primeira_resposta_em: '2026-09-20T11:00:00Z',
    resolucao_vence_em: '2026-09-26T10:00:00Z', resolvido_em: null, pausado_desde: null,
    sla_resposta: 'cumprido', sla_resolucao: 'estourado', setor: { nome: 'Operações' },
  };
}

test('10.3 passo 1: dono -- faixa na trilha certa, saldo final na 1a pintura, D3, e o item leva a fila filtrada com "Mostrando N de M"', async ({ page }) => {
  await prepararCasca(page);
  // 0074: o hero le o CAIXA REALIZADO (fluxo_de_caixa_do_painel, R$ 25.000,00 de saldo) e o
  // Resultado segue em totais_do_painel -- aqui com saldo DIFERENTE (R$ 777,00), para que
  // so a leitura certa de cada bloco passe.
  const rede = await mockarPainel(page, {
    respostas: { totais_do_painel: { ...totaisExemplo(), mes: { receita_cent: 100_000, despesa_cent: 22_300, saldo_cent: 77_700, quantidade: 3 } } },
  });
  await mockarVinculoDoDono(page, UID);
  let quantosChamados = 1;
  await page.route('**/rest/v1/chamados_com_sla*', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(Array.from({ length: quantosChamados }, (_, i) => chamado(i))) }),
  );

  await page.goto('/empresa');
  await expect(page.locator('[data-painel]')).toBeVisible();

  // A faixa: SLA estourado na trilha Atrasado, e so nela.
  await expect(page.locator('[data-trilha="atrasado"] [data-item-do-hoje="suporte.sla_estourado"]')).toBeVisible();
  await expect(page.locator('[data-trilha="em_risco"] [data-item-do-hoje="suporte.sla_estourado"]')).toHaveCount(0);

  // O saldo mostra o valor FINAL ja na primeira pintura: com movimento
  // reduzido cada fita do odometro nasce no digito final (R8).
  await expect(page.getByTestId('painel-saldo-mes')).toHaveText(formatarCentavos(2_500_000));
  const fitas = page.locator('span:has(> [data-testid="painel-saldo-mes"]) [data-alvo]');
  expect(await fitas.count()).toBeGreaterThan(0);
  expect(await fitas.evaluateAll((els) => els.every((e) => e.getAttribute('data-indice') === e.getAttribute('data-alvo')))).toBe(true);

  // 0074: o numero-lider acima e o do FLUXO (ancora: o Resultado, que le totais, mostra o outro).
  await expect(page.getByTestId('painel-resultado')).toHaveText(formatarCentavos(77_700));
  const hero = page.locator('[data-bloco-painel="resultado_caixa"]');
  await expect(hero.locator('.b-sub')).toContainText(
    'regime de caixa · realizado até dom 27/09 · o 7º ponto do rio é o previsto até 30/09',
  );
  await expect(hero.getByText('Previsto no fim do mês')).toBeVisible();
  await expect(hero.getByTestId('painel-previsto')).toContainText(formatarCentavos(3_000_000));
  expect(rede.chamadas.filter((n) => n === 'fluxo_de_caixa_do_painel')).toHaveLength(1);

  // D3 (leitura da revisao 3): o gasto por setor esta DESENHADO no bloco
  // Resultado (ancora) e nenhuma chamada a gasto_por_setor saiu; os totais
  // do mes sairam UMA vez (Resultado, barra e fita na mesma chave).
  await expect(page.locator('[data-bloco-painel="resultado"] [data-testid="gasto-por-setor"]')).toContainText('Operações');
  expect(rede.chamadas.filter((n) => n === 'gasto_por_setor')).toHaveLength(0);
  expect(rede.chamadas.filter((n) => n === 'totais_do_painel')).toHaveLength(1);

  // O item leva a fila JA FILTRADA; a lista mockada (1) e menor que a contagem (2).
  await page.locator('[data-item-do-hoje="suporte.sla_estourado"] a').click();
  await expect(page).toHaveURL(/\/empresa\/suporte\?sla=estourado$/);
  await expect(page.getByTestId('suporte-linha-chamado')).toHaveCount(1);
  await expect(page.locator('[data-lista-parcial]')).toHaveText(
    'Mostrando 1 de 2 — a contagem é a do banco; a lista completa chega com a paginação.',
  );

  // ANCORA: com a lista do tamanho da contagem, o aviso NAO aparece.
  quantosChamados = 2;
  await page.reload();
  await expect(page.getByTestId('suporte-linha-chamado')).toHaveCount(2);
  await expect(page.locator('[data-lista-parcial]')).toHaveCount(0);
});

test('10.3 passo 2: Recolher tudo -- onze resumos, corpos em display none, e a gravacao com os onze recolhidos', async ({ page }) => {
  await prepararCasca(page);
  const rede = await mockarPainel(page);
  await mockarVinculoDoDono(page, UID);

  await page.goto('/empresa');
  await expect(page.locator('[data-item-da-lista]')).toHaveCount(11);
  const gravou = page.waitForRequest((r) => r.url().includes('/rest/v1/preferencias_do_painel') && r.method() === 'POST');
  await page.getByRole('button', { name: 'Recolher tudo' }).click();

  await expect(page.locator('[data-resumo]')).toHaveCount(11);
  // Codex (fix round 1): conferir só dois dos onze corpos deixaria passar se
  // qualquer um dos outros nove ficasse aberto. Itera `IDS_DOS_BLOCOS` (a
  // fonte única do registro, `registroDeBlocos.ts`) -- nunca uma lista à mão
  // que envelheceria se um bloco novo entrasse no registro.
  for (const id of IDS_DOS_BLOCOS) {
    const regiao = page.locator(`#regiao-painel-${id}`);
    // ANCORA POSITIVA: a região existe (sem isto, `toHaveCSS` num locator
    // vazio nunca reprovaria -- passaria por ausência, não por "escondida").
    await expect(regiao, `regiao-painel-${id} existe`).toHaveCount(1);
    await expect(regiao, `regiao-painel-${id} escondida`).toHaveCSS('display', 'none');
  }
  await gravou;
  const recolhidos = rede.gravacoes.at(-1)?.recolhidos;
  expect(Array.isArray(recolhidos) ? recolhidos.length : -1).toBe(11);
  // ANCORA: o botao virou "Expandir tudo".
  await expect(page.getByRole('button', { name: 'Expandir tudo' })).toBeVisible();
});

test('10.3 passo 3: Personalizar -- Esconder pelo botao, Concluir, a gravacao leva o id e o bloco vai para a gaveta', async ({ page }) => {
  await prepararCasca(page);
  const rede = await mockarPainel(page);
  await mockarVinculoDoDono(page, UID);

  await page.goto('/empresa');
  await expect(page.locator('[data-item-da-lista="vendas"]')).toBeVisible();
  await page.getByRole('button', { name: 'Personalizar' }).first().click();
  await expect(page.locator('#t-personalizar')).toBeFocused();
  await page.getByRole('button', { name: 'Esconder Vendas' }).click();
  const gravou = page.waitForRequest((r) => r.url().includes('/rest/v1/preferencias_do_painel') && r.method() === 'POST');
  await page.getByRole('button', { name: 'Concluir' }).click();
  await gravou;

  const escondidos = rede.gravacoes.at(-1)?.escondidos;
  expect(Array.isArray(escondidos) ? escondidos : []).toContain('vendas');
  await expect(page.locator('[data-item-da-lista="vendas"]')).toHaveCount(0);
  await expect(page.locator('[data-gaveta-de-escondidos]')).toContainText('Vendas');
  // ANCORA: o resto da lista continua (dez blocos).
  await expect(page.locator('[data-item-da-lista]')).toHaveCount(10);
});

test('10.3 passo 4: cargo so com Consultor -- bloco 1 + Consultor, sem faixa, sem Lancar, e NENHUM resumo de modulo pedido', async ({ page }) => {
  await prepararCasca(page);
  const rede = await mockarPainel(page, {
    respostas: { fluxo_de_caixa_do_painel: { ...fluxoExemplo(), ano: null, serie: null, a_realizar: null } },
  });
  const CARGO = 'cargo-so-consultor';
  await interceptarRest(page, 'espaco_membros', [
    { espaco_id: EMPRESA_ID, usuario_id: UID, papel: 'membro', cargo_id: CARGO, setor_id: null, ativo: true, criado_em: '2026-01-01T00:00:00Z' },
  ]);
  await interceptarRest(page, 'cargos', [
    { id: CARGO, espaco_id: EMPRESA_ID, nome: 'Só Consultor', nivel: 5, escopo: 'proprios', protegido: false,
      permissoes: ['lancar', 'anexar_nota', 'editar_proprio', 'usar_consultor'] },
  ]);

  await page.goto('/empresa');
  await expect(page.locator('[data-item-da-lista="resultado_caixa"]')).toBeVisible();
  await expect(page.locator('[data-item-da-lista="consultor"]')).toBeVisible();
  await expect(page.locator('[data-item-da-lista]')).toHaveCount(2);
  await expect(page.locator('[data-faixa-hoje]')).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Lançar', exact: true })).toHaveCount(0);

  // D3: o bloco 1 BUSCOU (ancora) e nenhum resumo de modulo saiu.
  await expect.poll(() => rede.chamadas.filter((n) => n === 'fluxo_de_caixa_do_painel').length).toBeGreaterThan(0);
  // 0074 (M4): sem `ver_contas` o hero CONTINUA -- o numero-lider aparece (ancora) -- e a linha de previsto NAO.
  await expect(page.getByTestId('painel-saldo-mes')).toHaveText(formatarCentavos(2_500_000));
  await expect(page.getByTestId('painel-previsto')).toHaveCount(0);
  const hero = page.locator('[data-bloco-painel="resultado_caixa"]');
  await expect(hero.locator('.b-sub')).toHaveText('regime de caixa · realizado até dom 27/09');
  await expect(hero.locator('.b-sub')).not.toContainText('7º ponto');
  expect(rede.chamadas.filter((n) => n.startsWith('resumo_') || n === 'orcado_versus_realizado')).toEqual([]);
});
