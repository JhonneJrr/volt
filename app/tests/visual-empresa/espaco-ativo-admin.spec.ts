/**
 * O espaço ativo do admin na casca de empresa — Task 9a, item 2.
 *
 * O defeito medido pela auditoria (2026-08-19, Grupo 4): `PessoasPage` pega o
 * espaço de `useEspacoAtivo()`, cujo DEFAULT é o espaço PESSOAL
 * (`espacoAtivo.tsx:81`, `espacoId = valido ? escolhido : usuarioId`).
 * `AppShellEmpresa` não tinha seletor nem resolução própria — então a página
 * mandava o espaço pessoal (ou um uid que não corresponde a nenhum espaço, no
 * caso comum de conta de trabalho sem espaço pessoal) para a Edge Function
 * `criar-funcionario`, que responde 403 dizendo que o chamador não é dono
 * DAQUELE espaço. Verdade — e uma mensagem absurda para quem É o admin.
 *
 * Passa pelo `ProvedorEspacoAtivo` REAL (sessão falsa em `/empresa/pessoas`,
 * a rota protegida) — não pelos mocks das rotas `/__preview/*`, que a
 * auditoria registrou como o motivo de os 10 `page.goto` do spec da T7 nunca
 * exercitarem o provider de verdade.
 */
import { expect, test } from 'playwright/test';
import { interceptarPerfilAcesso, interceptarRest } from '../visual/helpers/mock-rest';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';
import { VINCULO_QUE_VE_TUDO, itensParaNav } from '../../src/features/empresa/itensDeNavegacao';

// Os itens da nav com `gerir_pessoas`, DERIVADOS de `itensParaNav` (T23): a
// absorção de Pendências por Contas levou a lista de 14 para 13, e um número
// cravado transforma cada absorção em "teste vermelho que ninguém entende".
const ITENS_DA_NAV = itensParaNav(true, VINCULO_QUE_VE_TUDO).length;

const UID = 'admin-real-provider';
const EMPRESA_ID = 'empresa-do-admin-real';

interface ChamadaRpc {
  nome: string;
  corpo: Record<string, unknown>;
}

/**
 * O alternador da Hierarquia passou a ter duas opções (Grade e Lista) e o
 * padrão de sessão nova virou Grade (redesign de 29/08). Este arquivo
 * exercita a tabela de PESSOAS e os controles dela, que vivem na visão de
 * ABAS — código que continua existindo e só ficou inalcançável pelo
 * alternador. Gravar `'abas'` (o MESMO mecanismo de preferência da tela,
 * `CHAVE_VISAO_HIERARQUIA`) reabre o caminho sem afrouxar asserção nenhuma.
 */
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    try {
      window.localStorage.setItem('volt.hierarquia.visao', 'abas');
    } catch {
      // Safari em navegação privada lança no próprio acessor.
    }
  });
});

async function prepararRede(page: import('playwright/test').Page): Promise<{ rpc: ChamadaRpc[] }> {
  const registro: { rpc: ChamadaRpc[] } = { rpc: [] };

  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });

  await page.route('**/rest/v1/rpc/*', (rota) => {
    const nome = new URL(rota.request().url()).pathname.split('/').pop() ?? '';
    let corpo: Record<string, unknown> = {};
    try {
      corpo = JSON.parse(rota.request().postData() ?? '{}') as Record<string, unknown>;
    } catch {
      corpo = {};
    }
    registro.rpc.push({ nome, corpo });
    return rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
  });

  return registro;
}

test('o espaço ativo de /empresa/pessoas é o de EMPRESA, não o default pessoal do provider', async ({
  page,
}) => {
  const rede = await prepararRede(page);
  await injetarSessaoFake(page, UID);
  // Conta de trabalho sem espaço pessoal (0026) — o caso comum e o que o
  // default do provider (`espacoId = valido ? escolhido : usuarioId`) erra:
  // sem esta correção, `usuarioId` não corresponde a NENHUM espaço aqui.
  await interceptarRest(page, 'espacos', [{ id: EMPRESA_ID, nome: 'Empresa Do Admin', pessoal: false }]);
  // Task 10: `/empresa/pessoas` é gated (nav + rota) por `gerir_pessoas` —
  // sem este mock a guarda de rota (`RotaHierarquia`) redirecionaria ao
  // Painel antes de `useMembros` sequer disparar, e a âncora abaixo nunca
  // chegaria a existir.
  await interceptarRest(page, 'rpc/espacos_onde_posso', [EMPRESA_ID]);

  await page.goto('/empresa/pessoas');
  await expect(page.getByRole('heading', { name: 'Pessoas' })).toBeVisible();

  // `useMembros` só é chamado quando `espacoId !== null` — e o valor que
  // importa é QUAL id: se a casca não tivesse corrigido o default, o `p_espaco`
  // seria o `usuarioId` (UID), nunca `EMPRESA_ID`.
  await expect.poll(() => rede.rpc.filter((c) => c.nome === 'membros_do_espaco').length).toBeGreaterThan(0);
  const chamada = rede.rpc.find((c) => c.nome === 'membros_do_espaco');
  expect(chamada?.corpo.p_espaco).toBe(EMPRESA_ID);
  expect(chamada?.corpo.p_espaco).not.toBe(UID);
});

test('criar conta de funcionário manda o espaço de EMPRESA para a Edge Function, não o pessoal', async ({
  page,
}) => {
  await prepararRede(page);
  await injetarSessaoFake(page, UID);
  await interceptarRest(page, 'espacos', [{ id: EMPRESA_ID, nome: 'Empresa Do Admin', pessoal: false }]);
  // Vínculo do DONO (item 2 da onda de correção da revisão ampla): o botão
  // "Criar conta de funcionário" passou a ser gated por `souDono ||
  // gerir_pessoas`; o catch-all `[]` de `prepararRede` (nenhum vínculo para
  // `UID`) escondia o botão que este teste precisa clicar.
  await interceptarRest(page, 'espaco_membros', [
    { usuario_id: UID, papel: 'dono', cargo_id: null, setor_id: null, ativo: true },
  ]);
  // Task 10: mesma guarda do teste acima — sem o mock, a rota nem chega a
  // montar `PessoasPage` para o clique abaixo alcançar.
  await interceptarRest(page, 'rpc/espacos_onde_posso', [EMPRESA_ID]);

  let corpoFuncionario: Record<string, unknown> | null = null;
  await page.route('**/functions/v1/criar-funcionario', (rota) => {
    corpoFuncionario = JSON.parse(rota.request().postData() ?? '{}') as Record<string, unknown>;
    return rota.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ usuario_id: 'novo-func', senha_provisoria: 'aB3d-9fGh-2KmZ' }),
    });
  });

  await page.goto('/empresa/pessoas');
  await page.getByRole('button', { name: /criar conta de funcion/i }).click();
  await page.getByLabel('Nome completo').fill('Bruna Alves');
  await page.getByLabel('E-mail').fill('bruna@empresa.com.br');
  await page.getByLabel('CPF').fill('11144477735');
  await page.getByLabel('Nascimento').fill('1990-05-20');
  await page.getByRole('button', { name: /criar conta/i }).click();

  await expect(page.getByText('aB3d-9fGh-2KmZ')).toBeVisible();
  expect(corpoFuncionario).not.toBeNull();
  expect((corpoFuncionario as unknown as Record<string, unknown>).espaco_id).toBe(EMPRESA_ID);
  expect((corpoFuncionario as unknown as Record<string, unknown>).espaco_id).not.toBe(UID);
});

test('sem NENHUM espaço de empresa: estado de erro com texto próprio, não um 403 do servidor', async ({
  page,
}) => {
  let chamouCriarFuncionario = false;
  await prepararRede(page);
  await injetarSessaoFake(page, UID);
  // Zero espaços — NENHUM, nem o pessoal. Desde a rodada de correção da T9b
  // (achado B-I2b) essa entrada exata deixou de ser o "admin removido do
  // próprio espaço" e passou a ser o ADMIN MASTER que se cadastrou pela
  // Recepção e perdeu o handoff: conta 'trabalho' nasce sem espaço pessoal
  // (0026), então zero espaços é a assinatura dela. O caso do admin removido
  // tem o espaço pessoal na lista e continua caindo em `EstadoSemEmpresa` —
  // provado em `porta-empresa.spec.ts`, nos dois sentidos.
  //
  // O que este teste continua medindo, e é o motivo dele existir: o estado tem
  // TEXTO PRÓPRIO em vez de um 403 do servidor, a Edge Function não é chamada
  // com o espaço errado, e a navegação lateral não fica de pé.
  await interceptarRest(page, 'espacos', []);
  await page.route('**/functions/v1/criar-funcionario', (rota) => {
    chamouCriarFuncionario = true;
    return rota.fulfill({ status: 403, contentType: 'application/json', body: '{}' });
  });

  await page.goto('/empresa/pessoas');

  await expect(page.getByRole('alert')).toContainText(/a empresa ainda não foi criada/i);
  await expect(page.getByRole('heading', { name: 'Pessoas' })).toHaveCount(0);
  expect(chamouCriarFuncionario, 'não deveria ter ido à Edge Function sem espaço nenhum').toBe(false);
  // M3 da revisão: nesse estado a navegação lateral não fica de pé com 7
  // links levando todos à mesma mensagem — leria como app quebrado, não
  // como problema de conta.
  await expect(page.locator('[data-nav-empresa]')).toHaveCount(0);
});

test('I1 (revisão): a consulta de espacos FALHANDO não é a mesma coisa que "confirmei que não há empresa"', async ({
  page,
}) => {
  let chamouCriarFuncionario = false;
  let chamouMembros = false;
  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await page.route('**/rest/v1/rpc/membros_do_espaco*', (rota) => {
    chamouMembros = true;
    return rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
  });
  await page.route('**/functions/v1/criar-funcionario', (rota) => {
    chamouCriarFuncionario = true;
    return rota.fulfill({ status: 403, contentType: 'application/json', body: '{}' });
  });
  // A consulta de `espacos` (a que resolve o espaço de EMPRESA da casca)
  // falha de verdade — status 500, não `[]`. Antes do achado I1,
  // `espacos === undefined` (o valor que um erro também produz) caía no
  // mesmo ramo de "sem sessão" e devolvia `espacoResolvido = true` por
  // vacuidade — reabrindo o item 2 (`PessoasPage` herdando o espaço
  // PESSOAL do provider).
  await page.route('**/rest/v1/espacos*', (rota) =>
    rota.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"erro simulado"}' }),
  );

  await injetarSessaoFake(page, UID);
  await page.goto('/empresa/pessoas');

  await expect(page.getByRole('alert')).toContainText(/não foi possível confirmar/i);
  // NÃO é a mesma mensagem de "sem empresa" — são estados diferentes.
  await expect(page.getByText(/não está vinculada a nenhuma empresa/i)).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Pessoas' })).toHaveCount(0);
  await expect(page.locator('[data-nav-empresa]')).toHaveCount(0);
  expect(chamouMembros, 'não deveria ter chamado membros_do_espaco com o espaço incerto').toBe(false);
  expect(chamouCriarFuncionario, 'não deveria ter ido à Edge Function com o espaço incerto').toBe(false);
});

test('N1 (revisão): um refetch que FALHA não apaga o app de empresa que já estava funcionando', async ({
  page,
}) => {
  // 1ª chamada: sucesso, com a empresa. Da 2ª em diante: 500 — simula o
  // REFETCH em segundo plano falhando (`useOnboarding.ts:74` dispara
  // `refetchQueries(['espacos','meus'])` logo após criar uma empresa; é o
  // gatilho real, não hipotético).
  let chamadasEspacos = 0;
  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  // Task 10: nav com os 8 itens exige o mock — mesma guarda dos testes acima.
  await interceptarRest(page, 'rpc/espacos_onde_posso', [EMPRESA_ID]);
  // Fase Hierarquia (22/09): a barra passa a depender de `useMeuVinculo`. Este
  // teste prova o refetch que falha, não a permissão -- o vínculo de dono
  // mantém a barra completa.
  await interceptarRest(page, 'espaco_membros', [
    { usuario_id: UID, papel: 'dono', cargo_id: null, setor_id: null, ativo: true },
  ]);
  await page.route('**/rest/v1/espacos*', (rota) => {
    chamadasEspacos += 1;
    if (chamadasEspacos === 1) {
      return rota.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([{ id: EMPRESA_ID, nome: 'Empresa N1', pessoal: false }]),
      });
    }
    return rota.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"erro simulado"}' });
  });

  await injetarSessaoFake(page, UID);
  await page.goto('/empresa/pessoas');

  // Estado inicial: app de pé, de verdade — nav e conteúdo.
  await expect(page.getByRole('heading', { name: 'Pessoas' })).toBeVisible();
  await expect(page.locator('[data-nav-empresa] a')).toHaveCount(ITENS_DA_NAV);
  await expect(page.getByRole('link', { name: 'Contratos' })).toBeVisible();

  // Força um REFETCH da MESMA query (sem `page.reload` — isso apagaria o
  // cache do React Query inteiro, o que não é o cenário: o cenário é uma
  // ATUALIZAÇÃO em segundo plano falhando enquanto a aba continua aberta).
  // `queryClient` é o MESMO singleton que o app já está usando — módulos ES
  // são cacheados por URL dentro da mesma página, então este `import()`
  // devolve a instância viva, não uma cópia nova.
  await page.evaluate(async () => {
    const { queryClient } = (await import(/* @vite-ignore */ '/src/lib/query-client.ts')) as {
      queryClient: { refetchQueries: (opts: { queryKey: unknown[] }) => Promise<unknown> };
    };
    await queryClient.refetchQueries({ queryKey: ['espacos', 'meus'] }).catch(() => {});
  });
  await expect.poll(() => chamadasEspacos).toBeGreaterThanOrEqual(2);

  // O app CONTINUA de pé: o refetch falhou, mas o dado bom da 1ª chamada
  // ainda está em cache — nada muda na tela. Antes do fix (`erroEspacos`
  // sozinho decidindo o ramo), isto trocava para "não foi possível
  // confirmar" e a navegação sumia (M3), mesmo com um app que funcionava
  // um instante atrás.
  await expect(page.getByRole('heading', { name: 'Pessoas' })).toBeVisible();
  await expect(page.locator('[data-nav-empresa] a')).toHaveCount(ITENS_DA_NAV);
  await expect(page.getByRole('link', { name: 'Contratos' })).toBeVisible();
  await expect(page.getByText(/não foi possível confirmar/i)).toHaveCount(0);
});
