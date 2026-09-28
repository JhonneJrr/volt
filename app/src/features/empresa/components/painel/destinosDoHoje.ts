import type { DataISO } from '../../../../types';
import { paths } from '../../../../routes/paths';
import { destinoDeTitulo } from '../../destinoDeTitulo';
import { podeVerModulo, temVerbo } from '../../../../lib/permissoes';
import type { VinculoParaModulo } from '../../../../lib/permissoes';
import { MODULOS_DO_HOJE } from '../../../../lib/painel/tipos';
import type { IdDoItemDoHoje, ModuloDoHoje } from '../../../../lib/painel/tipos';
import { DEFINICOES_DO_HOJE } from './reguaDoHoje';

/**
 * Para onde cada item do Hoje leva (spec §8.9) e se a lista de lá pode ser
 * cortada pelo teto de 1.000 linhas do PostgREST (D33).
 *
 * 🔴 `arquivoDaLista` é DADO que o teste-armadilha lê
 * (`painel-destinos-armadilha.spec.ts`, Task 22): para cada destino com
 * `listaPodeCortar`, o arquivo tem de desenhar `<AvisoDeListaParcial` com a
 * contagem do resumo. Caminho relativo a `app/src/`.
 */
export interface DestinoDoHoje {
  id: IdDoItemDoHoje;
  /** O parâmetro de URL que a tela de destino lê para filtrar (`null` = âncora só). */
  parametro: string | null;
  arquivoDaLista: string;
  listaPodeCortar: boolean;
}

function destino(id: IdDoItemDoHoje, parametro: string | null, arquivoDaLista: string, listaPodeCortar: boolean): DestinoDoHoje {
  return { id, parametro, arquivoDaLista, listaPodeCortar };
}

const TITULOS = 'features/empresa/components/financeiro/TitulosPorFaixa.tsx';
const CARTOES = 'features/empresa/components/financeiro/CartaoDeCredito.tsx';
const CONTAS = 'features/empresa/pages/ContasPage.tsx';
const SUPORTE = 'features/empresa/SuportePage.tsx';
const OPORTUNIDADES = 'features/empresa/components/OportunidadesDoEspaco.tsx';
const PEDIDOS = 'features/empresa/components/PedidosDoEspaco.tsx';
const CONTRATOS = 'features/empresa/ContratosPage.tsx';
const FATURAMENTO = 'features/empresa/FaturamentoPage.tsx';

export const DESTINOS_DO_HOJE: Readonly<Record<IdDoItemDoHoje, DestinoDoHoje>> = {
  'contas.pagar_vencidos': destino('contas.pagar_vencidos', 'faixa', TITULOS, true),
  'contas.receber_vencidos': destino('contas.receber_vencidos', 'faixa', TITULOS, true),
  'contas.cartao_vencida': destino('contas.cartao_vencida', 'cartoes', CARTOES, false),
  'suporte.sla_estourado': destino('suporte.sla_estourado', 'sla', SUPORTE, true),
  'comercial.fechamento_vencido': destino('comercial.fechamento_vencido', 'filtro', OPORTUNIDADES, true),
  'contratos.vencido': destino('contratos.vencido', 'situacao', CONTRATOS, true),
  'contratos.encerramento_vencido': destino('contratos.encerramento_vencido', 'situacao', CONTRATOS, true),
  'contas.pagar_7d': destino('contas.pagar_7d', 'faixa', TITULOS, true),
  'contas.receber_7d': destino('contas.receber_7d', 'faixa', TITULOS, true),
  'contas.cartao_7d': destino('contas.cartao_7d', 'cartoes', CARTOES, false),
  'suporte.sla_em_risco': destino('suporte.sla_em_risco', 'sla', SUPORTE, true),
  'suporte.sem_responsavel': destino('suporte.sem_responsavel', 'responsavel', SUPORTE, true),
  'contratos.aviso_vencimento': destino('contratos.aviso_vencimento', 'situacao', CONTRATOS, true),
  'vendas.desconto_a_aprovar': destino('vendas.desconto_a_aprovar', 'filtro', PEDIDOS, true),
  'contratos.em_analise': destino('contratos.em_analise', 'situacao', CONTRATOS, true),
  'faturamento.cobrancas_a_faturar': destino('faturamento.cobrancas_a_faturar', 'de', FATURAMENTO, true),
  'faturamento.horas_a_faturar': destino('faturamento.horas_a_faturar', null, FATURAMENTO, false),
  'contas.conciliacao_aberta': destino('contas.conciliacao_aberta', 'conciliacao', CONTAS, false),
};

export interface ContextoDoDestino {
  /** `a_faturar.ate_fim_do_mes_corrente.mais_antigo` do resumo de faturamento. */
  maisAntigoAFaturar: DataISO | null;
  inicioDoMesCorrente: DataISO;
  fimDoMesCorrente: DataISO;
}

/**
 * A URL da fila filtrada (§8.9).
 *
 * Os quatro destinos de título pendente (`contas.*_vencidos`/`*_7d`) passam
 * pela porta única `destinoDeTitulo` (fase Contas, T23) — nunca montam
 * `paths.empresaContas?aba=...` na mão; `rede-da-absorcao.spec.ts` prova isso.
 */
export function destinoDoItem(id: IdDoItemDoHoje, contexto: ContextoDoDestino): string {
  switch (id) {
    case 'contas.pagar_vencidos': return destinoDeTitulo('pagar', 'vencidos');
    case 'contas.receber_vencidos': return destinoDeTitulo('receber', 'vencidos');
    case 'contas.pagar_7d': return destinoDeTitulo('pagar', '7dias');
    case 'contas.receber_7d': return destinoDeTitulo('receber', '7dias');
    case 'contas.cartao_vencida': return `${paths.empresaContas}?cartoes=vencida#bloco-contas`;
    case 'contas.cartao_7d': return `${paths.empresaContas}?cartoes=7dias#bloco-contas`;
    case 'contas.conciliacao_aberta': return `${paths.empresaContas}?conciliacao=abertas#bloco-conciliacao`;
    case 'suporte.sla_estourado': return `${paths.empresaSuporte}?sla=estourado`;
    case 'suporte.sla_em_risco': return `${paths.empresaSuporte}?sla=em_risco`;
    case 'suporte.sem_responsavel': return `${paths.empresaSuporte}?responsavel=sem`;
    case 'comercial.fechamento_vencido': return `${paths.empresaComercial}?aba=oportunidades&filtro=fechamento_vencido`;
    case 'vendas.desconto_a_aprovar': return `${paths.empresaVendas}?aba=pedidos&filtro=desconto_a_aprovar`;
    case 'contratos.vencido': return `${paths.empresaContratos}?situacao=vencido`;
    case 'contratos.encerramento_vencido': return `${paths.empresaContratos}?situacao=encerramento_vencido`;
    case 'contratos.aviso_vencimento': return `${paths.empresaContratos}?situacao=a_vencer`;
    case 'contratos.em_analise': return `${paths.empresaContratos}?situacao=em_analise`;
    case 'faturamento.cobrancas_a_faturar':
      return `${paths.empresaFaturamento}?de=${contexto.maisAntigoAFaturar ?? contexto.inicioDoMesCorrente}&ate=${contexto.fimDoMesCorrente}`;
    case 'faturamento.horas_a_faturar': return `${paths.empresaFaturamento}#horas-a-faturar`;
  }
}

/**
 * A leitura da D32 (spec §5.4, revisão 3): o item aparece para quem a fila de
 * DESTINO mostra. Dezesseis tipos exigem só o `ver` do módulo; as cobranças
 * exigem também `ver_contratos` (delegam a `contratos`, 0071:157-164) e as
 * horas, `faturar` (a aba as lê pela RPC `horas_a_faturar`, 0071:1389-1391).
 */
export function itemAoAlcance(vinculo: VinculoParaModulo, id: IdDoItemDoHoje): boolean {
  if (!podeVerModulo(vinculo, DEFINICOES_DO_HOJE[id].modulo)) return false;
  if (id === 'faturamento.cobrancas_a_faturar') return temVerbo(vinculo, 'ver_contratos');
  if (id === 'faturamento.horas_a_faturar') return temVerbo(vinculo, 'faturar');
  return true;
}

/** Os módulos que a faixa pede (§5.4). Vínculo em voo: nenhum — a faixa não pisca (§9.1). */
export function modulosDaFaixaAoAlcance(vinculo: VinculoParaModulo, vinculoPendente: boolean): ModuloDoHoje[] {
  if (vinculoPendente) return [];
  return MODULOS_DO_HOJE.filter((m) => podeVerModulo(vinculo, m));
}
