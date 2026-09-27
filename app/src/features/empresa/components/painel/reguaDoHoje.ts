import type { DataISO } from '../../../../types';
import { formatBRL } from '../../../../lib/format';
import { IDS_DO_HOJE } from '../../../../lib/painel/tipos';
import type { IdDoItemDoHoje, ItemDoHoje, ModuloDoHoje, PlacarDoDia } from '../../../../lib/painel/tipos';

/**
 * A régua da faixa Hoje (spec 2026-09-26-painel-novo §5.4, §6.10; D14, D15,
 * D16, D21, D23). Cada tipo de item tem TRILHA FIXA, e dentro da trilha a
 * ordem é a de `IDS_DO_HOJE` — estável, para o motion não reembaralhar a lista
 * a cada atualização.
 *
 * O banco devolve FATOS (quantidade, valor, data mais antiga); trilha, rótulo
 * e destino são daqui.
 */

export type Trilha = 'atrasado' | 'em_risco' | 'na_fila';

export const TRILHAS: readonly Trilha[] = ['atrasado', 'em_risco', 'na_fila'];

export const ROTULO_DA_TRILHA: Readonly<Record<Trilha, string>> = {
  atrasado: 'Atrasado',
  em_risco: 'Em risco',
  na_fila: 'Na fila',
};

export interface DefinicaoDoItem {
  id: IdDoItemDoHoje;
  trilha: Trilha;
  modulo: ModuloDoHoje;
  /** A área, no vocabulário da aba: "Contas", "Suporte"… */
  area: string;
  /** O microprocesso do mapa que a fila atende. */
  codigo: string;
  singular: string;
  plural: string;
  /** O caminho que a linha de área vira no foco: `ABRIR FILA › Contas › A pagar · vencidos`. */
  caminho: string;
  /** Contratos mostram receita recorrente: "R$ 8.000,00/mês". */
  sufixoDoValor: '' | '/mês';
  /** `false` = só contagem (um valor ali seria "R$ 0,00" inventado). */
  temValor: boolean;
}

function def(
  id: IdDoItemDoHoje,
  trilha: Trilha,
  modulo: ModuloDoHoje,
  area: string,
  codigo: string,
  singular: string,
  plural: string,
  caminho: string,
  temValor: boolean,
  sufixoDoValor: '' | '/mês' = '',
): DefinicaoDoItem {
  return { id, trilha, modulo, area, codigo, singular, plural, caminho, temValor, sufixoDoValor };
}

export const DEFINICOES_DO_HOJE: Readonly<Record<IdDoItemDoHoje, DefinicaoDoItem>> = {
  'contas.pagar_vencidos': def('contas.pagar_vencidos', 'atrasado', 'contas', 'Contas', '12.3',
    'título a pagar vencido', 'títulos a pagar vencidos', 'Contas › A pagar · vencidos', true),
  'contas.receber_vencidos': def('contas.receber_vencidos', 'atrasado', 'contas', 'Contas', '12.1',
    'título a receber vencido', 'títulos a receber vencidos', 'Contas › A receber · vencidos', true),
  'contas.cartao_vencida': def('contas.cartao_vencida', 'atrasado', 'contas', 'Contas', '12.5',
    'cartão com fatura vencida', 'cartões com fatura vencida', 'Contas › Cartões · fatura vencida', true),
  'suporte.sla_estourado': def('suporte.sla_estourado', 'atrasado', 'suporte', 'Suporte', '8.2',
    'chamado com SLA estourado', 'chamados com SLA estourado', 'Suporte › Fila · SLA estourado', false),
  'comercial.fechamento_vencido': def('comercial.fechamento_vencido', 'atrasado', 'comercial', 'Comercial', '4.2',
    'oportunidade com fechamento vencido', 'oportunidades com fechamento vencido',
    'Comercial › Oportunidades · fechamento vencido', true),
  'contratos.vencido': def('contratos.vencido', 'atrasado', 'contratos', 'Contratos', '6.4',
    'contrato vencido sem renovação', 'contratos vencidos sem renovação', 'Contratos › Vencidos', true, '/mês'),
  'contratos.encerramento_vencido': def('contratos.encerramento_vencido', 'atrasado', 'contratos', 'Contratos', '6.4',
    'encerramento de contrato vencido', 'encerramentos de contrato vencidos',
    'Contratos › Encerramento vencido', true, '/mês'),
  'contas.pagar_7d': def('contas.pagar_7d', 'em_risco', 'contas', 'Contas', '12.3',
    'título a pagar em até 7 dias', 'títulos a pagar em até 7 dias', 'Contas › A pagar · próximos 7 dias', true),
  'contas.receber_7d': def('contas.receber_7d', 'em_risco', 'contas', 'Contas', '12.1',
    'título a receber em até 7 dias', 'títulos a receber em até 7 dias', 'Contas › A receber · próximos 7 dias', true),
  'contas.cartao_7d': def('contas.cartao_7d', 'em_risco', 'contas', 'Contas', '12.5',
    'cartão com fatura vencendo em 7 dias', 'cartões com fatura vencendo em 7 dias',
    'Contas › Cartões · vence em 7 dias', true),
  'suporte.sla_em_risco': def('suporte.sla_em_risco', 'em_risco', 'suporte', 'Suporte', '8.2',
    'chamado em risco de estourar o SLA', 'chamados em risco de estourar o SLA', 'Suporte › Fila · SLA em risco', false),
  'suporte.sem_responsavel': def('suporte.sem_responsavel', 'em_risco', 'suporte', 'Suporte', '8.3',
    'chamado sem responsável', 'chamados sem responsável', 'Suporte › Fila · sem responsável', false),
  'contratos.aviso_vencimento': def('contratos.aviso_vencimento', 'em_risco', 'contratos', 'Contratos', '9.3',
    'contrato no prazo de aviso de vencimento', 'contratos no prazo de aviso de vencimento',
    'Contratos › No prazo de aviso', true, '/mês'),
  'vendas.desconto_a_aprovar': def('vendas.desconto_a_aprovar', 'na_fila', 'vendas', 'Vendas', '5.3',
    'pedido esperando aprovação de desconto', 'pedidos esperando aprovação de desconto',
    'Vendas › Pedidos · desconto a aprovar', true),
  'contratos.em_analise': def('contratos.em_analise', 'na_fila', 'contratos', 'Contratos', '6.2',
    'contrato em análise', 'contratos em análise', 'Contratos › Em análise', false),
  'faturamento.cobrancas_a_faturar': def('faturamento.cobrancas_a_faturar', 'na_fila', 'faturamento', 'Faturamento', '10.2',
    'cobrança a faturar', 'cobranças a faturar', 'Faturamento › A faturar', true),
  'faturamento.horas_a_faturar': def('faturamento.horas_a_faturar', 'na_fila', 'faturamento', 'Faturamento', '8.6',
    'hora a faturar', 'horas a faturar', 'Faturamento › Horas a faturar', true),
  'contas.conciliacao_aberta': def('contas.conciliacao_aberta', 'na_fila', 'contas', 'Contas', '12.4',
    'conta com conciliação aberta', 'contas com conciliação aberta', 'Contas › Conciliação · aberta', false),
};

export function trilhaDe(id: IdDoItemDoHoje): Trilha {
  return DEFINICOES_DO_HOJE[id].trilha;
}

const POSICAO: ReadonlyMap<IdDoItemDoHoje, number> = new Map(IDS_DO_HOJE.map((id, i) => [id, i]));

function naOrdemDaRegua<T extends { id: IdDoItemDoHoje }>(itens: readonly T[]): T[] {
  return [...itens].sort((a, b) => (POSICAO.get(a.id) ?? 0) - (POSICAO.get(b.id) ?? 0));
}

export type EstadoDeFonte = 'carregando' | 'erro' | 'pronto';

/** O que o hook entrega por módulo: o estado da consulta e a última lista boa (ou `null`). */
export interface RespostaDeFonte {
  modulo: ModuloDoHoje;
  estado: EstadoDeFonte;
  pendencias: readonly ItemDoHoje[] | null;
}

export interface TrilhaMontada {
  trilha: Trilha;
  itens: ItemDoHoje[];
  /** D15: quantas FILAS (tipos com quantidade > 0), nunca quantos itens. */
  filas: number;
}

export interface FaixaMontada {
  trilhas: TrilhaMontada[];
  /** Todos os itens visíveis, na ordem da régua (a base do diff e do placar). */
  itens: ItemDoHoje[];
  /** Alguma fonte ainda sem primeira resposta. */
  carregando: boolean;
  /** "Nada pedindo ação hoje" — só com TODAS as fontes respondidas e nenhuma em erro (§9.1). */
  vazia: boolean;
  /** Fontes em erro: a faixa diz "Não consegui conferir {área} agora." (§9.2). */
  fontesComFalha: ModuloDoHoje[];
}

/**
 * Junta as respostas dos resumos dos módulos que o cargo vê (§5.4). `aoAlcance`
 * é a régua da D32 no cliente (`itemAoAlcance`, Task 3): o banco já omite as
 * partes sem alcance, e este filtro é a segunda rede.
 */
export function montarFaixa(
  respostas: readonly RespostaDeFonte[],
  aoAlcance: (id: IdDoItemDoHoje) => boolean = () => true,
): FaixaMontada {
  const itens = naOrdemDaRegua(
    respostas.flatMap((r) => r.pendencias ?? []).filter((i) => i.quantidade > 0 && aoAlcance(i.id)),
  );
  const carregando = respostas.some((r) => r.estado === 'carregando' && r.pendencias === null);
  const fontesComFalha = respostas.filter((r) => r.estado === 'erro').map((r) => r.modulo);
  const trilhas = TRILHAS.map((trilha) => {
    const daTrilha = itens.filter((i) => trilhaDe(i.id) === trilha);
    return { trilha, itens: daTrilha, filas: daTrilha.length };
  });
  return {
    trilhas,
    itens,
    carregando,
    vazia: !carregando && fontesComFalha.length === 0 && itens.length === 0,
    fontesComFalha,
  };
}

const INTEIRO = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });

/**
 * "3 títulos a pagar vencidos". As cobranças levam o recorte no rótulo (§5.4,
 * §6.10): "6 cobranças a faturar até 30/09 (inclui 1 de meses anteriores)" —
 * o bloco mostra "a faturar em {mês}", e as duas medidas precisam dizer qual é.
 */
export function rotuloDoItem(item: ItemDoHoje, extras: { ateDiaMes?: string; anteriores?: number } = {}): string {
  const d = DEFINICOES_DO_HOJE[item.id];
  const base = `${INTEIRO.format(item.quantidade)} ${item.quantidade === 1 ? d.singular : d.plural}`;
  if (item.id !== 'faturamento.cobrancas_a_faturar' || extras.ateDiaMes === undefined) return base;
  const anteriores = extras.anteriores ?? 0;
  const inclui = anteriores > 0 ? ` (inclui ${INTEIRO.format(anteriores)} de meses anteriores)` : '';
  return `${base} até ${extras.ateDiaMes}${inclui}`;
}

/** O valor em jogo do item (D16), ou `null` quando o item é só contagem ou o valor não existe (D17). */
export function valorDoItem(item: ItemDoHoje): string | null {
  const d = DEFINICOES_DO_HOJE[item.id];
  if (!d.temValor || item.valor_cent === null) return null;
  return `${formatBRL(item.valor_cent / 100)}${d.sufixoDoValor}`;
}

/** "Contas: 3 títulos a pagar vencidos, R$ 14.870,40. Abrir fila" (§8.6). */
export function nomeAcessivelDoItem(item: ItemDoHoje, rotulo: string, valor: string | null): string {
  const d = DEFINICOES_DO_HOJE[item.id];
  return `${d.area}: ${rotulo}${valor === null ? '' : `, ${valor}`}. Abrir fila`;
}

// ── O placar "zerar a faixa" (D21) ────────────────────────────────────────────

type Novidades = { vistas: readonly IdDoItemDoHoje[]; zeradas: readonly IdDoItemDoHoje[] };

/**
 * O que ESTA atualização acrescenta ao placar: vista = o que tem quantidade > 0
 * agora; zerada = o que tinha > 0 na resposta anterior e agora está presente
 * com 0. Tipo que SUMIU do array (fonte em erro, parte sem alcance) não é
 * zerada — ausência não é resolução.
 */
export function novidadesDoPlacar(
  anterior: readonly ItemDoHoje[] | null,
  atual: readonly ItemDoHoje[],
): { vistas: IdDoItemDoHoje[]; zeradas: IdDoItemDoHoje[] } {
  const vistas = naOrdemDaRegua(atual.filter((i) => i.quantidade > 0)).map((i) => i.id);
  if (anterior === null) return { vistas, zeradas: [] };
  const agora = new Map(atual.map((i) => [i.id, i.quantidade]));
  const zeradas = naOrdemDaRegua(anterior.filter((i) => i.quantidade > 0 && agora.get(i.id) === 0)).map((i) => i.id);
  return { vistas, zeradas };
}

function ordenadosSemRepetir(ids: Iterable<IdDoItemDoHoje>): IdDoItemDoHoje[] {
  return [...new Set(ids)].sort();
}

/**
 * A mesma união que `registrar_placar_do_hoje` faz no servidor (0072): dia
 * novo recomeça; vistas absorvem as zeradas; zeradas ficam sempre dentro de
 * vistas. Serve à exibição otimista enquanto a gravação não volta.
 */
export function unirPlacarLocal(placar: PlacarDoDia | null, hoje: DataISO, novidades: Novidades): PlacarDoDia {
  const base = placar !== null && placar.dia === hoje ? placar : { dia: hoje, vistas: [], zeradas: [] };
  const vistas = ordenadosSemRepetir([...base.vistas, ...novidades.vistas, ...novidades.zeradas]);
  const noConjunto = new Set(vistas);
  const zeradas = ordenadosSemRepetir([...base.zeradas, ...novidades.zeradas]).filter((id) => noConjunto.has(id));
  return { dia: hoje, vistas, zeradas };
}

/** Só grava quando há novidade — a atualização de 60 s não vira uma escrita por minuto. */
export function precisaGravarPlacar(placar: PlacarDoDia | null, hoje: DataISO, novidades: Novidades): boolean {
  const base = placar !== null && placar.dia === hoje ? placar : { dia: hoje, vistas: [], zeradas: [] };
  const unido = unirPlacarLocal(placar, hoje, novidades);
  return (
    placar === null ||
    placar.dia !== hoje ||
    unido.vistas.length !== base.vistas.length ||
    unido.zeradas.length !== base.zeradas.length
  ) && (unido.vistas.length > 0 || unido.zeradas.length > 0);
}

export interface CelulaDoPlacar {
  id: IdDoItemDoHoje;
  trilha: Trilha;
  zerada: boolean;
}

/** "x de y filas resolvidas" e uma célula por fila, na cor da trilha (B2). Placar de outro dia não conta. */
export function placarDoDia(
  placar: PlacarDoDia | null,
  hoje: DataISO,
): { resolvidas: number; total: number; celulas: CelulaDoPlacar[] } {
  if (placar === null || placar.dia !== hoje) return { resolvidas: 0, total: 0, celulas: [] };
  const zeradas = new Set(placar.zeradas);
  const celulas = naOrdemDaRegua(placar.vistas.map((id) => ({ id }))).map(({ id }) => ({
    id,
    trilha: trilhaDe(id),
    zerada: zeradas.has(id),
  }));
  return { resolvidas: celulas.filter((c) => c.zerada).length, total: celulas.length, celulas };
}
