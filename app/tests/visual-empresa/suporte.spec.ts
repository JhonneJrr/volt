/**
 * Suporte -- fumaca da fase inteira (setor 8, `8.1`-`8.6`). UM teste, SEM
 * cliques (D8 do plano): a rede mockada entrega o ESTADO DEPOIS do fluxo
 * "abrir chamado -> registrar resposta -> apontar", e o teste prova que a fila
 * e a ficha o mostram -- os dois relogios com texto, a resposta registrada, a
 * nota interna marcada, o apontamento e a barra de consumo. O fluxo em si e
 * provado em PGlite (C14, C16, C31, C32) e no roteiro manual (§16).
 */
import { expect, test } from 'playwright/test';

const MOMENTO = new Date('2026-09-15T15:00:00Z');

const MEMBRO_DONO = { usuario_id: 'usuario-mock', papel: 'dono', cargo_id: null, setor_id: null, ativo: true, criado_em: '2026-01-01T00:00:00Z' };

const CHAMADO = {
  id: 'ch-1', numero: 42, titulo: 'Impressora fiscal nao imprime', status: 'em_atendimento', status_efetivo: 'em_atendimento',
  prioridade: 'alta', nivel: 'n1', responsavel_id: 'usuario-mock', setor_id: 'set-1', cliente_id: 'cli-1',
  contrato_id: 'ct-1', contato_id: 'cont-1', origem: 'telefone', categoria: null,
  criado_em: '2026-09-15T12:00:00Z', primeira_resposta_vence_em: '2026-09-15T16:00:00Z',
  primeira_resposta_em: '2026-09-15T12:30:00Z', resolucao_vence_em: '2026-09-15T15:30:00Z', resolvido_em: null,
  pausado_desde: null, sla_resposta: 'cumprido', sla_resolucao: 'em_risco',
  descricao: 'Caixa 2 sem cupom', solucao: null, homologado_em: null, encerrado_em: null, continuacao_de_id: null,
  faturavel: true, pausa_acumulada_min: 0,
  sla_snapshot: { calendario_id: 'cal-1', dias_para_encerrar: 4, metas: {
    urgente: { modo: 'horas_uteis', primeira_resposta_min: 60, resolucao_min: 240 },
    alta: { modo: 'horas_uteis', primeira_resposta_min: 240, resolucao_min: 960 },
    normal: { modo: 'horas_uteis', primeira_resposta_min: 480, resolucao_min: 2400 },
    baixa: { modo: 'horas_uteis', primeira_resposta_min: 960, resolucao_min: 4800 } } },
  // SEM a chave `cliente`: o embed saiu do servico no ANEXO 2 da Task 11, e o
  // nome vem da view `clientes_para_escolha`, mockada abaixo.
  setor: { nome: 'Suporte N1' },
  contato: { nome: 'Joana Lima', email: 'joana@padaria.test', telefone: null },
};

/**
 * A lista de escolha de clientes (ANEXO 2 da Task 11) -- e daqui que o nome do
 * cliente chega a fila e a ficha. O glob `**\/rest/v1/clientes*` do laco abaixo
 * tambem casa esta URL, entao esta rota e registrada DEPOIS dele: em Playwright
 * a rota mais recente vence.
 */
const CLIENTE_PARA_ESCOLHA = {
  id: 'cli-1', espaco_id: 'usuario-mock', nome: 'Padaria Central', tem_documento: true,
};

const INTERACOES = [
  { id: 'i-1', tipo: 'mudanca_status', texto: null, de_valor: null, para_valor: 'novo', autor_id: 'usuario-mock', criado_em: '2026-09-15T12:00:00Z' },
  { id: 'i-2', tipo: 'nota_interna', texto: 'Verificar driver', de_valor: null, para_valor: null, autor_id: 'usuario-mock', criado_em: '2026-09-15T12:10:00Z' },
  { id: 'i-3', tipo: 'resposta_publica', texto: 'Liguei e orientei reiniciar', de_valor: null, para_valor: null, autor_id: 'usuario-mock', criado_em: '2026-09-15T12:30:00Z' },
];

const APONTAMENTOS = [
  { id: 'ap-1', usuario_id: 'usuario-mock', data_trabalho: '2026-09-15', minutos: 95, descricao: 'Diagnostico remoto', faturavel: true, fator_consumo: '1.00', fechamento_id: null, fatura_item_id: null, criado_em: '2026-09-15T13:00:00Z' },
];

const CONSUMO = { tem_pacote: true, fechado: false, periodo_inicio: '2026-09-01', periodo_fim: '2026-09-30', franquia_horas: 10, consumido_horas: 12.5, saldo_disponivel_horas: 1, excedente_horas: 1.5, valor_excedente: 225 };

test('Suporte: a fila mostra os dois relogios com texto e a ficha mostra a resposta registrada, a nota interna marcada, o apontamento e a barra de consumo (8.1-8.6)', async ({ page }) => {
  await page.clock.setFixedTime(MOMENTO);
  for (const tabela of ['categorias', 'setores', 'cargos', 'orcamentos', 'transacoes', 'contratos', 'clientes', 'calendarios_expediente', 'politicas_sla', 'suporte_configuracoes', 'cliente_contatos']) {
    await page.route(`**/rest/v1/${tabela}*`, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
  }
  await page.route('**/rest/v1/clientes_para_escolha*', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([CLIENTE_PARA_ESCOLHA]) }));
  await page.route('**/rest/v1/rpc/membros_do_espaco*', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
  await page.route('**/rest/v1/espaco_membros*', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([MEMBRO_DONO]) }));
  // A fila (lista) e a ficha (maybeSingle, `id=eq.ch-1`) usam a MESMA view -- distinguidas pela URL.
  await page.route('**/rest/v1/chamados_com_sla*', (r) => {
    const url = new URL(r.request().url());
    const umSo = url.searchParams.get('id') === 'eq.ch-1';
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(umSo ? CHAMADO : [CHAMADO]) });
  });
  await page.route('**/rest/v1/chamado_interacoes*', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(INTERACOES) }));
  await page.route('**/rest/v1/apontamentos*', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(APONTAMENTOS) }));
  await page.route('**/rest/v1/rpc/consumo_de_horas*', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(CONSUMO) }));
  await page.route('**/rest/v1/rpc/previa_de_vencimentos*', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: 'null' }));

  await page.goto('/__preview/empresa-suporte?chamado=ch-1');

  // ── A fila: UMA linha, os dois relogios com TEXTO (nunca so cor) ──────────
  const linha = page.getByTestId('suporte-linha-chamado');
  await expect(linha).toHaveCount(1);
  await expect(linha).toContainText('#42');
  // ANEXO 2 da Task 11: o nome do cliente vem da VIEW, nao do embed -- a linha
  // do chamado chega sem a chave `cliente`.
  await expect(linha).toContainText('Padaria Central');
  await expect(linha.getByTestId('suporte-relogio-resposta')).toContainText('Cumprido');
  await expect(linha.getByTestId('suporte-relogio-resolucao')).toContainText('Em risco');
  // Ancora negativa com a positiva acima: nenhum relogio da fila diz "Estourado".
  await expect(linha.getByText('Estourado')).toHaveCount(0);

  // ── A ficha: resposta registrada e nota interna MARCADA ───────────────────
  const ficha = page.getByTestId('suporte-ficha');
  await expect(ficha).toBeVisible();
  // E o nome do cliente tambem chega a FICHA pela mesma view (ANEXO 2).
  await expect(ficha).toContainText('Padaria Central');
  const nota = ficha.locator('[data-testid="suporte-interacao"][data-tipo="nota_interna"]');
  await expect(nota).toContainText('Nota interna — só a equipe vê');
  await expect(nota).toContainText('Verificar driver');
  const resposta = ficha.locator('[data-testid="suporte-interacao"][data-tipo="resposta_publica"]');
  await expect(resposta).toContainText('Liguei e orientei reiniciar');
  // Ancora: o rotulo da nota NAO aparece na resposta ao cliente.
  await expect(resposta.getByText('Nota interna — só a equipe vê')).toHaveCount(0);
  await expect(ficha.getByTestId('suporte-caixa-registro')).toContainText('O Volt não envia mensagens.');

  // ── As horas: o apontamento em h:mm e a barra de consumo ──────────────────
  await expect(ficha.getByTestId('suporte-apontamento')).toContainText('1:35');
  const barra = ficha.getByTestId('suporte-barra-consumo');
  await expect(barra).toContainText('Franquia 10,00 h');
  await expect(barra).toContainText('Saldo usado 1,00 h');
  await expect(barra).toContainText('Excedente 1,50 h');
});
