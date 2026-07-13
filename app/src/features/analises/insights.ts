/**
 * Ritmo & tendências — derivação de insights textuais a partir dos dados de
 * Análises. Função PURA (sem React, sem I/O) para ficar fácil de testar e de,
 * no futuro, mover para o backend/`lib`. A `AnalisesPage` só renderiza o que sai
 * daqui; a lógica de "o que é digno de nota" mora neste arquivo.
 */
import { formatBRL, formatPercent } from '../../lib/format';
import type { GastoCategoriaAnalise, PontoMesAnalise } from './mock';

/** Tom semântico do destaque — controla cor e ícone padrão. */
export type TomInsight = 'positive' | 'negative' | 'neutral';

export type Insight = {
  id: string;
  icone: string;
  texto: string;
  tom: TomInsight;
};

type Entrada = {
  /** Série já recortada para a janela em foco (mais antigo → mais recente). */
  meses: PontoMesAnalise[];
  categorias: GastoCategoriaAnalise[];
};

/** Taxa de poupança de um mês = (entradas − saídas) / entradas. */
export function taxaPoupanca(m: PontoMesAnalise | undefined): number | null {
  if (!m || m.entradas <= 0) return null;
  return (m.entradas - m.saidas) / m.entradas;
}

/**
 * Gera até 4 destaques ordenados por relevância. Cada um cita um número
 * concreto — nada de frase vaga. Se faltar base para comparar, o insight é
 * omitido (a página cai no seu próprio vazio).
 */
export function derivarInsights({ meses, categorias }: Entrada): Insight[] {
  const insights: Insight[] = [];
  const n = meses.length;
  const atual = n > 0 ? meses[n - 1] : undefined;
  const anterior = n > 1 ? meses[n - 2] : undefined;

  // 1) Categoria com maior AUMENTO de gasto (subir gasto é ruim).
  const comAumento = categorias
    .filter((c) => c.anterior > 0 && c.atual > c.anterior)
    .map((c) => ({ ...c, pct: (c.atual - c.anterior) / c.anterior }))
    .sort((a, b) => b.pct - a.pct);
  if (comAumento.length > 0) {
    const maior = comAumento[0];
    insights.push({
      id: 'maior-aumento',
      icone: 'trending-up',
      tom: 'negative',
      texto: `Seu maior aumento foi em ${maior.categoria} (${formatPercent(maior.pct, {
        sinal: true,
      })}), de ${formatBRL(maior.anterior)} para ${formatBRL(maior.atual)}.`,
    });
  }

  // 2) Categoria com maior ECONOMIA (cair gasto é bom).
  const comQueda = categorias
    .filter((c) => c.anterior > 0 && c.atual < c.anterior)
    .map((c) => ({ ...c, economia: c.anterior - c.atual }))
    .sort((a, b) => b.economia - a.economia);
  if (comQueda.length > 0) {
    const maior = comQueda[0];
    insights.push({
      id: 'maior-economia',
      icone: 'party-popper',
      tom: 'positive',
      texto: `Você economizou ${formatBRL(maior.economia)} em ${maior.categoria} em relação ao mês passado.`,
    });
  }

  // 3) Taxa de poupança do mês vs. mês anterior.
  const tpAtual = taxaPoupanca(atual);
  const tpAnterior = taxaPoupanca(anterior);
  if (tpAtual !== null) {
    if (tpAnterior !== null && Math.abs(tpAtual - tpAnterior) >= 0.005) {
      const subiu = tpAtual > tpAnterior;
      insights.push({
        id: 'taxa-poupanca',
        icone: subiu ? 'trending-up' : 'triangle-alert',
        tom: subiu ? 'positive' : 'negative',
        texto: `Sua taxa de poupança ${subiu ? 'subiu' : 'caiu'} para ${formatPercent(
          tpAtual,
        )} (${formatPercent(tpAnterior)} no mês anterior).`,
      });
    } else {
      insights.push({
        id: 'taxa-poupanca',
        icone: 'piggy-bank',
        tom: tpAtual >= 0.1 ? 'positive' : 'neutral',
        texto: `Você guardou ${formatPercent(tpAtual)} do que entrou neste mês.`,
      });
    }
  }

  // 4) Evolução do patrimônio ao longo da janela.
  if (n >= 2) {
    const inicio = meses[0].patrimonio;
    const fim = meses[n - 1].patrimonio;
    const delta = fim - inicio;
    if (inicio > 0 && Math.abs(delta) >= 1) {
      const cresceu = delta >= 0;
      insights.push({
        id: 'patrimonio',
        icone: cresceu ? 'rocket' : 'trending-down',
        tom: cresceu ? 'positive' : 'negative',
        texto: `Seu patrimônio ${cresceu ? 'cresceu' : 'recuou'} ${formatBRL(
          Math.abs(delta),
        )} (${formatPercent(delta / inicio, { sinal: true })}) nos últimos ${n} meses.`,
      });
    }
  }

  return insights.slice(0, 4);
}
