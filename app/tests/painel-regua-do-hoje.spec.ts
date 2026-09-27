/**
 * A regua da faixa Hoje (spec 2026-09-26-painel-novo 5.4 e 6.10; D14, D15,
 * D16, D21, D23). Pura: trilha fixa por tipo, ordem estavel, contador de
 * filas, e o placar "zerar a faixa".
 */
import { expect, test } from 'playwright/test';
import { formatBRL } from '../src/lib/format';
import { IDS_DO_HOJE, IDS_POR_MODULO, MODULOS_DO_HOJE } from '../src/lib/painel/tipos';
import type { IdDoItemDoHoje, ItemDoHoje } from '../src/lib/painel/tipos';
import {
  DEFINICOES_DO_HOJE,
  montarFaixa,
  nomeAcessivelDoItem,
  novidadesDoPlacar,
  placarDoDia,
  precisaGravarPlacar,
  rotuloDoItem,
  trilhaDe,
  unirPlacarLocal,
  valorDoItem,
} from '../src/features/empresa/components/painel/reguaDoHoje';

const item = (id: IdDoItemDoHoje, quantidade: number, valor_cent: number | null = null): ItemDoHoje => ({
  id, quantidade, valor_cent, referencia: null,
});

test('5.4 (D14, D23): a trilha de cada um dos 18 tipos', () => {
  expect(IDS_DO_HOJE).toHaveLength(18);
  const atrasado = IDS_DO_HOJE.filter((id) => trilhaDe(id) === 'atrasado');
  const emRisco = IDS_DO_HOJE.filter((id) => trilhaDe(id) === 'em_risco');
  const naFila = IDS_DO_HOJE.filter((id) => trilhaDe(id) === 'na_fila');
  expect(atrasado).toEqual([
    'contas.pagar_vencidos', 'contas.receber_vencidos', 'contas.cartao_vencida',
    'suporte.sla_estourado', 'comercial.fechamento_vencido',
    'contratos.vencido', 'contratos.encerramento_vencido',
  ]);
  expect(emRisco).toEqual([
    'contas.pagar_7d', 'contas.receber_7d', 'contas.cartao_7d',
    'suporte.sla_em_risco', 'suporte.sem_responsavel', 'contratos.aviso_vencimento',
  ]);
  expect(naFila).toEqual([
    'vendas.desconto_a_aprovar', 'contratos.em_analise', 'faturamento.cobrancas_a_faturar',
    'faturamento.horas_a_faturar', 'contas.conciliacao_aberta',
  ]);
});

test('5.4: os ids por modulo cobrem os 18, sem sobra e sem repeticao', () => {
  const todos = MODULOS_DO_HOJE.flatMap((m) => IDS_POR_MODULO[m]);
  expect(new Set(todos).size).toBe(18);
  expect([...todos].sort()).toEqual([...IDS_DO_HOJE].sort());
  for (const id of IDS_DO_HOJE) expect(IDS_POR_MODULO[DEFINICOES_DO_HOJE[id].modulo]).toContain(id);
});

test('D2/D15: so quantidade > 0 aparece, na ordem da regua, e o contador conta FILAS', () => {
  const faixa = montarFaixa([
    { modulo: 'suporte', estado: 'pronto', pendencias: [item('suporte.sla_estourado', 2), item('suporte.sla_em_risco', 0), item('suporte.sem_responsavel', 5)] },
    { modulo: 'contas', estado: 'pronto', pendencias: [item('contas.pagar_vencidos', 3, 1_487_040), item('contas.receber_vencidos', 1, 10_000)] },
  ]);
  const atrasado = faixa.trilhas.find((t) => t.trilha === 'atrasado')!;
  // Ordem da regua, nao a ordem em que as fontes chegaram.
  expect(atrasado.itens.map((i) => i.id)).toEqual([
    'contas.pagar_vencidos', 'contas.receber_vencidos', 'suporte.sla_estourado',
  ]);
  // D15: tres FILAS, nao seis itens.
  expect(atrasado.filas).toBe(3);
  // O zero nao entra (ancora: o 5 de sem responsavel entra, na outra trilha).
  const emRisco = faixa.trilhas.find((t) => t.trilha === 'em_risco')!;
  expect(emRisco.itens.map((i) => i.id)).toEqual(['suporte.sem_responsavel']);
  expect(faixa.vazia).toBe(false);
});

test('D16: a trilha NAO soma dinheiro -- o valor mora so no item', () => {
  const faixa = montarFaixa([
    { modulo: 'contas', estado: 'pronto', pendencias: [item('contas.pagar_vencidos', 1, 100), item('contas.receber_vencidos', 1, 200)] },
  ]);
  const atrasado = faixa.trilhas.find((t) => t.trilha === 'atrasado')!;
  expect(Object.keys(atrasado).sort()).toEqual(['filas', 'itens', 'trilha']);
  expect(valorDoItem(atrasado.itens[0]!)).toBe(formatBRL(1));
});

test('9.1/9.3: "nada pedindo acao" so com TODAS as fontes respondidas e nenhuma em erro', () => {
  const vazioDeVerdade = montarFaixa([
    { modulo: 'contas', estado: 'pronto', pendencias: [item('contas.pagar_vencidos', 0)] },
    { modulo: 'suporte', estado: 'pronto', pendencias: [item('suporte.sla_estourado', 0)] },
  ]);
  // ANCORA POSITIVA: com todas prontas e zeradas, a faixa diz vazio.
  expect(vazioDeVerdade.vazia).toBe(true);
  expect(vazioDeVerdade.carregando).toBe(false);

  const umaEmVoo = montarFaixa([
    { modulo: 'contas', estado: 'pronto', pendencias: [item('contas.pagar_vencidos', 0)] },
    { modulo: 'suporte', estado: 'carregando', pendencias: null },
  ]);
  expect(umaEmVoo.carregando).toBe(true);
  expect(umaEmVoo.vazia).toBe(false);

  const umaEmErro = montarFaixa([
    { modulo: 'contas', estado: 'pronto', pendencias: [item('contas.pagar_vencidos', 0)] },
    { modulo: 'suporte', estado: 'erro', pendencias: null },
  ]);
  expect(umaEmErro.vazia).toBe(false);
  expect(umaEmErro.fontesComFalha).toEqual(['suporte']);
});

test('9.7: fonte que falhou na atualizacao mantem os itens da ultima resposta boa', () => {
  const faixa = montarFaixa([
    { modulo: 'suporte', estado: 'erro', pendencias: [item('suporte.sla_estourado', 2)] },
  ]);
  expect(faixa.itens.map((i) => i.id)).toEqual(['suporte.sla_estourado']);
  expect(faixa.fontesComFalha).toEqual(['suporte']);
});

test('D32: o filtro de alcance tira o item que a fila de destino nao mostra', () => {
  const faixa = montarFaixa(
    [{ modulo: 'faturamento', estado: 'pronto', pendencias: [item('faturamento.cobrancas_a_faturar', 2), item('faturamento.horas_a_faturar', 3)] }],
    (id) => id !== 'faturamento.horas_a_faturar',
  );
  expect(faixa.itens.map((i) => i.id)).toEqual(['faturamento.cobrancas_a_faturar']);
});

test('8.6: rotulo singular/plural, o recorte das cobrancas e o nome acessivel completo', () => {
  expect(rotuloDoItem(item('contas.pagar_vencidos', 1))).toBe('1 título a pagar vencido');
  expect(rotuloDoItem(item('contas.pagar_vencidos', 3))).toBe('3 títulos a pagar vencidos');
  expect(rotuloDoItem(item('faturamento.cobrancas_a_faturar', 6), { ateDiaMes: '30/09', anteriores: 1 }))
    .toBe('6 cobranças a faturar até 30/09 (inclui 1 de meses anteriores)');
  expect(rotuloDoItem(item('faturamento.cobrancas_a_faturar', 1), { ateDiaMes: '30/09', anteriores: 0 }))
    .toBe('1 cobrança a faturar até 30/09');
  expect(rotuloDoItem(item('contratos.aviso_vencimento', 2, 800_000))).toBe('2 contratos no prazo de aviso de vencimento');
  expect(valorDoItem(item('contratos.aviso_vencimento', 2, 800_000))).toBe(`${formatBRL(8000)}/mês`);
  // Item sem valor em jogo (so contagem) nao inventa R$ 0,00.
  expect(valorDoItem(item('suporte.sla_estourado', 2))).toBeNull();
  const i = item('contas.pagar_vencidos', 3, 1_487_040);
  expect(nomeAcessivelDoItem(i, rotuloDoItem(i), valorDoItem(i)))
    .toBe(`Contas: 3 títulos a pagar vencidos, ${formatBRL(14870.4)}. Abrir fila`);
});

test('D21: novidades -- vista e o que tem > 0; zerada e o que tinha > 0 e agora tem 0', () => {
  const anterior = [item('contas.pagar_vencidos', 2), item('suporte.sla_estourado', 1), item('comercial.fechamento_vencido', 0)];
  const atual = [item('contas.pagar_vencidos', 0), item('suporte.sla_estourado', 1), item('comercial.fechamento_vencido', 4)];
  expect(novidadesDoPlacar(anterior, atual)).toEqual({
    vistas: ['suporte.sla_estourado', 'comercial.fechamento_vencido'],
    zeradas: ['contas.pagar_vencidos'],
  });
  // Primeira carga: ninguem zerou ainda.
  expect(novidadesDoPlacar(null, atual).zeradas).toEqual([]);
  // Tipo que sumiu do array (fonte em erro) NAO e zerada.
  expect(novidadesDoPlacar([item('suporte.sla_estourado', 1)], []).zeradas).toEqual([]);
});

test('D21: a uniao do placar -- dia novo recomeca, zeradas sempre dentro de vistas', () => {
  const ontem = { dia: '2026-09-26', vistas: ['contas.pagar_vencidos'], zeradas: ['contas.pagar_vencidos'] } as const;
  const hoje = unirPlacarLocal({ ...ontem, vistas: [...ontem.vistas], zeradas: [...ontem.zeradas] }, '2026-09-27', {
    vistas: ['suporte.sla_estourado'], zeradas: [],
  });
  // Review Focus 2: a virada do dia recomeca o placar.
  expect(hoje).toEqual({ dia: '2026-09-27', vistas: ['suporte.sla_estourado'], zeradas: [] });
  const depois = unirPlacarLocal(hoje, '2026-09-27', { vistas: [], zeradas: ['comercial.fechamento_vencido'] });
  // Zerada que chega sem ter sido vista vira vista tambem (a RPC faz o mesmo).
  expect(depois.vistas).toEqual(['comercial.fechamento_vencido', 'suporte.sla_estourado']);
  expect(depois.zeradas).toEqual(['comercial.fechamento_vencido']);
  expect(precisaGravarPlacar(depois, '2026-09-27', { vistas: ['suporte.sla_estourado'], zeradas: [] })).toBe(false);
  expect(precisaGravarPlacar(depois, '2026-09-27', { vistas: ['contas.pagar_7d'], zeradas: [] })).toBe(true);
});

test('D21: "x de y filas resolvidas", uma celula por fila na ordem da regua', () => {
  const p = placarDoDia(
    { dia: '2026-09-27', vistas: ['suporte.sla_estourado', 'contas.pagar_vencidos'], zeradas: ['contas.pagar_vencidos'] },
    '2026-09-27',
  );
  expect(p.resolvidas).toBe(1);
  expect(p.total).toBe(2);
  expect(p.celulas).toEqual([
    { id: 'contas.pagar_vencidos', trilha: 'atrasado', zerada: true },
    { id: 'suporte.sla_estourado', trilha: 'atrasado', zerada: false },
  ]);
  // Placar de ontem nao conta hoje (ancora: o de hoje contou acima).
  expect(placarDoDia({ dia: '2026-09-26', vistas: ['contas.pagar_vencidos'], zeradas: [] }, '2026-09-27').total).toBe(0);
});
