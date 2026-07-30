/**
 * Traduz o resultado de `calcularProjecaoMeta` no texto que a aba Metas mostra
 * ("No ritmo atual: conclui em ~nov. de 2026", avisos de prazo, etc.).
 *
 * Fica separado da UI para o card e a visão detalhada usarem exatamente a mesma
 * frase, e para manter a lógica de "que mensagem exibir" testável e num só lugar.
 */
import { formatMesAno } from '../../lib/format';
import type { ProjecaoMetaResultado } from '../../lib/metas';

export type TomProjecao = 'positive' | 'negative' | 'neutral';

export type ProjecaoTexto = {
  texto: string;
  tom: TomProjecao;
};

/**
 * @param concluida sobrepõe `proj.concluida` quando o chamador já resolveu o
 * critério unificado (`metaEstaConcluida`): uma meta REABERTA está acima do
 * alvo (`proj.concluida` true) e não pode ganhar o "parabéns". OPCIONAL para
 * não quebrar chamadores de 1 argumento (ex.: detectarInsights).
 */
export function textoProjecao(proj: ProjecaoMetaResultado, concluida?: boolean): ProjecaoTexto {
  if (concluida ?? proj.concluida) {
    return { texto: 'Meta concluída — parabéns!', tom: 'positive' };
  }

  // Reaberta acima do alvo: o derivado diz "concluída", a decisão humana diz
  // que não — sem esta frase cairíamos no "registre alguns aportes", sem sentido.
  if (proj.concluida) {
    return { texto: 'Alvo atingido — a meta segue ativa por sua decisão.', tom: 'neutral' };
  }

  if (!proj.dataConclusaoEstimada) {
    return {
      texto: 'Registre alguns aportes para estimar a conclusão.',
      tom: 'neutral',
    };
  }

  const quando = formatMesAno(proj.dataConclusaoEstimada);

  if (proj.dentroDoPrazo === false) {
    return {
      texto: `Fora do prazo — no ritmo atual, só em ~${quando}.`,
      tom: 'negative',
    };
  }

  if (proj.dentroDoPrazo === true) {
    return {
      texto: `No ritmo atual: conclui em ~${quando}, dentro do prazo.`,
      tom: 'positive',
    };
  }

  return { texto: `No ritmo atual: conclui em ~${quando}.`, tom: 'neutral' };
}
