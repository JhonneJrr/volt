/**
 * Lógica pura de metas — ritmo de aporte e projeção de conclusão.
 *
 * Funções puras e tipadas, sem React nem acesso a rede: recebem aportes/alvo e
 * devolvem os números que a aba Metas exibe como texto ("no ritmo atual, conclui
 * em ~nov/2026") e que o gráfico `ProjecaoMeta` usa para desenhar a projeção.
 *
 * Datas no formato `YYYY-MM-DD` são interpretadas em horário LOCAL para evitar o
 * deslocamento de fuso de `new Date('2026-07-10')` (lido como UTC e, em UTC-3,
 * voltando um dia).
 */

/** Um aporte reduzido ao mínimo necessário para os cálculos. */
export type AporteBase = {
  /** Valor do depósito (R$). Valores não-finitos são ignorados. */
  valor: number;
  /** Data do aporte no formato `YYYY-MM-DD`. */
  data: string;
};

/** Ponto da série de aportes acumulados, pronto para o gráfico. */
export type PontoAcumulado = {
  /** Data do ponto (`YYYY-MM-DD`). */
  data: string;
  /** Soma de todos os aportes até esta data (inclusive). */
  acumulado: number;
};

/** Resultado da projeção de uma meta a partir dos seus aportes. */
export type ProjecaoMetaResultado = {
  /** Soma de todos os aportes válidos (R$). */
  valorAtual: number;
  /** Alvo saneado (nunca negativo). */
  valorAlvo: number;
  /** Quanto ainda falta para o alvo (R$, nunca negativo). */
  valorRestante: number;
  /** Fração concluída (0–1; pode passar de 1 se aportou além do alvo). */
  percentual: number;
  /** `true` quando o valor atual já alcançou/ultrapassou o alvo. */
  concluida: boolean;
  /** Ritmo médio de aporte por mês (R$/mês); `null` quando não é estimável. */
  ritmoMensal: number | null;
  /** Meses estimados até concluir no ritmo atual; `null` se não estimável. */
  mesesRestantes: number | null;
  /** Data estimada de conclusão (`YYYY-MM-DD`); `null` se concluída ou sem ritmo. */
  dataConclusaoEstimada: string | null;
  /** Se há prazo: `true`/`false` conforme a estimativa cabe nele; senão `null`. */
  dentroDoPrazo: boolean | null;
};

/** Estados possíveis de uma meta (espelha o enum `status_meta` do banco). */
type StatusDeMeta = 'ativa' | 'concluida' | 'arquivada';

/**
 * Critério ÚNICO de "concluída" na UI (Fase 21) — cards, resumo, ordenação,
 * análises e insights usam esta função, nunca `status === 'concluida' || ...`
 * espalhado.
 *
 * Com decisão humana registrada (`status_manual`, migração 0017), o `status`
 * do banco é a verdade absoluta: uma meta REABERTA pelo dono está acima do
 * alvo e mesmo assim NÃO é concluída. Sem decisão, vale o derivado local
 * (feedback imediato antes do refetch) OU o `status` que o gatilho já gravou.
 */
export function metaEstaConcluida(
  meta: { status: StatusDeMeta; status_manual: StatusDeMeta | null },
  concluidaDerivada: boolean,
): boolean {
  if (meta.status_manual !== null) return meta.status === 'concluida';
  return concluidaDerivada || meta.status === 'concluida';
}

const MS_DIA = 86_400_000;
/** Dias médios por mês (ano trópico / 12), para converter ritmo e prazos. */
const DIAS_POR_MES = 365.25 / 12;
/**
 * Janela mínima decorrida (em meses) para confiar num ritmo médio. Abaixo disso
 * o denominador é tão pequeno que a média explode — melhor não projetar do que
 * projetar uma data irreal ("conclui amanhã").
 */
const MIN_MESES_PARA_RITMO = 0.5;

/** Converte `Date`/ISO/timestamp num `Date` local, tratando `YYYY-MM-DD` sem fuso. */
function paraDataLocal(valor: Date | string | number): Date {
  if (valor instanceof Date) return valor;
  if (typeof valor === 'number') return new Date(valor);
  const casa = /^(\d{4})-(\d{2})-(\d{2})$/.exec(valor);
  if (casa) return new Date(Number(casa[1]), Number(casa[2]) - 1, Number(casa[3]));
  return new Date(valor);
}

/** Formata um `Date` local como `YYYY-MM-DD` (sem passar por UTC). */
function paraISO(data: Date): string {
  const ano = data.getFullYear();
  const mes = String(data.getMonth() + 1).padStart(2, '0');
  const dia = String(data.getDate()).padStart(2, '0');
  return `${ano}-${mes}-${dia}`;
}

/**
 * Constrói a série de aportes ACUMULADOS ordenada por data. Aportes no mesmo dia
 * são somados num único ponto, para o gráfico não empilhar pontos na mesma data.
 */
export function acumularAportes(aportes: AporteBase[]): PontoAcumulado[] {
  const porDia = new Map<string, number>();
  for (const a of aportes) {
    if (!Number.isFinite(a.valor)) continue;
    porDia.set(a.data, (porDia.get(a.data) ?? 0) + a.valor);
  }
  const dias = [...porDia.entries()].sort(
    ([a], [b]) => paraDataLocal(a).getTime() - paraDataLocal(b).getTime(),
  );
  let soma = 0;
  return dias.map(([data, valor]) => {
    soma += valor;
    return { data, acumulado: soma };
  });
}

/**
 * Calcula ritmo médio mensal, valor restante e data estimada de conclusão de uma
 * meta a partir dos seus aportes.
 *
 * O ritmo é `total aportado / meses decorridos desde o primeiro aporte até a
 * referência` (hoje por padrão) — mede a velocidade real, não só a média entre
 * depósitos. A data estimada projeta esse ritmo sobre o valor restante.
 *
 * @param aportes  lista de aportes da meta.
 * @param valorAlvo valor-alvo da meta (R$).
 * @param opcoes.prazo prazo opcional (`YYYY-MM-DD`) para avaliar `dentroDoPrazo`.
 * @param opcoes.referencia "hoje" (default `new Date()`) — injetável para testes.
 */
export function calcularProjecaoMeta(
  aportes: AporteBase[],
  valorAlvo: number,
  opcoes: { prazo?: string | null; referencia?: Date | string } = {},
): ProjecaoMetaResultado {
  const referencia = opcoes.referencia ? paraDataLocal(opcoes.referencia) : new Date();
  const validos = aportes.filter((a) => Number.isFinite(a.valor));

  // Soma em centavos inteiros: o banco (gatilho da migration 0017) soma em
  // `numeric` exato e é a autoridade sobre "concluída". Somar em float diverge
  // com dado comum — 10 aportes de 0,10 dão 0.9999999999999999 e a meta nunca
  // fecharia na tela apesar de fechar no banco.
  const valorAtual = validos.reduce((soma, a) => soma + Math.round(a.valor * 100), 0) / 100;
  const valorAlvoSaneado = valorAlvo > 0 ? valorAlvo : 0;
  const valorRestante = Math.max(valorAlvoSaneado - valorAtual, 0);
  const percentual = valorAlvoSaneado > 0 ? valorAtual / valorAlvoSaneado : 0;
  const concluida = valorAlvoSaneado > 0 && valorAtual >= valorAlvoSaneado;

  // Ritmo médio mensal a partir da janela decorrida desde o primeiro aporte.
  let ritmoMensal: number | null = null;
  if (validos.length > 0 && valorAtual > 0) {
    const primeira = Math.min(...validos.map((a) => paraDataLocal(a.data).getTime()));
    const mesesDecorridos = (referencia.getTime() - primeira) / MS_DIA / DIAS_POR_MES;
    if (mesesDecorridos >= MIN_MESES_PARA_RITMO) {
      ritmoMensal = valorAtual / mesesDecorridos;
    }
  }

  let mesesRestantes: number | null = null;
  let dataConclusaoEstimada: string | null = null;
  if (concluida) {
    mesesRestantes = 0;
  } else if (ritmoMensal !== null && ritmoMensal > 0 && valorRestante > 0) {
    mesesRestantes = valorRestante / ritmoMensal;
    const estimada = new Date(referencia);
    estimada.setDate(estimada.getDate() + Math.ceil(mesesRestantes * DIAS_POR_MES));
    dataConclusaoEstimada = paraISO(estimada);
  }

  let dentroDoPrazo: boolean | null = null;
  const prazo = opcoes.prazo ? paraDataLocal(opcoes.prazo) : null;
  if (prazo) {
    if (concluida) {
      dentroDoPrazo = true;
    } else if (dataConclusaoEstimada) {
      dentroDoPrazo = paraDataLocal(dataConclusaoEstimada).getTime() <= prazo.getTime();
    }
  }

  return {
    valorAtual,
    valorAlvo: valorAlvoSaneado,
    valorRestante,
    percentual,
    concluida,
    ritmoMensal,
    mesesRestantes,
    dataConclusaoEstimada,
    dentroDoPrazo,
  };
}
