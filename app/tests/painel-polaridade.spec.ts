/**
 * A cor do bom e do ruim (spec 8.8; D13 e D19). A lista e a da B2
 * (proposta-B2-notas.md:97-99), aceita pelo dono em 27/09 -- nao reabrir.
 */
import { expect, test } from 'playwright/test';
import type { Metrica, Polaridade } from '../src/features/empresa/components/painel/polaridade';
import {
  METRICAS,
  corDoFlash,
  polaridadeDe,
  tomDaVariacao,
} from '../src/features/empresa/components/painel/polaridade';

test('D13: sobe ruim -- saidas, despesa, gasto por setor, a vencer em 90 dias, chamados em risco e estourados, pendencias', () => {
  for (const m of [
    'saidas_do_mes', 'despesa', 'gasto_por_setor', 'contratos_a_vencer_90',
    'chamados_em_risco', 'chamados_estourados', 'pendencia_do_hoje', 'a_pagar',
    'realizado_do_orcamento',
  ] as const) {
    expect(polaridadeDe(m), m).toBe('sobe_ruim');
  }
});

test('D13 e D25: neutros -- comissoes, a faturar, horas, % do setor, no prazo, aguardando o cliente', () => {
  for (const m of [
    'comissoes', 'a_faturar', 'horas_a_faturar', 'pct_do_setor', 'chamados_no_prazo',
    'chamados_aguardando_cliente',
  ] as const) {
    expect(polaridadeDe(m), m).toBe('neutro');
  }
});

/**
 * A polaridade ESPERADA de cada metrica declarada, copiada a mao da regra do
 * brief/spec (D13, D25) -- NAO derivada de SOBE_RUIM/NEUTRAS do codigo. Se o
 * codigo divergir da regra (por exemplo, se 'chamados_sem_responsavel' saisse
 * do conjunto sobe_ruim), esta tabela continua dizendo o que deveria ser e o
 * teste abaixo fica vermelho -- ao contrario do laco antigo, que so checava
 * "pertence ao enum" e ficava verde com qualquer redistribuicao.
 *
 * sobe_ruim (D13): saidas, despesa, gasto por setor, contratos a vencer em 90
 * dias, chamados em risco e estourados, pendencias do Hoje (inclui chamado
 * sem responsavel); a_pagar e realizado_do_orcamento sao saidas na forma.
 * neutro (D13/D25): comissoes, a faturar, horas a faturar, % de cada setor,
 * chamados no prazo, e o quarto segmento do Suporte (aguardando o cliente).
 * sobe_bom: o resto.
 */
const POLARIDADE_ESPERADA: Record<Metrica, Polaridade> = {
  saldo_do_mes: 'sobe_bom',
  entradas_do_mes: 'sobe_bom',
  saidas_do_mes: 'sobe_ruim',
  acumulado_do_ano: 'sobe_bom',
  saldo_projetado: 'sobe_bom',
  a_receber: 'sobe_bom',
  a_pagar: 'sobe_ruim',
  em_contas: 'sobe_bom',
  projetado_em_contas: 'sobe_bom',
  receita: 'sobe_bom',
  despesa: 'sobe_ruim',
  resultado: 'sobe_bom',
  margem: 'sobe_bom',
  gasto_por_setor: 'sobe_ruim',
  pct_do_setor: 'neutro',
  funil_em_aberto: 'sobe_bom',
  ganhos_no_mes: 'sobe_bom',
  taxa_de_ganho: 'sobe_bom',
  pedidos_aprovados: 'sobe_bom',
  valor_aprovado: 'sobe_bom',
  ticket_medio: 'sobe_bom',
  comissoes: 'neutro',
  receita_recorrente: 'sobe_bom',
  contratos_vigentes: 'sobe_bom',
  contratos_a_vencer_90: 'sobe_ruim',
  faturado_no_mes: 'sobe_bom',
  faturas_emitidas: 'sobe_bom',
  a_faturar: 'neutro',
  horas_a_faturar: 'neutro',
  pct_no_sla: 'sobe_bom',
  chamados_abertos: 'sobe_bom',
  chamados_no_prazo: 'neutro',
  chamados_em_risco: 'sobe_ruim',
  chamados_estourados: 'sobe_ruim',
  chamados_aguardando_cliente: 'neutro',
  chamados_sem_responsavel: 'sobe_ruim',
  centros_dentro_do_teto: 'sobe_bom',
  orcado: 'sobe_bom',
  realizado_do_orcamento: 'sobe_ruim',
  ultimo_lancamento: 'sobe_bom',
  lancamentos_do_mes: 'sobe_bom',
  pendencia_do_hoje: 'sobe_ruim',
};

test('D13: o resto sobe bom (ancora: saldo, receita, faturado)', () => {
  expect(polaridadeDe('saldo_do_mes')).toBe('sobe_bom');
  expect(polaridadeDe('receita')).toBe('sobe_bom');
  expect(polaridadeDe('faturado_no_mes')).toBe('sobe_bom');
  // Toda metrica declarada tem a polaridade EXATA da tabela acima -- fica
  // vermelha se qualquer metrica mudar de perna sem a spec mudar.
  for (const m of METRICAS) expect(polaridadeDe(m), m).toBe(POLARIDADE_ESPERADA[m]);
  // A tabela cobre exatamente as metricas do enum -- sem buraco e sem sobra.
  expect(Object.keys(POLARIDADE_ESPERADA).sort()).toEqual([...METRICAS].sort());
});

test('D9/D19: despesa que sobe pisca vermelho; que desce, verde; saldo ao contrario', () => {
  expect(corDoFlash('despesa', 100, 200)).toBe('negativo');
  expect(corDoFlash('despesa', 200, 100)).toBe('positivo');
  expect(corDoFlash('saldo_do_mes', 100, 200)).toBe('positivo');
  expect(corDoFlash('saldo_do_mes', 200, 100)).toBe('negativo');
  // Neutro pisca roxo nos dois sentidos.
  expect(corDoFlash('comissoes', 1, 2)).toBe('neutro');
  expect(corDoFlash('comissoes', 2, 1)).toBe('neutro');
  // Fica vermelha se o flash disparar sem mudanca (D18: nao reconta).
  expect(corDoFlash('despesa', 100, 100)).toBeNull();
});

test('8.8: o triangulo da variacao segue a mesma regra, e diferenca nula ou zero nao pinta', () => {
  expect(tomDaVariacao('saidas_do_mes', 0.1)).toBe('negativo');
  expect(tomDaVariacao('saidas_do_mes', -0.1)).toBe('positivo');
  expect(tomDaVariacao('pct_no_sla', 2.4)).toBe('positivo');
  expect(tomDaVariacao('pct_no_sla', null)).toBeNull();
  expect(tomDaVariacao('pct_no_sla', 0)).toBeNull();
});
