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

export function textoProjecao(proj: ProjecaoMetaResultado): ProjecaoTexto {
  if (proj.concluida) {
    return { texto: 'Meta concluída — parabéns!', tom: 'positive' };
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
