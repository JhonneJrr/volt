/**
 * O primeiro login de quem se cadastrou pela Recepção — a tela do conserto de
 * 2026-08-21.
 *
 * ── O defeito, medido pelo dono ─────────────────────────────────────────────
 * Com confirmação de e-mail ativa (produção), o `signUp` volta SEM sessão e a
 * RPC `criar_espaco_empresa` não pode ser chamada. Até aqui o app jogava fora
 * os cinco campos que a Recepção acabara de coletar e o `OnboardingPage` pedia
 * `nome, cpf, nascimento, empresa, cnpj` DE NOVO — 100% do formulário, digitado
 * duas vezes. Agora os dados vêm presos à conta no `user_metadata` e
 * `useCadastroPendente` conclui sozinho.
 *
 * ── Por que estes testes e não outros ───────────────────────────────────────
 * · O caminho feliz assere sobre o CORPO QUE SAIU PELO FIO. "A tela mostrou o
 *   painel" não prova que os dados certos foram usados — provaria igual se a
 *   empresa nascesse com o CNPJ de outra pessoa.
 * · `criar_espaco_empresa` NÃO é idempotente: duas chamadas criam dois espaços
 *   e a segunda consome o teto de contas da 0029. Por isso a contagem é
 *   `toBe(1)`, não `toBeGreaterThan(0)` — e o teste força a janela em que o
 *   disparo duplo é possível, em vez de torcer para ela aparecer.
 * · A falha da RPC mostra a MENSAGEM: sem ela a pessoa repete o mesmo caminho
 *   e bate no mesmo muro (CNPJ já usado, teto de contas).
 *
 * REGRA DURA DO PROJETO: a rede morre aqui. `.env.local` aponta para o Supabase
 * de PRODUÇÃO — nenhum `route.continue()`, nenhum `route.fallback()`.
 */
import { expect, test } from 'playwright/test';
import type { Page, Route } from 'playwright/test';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';
import { VINCULO_QUE_VE_TUDO, itensParaNav } from '../../src/features/empresa/itensDeNavegacao';

// Os itens da nav com `gerir_pessoas`, DERIVADOS de `itensParaNav` (T23): a
// absorção de Pendências por Contas levou a lista de 14 para 13, e um número
// cravado transforma cada absorção em "teste vermelho que ninguém entende".
const ITENS_DA_NAV = itensParaNav(true, VINCULO_QUE_VE_TUDO).length;

const UID = 'admin-vindo-da-recepcao';
const EMPRESA_ID = 'espaco-torres-consultoria';
const CPF = '11144477735';
const CNPJ = 'A1B2C3D4E5F668';

/**
 * O metadado EXATAMENTE como o servidor o devolve — chaves em `snake_case`, do
 * jeito que `metadadosDoCadastro` as escreve no `options.data` do `signUp`.
 *
 * Escrito à mão de propósito, e não importado de `lib/cadastroEmpresa.ts`: aqui
 * o papel dele é ser o FORMATO DE FIO, o mesmo que `(G3)` de `recepcao.spec.ts`
 * assere na saída. Importar a função faria os dois lados concordarem por
 * construção — que é justamente o que não se quer medir aqui.
 */
const METADADOS_COMPLETOS = {
  tipo_conta: 'trabalho',
  nome: 'Joana Torres',
  cpf: CPF,
  nascimento: '1988-05-02',
  cnpj: CNPJ,
  nome_empresa: 'Torres Consultoria',
  // O GoTrue escreve `email_verified` no MESMO `raw_user_meta_data`, junto com
  // o que o app mandou. Está aqui porque é o que a produção entrega — e porque
  // é ele que muda de valor quando a pessoa confirma o e-mail (ver o teste da
  // execução única). `lerDadosPendentes` ignora chave que não conhece.
  email_verified: false,
};

interface Rede {
  /** Toda chamada a `/rest/v1/rpc/*`, na ordem, com o corpo que saiu. */
  rpc: Array<{ nome: string; corpo: Record<string, unknown> }>;
  /** Corpo de cada `PATCH /rest/v1/perfis` — é o `salvarNome`. */
  patchesPerfis: Array<Record<string, unknown>>;
  /** Vira `true` quando `criar_espaco_empresa` devolve sucesso. */
  criouEspaco: boolean;
}

function corpoDe(rota: Route): Record<string, unknown> {
  try {
    return JSON.parse(rota.request().postData() ?? '{}') as Record<string, unknown>;
  } catch {
    return {};
  }
}

async function prepararRede(
  page: Page,
  opcoes: { aoCriarEspaco?: (rota: Route, rede: Rede) => Promise<void> } = {},
): Promise<Rede> {
  const rede: Rede = { rpc: [], patchesPerfis: [], criouEspaco: false };

  // Contenção primeiro, específicas depois: o Playwright resolve rotas em LIFO,
  // então as registradas abaixo continuam vencendo estas duas.
  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await page.route('**/functions/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '{}' }),
  );

  // `perfis` faz DOIS papéis aqui, e por isso não dá para usar
  // `interceptarPerfilAcesso`: o GET é o gate do `ProtectedRoute` (conta de
  // TRABALHO — a assinatura de quem veio da Recepção), e o PATCH é o
  // `salvarNome` de `concluirCadastroEmpresa`, cujo corpo é prova.
  await page.route('**/rest/v1/perfis*', (rota) => {
    if (rota.request().method() === 'PATCH') {
      rede.patchesPerfis.push(corpoDe(rota));
      return rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
    }
    return rota.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ tipo_conta: 'trabalho', senha_provisoria: false }),
    });
  });

  // ZERO espaços até a empresa nascer. É a assinatura exata de quem confirmou o
  // e-mail e está entrando pela primeira vez: conta 'trabalho' não ganha espaço
  // pessoal (0026), então a lista vem vazia — e é isso que liga o hook.
  await page.route('**/rest/v1/espacos*', (rota) =>
    rota.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(
        rede.criouEspaco ? [{ id: EMPRESA_ID, nome: 'Torres Consultoria', pessoal: false }] : [],
      ),
    }),
  );

  // Fase Hierarquia (22/09): a barra passa a depender de `useMeuVinculo`. Quem
  // passa por este fluxo é o DONO da empresa que acabou de nascer -- o mesmo
  // raciocínio do mock de `espacos_onde_posso` logo abaixo.
  await page.route('**/rest/v1/espaco_membros*', (rota) =>
    rota.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(
        rede.criouEspaco
          ? [{ usuario_id: UID, papel: 'dono', cargo_id: null, setor_id: null, ativo: true }]
          : [],
      ),
    }),
  );

  await page.route('**/rest/v1/rpc/*', async (rota) => {
    const nome = new URL(rota.request().url()).pathname.split('/').pop() ?? '';
    const corpo = corpoDe(rota);
    rede.rpc.push({ nome, corpo });

    if (nome === 'criar_espaco_empresa') {
      if (opcoes.aoCriarEspaco) return opcoes.aoCriarEspaco(rota, rede);
      rede.criouEspaco = true;
      return rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(EMPRESA_ID) });
    }
    if (nome === 'definir_cpf') {
      return rota.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(corpo.p_cpf ?? ''),
      });
    }
    if (nome === 'espacos_onde_posso') {
      // Task 10: a nav só mostra "Hierarquia" para quem pode `gerir_pessoas`
      // — quem passa por este fluxo é o DONO da empresa que acabou de nascer
      // (o ramo que curto-circuita a RPC de verdade). Antes da empresa
      // existir (`!rede.criouEspaco`) não há espaço nenhum para perguntar, e
      // `[]` é honesto — mas também irrelevante: nesses estados a nav ainda
      // nem está de pé (ver `AppShellEmpresa`, `empresaDoUsuario === null`).
      return rota.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(rede.criouEspaco ? [EMPRESA_ID] : []),
      });
    }
    return rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
  });

  return rede;
}

const chamadasDe = (rede: Rede, nome: string) => rede.rpc.filter((c) => c.nome === nome);

// ── O caminho feliz: a empresa nasce sozinha, com os dados certos ───────────

test('primeiro login com metadado completo: a empresa nasce SOZINHA, sem formulário nenhum', async ({
  page,
}) => {
  const rede = await prepararRede(page);
  await injetarSessaoFake(page, UID, METADADOS_COMPLETOS);

  await page.goto('/empresa');

  // Chegou no painel. A navegação lateral só fica de pé quando a casca tem uma
  // empresa resolvida (`semNavegacao` em `AppShellEmpresa`) — é a âncora
  // positiva mais forte desta tela.
  await expect(page.locator('[data-nav-empresa] a')).toHaveCount(ITENS_DA_NAV);
  await expect(page.getByRole('link', { name: 'Contratos' })).toBeVisible();
  await expect(page.locator('main')).toContainText('Painel');

  // E não pediu NADA de novo — o defeito que o dono apontou. O par positivo
  // destes três seletores está no teste "o botão leva ao formulário manual",
  // logo abaixo: lá os mesmos `getByLabel`/`getByRole` acham os campos.
  await expect(page.getByLabel('CNPJ')).toHaveCount(0);
  await expect(page.getByLabel('Seu CPF')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Continuar o cadastro' })).toHaveCount(0);

  // ── O que saiu PELO FIO ───────────────────────────────────────────────────
  // "A tela mostrou o painel" não prova que os dados certos foram usados: uma
  // empresa criada com o CNPJ errado mostraria o mesmo painel.
  expect(rede.patchesPerfis, 'o nome do perfil não foi gravado com o que a Recepção coletou').toEqual([
    { nome: 'Joana Torres' },
  ]);
  expect(chamadasDe(rede, 'definir_cpf').map((c) => c.corpo)).toEqual([
    { p_cpf: CPF, p_data_nascimento: '1988-05-02' },
  ]);
  expect(chamadasDe(rede, 'criar_espaco_empresa').map((c) => c.corpo)).toEqual([
    { p_nome: 'Torres Consultoria', p_cnpj: CNPJ },
  ]);
});

// ── A trava de execução única ───────────────────────────────────────────────

test('a RPC de criar empresa é chamada EXATAMENTE UMA VEZ, mesmo com a sessão reemitida no meio', async ({
  page,
}) => {
  // O portão segura a resposta de `criar_espaco_empresa`: enquanto ele não
  // abre, a chamada está EM VOO — que é a janela exata que a trava de
  // `useCadastroPendente` protege.
  let abrirPortao: () => void = () => {};
  const portao = new Promise<void>((resolver) => {
    abrirPortao = resolver;
  });

  const rede = await prepararRede(page, {
    aoCriarEspaco: async (rota, r) => {
      await portao;
      r.criouEspaco = true;
      await rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(EMPRESA_ID) });
    },
  });
  await injetarSessaoFake(page, UID, METADADOS_COMPLETOS);

  await page.goto('/empresa');

  // Prova de que estamos DENTRO da janela — sem estas duas asserções o resto do
  // teste poderia rodar antes de a primeira chamada sair e não medir nada.
  // A segunda é a que importa: "Criando sua empresa…" aparece no `setEstado`,
  // ANTES da rede, então só ela não garante que a RPC já esteja presa no portão.
  await expect(page.getByText('Criando sua empresa…')).toBeVisible();
  await expect
    .poll(() => chamadasDe(rede, 'criar_espaco_empresa').length, {
      message: 'a primeira chamada não saiu — a janela do disparo duplo nem chegou a abrir',
    })
    .toBe(1);

  // ── O gatilho do segundo disparo, e por que ele é REAL ────────────────────
  //
  // `useAuth.ts:47` faz `queryClient.setQueryData(['auth','sessao'], sessao)` a
  // CADA evento do `onAuthStateChange` — e `metadata` está nas dependências do
  // efeito de `useCadastroPendente`. Identidade nova, efeito de novo.
  //
  // Um clone com conteúdo IDÊNTICO não serve, e a primeira versão deste teste
  // caiu nisso: o `structuralSharing` do React Query (ligado por padrão)
  // compara profundamente e REUSA as referências antigas quando nada mudou —
  // o efeito nem acorda. Foi assim que o mutante "sem trava" sobreviveu à
  // primeira tentativa.
  //
  // O que MUDA de verdade é `email_verified`: o GoTrue o mantém dentro do
  // mesmo `raw_user_meta_data`, e ele vira `true` exatamente quando a pessoa
  // confirma o e-mail — que é o evento que acabou de acontecer nesta tela.
  // Conteúdo diferente, referência nova, efeito reexecutado com a primeira
  // chamada ainda em voo. É o cenário do mundo, não um artifício.
  await page.evaluate(async () => {
    const { queryClient } = (await import(/* @vite-ignore */ '/src/lib/query-client.ts')) as {
      queryClient: {
        getQueryData: (chave: unknown[]) => unknown;
        setQueryData: (chave: unknown[], valor: unknown) => void;
      };
    };
    const novo = JSON.parse(JSON.stringify(queryClient.getQueryData(['auth', 'sessao']))) as {
      user: { user_metadata: Record<string, unknown> };
    };
    novo.user.user_metadata.email_verified = true;
    queryClient.setQueryData(['auth', 'sessao'], novo);
  });

  // Espera LIMITADA e deliberada: um segundo disparo faz a sequência inteira
  // sair de novo, e as três rotas são mockadas (respondem na hora) — só a
  // última fica presa no portão, e ela é REGISTRADA antes de esperar. 800ms é
  // uma ordem de grandeza acima desse round-trip local: se a segunda chamada
  // não apareceu aqui, ela não vai aparecer.
  await page.waitForTimeout(800);

  // A asserção que dá nome ao teste, e ela é medida com a primeira chamada
  // AINDA EM VOO — que é quando o dano aconteceria. `criar_espaco_empresa` não
  // é idempotente: duas chamadas criam DOIS espaços e a segunda consome o teto
  // de contas da 0029. Como o CNPJ é único no índice, a segunda ainda pode
  // falhar e deixar a pessoa vendo um erro sobre a empresa que ela acabou de
  // criar com sucesso.
  expect(chamadasDe(rede, 'criar_espaco_empresa').length, 'a empresa foi criada mais de uma vez').toBe(1);
  expect(chamadasDe(rede, 'definir_cpf').length, 'o CPF foi definido mais de uma vez').toBe(1);
  expect(rede.patchesPerfis.length, 'o nome foi gravado mais de uma vez').toBe(1);

  abrirPortao();

  // Âncora positiva: uma vez SÓ, mas essa uma vez funcionou de verdade.
  await expect(page.locator('[data-nav-empresa] a')).toHaveCount(ITENS_DA_NAV);
  await expect(page.getByRole('link', { name: 'Contratos' })).toBeVisible();
  await expect(page.locator('main')).toContainText('Painel');
  expect(chamadasDe(rede, 'criar_espaco_empresa').length, 'criou de novo depois de concluir').toBe(1);
});

// ── Falha fechado: sem metadado confiável, nada é criado ────────────────────

for (const [situacao, metadados] of [
  // Quem se cadastrou ANTES desta mudança: a conta existe, o metadado não.
  ['metadado ausente', {}],
  // Metadado truncado (campo perdido em qualquer ponto da viagem).
  ['metadado sem o CNPJ', { ...METADADOS_COMPLETOS, cnpj: '' }],
  // Documento que não fecha o dígito verificador: a 0021 recusaria no servidor,
  // mas aí a pessoa já teria visto "Criando sua empresa…" e um erro de banco no
  // lugar do formulário que resolve o problema dela.
  ['CPF com dígito verificador inválido', { ...METADADOS_COMPLETOS, cpf: '11144477734' }],
] as const) {
  test(`${situacao}: não cria NADA, e oferece o cadastro manual`, async ({ page }) => {
    const rede = await prepararRede(page);
    await injetarSessaoFake(page, UID, metadados);

    await page.goto('/empresa');

    await expect(page.getByRole('button', { name: 'Continuar o cadastro' })).toBeVisible();
    await expect(page.getByRole('alert')).toContainText(/a empresa ainda não foi criada/i);
    // Sem erro: este não é o estado "falhou", é o estado "nunca comecei".
    await expect(page.getByText(/Não deu para criar sua empresa/i)).toHaveCount(0);

    expect(chamadasDe(rede, 'criar_espaco_empresa'), 'criou empresa com metadado que não dá para confiar').toEqual([]);
    expect(chamadasDe(rede, 'definir_cpf'), 'gravou CPF com metadado que não dá para confiar').toEqual([]);
    expect(rede.patchesPerfis, 'gravou nome com metadado que não dá para confiar').toEqual([]);
  });
}

test('o botão leva ao formulário manual — a rede que sobrou para quem não tem metadado', async ({ page }) => {
  await prepararRede(page);
  await injetarSessaoFake(page, UID);

  await page.goto('/empresa');
  await page.getByRole('button', { name: 'Continuar o cadastro' }).click();

  // Par POSITIVO dos `toHaveCount(0)` do caminho feliz: os MESMOS seletores,
  // achando os mesmos campos. Sem isto, aquelas três asserções passariam
  // igualzinho se os rótulos tivessem sido renomeados.
  await expect(page).toHaveURL(/\/onboarding\?caminho=criar-empresa/);
  await expect(page.getByLabel('CNPJ')).toBeVisible();
  await expect(page.getByLabel('Seu CPF')).toBeVisible();
});

// ── A RPC recusando: a pessoa precisa saber O QUE falhou ────────────────────

test('a RPC recusando: mostra a mensagem do erro E o botão — não um beco sem saída', async ({ page }) => {
  const MSG = 'Este CNPJ já está cadastrado em outra empresa.';
  const rede = await prepararRede(page, {
    aoCriarEspaco: (rota) =>
      rota.fulfill({
        status: 400,
        contentType: 'application/json',
        body: JSON.stringify({ message: MSG }),
      }),
  });
  await injetarSessaoFake(page, UID, METADADOS_COMPLETOS);

  await page.goto('/empresa');

  const alerta = page.getByRole('alert');
  // A mensagem do banco, inteira. "Continue o cadastro" sozinho faria a pessoa
  // repetir o mesmo caminho e bater no mesmo muro.
  await expect(alerta).toContainText(MSG);
  // Par POSITIVO, com o MESMO seletor, dos `toHaveCount(0)` dos três testes de
  // falha fechado: lá este título NÃO existe porque nada foi tentado; aqui ele
  // existe porque a tentativa falhou. Sem este par, aquelas asserções passariam
  // por vacuidade se o título fosse renomeado.
  await expect(page.getByText(/Não deu para criar sua empresa/i)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Continuar o cadastro' })).toBeVisible();

  // E não fica insistindo: uma tentativa em laço bateria no teto de contas da
  // 0029 e deixaria a pessoa sem nada e sem explicação.
  await page.waitForTimeout(500);
  expect(chamadasDe(rede, 'criar_espaco_empresa').length, 'o hook insistiu depois da recusa').toBe(1);
});
