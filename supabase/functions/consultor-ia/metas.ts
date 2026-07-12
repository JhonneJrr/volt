/**
 * Porte fiel de `app/src/lib/metas.ts` (função `calcularProjecaoMeta`) para Deno.
 *
 * A Edge Function roda em Deno e não consegue importar código do app React (bundler/paths
 * diferentes), então replicamos aqui a MESMA fórmula usada pela aba Metas/Análises para que
 * o Consultor IA fale os mesmos números que o usuário vê na tela. Se a fórmula do app mudar,
 * atualize este arquivo junto (a fonte da verdade continua sendo `app/src/lib/metas.ts`).
 *
 * Ritmo = total aportado / meses decorridos desde o 1º aporte até a referência (hoje).
 * Data estimada = referência + (valor restante / ritmo) meses.
 */

export type AporteBase = {
  /** Valor do depósito (R$). Valores não-finitos são ignorados. */
  valor: number;
  /** Data do aporte no formato `YYYY-MM-DD`. */
  data: string;
};

export type ProjecaoMetaResultado = {
  valorAtual: number;
  valorAlvo: number;
  valorRestante: number;
  percentual: number;
  concluida: boolean;
  ritmoMensal: number | null;
  mesesRestantes: number | null;
  dataConclusaoEstimada: string | null;
  dentroDoPrazo: boolean | null;
};

const MS_DIA = 86_400_000;
/** Dias médios por mês (ano trópico / 12). */
const DIAS_POR_MES = 365.25 / 12;
/** Janela mínima decorrida (em meses) para confiar num ritmo médio. */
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
 * Calcula ritmo médio mensal, valor restante e data estimada de conclusão de uma meta
 * a partir dos seus aportes. Porte de `calcularProjecaoMeta` do app.
 */
export function calcularProjecaoMeta(
  aportes: AporteBase[],
  valorAlvo: number,
  opcoes: { prazo?: string | null; referencia?: Date | string } = {},
): ProjecaoMetaResultado {
  const referencia = opcoes.referencia ? paraDataLocal(opcoes.referencia) : new Date();
  const validos = aportes.filter((a) => Number.isFinite(a.valor));

  const valorAtual = validos.reduce((soma, a) => soma + a.valor, 0);
  const valorAlvoSaneado = valorAlvo > 0 ? valorAlvo : 0;
  const valorRestante = Math.max(valorAlvoSaneado - valorAtual, 0);
  const percentual = valorAlvoSaneado > 0 ? valorAtual / valorAlvoSaneado : 0;
  const concluida = valorAlvoSaneado > 0 && valorAtual >= valorAlvoSaneado;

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
