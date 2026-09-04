/**
 * Comercial -- carteira de clientes e funil de oportunidades (fase 1, 03/09,
 * setor 4 do `docs/MAPA-DE-PROCESSOS.md`; microprocessos `4.1` captacao de
 * leads, `4.2` qualificacao e `4.7` registro de ganho ou perda).
 *
 * UM teste de FUMAÇA só (política do dono, 02/09 — "testes bem menores"): as
 * duas sub-abas montam, o negócio cai sob o grupo do estágio dele, e o rodapé
 * do pipeline soma SÓ as abertas. O formulário, o aviso de nome repetido, a
 * troca de estágio e a recusa do `23001` o dono valida à mão pelo roteiro do
 * relatório final.
 *
 * ATENCAO: A topbar NÃO diz "Comercial" aqui, e isso não é defeito: rota de preview
 * não casa com `pathname.startsWith(item.para)` (`TopbarEmpresa.tsx:70-72`), e
 * toda `__preview` cai no fallback 'Empresa'. Quem prova o nome do item é
 * `paleta.spec.ts`, em rota real.
 *
 * Molde de mock de rede idêntico a `metas-de-receita.spec.ts` (mesma suíte).
 * `espaco_id` `'usuario-mock'` é o que a rota de preview injeta (`router.tsx`,
 * `previewEmpresaComercial`).
 *
 * `cargos` entra no laço de mocks junto de `espaco_membros`/`setores`: e onde
 * `useMeuVinculo` (usado por ClientesDoEspaco e OportunidadesDoEspaco) busca
 * o vinculo do usuario -- sem mockar, a query fica pendente/erro e a tela
 * nunca decide se e dono. Aprendido na fase anterior (Projetos).
 *
 * ⚠️ `pedidos` entrou no mesmo laço em 04/09 (T11, costura com Vendas):
 * `OportunidadesDoEspaco` agora chama `usePedidos` para decidir se "Gerar
 * pedido" aparece (some quando a oportunidade já tem pedido vivo). A última
 * asserção deste arquivo prova essa costura do lado do Comercial -- o outro
 * lado, a abertura do diálogo por `?novo=`, é o `vendas.spec.ts` novo.
 */
import { expect, test } from 'playwright/test';

const MOMENTO_DOS_MOCKS = new Date('2026-09-15T12:00:00');

const CLIENTE = {
  id: 'cli-1',
  espaco_id: 'usuario-mock',
  nome: 'Padaria Central',
  email: 'contato@padaria.local',
  telefone: '(11) 90000-0000',
  observacoes: null,
  criado_em: '2026-09-02T10:00:00Z',
};

const OPORTUNIDADE_ABERTA = {
  id: 'opo-1',
  espaco_id: 'usuario-mock',
  cliente_id: 'cli-1',
  titulo: 'Fornecimento mensal',
  estagio: 'lead',
  valor_estimado: 15000,
  data_prevista: '2026-10-10',
  data_fechamento: null,
  responsavel_id: null,
  observacoes: null,
  motivo_perda: null,
  criado_em: '2026-09-02T11:00:00Z',
  cliente: { nome: 'Padaria Central' },
};

const OPORTUNIDADE_GANHA = {
  ...OPORTUNIDADE_ABERTA,
  id: 'opo-2',
  titulo: 'Reforma do salao',
  estagio: 'ganho',
  valor_estimado: 40000,
  data_prevista: null,
  data_fechamento: '2026-09-10',
  criado_em: '2026-09-01T11:00:00Z',
};

test('Comercial: o negócio cai sob o grupo do estágio dele e o pipeline soma só as abertas (4.2/4.7)', async ({
  page,
}) => {
  await page.clock.setFixedTime(MOMENTO_DOS_MOCKS);
  for (const tabela of ['categorias', 'setores', 'cargos', 'orcamentos', 'transacoes', 'contas', 'espaco_membros', 'pedidos']) {
    await page.route(`**/rest/v1/${tabela}*`, (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
    );
  }
  await page.route('**/rest/v1/rpc/membros_do_espaco*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await page.route('**/rest/v1/clientes*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([CLIENTE]) }),
  );
  await page.route('**/rest/v1/oportunidades*', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([OPORTUNIDADE_ABERTA, OPORTUNIDADE_GANHA]),
    }),
  );

  await page.goto('/__preview/empresa-comercial');

  // A sub-aba padrão é o funil -- é ele que se abre todo dia.
  const funil = page.getByTestId('oportunidades');
  await expect(funil).toBeVisible();

  // Cada negócio sob o grupo do estágio DELE. As duas âncoras positivas vêm
  // antes do negativo: as duas linhas existem, cada uma no seu grupo.
  const grupoLead = funil.getByTestId('grupo-lead');
  const grupoGanho = funil.getByTestId('grupo-ganho');
  await expect(grupoLead).toContainText('Fornecimento mensal');
  await expect(grupoGanho).toContainText('Reforma do salao');
  await expect(grupoLead).not.toContainText('Reforma do salao');

  // O grupo VAZIO continua na tela -- é ele que mostra o buraco do funil.
  await expect(funil.getByTestId('grupo-qualificado')).toContainText('nenhum negócio nesta etapa');

  // O rodapé soma SÓ as abertas: 15.000 entra, os 40.000 do ganho não.
  const rodape = funil.getByTestId('funil-total');
  await expect(rodape).toContainText('R$ 15.000,00');
  await expect(rodape).toContainText('1 oportunidade aberta');

  // UM clique -- o teto do teste de fumaça.
  await page.getByRole('tab', { name: 'Clientes' }).click();

  const carteira = page.getByTestId('clientes');
  await expect(carteira).toBeVisible();
  await expect(carteira).toContainText('Padaria Central');
  await expect(carteira).toContainText('1 cliente');
});

test('Comercial: "Gerar pedido" aponta para Vendas só na oportunidade ganha (T9, costura com Vendas)', async ({
  page,
}) => {
  await page.clock.setFixedTime(MOMENTO_DOS_MOCKS);
  for (const tabela of ['categorias', 'setores', 'cargos', 'orcamentos', 'transacoes', 'contas', 'espaco_membros', 'pedidos']) {
    await page.route(`**/rest/v1/${tabela}*`, (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
    );
  }
  await page.route('**/rest/v1/rpc/membros_do_espaco*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await page.route('**/rest/v1/clientes*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([CLIENTE]) }),
  );
  await page.route('**/rest/v1/oportunidades*', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([OPORTUNIDADE_ABERTA, OPORTUNIDADE_GANHA]),
    }),
  );

  await page.goto('/__preview/empresa-comercial');

  const funil = page.getByTestId('oportunidades');
  await expect(funil).toBeVisible();

  // Âncora positiva: a oportunidade GANHA tem o link, e ele aponta para o
  // lugar certo -- `<Link>` de verdade (não `onClick`+`navigate`), então o
  // `href` se lê sem clicar (clicar de verdade bateria no `ProtectedRoute`,
  // que redireciona pra `/login` nesta página de preview sem sessão).
  const linhaGanha = funil.getByRole('row').filter({ hasText: 'Reforma do salao' });
  const linkGerarPedido = linhaGanha.getByRole('link', { name: 'Gerar pedido' });
  await expect(linkGerarPedido).toBeVisible();
  await expect(linkGerarPedido).toHaveAttribute('href', `/empresa/vendas?novo=${OPORTUNIDADE_GANHA.id}`);

  // O negativo, na MESMA prova: a oportunidade que não está em `ganho` não
  // tem a ação -- sem isso, "Gerar pedido" poderia estar em toda linha e o
  // teste ainda passaria.
  const linhaAberta = funil.getByRole('row').filter({ hasText: 'Fornecimento mensal' });
  await expect(linhaAberta.getByRole('link', { name: 'Gerar pedido' })).toHaveCount(0);
});
