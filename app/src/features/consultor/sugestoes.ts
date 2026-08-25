/**
 * Perguntas prontas dos chips da `TelaInicial` — extraídas para arquivo
 * próprio (não uma constante a mais exportada de `TelaInicial.tsx`) pelo
 * mesmo motivo já documentado em `features/empresa/lazy.ts` e
 * `features/investir/lazy.ts` (citados em `routes/router.tsx`): uma
 * constante exportada ao lado de um componente custa um aviso de
 * `react(only-export-components)` CADA — aqui elas ficam fora do arquivo do
 * componente, então nenhum aviso novo entra no baseline do lint.
 */

/** Perguntas prontas (app pessoal) — tocar num chip envia direto (não dispara nada ao abrir). */
export const SUGESTOES = [
  'Como estão minhas finanças este mês?',
  'Quanto gastei com Alimentação?',
  'Consigo bater a meta da viagem no prazo?',
  'Onde posso economizar?',
] as const;

/**
 * Perguntas prontas para o espaço de EMPRESA (Task 18, Important 2 da
 * revisão). As de `SUGESTOES` são finança doméstica em primeira pessoa do
 * singular — "minhas finanças", "a meta da viagem" — e um toque no chip
 * ENVIA a pergunta de verdade para a IA contra os dados do espaço ativo
 * (`TelaInicial.tsx`); num espaço de empresa isso perguntaria sobre a meta
 * de viagem de alguém contra o caixa da empresa. Usa uma categoria que o
 * roteiro da demo semeia de verdade (`docs/ROTEIRO-DEMO-2508.md`, Etapa 0:
 * "Marketing") e um conceito que já existe na aba Orçamento (`2.6`), em vez
 * de inventar vocabulário novo.
 */
export const SUGESTOES_EMPRESA = [
  'Como estão os gastos da empresa este mês?',
  'Quanto gastamos com Marketing?',
  'Estamos dentro do orçamento este mês?',
  'Onde dá para economizar?',
] as const;
