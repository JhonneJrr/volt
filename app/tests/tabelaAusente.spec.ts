import { expect, test } from 'playwright/test';
import { ehTabelaAusente } from '../src/lib/tabelaAusente';
import { ehTabelaAusente as ehTabelaAusenteViaProjetos } from '../src/lib/projetos';

/**
 * `ehTabelaAusente` saiu de `lib/projetos.ts` para modulo proprio na fase
 * Comercial (03/09): ela e generica, e as DUAS abas degradam por ela enquanto
 * a 0051 e a 0052 nao estiverem em producao.
 *
 * O re-export em `lib/projetos.ts` fica de pe de proposito -- e o que mantem
 * `projetos.spec.ts` e `ProjetosDoEspaco.tsx` intactos.
 */

test('os cinco codigos de ausencia -- tabela, coluna e funcao -- e o re-export aponta para a mesma funcao', () => {
  expect(ehTabelaAusente({ code: 'PGRST205' })).toBe(true);
  expect(ehTabelaAusente({ code: 'PGRST204' })).toBe(true);
  expect(ehTabelaAusente({ code: '42P01' })).toBe(true);
  expect(ehTabelaAusente({ code: 'PGRST202' })).toBe(true);
  expect(ehTabelaAusente({ code: '42883' })).toBe(true);

  // Os negativos, com as cinco ancoras positivas acima na MESMA prova.
  expect(ehTabelaAusente({ code: 'PGRST116' })).toBe(false);
  expect(ehTabelaAusente(new Error('rede caiu'))).toBe(false);
  expect(ehTabelaAusente(null)).toBe(false);

  // O re-export nao e uma copia: e a MESMA referencia de funcao.
  expect(ehTabelaAusenteViaProjetos).toBe(ehTabelaAusente);
});
