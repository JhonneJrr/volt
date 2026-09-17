import { expect, test } from 'playwright/test';
import { importarMock, interceptarRest } from './helpers/mock-rest';

/**
 * 🔴 O RECORTE DE TRANSFERENCIA E DESLIGADO NA CARTEIRA DE PROPOSITO (T10,
 * `12.5`), e so este teste prende isso do lado do app Pessoal.
 * `filtro-transacoes.spec.ts` prova a funcao PURA -- apagar o
 * `incluirTransferencias: true` de `useCarteiraData` deixava a suite INTEIRA
 * verde, e o saldo por conta passava a mentir.
 *
 * A Carteira mostra o MOVIMENTO de cada conta, e transferencia e movimento de
 * conta: as duas pernas tem de vir. E o oposto da DRE, que as exclui por
 * omissao.
 *
 * ⚠️ E A CONTRAPARTIDA ESTA EM `CarteiraPage.tsx`: `entradasMes`, `saidasMes` e
 * o fluxo mensal derivam DESTA lista dentro do componente, sem passar pelo
 * filtro -- e por isso que `transferir_entre_contas` (0068, bloco 8) recusa
 * espaco PESSOAL nesta fase.
 */
test('a consulta de transacoes da Carteira NAO recorta transferencia (o saldo por conta precisa das duas pernas)', async ({
  page,
}) => {
  const urls: string[] = [];

  await page.goto('/__preview/carteira');
  const mock = await importarMock<{
    categoriasMock: unknown[];
    contasMock: unknown[];
    transacoesMock: unknown[];
  }>(page, '/src/features/carteira/mock.ts');
  await interceptarRest(page, 'categorias', mock.categoriasMock);
  await interceptarRest(page, 'contas', mock.contasMock);
  //  Registrado DEPOIS dos outros, entao corre PRIMEIRO (LIFO) -- mesmo padrao
  // de `gastos-editar-nao-envia-tipo-pendente.spec.ts`.
  await page.route('**/rest/v1/transacoes*', (rota) => {
    urls.push(rota.request().url());
    return rota.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(mock.transacoesMock),
    });
  });
  await page.reload({ waitUntil: 'networkidle' });

  // ANCORA POSITIVA DE RENDERIZACAO: a tela carregou de verdade -- uma pagina
  // em branco tambem "nao recorta".
  await expect(page.getByRole('heading', { name: 'Carteira' })).toBeVisible();
  await expect.poll(() => urls.length).toBeGreaterThan(0);

  const consulta = urls[0];
  // ANCORA POSITIVA: e a consulta CERTA -- todas as colunas, sem teto de linhas
  // (quem soma historico inteiro precisa disso).
  expect(consulta).toContain('select=*');
  expect(consulta).not.toContain('limit=');
  // E O RECORTE NAO VEIO.
  expect(consulta).not.toContain('transferencia_id');
});
