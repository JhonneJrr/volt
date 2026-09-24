/**
 * Fase C, Task 4 — a leitura da IA da Análises (microprocesso `1.5`): quatro
 * estados, geração SOB DEMANDA e a regra dura de D4 — nenhuma chamada de IA
 * acontece ao abrir a aba, porque o app não tem controle de quota (dívida 44).
 *
 * Molde de mock herdado de `analises-fatos.spec.ts` (Task 3): relógio
 * congelado, rede de contenção (`**\/rest/v1/**` → `[]`),
 * `interceptarPerfilAcesso`/`interceptarRest`/`injetarSessaoFake`. O
 * `beforeEach` também fixa `espaco_membros` com o chamador como `dono` — "e o
 * dono sempre traz" o verbo `usar_consultor` (Decisão 1) — para que o botão
 * apareça por padrão; o teste do gate (último desta suíte) sobrescreve isso
 * com um membro comum sem o verbo. E intercepta `**\/functions/v1/consultor-ia`,
 * que os specs de Análises anteriores não precisavam.
 */
import { expect, test } from 'playwright/test';
import { interceptarPerfilAcesso, interceptarRest } from '../visual/helpers/mock-rest';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';

const MOMENTO_DO_MOCK = new Date('2026-08-25T12:00:00');
const USUARIO_MOCK = 'usuario-analises-leitura';
const EMPRESA_ID = 'empresa-analises-leitura';

async function prepararRede(page: import('playwright/test').Page): Promise<void> {
  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [{ id: EMPRESA_ID, nome: 'Empresa Análises', pessoal: false }]);
  // Dono por padrão: o botão de gerar a leitura precisa aparecer sem que cada
  // teste monte o vínculo do zero (ver docblock acima).
  await interceptarRest(page, 'espaco_membros', [
    { usuario_id: USUARIO_MOCK, papel: 'dono', cargo_id: null, setor_id: null, ativo: true },
  ]);
  await injetarSessaoFake(page, USUARIO_MOCK);
}

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(MOMENTO_DO_MOCK);
  await prepararRede(page);
  await page.setViewportSize({ width: 1280, height: 900 });
});

test('abrir a aba NAO gasta chamada de IA — so o botao gasta', async ({ page }) => {
  let chamadas = 0;
  await page.route('**/functions/v1/consultor-ia', async (rota) => {
    chamadas += 1;
    await rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ reply: 'Agosto fechou positivo.' }) });
  });

  await page.goto('/empresa/analises');
  // Ancora positiva: a tela CARREGOU (senao zero chamadas seria trivial).
  await expect(page.getByTestId('analises-veredito')).toBeVisible();
  expect(chamadas).toBe(0);

  await page.getByRole('button', { name: /analisar este período/i }).click();
  await expect(page.getByTestId('analises-leitura-texto')).toContainText('Agosto fechou positivo.');
  expect(chamadas).toBe(1);
});

test('gerando: status acessivel e altura reservada, sem pulo de layout', async ({ page }) => {
  await page.route('**/functions/v1/consultor-ia', async (rota) => {
    await new Promise((r) => setTimeout(r, 1500));
    await rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ reply: 'ok' }) });
  });
  await page.goto('/empresa/analises');
  await page.getByRole('button', { name: /analisar este período/i }).click();
  const status = page.getByRole('status');
  await expect(status).toBeVisible();
  const caixa = await status.boundingBox();
  expect(caixa!.height).toBeGreaterThan(120); // reserva de verdade, nao um traco
});

test('gerada: mostra a hora, e o botao vira "gerar de novo"', async ({ page }) => {
  await page.route('**/functions/v1/consultor-ia', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ reply: 'Margem em 23,7%.' }) }),
  );
  await page.goto('/empresa/analises');
  await page.getByRole('button', { name: /analisar este período/i }).click();
  await expect(page.getByTestId('analises-leitura-hora')).toContainText(/\d{2}:\d{2}/);
  await expect(page.getByRole('button', { name: /gerar de novo/i })).toBeVisible();
});

test('desatualizada: um lancamento novo faz a tela avisar que a leitura envelheceu', async ({ page }) => {
  await page.route('**/functions/v1/consultor-ia', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ reply: 'Margem em 23,7%.' }) }),
  );
  await page.goto('/empresa/analises');
  await page.getByRole('button', { name: /analisar este período/i }).click();
  await expect(page.getByTestId('analises-leitura-texto')).toContainText('Margem em 23,7%.');

  // Depois de gerar, a segunda resposta de `transacoes` traz uma linha a mais:
  // a assinatura dos fatos muda e a leitura vira "desatualizada". `useTransacoes`
  // usa `staleTime: 30s` e `refetchOnWindowFocus: false` (query-client.ts) — sem
  // um gatilho de verdade a query não busca de novo sozinha. Avança o relógio
  // falso além do `staleTime` e alterna offline/online (`refetchOnReconnect`,
  // default do React Query) para forçar o refetch da MESMA chave, já stale --
  // SEM navegar de mês: navegar mudaria `fatos.rotuloPeriodo` e, pelo Achado 3
  // da revisão final, resetaria a leitura para 'ociosa' de propósito (o mesmo
  // comportamento que o teste "trocar de mes reseta a leitura" cobre).
  await interceptarRest(page, 'transacoes', [
    {
      id: 't-nova',
      tipo: 'entrada',
      valor: 50000,
      categoria_id: null,
      setor_id: null,
      conta_id: 'c1',
      data: '2026-08-20',
      efetivada: true,
      criado_em: new Date().toISOString(),
    },
  ]);
  await page.clock.setFixedTime(new Date(MOMENTO_DO_MOCK.getTime() + 35_000));
  await page.context().setOffline(true);
  await page.context().setOffline(false);

  await expect(page.getByTestId('analises-leitura-desatualizada')).toContainText(/depois desta leitura/i, { timeout: 10_000 });
  // Ancora positiva: o texto ANTIGO continua na tela — ele nao e apagado, so
  // marcado. Apagar seria perder a unica coisa que o usuario ja pagou.
  await expect(page.getByTestId('analises-leitura-texto')).toBeVisible();
});

test('falhou: alerta com a mensagem da function e "tentar de novo"', async ({ page }) => {
  // Status 200, não 429: é assim que `index.ts` de fato responde ao rate limit
  // do provedor (`json({ erro, reply: '' })`, sem 2º argumento de status — ver
  // o bloco `resp.status === 429` no handler). De propósito: em HTTP não-2xx o
  // supabase-js embrulha `error` com a mensagem genérica "Edge Function
  // returned a non-2xx status code" e DESCARTA o corpo JSON — `data.erro` só
  // chega ao app quando a function responde 200. Medido: com `status: 429`
  // aqui, `useLeituraDaIA` cai no ramo `error`, não em `data?.erro`, e o
  // alerta mostra a mensagem genérica do supabase-js, não a da function.
  await page.route('**/functions/v1/consultor-ia', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ erro: 'Muitas perguntas seguidas.' }) }),
  );
  await page.goto('/empresa/analises');
  await page.getByRole('button', { name: /analisar este período/i }).click();
  const alerta = page.getByRole('alert');
  await expect(alerta).toContainText(/muitas perguntas seguidas/i);
  await expect(page.getByRole('button', { name: /tentar de novo/i })).toBeVisible();
  await expect(alerta).not.toContainText(/recarregue a página/i);
});

test('sem o verbo usar_consultor, o botao nao aparece — e a tela continua util', async ({ page }) => {
  // Mock de vínculo SEM o verbo: membro comum, cargo sem `usar_consultor`. O
  // painel de FATOS continua inteiro: a leitura e o extra, os fatos sao a tela.
  //  Fase Hierarquia (22/09): `/empresa/analises` passou a exigir `ver_dre_analises`
  //  pela rota (`RotaPorModulo`) -- sem o verbo aqui, a guarda redireciona pro
  //  Painel antes mesmo do teste medir o gate de `usar_consultor`. Acrescentado
  //  SEM tocar `usar_consultor` (ausente de propósito) nem o papel (`membro`).
  await interceptarRest(page, 'setores', [{ id: 'setor-comercial', nome: 'Comercial' }]);
  await interceptarRest(page, 'cargos', [
    { id: 'cargo-analista', nome: 'Analista', escopo: 'tudo', permissoes: ['lancar', 'ver_dre_analises'] },
  ]);
  await interceptarRest(page, 'espaco_membros', [
    {
      usuario_id: USUARIO_MOCK,
      papel: 'membro',
      cargo_id: 'cargo-analista',
      setor_id: 'setor-comercial',
      ativo: true,
    },
  ]);

  await page.goto('/empresa/analises');
  await expect(page.getByTestId('analises-painel-fatos')).toBeVisible();
  await expect(page.getByRole('button', { name: /analisar este período/i })).toHaveCount(0);
});

test('trocar de mes reseta a leitura -- nao mostra o texto nem o aviso mentiroso do mes anterior', async ({ page }) => {
  // Achado 3 da revisao final: `useLeituraDaIA` so comparava a ASSINATURA dos
  // numeros, que tambem muda quando o mes ativo muda -- entao navegar de mes
  // deixava o texto de agosto na tela com o aviso "entraram lancamentos depois
  // desta leitura", MENTINDO sobre o motivo (foi navegacao, nao lancamento novo).
  await page.route('**/functions/v1/consultor-ia', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ reply: 'Agosto fechou positivo.' }) }),
  );
  await page.goto('/empresa/analises');
  await page.getByRole('button', { name: /analisar este período/i }).click();
  // Ancora positiva: a leitura de agosto gerou de verdade antes de navegar.
  await expect(page.getByTestId('analises-leitura-texto')).toContainText('Agosto fechou positivo.');

  await page.getByRole('button', { name: 'Mês anterior' }).click();
  await expect(page.getByTestId('analises-veredito')).toContainText(/julho de 2026/i);

  // A leitura volta ao estado ocioso: nem o texto antigo, nem o aviso com o
  // motivo errado -- so o botao "Analisar este período" de novo.
  await expect(page.getByTestId('analises-leitura-texto')).toHaveCount(0);
  await expect(page.getByTestId('analises-leitura-desatualizada')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /analisar este período/i })).toBeVisible();
});

test('divida 50: resposta atrasada de um periodo antigo e descartada apos trocar de mes', async ({ page }) => {
  // Dívida 50, condição de corrida achada na revisão final da Fase C:
  // `useLeituraDaIA` reseta o estado quando o período muda (Achado 3), mas a
  // chamada assíncrona de uma geração já em voo não era cancelada -- então a
  // resposta do mês ANTIGO, chegando depois do reset, sobrescrevia o estado
  // já ocioso com o texto errado. Molde de atraso herdado do teste "gerando"
  // acima; molde de navegação de mês herdado do teste "trocar de mes reseta".
  await page.route('**/functions/v1/consultor-ia', async (rota) => {
    await new Promise((r) => setTimeout(r, 1500));
    await rota.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ reply: 'Agosto fechou positivo.' }),
    });
  });

  await page.goto('/empresa/analises');
  await page.getByRole('button', { name: /analisar este período/i }).click();
  // A chamada disparou mas ainda não respondeu (1500ms de atraso).
  await expect(page.getByRole('status')).toBeVisible();

  // ANTES da resposta voltar, troca de mês.
  await page.getByRole('button', { name: 'Mês anterior' }).click();
  // Ancora positiva: a tela REALMENTE navegou para julho antes de seguir.
  await expect(page.getByTestId('analises-veredito')).toContainText(/julho de 2026/i);
  // E o reset das linhas 55-58 já rodou: nem texto, nem aviso, só o botão.
  await expect(page.getByTestId('analises-leitura-texto')).toHaveCount(0);

  // Espera o suficiente para a resposta atrasada (do mês antigo) chegar.
  await page.waitForTimeout(2000);

  // A resposta de agosto foi descartada: nao aparece o texto do mes errado,
  // e a tela continua no estado ocioso -- o botao "Analisar este periodo"
  // (para julho) esta de volta.
  await expect(page.getByTestId('analises-leitura-texto')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /analisar este período/i })).toBeVisible();
});

test('membro COM o verbo usar_consultor no cargo ve o botao — variante positiva do gate', async ({ page }) => {
  // Mesma estrutura de mock do teste "sem o verbo" acima, resultado invertido:
  // um GERENTE (nao dono) cujo cargo TEM `usar_consultor` em `permissoes`. E o
  // unico caminho que importa de verdade para o sistema de cargos da Fase C —
  // "dono libera" e "sem o verbo bloqueia" ja estavam cobertos, mas nenhum
  // teste exercitava a plumbing de `useMeuVinculo` (cargo?.permissoes) levando
  // o verbo ATE o botao. Se essa ligacao regredir amanha, esta e a asserção
  // que denuncia.
  //  Fase Hierarquia (22/09): `/empresa/analises` passou a exigir `ver_dre_analises`
  //  pela rota (`RotaPorModulo`) -- sem o verbo aqui, a guarda redireciona pro
  //  Painel antes mesmo do teste medir a plumbing de `usar_consultor`.
  //  Acrescentado SEM tirar `usar_consultor` nem o papel (`membro`), que sao o
  //  que este teste prova.
  await interceptarRest(page, 'setores', [{ id: 'setor-comercial', nome: 'Comercial' }]);
  await interceptarRest(page, 'cargos', [
    { id: 'cargo-gerente', nome: 'Gerente', escopo: 'tudo', permissoes: ['lancar', 'usar_consultor', 'ver_dre_analises'] },
  ]);
  await interceptarRest(page, 'espaco_membros', [
    {
      usuario_id: USUARIO_MOCK,
      papel: 'membro',
      cargo_id: 'cargo-gerente',
      setor_id: 'setor-comercial',
      ativo: true,
    },
  ]);

  await page.goto('/empresa/analises');
  await expect(page.getByTestId('analises-painel-fatos')).toBeVisible();
  await expect(page.getByRole('button', { name: /analisar este período/i })).toBeVisible();
});
