import { IDS_DO_HOJE, IDS_POR_MODULO } from './tipos';
import type {
  CentroOrcado,
  Comparacao,
  EstagioAberto,
  FluxoDeCaixaDoPainel,
  FluxoDoMes,
  GastoPorSetorDoBanco,
  IdDoItemDoHoje,
  ItemDoHoje,
  MesComercial,
  MesDeFaturamento,
  MesDeSuporte,
  MesDeVendas,
  OrcadoVersusRealizado,
  PlacarDoDia,
  PreferenciasDoPainel,
  ResumoComercial,
  ResumoDeContas,
  ResumoDeContratos,
  ResumoDeFaturamento,
  ResumoDeSuporte,
  ResumoDeVendas,
  TotaisDoMes,
  TotaisDoPainel,
} from './tipos';

/**
 * OS LEITORES do `jsonb` do Painel (spec 2026-09-26-painel-novo §6 e §8.1).
 *
 * 🔴 As dez RPCs chegam `unknown` (`types/database.ts`) e SÓ saem daqui com
 * tipo do app — nenhum `as` sobre retorno de RPC existe no Painel, e a sonda de
 * compilação do fecho (`docs/HARNESS.md` §4) não tem o que remover.
 *
 * Recusar é a regra: chave ausente, tipo errado, centavo fracionado, id do Hoje
 * de outro módulo ou repetido — tudo vira `ErroDeFormaDoPainel`, que o hook
 * trata como erro do bloco. Um objeto meio montado viraria "R$ 0,00" pintado
 * como fato (R5).
 */
export class ErroDeFormaDoPainel extends Error {
  readonly caminho: string;
  constructor(caminho: string, esperado: string) {
    super(`resposta do Painel fora da forma em ${caminho}: esperava ${esperado}`);
    this.name = 'ErroDeFormaDoPainel';
    this.caminho = caminho;
  }
}

type Objeto = Record<string, unknown>;

function ehObjeto(v: unknown): v is Objeto {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function objeto(v: unknown, c: string): Objeto {
  if (!ehObjeto(v)) throw new ErroDeFormaDoPainel(c, 'um objeto');
  return v;
}

function campo(o: Objeto, chave: string, c: string): unknown {
  if (!(chave in o)) throw new ErroDeFormaDoPainel(`${c}.${chave}`, 'a chave presente');
  return o[chave];
}

function lista(v: unknown, c: string): unknown[] {
  if (!Array.isArray(v)) throw new ErroDeFormaDoPainel(c, 'uma lista');
  return v;
}

/** Inteiro seguro. Aceita o texto de dígitos do `bigint` serializado (e o converte). */
function inteiro(v: unknown, c: string): number {
  if (typeof v === 'number' && Number.isSafeInteger(v)) return v;
  if (typeof v === 'string' && /^-?\d+$/.test(v)) {
    const n = Number(v);
    if (Number.isSafeInteger(n)) return n;
  }
  throw new ErroDeFormaDoPainel(c, 'um inteiro');
}

function data(v: unknown, c: string): string {
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
  throw new ErroDeFormaDoPainel(c, 'uma data AAAA-MM-DD');
}

function texto(v: unknown, c: string): string {
  if (typeof v === 'string') return v;
  throw new ErroDeFormaDoPainel(c, 'um texto');
}

function booleano(v: unknown, c: string): boolean {
  if (typeof v === 'boolean') return v;
  throw new ErroDeFormaDoPainel(c, 'um booleano');
}

function textoOuNulo(v: unknown, c: string): string | null {
  return v === null ? null : texto(v, c);
}

function dataOuNula(v: unknown, c: string): string | null {
  return v === null ? null : data(v, c);
}

function inteiroOuNulo(v: unknown, c: string): number | null {
  return v === null ? null : inteiro(v, c);
}

const int = (o: Objeto, k: string, c: string) => inteiro(campo(o, k, c), `${c}.${k}`);
const dt = (o: Objeto, k: string, c: string) => data(campo(o, k, c), `${c}.${k}`);

function lerTotaisDoMes(v: unknown, c: string): TotaisDoMes {
  const o = objeto(v, c);
  return { receita_cent: int(o, 'receita_cent', c), despesa_cent: int(o, 'despesa_cent', c), saldo_cent: int(o, 'saldo_cent', c) };
}

function lerComparacao<M>(v: unknown, c: string, lerM: (x: unknown, c: string) => M): Comparacao<M> {
  if (v === null) return null;
  const o = objeto(v, c);
  return {
    de: dt(o, 'de', c),
    ate: dt(o, 'ate', c),
    anterior_de: dt(o, 'anterior_de', c),
    anterior_ate: dt(o, 'anterior_ate', c),
    atual: lerM(campo(o, 'atual', c), `${c}.atual`),
    anterior: lerM(campo(o, 'anterior', c), `${c}.anterior`),
  };
}

const IDS: ReadonlySet<string> = new Set(IDS_DO_HOJE);

function ehIdDoHoje(v: string): v is IdDoItemDoHoje {
  return IDS.has(v);
}

function lerItem(v: unknown, c: string): ItemDoHoje {
  const o = objeto(v, c);
  const id = texto(campo(o, 'id', c), `${c}.id`);
  if (!ehIdDoHoje(id)) throw new ErroDeFormaDoPainel(`${c}.id`, 'um dos 18 tipos do Hoje');
  return {
    id,
    quantidade: int(o, 'quantidade', c),
    valor_cent: inteiroOuNulo(campo(o, 'valor_cent', c), `${c}.valor_cent`),
    referencia: dataOuNula(campo(o, 'referencia', c), `${c}.referencia`),
  };
}

/**
 * `pendencias` (§5.4): SÓ ids do módulo, sem repetição, e TODOS os obrigatórios
 * presentes — inclusive com quantidade 0 (é o que deixa a faixa ver o "resolvido").
 */
function lerPendencias(
  v: unknown,
  c: string,
  permitidos: readonly IdDoItemDoHoje[],
  obrigatorios: readonly IdDoItemDoHoje[],
): ItemDoHoje[] {
  const itens = lista(v, c).map((x, i) => lerItem(x, `${c}[${i}]`));
  const vistos = new Set<string>();
  for (const i of itens) {
    if (!permitidos.includes(i.id)) throw new ErroDeFormaDoPainel(`${c}.${i.id}`, 'um tipo deste módulo');
    if (vistos.has(i.id)) throw new ErroDeFormaDoPainel(`${c}.${i.id}`, 'um tipo só uma vez');
    vistos.add(i.id);
  }
  for (const id of obrigatorios) {
    if (!vistos.has(id)) throw new ErroDeFormaDoPainel(`${c}.${id}`, 'o tipo presente');
  }
  return itens;
}

export function lerGastoPorSetor(v: unknown, c = 'gasto_por_setor'): GastoPorSetorDoBanco {
  const o = objeto(v, c);
  return {
    total_cent: int(o, 'total_cent', c),
    linhas: lista(campo(o, 'linhas', c), `${c}.linhas`).map((x, i) => {
      const l = objeto(x, `${c}.linhas[${i}]`);
      return {
        setor_id: textoOuNulo(campo(l, 'setor_id', `${c}.linhas[${i}]`), `${c}.linhas[${i}].setor_id`),
        total_cent: int(l, 'total_cent', `${c}.linhas[${i}]`),
      };
    }),
  };
}

export function lerTotaisDoPainel(v: unknown): TotaisDoPainel {
  const c = 'totais_do_painel';
  const o = objeto(v, c);
  const mes = objeto(campo(o, 'mes', c), `${c}.mes`);
  const serie = campo(o, 'serie', c);
  const projecao = campo(o, 'projecao', c);
  const ano = campo(o, 'ano', c);
  const porSetor = campo(o, 'por_setor', c);
  return {
    competencia: dt(o, 'competencia', c),
    hoje: dt(o, 'hoje', c),
    mes: { ...lerTotaisDoMes(mes, `${c}.mes`), quantidade: int(mes, 'quantidade', `${c}.mes`) },
    comparacao: lerComparacao(campo(o, 'comparacao', c), `${c}.comparacao`, lerTotaisDoMes),
    ano: ano === null ? null : lerTotaisDoMes(ano, `${c}.ano`),
    serie: serie === null ? null : lista(serie, `${c}.serie`).map((x, i) => {
      const p = objeto(x, `${c}.serie[${i}]`);
      const mesRef = texto(campo(p, 'mes_ref', `${c}.serie[${i}]`), `${c}.serie[${i}].mes_ref`);
      if (!/^\d{4}-\d{2}$/.test(mesRef)) throw new ErroDeFormaDoPainel(`${c}.serie[${i}].mes_ref`, 'AAAA-MM');
      return { mes_ref: mesRef, entradas_cent: int(p, 'entradas_cent', `${c}.serie[${i}]`), saidas_cent: int(p, 'saidas_cent', `${c}.serie[${i}]`) };
    }),
    por_setor: porSetor === null ? null : lerGastoPorSetor(porSetor, `${c}.por_setor`),
    projecao: projecao === null ? null : (() => {
      const p = objeto(projecao, `${c}.projecao`);
      return {
        a_receber_cent: int(p, 'a_receber_cent', `${c}.projecao`),
        a_pagar_cent: int(p, 'a_pagar_cent', `${c}.projecao`),
        saldo_projetado_cent: int(p, 'saldo_projetado_cent', `${c}.projecao`),
      };
    })(),
  };
}

function lerFluxoDoMes(v: unknown, c: string): FluxoDoMes {
  const o = objeto(v, c);
  return { entradas_cent: int(o, 'entradas_cent', c), saidas_cent: int(o, 'saidas_cent', c), saldo_cent: int(o, 'saldo_cent', c) };
}

/**
 * `fluxo_de_caixa_do_painel` (0074): o hero. A parte que o cargo nao alcanca
 * (`ano`, `serie`, `a_realizar`) e a `comparacao` do mes futuro chegam `null`;
 * chave ausente, tipo errado e centavo fracionado viram `ErroDeFormaDoPainel`.
 */
export function lerFluxoDeCaixaDoPainel(v: unknown): FluxoDeCaixaDoPainel {
  const c = 'fluxo_de_caixa_do_painel';
  const o = objeto(v, c);
  const ano = campo(o, 'ano', c);
  const serie = campo(o, 'serie', c);
  const aRealizar = campo(o, 'a_realizar', c);
  return {
    competencia: dt(o, 'competencia', c),
    hoje: dt(o, 'hoje', c),
    mes: lerFluxoDoMes(campo(o, 'mes', c), `${c}.mes`),
    comparacao: lerComparacao(campo(o, 'comparacao', c), `${c}.comparacao`, lerFluxoDoMes),
    ano: ano === null ? null : lerFluxoDoMes(ano, `${c}.ano`),
    serie: serie === null ? null : lista(serie, `${c}.serie`).map((x, i) => {
      const p = objeto(x, `${c}.serie[${i}]`);
      const mesRef = texto(campo(p, 'mes_ref', `${c}.serie[${i}]`), `${c}.serie[${i}].mes_ref`);
      if (!/^\d{4}-\d{2}$/.test(mesRef)) throw new ErroDeFormaDoPainel(`${c}.serie[${i}].mes_ref`, 'AAAA-MM');
      return { mes_ref: mesRef, entradas_cent: int(p, 'entradas_cent', `${c}.serie[${i}]`), saidas_cent: int(p, 'saidas_cent', `${c}.serie[${i}]`) };
    }),
    a_realizar: aRealizar === null ? null : (() => {
      const p = objeto(aRealizar, `${c}.a_realizar`);
      return {
        a_receber_cent: int(p, 'a_receber_cent', `${c}.a_realizar`),
        a_pagar_cent: int(p, 'a_pagar_cent', `${c}.a_realizar`),
        previsto_cent: int(p, 'previsto_cent', `${c}.a_realizar`),
      };
    })(),
  };
}

function lerCentro(v: unknown, c: string): CentroOrcado {
  const o = objeto(v, c);
  return {
    setor_id: textoOuNulo(campo(o, 'setor_id', c), `${c}.setor_id`),
    orcado_cent: int(o, 'orcado_cent', c),
    realizado_cent: int(o, 'realizado_cent', c),
    meta_cent: int(o, 'meta_cent', c),
    alcancado_cent: int(o, 'alcancado_cent', c),
  };
}

export function lerOrcadoVersusRealizado(v: unknown): OrcadoVersusRealizado {
  const c = 'orcado_versus_realizado';
  const o = objeto(v, c);
  return {
    orcado_cent: int(o, 'orcado_cent', c),
    realizado_cent: int(o, 'realizado_cent', c),
    meta_cent: int(o, 'meta_cent', c),
    alcancado_cent: int(o, 'alcancado_cent', c),
    centros: lista(campo(o, 'centros', c), `${c}.centros`).map((x, i) => lerCentro(x, `${c}.centros[${i}]`)),
  };
}

export function lerResumoDeContas(v: unknown): ResumoDeContas {
  const c = 'resumo_de_contas';
  const o = objeto(v, c);
  const posicao = objeto(campo(o, 'posicao', c), `${c}.posicao`);
  const projecao = objeto(campo(o, 'projecao', c), `${c}.projecao`);
  return {
    hoje: dt(o, 'hoje', c),
    posicao: {
      efetivado_cent: int(posicao, 'efetivado_cent', `${c}.posicao`),
      projetado_cent: int(posicao, 'projetado_cent', `${c}.posicao`),
      contas: lista(campo(posicao, 'contas', `${c}.posicao`), `${c}.posicao.contas`).map((x, i) => {
        const k = `${c}.posicao.contas[${i}]`;
        const l = objeto(x, k);
        return {
          conta_id: texto(campo(l, 'conta_id', k), `${k}.conta_id`),
          nome: texto(campo(l, 'nome', k), `${k}.nome`),
          tipo: texto(campo(l, 'tipo', k), `${k}.tipo`),
          efetivado_cent: int(l, 'efetivado_cent', k),
          projetado_cent: int(l, 'projetado_cent', k),
          entra_no_total: booleano(campo(l, 'entra_no_total', k), `${k}.entra_no_total`),
        };
      }),
    },
    projecao: {
      semanas: lista(campo(projecao, 'semanas', `${c}.projecao`), `${c}.projecao.semanas`).map((x, i) => {
        const k = `${c}.projecao.semanas[${i}]`;
        const s = objeto(x, k);
        return { inicio: dt(s, 'inicio', k), entradas_cent: int(s, 'entradas_cent', k), saidas_cent: int(s, 'saidas_cent', k), saldo_cent: int(s, 'saldo_cent', k) };
      }),
      primeira_negativa: dataOuNula(campo(projecao, 'primeira_negativa', `${c}.projecao`), `${c}.projecao.primeira_negativa`),
    },
    proximos: lista(campo(o, 'proximos', c), `${c}.proximos`).map((x, i) => {
      const k = `${c}.proximos[${i}]`;
      const p = objeto(x, k);
      const tipo = texto(campo(p, 'tipo', k), `${k}.tipo`);
      if (tipo !== 'entrada' && tipo !== 'saida') throw new ErroDeFormaDoPainel(`${k}.tipo`, "'entrada' ou 'saida'");
      return {
        transacao_id: texto(campo(p, 'transacao_id', k), `${k}.transacao_id`),
        tipo,
        descricao: texto(campo(p, 'descricao', k), `${k}.descricao`),
        data: dt(p, 'data', k),
        saldo_cent: int(p, 'saldo_cent', k),
      };
    }),
    conciliacoes_abertas: lista(campo(o, 'conciliacoes_abertas', c), `${c}.conciliacoes_abertas`).map((x, i) => {
      const k = `${c}.conciliacoes_abertas[${i}]`;
      const l = objeto(x, k);
      return { conta_id: texto(campo(l, 'conta_id', k), `${k}.conta_id`), nome: texto(campo(l, 'nome', k), `${k}.nome`), data_referencia: dt(l, 'data_referencia', k) };
    }),
    pendencias: lerPendencias(campo(o, 'pendencias', c), `${c}.pendencias`, IDS_POR_MODULO.contas, IDS_POR_MODULO.contas),
  };
}

const ESTAGIOS_ABERTOS: readonly EstagioAberto[] = ['lead', 'qualificado', 'proposta'];

function lerMesComercial(v: unknown, c: string): MesComercial {
  const o = objeto(v, c);
  return { ganhos_quantidade: int(o, 'ganhos_quantidade', c), ganhos_valor_cent: int(o, 'ganhos_valor_cent', c), perdidos_quantidade: int(o, 'perdidos_quantidade', c) };
}

export function lerResumoComercial(v: unknown): ResumoComercial {
  const c = 'resumo_comercial';
  const o = objeto(v, c);
  const funil = lista(campo(o, 'funil', c), `${c}.funil`).map((x, i) => {
    const k = `${c}.funil[${i}]`;
    const f = objeto(x, k);
    const estagio = texto(campo(f, 'estagio', k), `${k}.estagio`);
    if (estagio !== ESTAGIOS_ABERTOS[i]) throw new ErroDeFormaDoPainel(`${k}.estagio`, `'${ESTAGIOS_ABERTOS[i] ?? '—'}'`);
    return { estagio: ESTAGIOS_ABERTOS[i]!, quantidade: int(f, 'quantidade', k), valor_cent: int(f, 'valor_cent', k) };
  });
  if (funil.length !== 3) throw new ErroDeFormaDoPainel(`${c}.funil`, 'os três estágios abertos');
  const emAberto = objeto(campo(o, 'em_aberto', c), `${c}.em_aberto`);
  return {
    hoje: dt(o, 'hoje', c),
    competencia: dt(o, 'competencia', c),
    funil,
    em_aberto: { quantidade: int(emAberto, 'quantidade', `${c}.em_aberto`), valor_cent: int(emAberto, 'valor_cent', `${c}.em_aberto`) },
    mes: lerMesComercial(campo(o, 'mes', c), `${c}.mes`),
    comparacao: lerComparacao(campo(o, 'comparacao', c), `${c}.comparacao`, lerMesComercial),
    pendencias: lerPendencias(campo(o, 'pendencias', c), `${c}.pendencias`, IDS_POR_MODULO.comercial, IDS_POR_MODULO.comercial),
  };
}

function lerMesDeVendas(v: unknown, c: string): MesDeVendas {
  const o = objeto(v, c);
  return { aprovados_quantidade: int(o, 'aprovados_quantidade', c), aprovados_valor_cent: int(o, 'aprovados_valor_cent', c), comissoes_cent: int(o, 'comissoes_cent', c) };
}

export function lerResumoDeVendas(v: unknown): ResumoDeVendas {
  const c = 'resumo_de_vendas';
  const o = objeto(v, c);
  return {
    hoje: dt(o, 'hoje', c),
    competencia: dt(o, 'competencia', c),
    mes: lerMesDeVendas(campo(o, 'mes', c), `${c}.mes`),
    comparacao: lerComparacao(campo(o, 'comparacao', c), `${c}.comparacao`, lerMesDeVendas),
    pendencias: lerPendencias(campo(o, 'pendencias', c), `${c}.pendencias`, IDS_POR_MODULO.vendas, IDS_POR_MODULO.vendas),
  };
}

export function lerResumoDeContratos(v: unknown): ResumoDeContratos {
  const c = 'resumo_de_contratos';
  const o = objeto(v, c);
  const vig = objeto(campo(o, 'vigentes', c), `${c}.vigentes`);
  const av = objeto(campo(o, 'a_vencer_90', c), `${c}.a_vencer_90`);
  return {
    hoje: dt(o, 'hoje', c),
    vigentes: { quantidade: int(vig, 'quantidade', `${c}.vigentes`), recorrente_cent: int(vig, 'recorrente_cent', `${c}.vigentes`) },
    a_vencer_90: {
      quantidade: int(av, 'quantidade', `${c}.a_vencer_90`),
      recorrente_cent: int(av, 'recorrente_cent', `${c}.a_vencer_90`),
      contratos: lista(campo(av, 'contratos', `${c}.a_vencer_90`), `${c}.a_vencer_90.contratos`).map((x, i) => {
        const k = `${c}.a_vencer_90.contratos[${i}]`;
        const l = objeto(x, k);
        return {
          contrato_id: texto(campo(l, 'contrato_id', k), `${k}.contrato_id`),
          numero: inteiroOuNulo(campo(l, 'numero', k), `${k}.numero`),
          titulo: texto(campo(l, 'titulo', k), `${k}.titulo`),
          data_fim: dt(l, 'data_fim', k),
          dias: int(l, 'dias', k),
        };
      }),
    },
    pendencias: lerPendencias(campo(o, 'pendencias', c), `${c}.pendencias`, IDS_POR_MODULO.contratos, IDS_POR_MODULO.contratos),
  };
}

function lerMesDeFaturamento(v: unknown, c: string): MesDeFaturamento {
  const o = objeto(v, c);
  return { faturado_cent: int(o, 'faturado_cent', c), faturas_quantidade: int(o, 'faturas_quantidade', c) };
}

function lerQuantidadeValor(v: unknown, c: string): { quantidade: number; valor_cent: number } {
  const o = objeto(v, c);
  return { quantidade: int(o, 'quantidade', c), valor_cent: int(o, 'valor_cent', c) };
}

export function lerResumoDeFaturamento(v: unknown): ResumoDeFaturamento {
  const c = 'resumo_de_faturamento';
  const o = objeto(v, c);
  const aFaturarBruto = campo(o, 'a_faturar', c);
  const horasBruto = campo(o, 'horas', c);
  const aFaturar = aFaturarBruto === null ? null : (() => {
    const a = objeto(aFaturarBruto, `${c}.a_faturar`);
    const ate = objeto(campo(a, 'ate_fim_do_mes_corrente', `${c}.a_faturar`), `${c}.a_faturar.ate_fim_do_mes_corrente`);
    return {
      mes: lerQuantidadeValor(campo(a, 'mes', `${c}.a_faturar`), `${c}.a_faturar.mes`),
      anteriores: lerQuantidadeValor(campo(a, 'anteriores', `${c}.a_faturar`), `${c}.a_faturar.anteriores`),
      ate_fim_do_mes_corrente: {
        ...lerQuantidadeValor(ate, `${c}.a_faturar.ate_fim_do_mes_corrente`),
        mais_antigo: dataOuNula(campo(ate, 'mais_antigo', `${c}.a_faturar.ate_fim_do_mes_corrente`), `${c}.a_faturar.ate_fim_do_mes_corrente.mais_antigo`),
      },
    };
  })();
  const horas = horasBruto === null ? null : (() => {
    const h = objeto(horasBruto, `${c}.horas`);
    return {
      avulsos_minutos: int(h, 'avulsos_minutos', `${c}.horas`),
      excedente_minutos: int(h, 'excedente_minutos', `${c}.horas`),
      valor_cent: inteiroOuNulo(campo(h, 'valor_cent', `${c}.horas`), `${c}.horas.valor_cent`),
    };
  })();
  //  §5.4/§6.8: o item de parte gateada vem SE E SÓ SE a parte vem.
  const permitidos: IdDoItemDoHoje[] = [];
  if (aFaturar !== null) permitidos.push('faturamento.cobrancas_a_faturar');
  if (horas !== null) permitidos.push('faturamento.horas_a_faturar');
  return {
    hoje: dt(o, 'hoje', c),
    competencia: dt(o, 'competencia', c),
    mes: lerMesDeFaturamento(campo(o, 'mes', c), `${c}.mes`),
    comparacao: lerComparacao(campo(o, 'comparacao', c), `${c}.comparacao`, lerMesDeFaturamento),
    a_faturar: aFaturar,
    horas,
    pendencias: lerPendencias(campo(o, 'pendencias', c), `${c}.pendencias`, permitidos, permitidos),
  };
}

function lerMesDeSuporte(v: unknown, c: string): MesDeSuporte {
  const o = objeto(v, c);
  return { resolvidos_cumprido: int(o, 'resolvidos_cumprido', c), resolvidos_com_atraso: int(o, 'resolvidos_com_atraso', c) };
}

export function lerResumoDeSuporte(v: unknown): ResumoDeSuporte {
  const c = 'resumo_de_suporte';
  const o = objeto(v, c);
  const a = objeto(campo(o, 'abertos', c), `${c}.abertos`);
  const k = `${c}.abertos`;
  const abertos = {
    total: int(a, 'total', k),
    no_prazo: int(a, 'no_prazo', k),
    em_risco: int(a, 'em_risco', k),
    estourado: int(a, 'estourado', k),
    pausado: int(a, 'pausado', k),
    sem_responsavel: int(a, 'sem_responsavel', k),
  };
  //  §6.9: os quatro segmentos fecham o total; sem responsável é recorte DENTRO dele.
  if (abertos.no_prazo + abertos.em_risco + abertos.estourado + abertos.pausado !== abertos.total) {
    throw new ErroDeFormaDoPainel(`${k}.total`, 'a soma dos quatro segmentos');
  }
  return {
    hoje: dt(o, 'hoje', c),
    competencia: dt(o, 'competencia', c),
    abertos,
    mes: lerMesDeSuporte(campo(o, 'mes', c), `${c}.mes`),
    comparacao: lerComparacao(campo(o, 'comparacao', c), `${c}.comparacao`, lerMesDeSuporte),
    pendencias: lerPendencias(campo(o, 'pendencias', c), `${c}.pendencias`, IDS_POR_MODULO.suporte, IDS_POR_MODULO.suporte),
  };
}

function idsDoHoje(v: unknown, c: string): IdDoItemDoHoje[] {
  return lista(v, c).map((x, i) => {
    const id = texto(x, `${c}[${i}]`);
    if (!ehIdDoHoje(id)) throw new ErroDeFormaDoPainel(`${c}[${i}]`, 'um dos 18 tipos do Hoje');
    return id;
  });
}

/** O placar do dia (D21), como `registrar_placar_do_hoje` devolve. `null` = nenhum placar. */
export function lerPlacar(v: unknown): PlacarDoDia | null {
  if (v === null || v === undefined) return null;
  const c = 'placar_do_dia';
  const o = objeto(v, c);
  return { dia: dt(o, 'dia', c), vistas: idsDoHoje(campo(o, 'vistas', c), `${c}.vistas`), zeradas: idsDoHoje(campo(o, 'zeradas', c), `${c}.zeradas`) };
}

function textos(v: unknown, c: string): string[] {
  return lista(v, c).map((x, i) => texto(x, `${c}[${i}]`));
}

/** A linha de `preferencias_do_painel` (§7.1). Sem linha → `null` (o padrão). */
export function lerLinhaDePreferencias(v: unknown): PreferenciasDoPainel | null {
  if (v === null || v === undefined) return null;
  const c = 'preferencias_do_painel';
  const o = objeto(v, c);
  return {
    ordem: textos(campo(o, 'ordem', c), `${c}.ordem`),
    escondidos: textos(campo(o, 'escondidos', c), `${c}.escondidos`),
    recolhidos: textos(campo(o, 'recolhidos', c), `${c}.recolhidos`),
    placar_do_dia: lerPlacar(campo(o, 'placar_do_dia', c)),
    atualizado_em: texto(campo(o, 'atualizado_em', c), `${c}.atualizado_em`),
  };
}
