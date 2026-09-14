import { agruparTributos, liquidoPrevisto } from '../../../lib/fiscal';
import { formatBRL } from '../../../lib/format';
import type { ResultadoPrevia } from '../../../lib/services/faturamento';

/**
 * O rodapé bruto -> retenções -> líquido da prévia de emissão (fase Fiscal,
 * T9, fato 1) -- COMPARTILHADO entre as duas portas de emissão que existem
 * hoje (`DialogoEmitirFatura.tsx`, a aba; `FichaDoContrato.tsx`, a ficha do
 * contrato) e reservado para as duas superfícies que a T11 acrescenta no
 * mesmo arquivo (o plano nomeia isto: *"UM componente, TRÊS superfícies
 * (...) Três cópias divergiriam no primeiro ajuste"*, `plans/
 * 2026-09-08-fiscal.md:1232`).
 *
 * 🔴 A conta vem SEMPRE de `agruparTributos` + `liquidoPrevisto` (T1,
 * `lib/fiscal.ts`), a PORTA ÚNICA -- nenhuma soma de tributo é escrita
 * aqui. `retencoes` é a SUBTRAÇÃO de dois números já prontos (bruto e
 * líquido), em centavos inteiros -- exibição, não conta de tributo.
 *
 * `testId` é por prop, de propósito: as duas portas são telas diferentes e
 * o smoke de cada uma pode querer um seletor próprio.
 */
export function RodapeTributosDaPrevia({
  resultado,
  testId,
}: {
  resultado: Pick<ResultadoPrevia, 'total' | 'tributos'>;
  testId: string;
}) {
  const gruposDeTributo = agruparTributos(resultado.tributos);
  const liquido = liquidoPrevisto(resultado.total, gruposDeTributo);
  const retencoes = (Math.round(resultado.total * 100) - Math.round(liquido * 100)) / 100;

  return (
    <section
      data-testid={testId}
      className="flex flex-col gap-1.5 rounded-glass-sm border border-border-glass bg-surface-sunken p-4 text-sm"
    >
      <div className="flex items-baseline justify-between">
        <span className="text-text-secondary">Bruto</span>
        <span className="num font-dado tabular-nums text-text-primary">{formatBRL(resultado.total)}</span>
      </div>
      <div className="flex items-baseline justify-between">
        <span className="text-text-secondary">(−) Retenções</span>
        <span className="num font-dado tabular-nums text-text-primary">{formatBRL(retencoes)}</span>
      </div>
      <div className="flex items-baseline justify-between border-t border-border-glass pt-1.5 font-semibold">
        <span className="text-text-primary">= Líquido previsto a receber</span>
        <span className="num font-dado tabular-nums text-text-primary">{formatBRL(liquido)}</span>
      </div>
    </section>
  );
}
