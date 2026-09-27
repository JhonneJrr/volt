/** @jsxImportSource react */
// Ver o comentário em `movimento.tsx` (D-P6): sem esta anotação, o `.tsx`
// renderiza com o JSX-runtime FALSO do próprio Playwright.
const INTEIRO = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });

/**
 * "Mostrando N de M" (spec 2026-09-26-painel-novo §8.9; D33) — o molde de
 * `TitulosPorFaixa.tsx` (`data-faixa-parcial`) extraído para as seis filas de
 * destino do Hoje. `contagem` é a do RESUMO que o Painel leu (a mesma chave,
 * do cache), e `null` quando o filtro do Hoje não está ativo. Só aparece com a
 * lista MENOR que a contagem — a mesma regra de `listaParcial`
 * (`painel/filtrosDeDestino.ts`), que o teste compara caso a caso; aqui ela é
 * repetida em uma linha para `components/ui` não depender de `features/`.
 */
export function AvisoDeListaParcial({ linhas, contagem }: { linhas: number; contagem: number | null }) {
  if (contagem === null || !(linhas < contagem)) return null;
  return (
    <p data-lista-parcial className="font-dado px-5 py-2 text-[11px] text-text-muted sm:px-6">
      Mostrando {INTEIRO.format(linhas)} de {INTEIRO.format(contagem)} — a contagem é a do banco; a lista completa chega com a
      paginação.
    </p>
  );
}
