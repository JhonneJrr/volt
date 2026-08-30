/**
 * Fase B, Task 6 — a chave lembrada de visão da DRE (Demonstrativo/Matriz).
 *
 * Import de spec roda em Node: por isso `CHAVE_VISAO_DRE` mora num `.ts` sem
 * JSX (`visaoDaDre.ts`), no mesmo molde de `visaoDaHierarquia.ts` — ver o
 * docblock de lá para a armadilha completa (cadeia de imports alcançando
 * `lib/supabase`, que lê `import.meta.env` no topo do módulo).
 */
import { expect, test } from 'playwright/test';
import { CHAVE_VISAO_DRE } from '../src/features/empresa/dre/visaoDaDre';

test('a chave lembrada carrega o prefixo volt.', () => {
  expect(CHAVE_VISAO_DRE).toBe('volt.dre.visao');
});
