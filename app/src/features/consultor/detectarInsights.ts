/**
 * Detecção DETERMINÍSTICA de insights proativos do Consultor (Fase 5).
 *
 * Função PURA (sem React, sem I/O, sem IA): recebe os dados já agregados e
 * devolve candidatos a insight ordenados por relevância. O hook `useInsightProativo`
 * monta a entrada (dados do react-query) e aplica o gating de cadência; a redação
 * nunca passa pelo modelo — os números vêm direto dos dados reais.
 *
 * Reutiliza a lógica já existente e testada:
 * - `derivarInsights`/`taxaPoupanca` (features/analises/insights) → spike de categoria e taxa de poupança;
 * - `calcularProjecaoMeta` (lib/metas) + `textoProjecao` (features/metas/projecaoTexto) → meta atrasada;
 * - `classificarOrcamento`/`projetarGastoMes`/`diasNoMes` (lib/orcamento) → orçamento estourando/ritmo.
 */
import { formatBRL } from '../../lib/format';
import { classificarOrcamento, diasNoMes, projetarGastoMes } from '../../lib/orcamento';
import { calcularProjecaoMeta, metaEstaConcluida, type AporteBase } from '../../lib/metas';
import { derivarInsights } from '../analises/insights';
import type { GastoCategoriaAnalise, PontoMesAnalise } from '../analises/mock';
import { textoProjecao } from '../metas/projecaoTexto';
import type { DadosInsight, TipoInsight } from '../../types';

/** Orçamento do mês corrente (gasto vs. limite) por categoria de despesa. */
export type OrcamentoMes = {
  categoria_id: string;
  categoria_nome: string;
  limite: number;
  /** Gasto acumulado no mês ATÉ hoje (saídas efetivadas). */
  gasto: number;
  /** Nº de dias distintos com gasto no mês (distingue pontual de recorrente). */
  dias_com_gasto: number;
};

/** Meta reduzida ao necessário para os insights. */
export type MetaInsight = {
  id: string;
  nome: string;
  valor_alvo: number;
  prazo: string | null;
  status: 'ativa' | 'concluida' | 'arquivada';
  status_manual: 'ativa' | 'concluida' | 'arquivada' | null;
};

/** Entrada da detecção (tudo já agregado pelo hook; nada de React aqui). */
export type EntradaDeteccao = {
  /** Hoje em `YYYY-MM-DD` local (fuso Brasil). */
  hoje: string;
  /** Série mensal de Análises (para spike/poupança via derivarInsights). */
  meses: PontoMesAnalise[];
  /** Gasto por categoria mês corrente vs. anterior (para spike). */
  categoriasAnalise: GastoCategoriaAnalise[];
  /** Orçamentos do mês corrente com gasto acumulado. */
  orcamentosMes: OrcamentoMes[];
  /** Metas do usuário. */
  metas: MetaInsight[];
  /** Aportes (todos) — agrupados por meta internamente. */
  aportes: { meta_id: string; valor: number; data: string }[];
};

/** Um candidato a insight (antes do gating de cadência). */
export type InsightCandidato = {
  tipo: TipoInsight;
  /** Identidade estável p/ dedupe/cooldown: `tipo:sujeito:mes`. */
  chave: string;
  texto: string;
  dados: DadosInsight;
  /** Quanto maior, mais prioritário (usado no ranking). */
  severidade: number;
  /** Pergunta pré-montada para a ponte "Perguntar sobre isso". */
  acaoChat?: string;
};

function diaDoMes(hoje: string): number {
  return Number(hoje.slice(8, 10));
}

function frasesFaltamDias(diasRestantes: number): string {
  if (diasRestantes <= 0) return 'e hoje é o último dia do mês';
  if (diasRestantes === 1) return 'e falta 1 dia no mês';
  return `e faltam ${diasRestantes} dias no mês`;
}

/** Orçamento estourado ou quase (flagship) + projeção de ritmo. */
function insightsOrcamento(entrada: EntradaDeteccao, mesAtual: string): InsightCandidato[] {
  const out: InsightCandidato[] = [];
  const dia = diaDoMes(entrada.hoje);
  const totalDias = diasNoMes(entrada.hoje);
  const diasRestantes = Math.max(totalDias - dia, 0);

  for (const o of entrada.orcamentosMes) {
    const c = classificarOrcamento(o.gasto, o.limite);
    if (!c.temLimite) continue;

    // 1) Estourado ou quase no limite (flagship).
    if (c.excedeu || c.quaseNoLimite) {
      // No "quase", exibe o % truncado e capado em 99 — nunca anuncia 100% com saldo restante.
      const pctQuase = Math.min(Math.floor(c.razao * 100), 99);
      const texto = c.excedeu
        ? `Você estourou o orçamento de ${o.categoria_nome} em ${formatBRL(c.excedente)} — gastou ${formatBRL(o.gasto)} de ${formatBRL(o.limite)}.`
        : `Você já usou ${pctQuase}% do orçamento de ${o.categoria_nome} ${frasesFaltamDias(diasRestantes)}. Restam ${formatBRL(c.restante)}.`;
      out.push({
        tipo: 'orcamento_estourando',
        chave: `orcamento_estourando:${o.categoria_id}:${mesAtual}`,
        texto,
        dados: {
          icone: 'triangle-alert',
          tom: 'negative',
          categoria: o.categoria_nome,
          percentual_usado: c.percentualUsado,
          restante: c.restante,
          excedente: c.excedente,
          dias_restantes: diasRestantes,
        },
        severidade: c.excedeu ? 100 + Math.min((c.razao - 1) * 20, 20) : 60 + (c.razao - 0.85) * 100,
        acaoChat: `Como faço pra segurar os gastos de ${o.categoria_nome} este mês?`,
      });
      continue; // não emite também o "ritmo" para a mesma categoria
    }

    // 2) Ritmo do mês projeta estourar. Só quando: (a) passou ~metade do mês
    //    (projeção cedo é instável) e (b) o gasto é RECORRENTE — espalhado por
    //    >=3 dias distintos — para não extrapolar linearmente um gasto pontual
    //    (aluguel/fatura no dia 1 projetaria um valor absurdo).
    if (dia >= totalDias * 0.5 && o.gasto > 0 && o.dias_com_gasto >= 3) {
      const projecao = projetarGastoMes(o.gasto, dia, totalDias);
      if (projecao > o.limite) {
        out.push({
          tipo: 'ritmo_orcamento',
          chave: `ritmo_orcamento:${o.categoria_id}:${mesAtual}`,
          texto: `No ritmo atual, você fecha ${o.categoria_nome} em ${formatBRL(projecao)} — acima do teto de ${formatBRL(o.limite)}.`,
          dados: {
            icone: 'trending-up',
            tom: 'negative',
            categoria: o.categoria_nome,
            projecao: Math.round(projecao * 100) / 100,
            limite: o.limite,
          },
          severidade: 50 + Math.min((projecao / o.limite - 1) * 30, 25),
          acaoChat: `O que posso cortar pra não estourar ${o.categoria_nome}?`,
        });
      }
    }
  }
  return out;
}

/** Meta ativa com prazo cuja projeção não cabe no prazo. */
function insightsMeta(entrada: EntradaDeteccao): InsightCandidato[] {
  const out: InsightCandidato[] = [];
  const aportesPorMeta = new Map<string, AporteBase[]>();
  for (const a of entrada.aportes) {
    const lista = aportesPorMeta.get(a.meta_id) ?? [];
    lista.push({ valor: a.valor, data: a.data });
    aportesPorMeta.set(a.meta_id, lista);
  }

  for (const m of entrada.metas) {
    if (m.status === 'arquivada' || !m.prazo) continue;
    const proj = calcularProjecaoMeta(aportesPorMeta.get(m.id) ?? [], m.valor_alvo, {
      prazo: m.prazo,
      referencia: entrada.hoje,
    });
    // Mesmo critério de "concluída" dos cards — meta concluída não atrasa.
    if (metaEstaConcluida(m, proj.concluida)) continue;
    if (proj.dentroDoPrazo !== false) continue; // só o que está fora do prazo
    out.push({
      tipo: 'meta_atrasada',
      chave: `meta_atrasada:${m.id}`,
      texto: `Meta "${m.nome}": ${textoProjecao(proj).texto}`,
      dados: {
        icone: 'target',
        tom: 'negative',
        meta: m.nome,
        valor_restante: proj.valorRestante,
      },
      severidade: 65,
      acaoChat: `Quanto preciso aportar por mês pra bater a meta ${m.nome} no prazo?`,
    });
  }
  return out;
}

/**
 * Spike de categoria e taxa de poupança caindo — reusando derivarInsights.
 * `derivarInsights`/`useAnalisesData` descrevem o ÚLTIMO mês COM transação. Só
 * emitimos quando esse mês é o CORRENTE (senão rotularíamos dado antigo como
 * novidade) e já passou ~metade do mês (comparar mês parcial com o anterior cheio
 * dá falso alarme cedo). A chave usa o mês REAL dos dados (= mesAtual aqui) para o
 * cooldown não suprimir um spike genuinamente novo mais adiante.
 */
function insightsAnalise(entrada: EntradaDeteccao, mesAtual: string): InsightCandidato[] {
  const out: InsightCandidato[] = [];
  const mesDados = entrada.meses.at(-1)?.mes;
  const dia = diaDoMes(entrada.hoje);
  const totalDias = diasNoMes(entrada.hoje);
  if (!mesDados || mesDados !== mesAtual || dia < totalDias * 0.5) return out;

  const derivados = derivarInsights({ meses: entrada.meses, categorias: entrada.categoriasAnalise });

  const spike = derivados.find((i) => i.id === 'maior-aumento');
  if (spike) {
    out.push({
      tipo: 'spike',
      chave: `spike:${mesDados}`,
      texto: spike.texto,
      dados: { icone: spike.icone, tom: spike.tom },
      severidade: 45,
      acaoChat: 'Por que meus gastos subiram tanto nessa categoria?',
    });
  }

  // Só é insight quando a poupança CAIU (tom negative); mês bom não vira alerta.
  const poupanca = derivados.find((i) => i.id === 'taxa-poupanca');
  if (poupanca && poupanca.tom === 'negative') {
    out.push({
      tipo: 'poupanca',
      chave: `poupanca:${mesDados}`,
      texto: poupanca.texto,
      dados: { icone: poupanca.icone, tom: poupanca.tom },
      severidade: 40,
      acaoChat: 'Como posso melhorar minha taxa de poupança?',
    });
  }
  return out;
}

/**
 * Detecta e ORDENA (mais relevante primeiro) os candidatos a insight proativo.
 * O hook aplica o cooldown por `chave` e escolhe o topo elegível; sem candidatos
 * (usuário novo/sem base) devolve `[]` e a aba não mostra nada.
 */
export function detectarInsights(entrada: EntradaDeteccao): InsightCandidato[] {
  const mesAtual = entrada.hoje.slice(0, 7);
  const candidatos = [
    ...insightsOrcamento(entrada, mesAtual),
    ...insightsMeta(entrada),
    ...insightsAnalise(entrada, mesAtual),
  ];
  return candidatos.sort((a, b) => b.severidade - a.severidade);
}
