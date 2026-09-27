/**
 * Os destinos filtrados do Hoje (spec 8.9) e a leitura da D32 (spec 5.4,
 * revisao 3). Puras: a mesma regra do SQL da 0073, do lado do cliente.
 */
import { expect, test } from 'playwright/test';
import { IDS_DO_HOJE } from '../src/lib/painel/tipos';
import type { VinculoParaModulo } from '../src/lib/permissoes';
import {
  DESTINOS_DO_HOJE,
  destinoDoItem,
  itemAoAlcance,
  modulosDaFaixaAoAlcance,
} from '../src/features/empresa/components/painel/destinosDoHoje';
import {
  cartaoNoRecorte,
  contagemDoHoje,
  contratoNoRecorte,
  esperaAprovacaoDeDesconto,
  listaParcial,
  oportunidadeComFechamentoVencido,
  tituloNoRecorte,
} from '../src/features/empresa/components/painel/filtrosDeDestino';

const CTX = { maisAntigoAFaturar: '2026-08-10', inicioDoMesCorrente: '2026-09-01', fimDoMesCorrente: '2026-09-30' };

test('8.9: cada item leva a fila filtrada pela URL', () => {
  expect(destinoDoItem('contas.pagar_vencidos', CTX)).toBe('/empresa/contas?aba=pagar&faixa=vencidos#bloco-titulos');
  expect(destinoDoItem('contas.receber_7d', CTX)).toBe('/empresa/contas?aba=receber&faixa=7dias#bloco-titulos');
  expect(destinoDoItem('contas.cartao_vencida', CTX)).toBe('/empresa/contas?cartoes=vencida#bloco-contas');
  expect(destinoDoItem('contas.conciliacao_aberta', CTX)).toBe('/empresa/contas?conciliacao=abertas#bloco-conciliacao');
  expect(destinoDoItem('suporte.sla_em_risco', CTX)).toBe('/empresa/suporte?sla=em_risco');
  expect(destinoDoItem('suporte.sem_responsavel', CTX)).toBe('/empresa/suporte?responsavel=sem');
  expect(destinoDoItem('comercial.fechamento_vencido', CTX)).toBe('/empresa/comercial?aba=oportunidades&filtro=fechamento_vencido');
  expect(destinoDoItem('vendas.desconto_a_aprovar', CTX)).toBe('/empresa/vendas?aba=pedidos&filtro=desconto_a_aprovar');
  expect(destinoDoItem('contratos.aviso_vencimento', CTX)).toBe('/empresa/contratos?situacao=a_vencer');
  expect(destinoDoItem('contratos.encerramento_vencido', CTX)).toBe('/empresa/contratos?situacao=encerramento_vencido');
  expect(destinoDoItem('faturamento.cobrancas_a_faturar', CTX)).toBe('/empresa/faturamento?de=2026-08-10&ate=2026-09-30');
  expect(destinoDoItem('faturamento.horas_a_faturar', CTX)).toBe('/empresa/faturamento#horas-a-faturar');
  // Sem cobranca antiga, o "de" cai no 1o dia do mes corrente (nunca "de=null").
  expect(destinoDoItem('faturamento.cobrancas_a_faturar', { ...CTX, maisAntigoAFaturar: null }))
    .toBe('/empresa/faturamento?de=2026-09-01&ate=2026-09-30');
});

test('8.9: as listas que o PostgREST pode cortar sao EXATAMENTE seis arquivos', () => {
  const arquivos = new Set(IDS_DO_HOJE.filter((id) => DESTINOS_DO_HOJE[id].listaPodeCortar).map((id) => DESTINOS_DO_HOJE[id].arquivoDaLista));
  expect([...arquivos].sort()).toEqual([
    'features/empresa/ContratosPage.tsx',
    'features/empresa/FaturamentoPage.tsx',
    'features/empresa/SuportePage.tsx',
    'features/empresa/components/OportunidadesDoEspaco.tsx',
    'features/empresa/components/PedidosDoEspaco.tsx',
    'features/empresa/components/financeiro/TitulosPorFaixa.tsx',
  ]);
  // Cartao, conciliacao e horas NAO cortam (ancora: sao destinos validos).
  expect(DESTINOS_DO_HOJE['contas.cartao_vencida'].listaPodeCortar).toBe(false);
  expect(DESTINOS_DO_HOJE['contas.conciliacao_aberta'].listaPodeCortar).toBe(false);
  expect(DESTINOS_DO_HOJE['faturamento.horas_a_faturar'].listaPodeCortar).toBe(false);
});

test('12.1/12.3 (D22): vencidos e dias < 0; 7 dias e 0..7 com hoje incluido; saldo zero fora', () => {
  const hoje = '2026-09-27';
  expect(tituloNoRecorte({ data: '2026-09-26', saldo: 10 }, 'vencidos', hoje)).toBe(true);
  expect(tituloNoRecorte({ data: '2026-09-27', saldo: 10 }, 'vencidos', hoje)).toBe(false);
  expect(tituloNoRecorte({ data: '2026-09-27', saldo: 10 }, '7dias', hoje)).toBe(true);
  expect(tituloNoRecorte({ data: '2026-10-04', saldo: 10 }, '7dias', hoje)).toBe(true);
  expect(tituloNoRecorte({ data: '2026-10-05', saldo: 10 }, '7dias', hoje)).toBe(false);
  // Titulo ja liquidado (saldo 0) nao e pendencia (ancora: o de saldo 10 acima entra).
  expect(tituloNoRecorte({ data: '2026-09-26', saldo: 0 }, 'vencidos', hoje)).toBe(false);
});

test('12.5 (revisao 3): cartao no recorte pela fatura a pagar; fatura zerada fora', () => {
  const hoje = '2026-09-27';
  expect(cartaoNoRecorte({ vencimento: '2026-09-20', total: 0.01 }, 'vencida', hoje)).toBe(true);
  expect(cartaoNoRecorte({ vencimento: '2026-09-20', total: 0 }, 'vencida', hoje)).toBe(false);
  expect(cartaoNoRecorte({ vencimento: '2026-10-04', total: 100 }, '7dias', hoje)).toBe(true);
  expect(cartaoNoRecorte({ vencimento: '2026-10-05', total: 100 }, '7dias', hoje)).toBe(false);
  expect(cartaoNoRecorte(null, 'vencida', hoje)).toBe(false);
});

test('4.2: fechamento vencido e oportunidade ABERTA com data prevista antes de hoje', () => {
  const hoje = '2026-09-27';
  expect(oportunidadeComFechamentoVencido({ estagio: 'proposta', data_prevista: '2026-09-26' }, hoje)).toBe(true);
  expect(oportunidadeComFechamentoVencido({ estagio: 'ganho', data_prevista: '2026-09-26' }, hoje)).toBe(false);
  expect(oportunidadeComFechamentoVencido({ estagio: 'lead', data_prevista: '2026-09-27' }, hoje)).toBe(false);
  expect(oportunidadeComFechamentoVencido({ estagio: 'lead', data_prevista: null }, hoje)).toBe(false);
});

test('5.3 (D24): desconto a aprovar exclui autor dono e autor com aprovar_desconto; autor desligado conta', () => {
  const vinculos = [
    { usuario_id: 'dono', papel: 'dono', cargo_id: null, ativo: true },
    { usuario_id: 'gerente', papel: 'membro', cargo_id: 'c-gerente', ativo: true },
    { usuario_id: 'vendedor', papel: 'membro', cargo_id: 'c-vendedor', ativo: true },
    { usuario_id: 'ex-gerente', papel: 'membro', cargo_id: 'c-gerente', ativo: false },
  ];
  const cargos = [
    { id: 'c-gerente', permissoes: ['ver_vendas', 'aprovar_desconto'] },
    { id: 'c-vendedor', permissoes: ['ver_vendas'] },
  ];
  const rascunho = (criado_por: string | null, desconto_pct = 10) => ({ status: 'rascunho', desconto_pct, criado_por });
  // ANCORA POSITIVA: o vendedor sem alcada espera alguem.
  expect(esperaAprovacaoDeDesconto(rascunho('vendedor'), vinculos, cargos)).toBe(true);
  expect(esperaAprovacaoDeDesconto(rascunho('dono'), vinculos, cargos)).toBe(false);
  expect(esperaAprovacaoDeDesconto(rascunho('gerente'), vinculos, cargos)).toBe(false);
  // Desligado conta: o pedido dele espera outra pessoa.
  expect(esperaAprovacaoDeDesconto(rascunho('ex-gerente'), vinculos, cargos)).toBe(true);
  expect(esperaAprovacaoDeDesconto(rascunho(null), vinculos, cargos)).toBe(true);
  // Sem desconto ou fora de rascunho, nao espera.
  expect(esperaAprovacaoDeDesconto(rascunho('vendedor', 0), vinculos, cargos)).toBe(false);
  expect(esperaAprovacaoDeDesconto({ status: 'aprovado', desconto_pct: 10, criado_por: 'vendedor' }, vinculos, cargos)).toBe(false);
});

test('6.4/9.3 (D23): as quatro situacoes novas de Contratos', () => {
  const hoje = '2026-09-27';
  const base = { status: 'vigente' as const, vigente_desde: '2026-01-01', aviso_dias: 30, aviso_encerramento_em: null, data_fim: null as string | null };
  expect(contratoNoRecorte({ ...base, data_fim: '2026-09-26' }, 'vencido', hoje)).toBe(true);
  expect(contratoNoRecorte({ ...base, data_fim: '2026-10-10' }, 'a_vencer', hoje)).toBe(true);
  expect(contratoNoRecorte({ ...base, data_fim: '2026-10-10' }, 'vencido', hoje)).toBe(false);
  expect(contratoNoRecorte({ ...base, aviso_encerramento_em: '2026-09-20' }, 'encerramento_vencido', hoje)).toBe(true);
  expect(contratoNoRecorte({ ...base, status: 'em_analise' }, 'em_analise', hoje)).toBe(true);
  // A iniciar (vigente_desde no futuro) nao e vencido mesmo com data_fim passada.
  expect(contratoNoRecorte({ ...base, vigente_desde: '2026-12-01', data_fim: '2026-09-26' }, 'vencido', hoje)).toBe(false);
});

test('5.4 (D32, revisao 3): o item segue o ver da fila de DESTINO -- as duas excecoes', () => {
  const soFaturamento: VinculoParaModulo = { papel: 'membro', permissoes: ['ver_faturamento'] };
  const comContratos: VinculoParaModulo = { papel: 'membro', permissoes: ['ver_faturamento', 'ver_contratos'] };
  const comFaturar: VinculoParaModulo = { papel: 'membro', permissoes: ['ver_faturamento', 'faturar'] };
  expect(itemAoAlcance(soFaturamento, 'faturamento.cobrancas_a_faturar')).toBe(false);
  expect(itemAoAlcance(comContratos, 'faturamento.cobrancas_a_faturar')).toBe(true);
  expect(itemAoAlcance(soFaturamento, 'faturamento.horas_a_faturar')).toBe(false);
  expect(itemAoAlcance(comFaturar, 'faturamento.horas_a_faturar')).toBe(true);
  // Os outros dezesseis seguem so o ver do modulo -- mesmo sem o verbo de acao.
  const soVendas: VinculoParaModulo = { papel: 'membro', permissoes: ['ver_vendas'] };
  expect(itemAoAlcance(soVendas, 'vendas.desconto_a_aprovar')).toBe(true);
  expect(itemAoAlcance(soVendas, 'contas.pagar_vencidos')).toBe(false);
  const dono: VinculoParaModulo = { papel: 'dono', permissoes: null };
  for (const id of IDS_DO_HOJE) expect(itemAoAlcance(dono, id), id).toBe(true);
});

test('9.4: modulos da faixa ao alcance -- vinculo em voo nao busca nada', () => {
  const soConsultor: VinculoParaModulo = { papel: 'membro', permissoes: ['usar_consultor'] };
  expect(modulosDaFaixaAoAlcance(soConsultor, false)).toEqual([]);
  expect(modulosDaFaixaAoAlcance({ papel: 'dono', permissoes: null }, false)).toEqual([
    'contas', 'comercial', 'vendas', 'contratos', 'faturamento', 'suporte',
  ]);
  expect(modulosDaFaixaAoAlcance({ papel: 'dono', permissoes: null }, true)).toEqual([]);
});

test('D33: aviso de lista parcial so quando a lista chega MENOR que a contagem do banco', () => {
  expect(listaParcial(1000, 1234)).toBe(true);
  expect(listaParcial(1234, 1234)).toBe(false);
  expect(listaParcial(3, null)).toBe(false);
  const resumo = { pendencias: [{ id: 'contas.pagar_vencidos' as const, quantidade: 1234, valor_cent: 1, referencia: null }] };
  expect(contagemDoHoje(resumo, 'contas.pagar_vencidos')).toBe(1234);
  expect(contagemDoHoje(resumo, 'contas.receber_vencidos')).toBeNull();
  expect(contagemDoHoje(undefined, 'contas.pagar_vencidos')).toBeNull();
});
