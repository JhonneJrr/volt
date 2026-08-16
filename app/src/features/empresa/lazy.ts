import { lazy } from 'react';

/**
 * `PessoasPage` já embrulhada em `lazy()`, num arquivo que não exporta mais
 * nada — mesmo padrão de `features/investir/lazy.ts` (ver o comentário lá
 * para o motivo completo: declarar mais uma `lazy()` diretamente em
 * `router.tsx` custaria um aviso novo de `react(only-export-components)`, e
 * o barril `features/empresa/index.ts` reexporta de forma ESTÁTICA — importar
 * dele traria o chunk inteiro junto e mataria o code-splitting).
 *
 * ── Achado da revisão da T7 (Importante 3) ──────────────────────────────────
 * `PessoasPage` nasceu importada direto em `router.tsx`, fora de `lazy()` —
 * decisão explícita para não mexer no baseline de lint. Isso ignorava o custo
 * maior: o pacote PRINCIPAL passou a carregar a tela de Pessoas (e o diálogo
 * de criar funcionário) para TODO usuário do Volt pessoal, que nunca visita
 * `/empresa/*`. A Fase 22 derrubou esse pacote de 1,16 MB para ~314 kB
 * justamente com carregamento por rota — este arquivo devolve `PessoasPage`
 * a esse regime. Ver `task-7-report.md`, "Rodada de correção 1", para o
 * tamanho do chunk antes/depois.
 */
export const PessoasPage = lazy(() =>
  import('./pages/PessoasPage').then((m) => ({ default: m.PessoasPage })),
);
