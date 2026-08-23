/**
 * Análises em erro de carga (Important 7 da revisão da Task 12, Ruling 16).
 *
 * Antes: `useAnalisesData` só expunha `loading`, sem canal de erro. Uma query
 * que falhasse chegava a `AnalisesPage` como `loading:false` +
 * `meses.length===0` — indistinguível de "usuário novo sem dado nenhum" — e a
 * tela caía no `EmptyState` ("Ainda não há o que analisar"), afirmando algo
 * que não é verdade: não é que não há dado, é que a rede falhou.
 *
 * Mesmo vocabulário de falha que `LancamentosPage.tsx` (Task 7) já usa —
 * `role="alert"` + "Não consegui carregar agora. Recarregue a página." —
 * gêmea de `empresa-lancamentos.spec.ts` (mesma estrutura de teste: âncora
 * positiva antes, depois as ausências).
 */
import { expect, test } from 'playwright/test';
import { interceptarRest } from './helpers/mock-rest';

test('erro de carga: Análises não mostra "Ainda não há o que analisar" — mostra que a rede falhou (Important 7)', async ({
  page,
}) => {
  // Só transações falha, de propósito — isolar a causa do erro exatamente no
  // que o nome do teste promete.
  await page.route('**/rest/v1/transacoes*', (route) =>
    route.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"erro simulado no teste"}' }),
  );
  await interceptarRest(page, 'categorias', []);
  await interceptarRest(page, 'metas', []);
  await interceptarRest(page, 'aportes', []);

  await page.goto('/__preview/analises');

  // Âncora positiva ANTES de qualquer asserção negativa: a tela reagiu ao
  // erro (a mensagem apareceu), não ficou em branco/carregando pra sempre.
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.getByText('Não consegui carregar agora. Recarregue a página.')).toBeVisible();

  // A frase que uma falha real NUNCA pode mostrar — ela afirmaria "não há
  // dado" quando a verdade é "não consegui ler o dado".
  await expect(page.getByText('Ainda não há o que analisar')).toHaveCount(0);
  // O seletor de período (só faz sentido com dado de verdade na mão) some
  // durante o erro, igual ao "Mês todo" de Lançamentos.
  await expect(page.getByRole('radiogroup', { name: 'Janela de análise' })).toHaveCount(0);
});
