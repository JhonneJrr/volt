import { paths } from '../../../../routes/paths';
import { podeVerModulo } from '../../../../lib/permissoes';
import type { ModuloId, VinculoParaModulo } from '../../../../lib/permissoes';
import type { ModuloDoHoje } from '../../../../lib/painel/tipos';

/**
 * O registro de blocos do Painel (spec 2026-09-26-painel-novo §5.2) — FONTE
 * ÚNICA. O verbo NÃO se repete aqui: sai de `MODULOS` (`lib/permissoes.ts`)
 * pelo `modulo`, e quem decide é `podeVerModulo` — uma régua, um lugar.
 *
 * ⚠️ "Últimos lançamentos" fica atrás de `ver_dre_analises` porque é assim
 * hoje (`PainelPage.tsx:314`, spec da Hierarquia §6.4): a aceitação do "Painel
 * esvaziado" para o cargo só com Consultor depende disso.
 */
export const IDS_DOS_BLOCOS = [
  'resultado_caixa', 'caixa', 'resultado', 'comercial', 'vendas', 'contratos',
  'faturamento', 'suporte', 'orcamento', 'consultor', 'lancamentos',
] as const;

export type IdDoBloco = (typeof IDS_DOS_BLOCOS)[number];

export interface DefinicaoDeBloco {
  id: IdDoBloco;
  titulo: string;
  /** `null` = bloco base, sem verbo (o hero de saldo, D5). */
  modulo: ModuloId | null;
  microprocessos: readonly string[];
  /** O `RotuloDeMicroprocesso` do cabeçalho. */
  rotulo: { codigo: string; texto: string };
  /** A rota do título e do número-líder (§5.3). */
  destino: string;
  /** O módulo que a ROTA de destino exige — o link só existe quando o cargo o vê. */
  moduloDoDestino: ModuloId;
}

export const REGISTRO_DE_BLOCOS: readonly DefinicaoDeBloco[] = [
  { id: 'resultado_caixa', titulo: 'Resultado e caixa do mês', modulo: null, microprocessos: ['12.5', '2.5'],
    rotulo: { codigo: '12.5 · 2.5', texto: 'fluxo de caixa e forecast' },
    destino: paths.empresaAnalises, moduloDoDestino: 'dre_analises' },
  { id: 'caixa', titulo: 'Caixa', modulo: 'contas', microprocessos: ['12.1', '12.3', '12.4', '12.5'],
    rotulo: { codigo: '12.1–12.5', texto: 'contas' },
    destino: paths.empresaContas, moduloDoDestino: 'contas' },
  { id: 'resultado', titulo: 'Resultado', modulo: 'dre_analises', microprocessos: ['2.3'],
    rotulo: { codigo: '2.3', texto: 'DRE gerencial' },
    destino: paths.empresaDre, moduloDoDestino: 'dre_analises' },
  { id: 'comercial', titulo: 'Comercial', modulo: 'comercial', microprocessos: ['4.2', '4.7'],
    rotulo: { codigo: '4.2 · 4.7', texto: 'funil comercial' },
    destino: `${paths.empresaComercial}?aba=oportunidades`, moduloDoDestino: 'comercial' },
  { id: 'vendas', titulo: 'Vendas', modulo: 'vendas', microprocessos: ['5.1', '5.3', '5.6'],
    rotulo: { codigo: '5.1 · 5.3 · 5.6', texto: 'pedidos e comissões' },
    destino: paths.empresaVendas, moduloDoDestino: 'vendas' },
  { id: 'contratos', titulo: 'Contratos', modulo: 'contratos', microprocessos: ['6.2', '6.4', '9.3'],
    rotulo: { codigo: '6.2 · 6.4 · 9.3', texto: 'contratos e renovação' },
    destino: paths.empresaContratos, moduloDoDestino: 'contratos' },
  { id: 'faturamento', titulo: 'Faturamento', modulo: 'faturamento', microprocessos: ['10.2', '10.4', '8.6'],
    rotulo: { codigo: '10.2 · 10.4 · 8.6', texto: 'faturamento' },
    destino: paths.empresaFaturamento, moduloDoDestino: 'faturamento' },
  { id: 'suporte', titulo: 'Suporte', modulo: 'suporte', microprocessos: ['8.2', '8.3'],
    rotulo: { codigo: '8.2 · 8.3', texto: 'SLA e fila' },
    destino: paths.empresaSuporte, moduloDoDestino: 'suporte' },
  { id: 'orcamento', titulo: 'Orçamento', modulo: 'orcamento', microprocessos: ['2.1', '2.6'],
    rotulo: { codigo: '2.1 · 2.6', texto: 'orçado × realizado' },
    destino: paths.empresaOrcamento, moduloDoDestino: 'orcamento' },
  { id: 'consultor', titulo: 'Consultor', modulo: 'consultor', microprocessos: ['1.5'],
    rotulo: { codigo: '1.5', texto: 'consultor' },
    destino: paths.empresaConsultor, moduloDoDestino: 'consultor' },
  { id: 'lancamentos', titulo: 'Últimos lançamentos', modulo: 'dre_analises', microprocessos: ['13.1'],
    rotulo: { codigo: '13.1', texto: 'lançamentos' },
    destino: paths.empresaLancamentos, moduloDoDestino: 'lancamentos' },
];

const POSICAO_PADRAO: ReadonlyMap<IdDoBloco, number> = new Map(IDS_DOS_BLOCOS.map((id, i) => [id, i]));

function ehIdDeBloco(id: string): id is IdDoBloco {
  return POSICAO_PADRAO.has(id as IdDoBloco);
}

export function definicaoDe(id: IdDoBloco): DefinicaoDeBloco {
  const d = REGISTRO_DE_BLOCOS.find((b) => b.id === id);
  if (d === undefined) throw new Error(`bloco desconhecido: ${id}`);
  return d;
}

/**
 * Os blocos que o vínculo alcança, na ordem padrão. Com o vínculo em voo
 * (`useMeuVinculo().isPending`), NENHUM bloco com módulo entra (§5.2) — a
 * mesma disciplina que impede o "Lançar" de piscar.
 */
export function blocosAoAlcance(vinculo: VinculoParaModulo, vinculoPendente: boolean): IdDoBloco[] {
  return REGISTRO_DE_BLOCOS.filter((b) =>
    b.modulo === null ? true : !vinculoPendente && podeVerModulo(vinculo, b.modulo),
  ).map((b) => b.id);
}

export interface RascunhoDeOrdem {
  /** Todos os blocos ao alcance, visíveis e escondidos, na ordem da pessoa. */
  ordem: IdDoBloco[];
  escondidos: IdDoBloco[];
}

/**
 * "Na sua posição padrão, contada entre os que já estão" (§5.5): o índice é
 * QUANTOS blocos já na lista vêm antes dele na ordem padrão.
 */
function inserirNaPosicaoPadrao(lista: IdDoBloco[], id: IdDoBloco): IdDoBloco[] {
  const minha = POSICAO_PADRAO.get(id) ?? 0;
  const indice = lista.filter((outro) => (POSICAO_PADRAO.get(outro) ?? 0) < minha).length;
  const saida = [...lista];
  saida.splice(indice, 0, id);
  return saida;
}

function ajustarAoAlcance(ordem: readonly string[], aoAlcance: readonly IdDoBloco[]): IdDoBloco[] {
  const alcance = new Set(aoAlcance);
  let lista: IdDoBloco[] = [];
  for (const id of ordem) {
    if (ehIdDeBloco(id) && alcance.has(id) && !lista.includes(id)) lista.push(id);
  }
  for (const id of IDS_DOS_BLOCOS) {
    if (alcance.has(id) && !lista.includes(id)) lista = inserirNaPosicaoPadrao(lista, id);
  }
  return lista;
}

/** A regra da §5.5, inteira. */
export function ordemEfetiva(
  aoAlcance: readonly IdDoBloco[],
  preferencias: { ordem: readonly string[]; escondidos: readonly string[] } | null,
): RascunhoDeOrdem & { visiveis: IdDoBloco[] } {
  const ordem = ajustarAoAlcance(preferencias?.ordem ?? [], aoAlcance);
  const naOrdem = new Set(ordem);
  const escondidos = (preferencias?.escondidos ?? []).filter(
    (id): id is IdDoBloco => ehIdDeBloco(id) && naOrdem.has(id),
  ).filter((id, i, todos) => todos.indexOf(id) === i);
  const esconder = new Set(escondidos);
  return { ordem, escondidos, visiveis: ordem.filter((id) => !esconder.has(id)) };
}

/** Subir (−1) ou descer (+1) um bloco — a alternativa de teclado ao arraste (§8.6). */
export function moverBloco(ordem: readonly IdDoBloco[], id: IdDoBloco, delta: -1 | 1): IdDoBloco[] {
  const i = ordem.indexOf(id);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= ordem.length) return [...ordem];
  const saida = [...ordem];
  [saida[i], saida[j]] = [saida[j]!, saida[i]!];
  return saida;
}

/** Ordem e visibilidade do padrão (§5.5). NÃO mexe em recolhidos. */
export function restaurarPadrao(aoAlcance: readonly IdDoBloco[]): RascunhoDeOrdem {
  return { ordem: ajustarAoAlcance([], aoAlcance), escondidos: [] };
}

/** A forma do `check` da 0072: `^[a-z][a-z_]{0,39}$`. */
export function idDeBlocoValido(id: string): boolean {
  return /^[a-z][a-z_]{0,39}$/.test(id);
}

function limpar(ids: readonly string[]): string[] {
  return ids.filter((id, i) => idDeBlocoValido(id) && ids.indexOf(id) === i).slice(0, 40);
}

/** O que vai para o banco no Concluir (§5.5). */
export function paraGravar(rascunho: RascunhoDeOrdem): { ordem: string[]; escondidos: string[] } {
  return { ordem: limpar(rascunho.ordem), escondidos: limpar(rascunho.escondidos) };
}

/** Os recolhidos que valem: id conhecido e ao alcance. */
export function recolhidosValidos(recolhidos: readonly string[], aoAlcance: readonly IdDoBloco[]): IdDoBloco[] {
  const alcance = new Set(aoAlcance);
  return limpar(recolhidos).filter((id): id is IdDoBloco => ehIdDeBloco(id) && alcance.has(id));
}

/**
 * Outro aparelho gravou (§5.5): fora do modo Personalizar a preferência nova
 * entra; DENTRO dele o rascunho de quem edita fica — só o alcance é ajustado
 * (Review Focus 5).
 */
export function reconciliarRascunho(
  rascunho: RascunhoDeOrdem | null,
  salvo: RascunhoDeOrdem,
  emEdicao: boolean,
  aoAlcance: readonly IdDoBloco[],
): RascunhoDeOrdem {
  if (!emEdicao || rascunho === null) return salvo;
  const ordem = ajustarAoAlcance(rascunho.ordem, aoAlcance);
  return { ordem, escondidos: rascunho.escondidos.filter((id) => ordem.includes(id)) };
}

/** Os estados globais da página (§9.4, §9.5). */
export function layoutDoPainel(e: {
  vinculoPendente: boolean;
  aoAlcance: readonly IdDoBloco[];
  modulosDaFaixa: readonly ModuloDoHoje[];
  visiveis: readonly IdDoBloco[];
}): { mostrarFaixa: boolean; mostrarLancar: boolean; mostrarPersonalizar: boolean; todosEscondidos: boolean } {
  if (e.vinculoPendente) {
    return { mostrarFaixa: false, mostrarLancar: false, mostrarPersonalizar: false, todosEscondidos: false };
  }
  return {
    mostrarFaixa: e.modulosDaFaixa.length > 0,
    mostrarLancar: e.aoAlcance.length === 1,
    mostrarPersonalizar: e.aoAlcance.length >= 2,
    todosEscondidos: e.aoAlcance.length > 0 && e.visiveis.length === 0,
  };
}

/** O link do título e do número-líder — só quando o cargo vê a rota de destino (§5.3). */
export function linkDoBloco(bloco: DefinicaoDeBloco, vinculo: VinculoParaModulo, vinculoPendente: boolean): string | null {
  if (vinculoPendente) return null;
  return podeVerModulo(vinculo, bloco.moduloDoDestino) ? bloco.destino : null;
}
