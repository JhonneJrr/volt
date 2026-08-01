import { lazy } from 'react';

/**
 * `InvestirPage` já embrulhada em `lazy()`, num arquivo que não exporta mais nada.
 *
 * POR QUE AQUI, e não em `routes/router.tsx` junto das outras seis páginas:
 * `router.tsx` exporta `router`, que não é componente. A regra
 * `react(only-export-components)` do oxlint dispara uma vez para CADA componente
 * declarado num arquivo assim — o `router.tsx` já carrega seis desses avisos, de
 * fases anteriores, e a sétima página levaria o lint de 34 para 35, fora do
 * baseline do projeto. A correção é literalmente a que o próprio aviso sugere
 * ("move your component(s) to a separate file"), aplicada ao código NOVO: sem
 * comentário de supressão e sem refatorar as seis linhas antigas, que são de
 * outra fase e não estão em revisão aqui.
 *
 * Arquivo próprio, e não o barril `features/investir/index.ts`: o barril
 * reexporta a página de forma ESTÁTICA, então importá-lo do `router.tsx` traria
 * o chunk inteiro junto e mataria o code-splitting que o `lazy()` existe para dar.
 */
export const InvestirPage = lazy(() =>
  import('./pages/InvestirPage').then((m) => ({ default: m.InvestirPage })),
);
