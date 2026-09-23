/**
 * A janela `aindaResolvendoNav` (Task 10, `AppShellEmpresa.tsx:328`) — o app já
 * sabe que existe uma empresa (`empresaDoUsuario !== null`), mas a RPC
 * `espacos_onde_posso('gerir_pessoas')` ainda está em voo, decidindo se o item
 * "Hierarquia" entra na navegação. Enquanto isso, `semNavegacao` suprime
 * `<NavEmpresa>` e o véu — mas a `TopbarEmpresa` continua montada (o app ESTÁ
 * funcionando, só falta um veredito).
 *
 * ── O defeito original e a correção (Fix round 1, Important 4 da revisão) ───
 * Antes da correção, `aoAbrirNavegacao` era passado incondicionalmente para a
 * `TopbarEmpresa` — o botão "Abrir navegação" renderizava e reagia ao clique
 * (`setGavetaAberta(true)`), mas como `<NavEmpresa>` e o véu estavam
 * suprimidos por `semNavegacao`, nada abria: um clique MORTO, o próprio
 * defeito que `TopbarEmpresaProps` (docblock de `aoAbrirNavegacao`) existe
 * para evitar. A correção (`AppShellEmpresa.tsx:596`) passa
 * `aoAbrirNavegacao={semNavegacao ? undefined : () => setGavetaAberta(true)}`
 * — como `TopbarEmpresa` só renderiza o botão quando a função vem
 * (`TopbarEmpresa.tsx:77`), o botão simplesmente NÃO EXISTE durante esta
 * janela, em vez de existir e não responder. `mostrarBotaoMenuNaCasca`
 * (`AppShellEmpresa.tsx:616`) segue a mesma regra para o botão irmão que a
 * CASCA (não a topbar) desenha nos ramos sem topbar — também ausente aqui.
 *
 * Este teste prova as DUAS pontas: (1) durante `aindaResolvendoNav`, nenhum
 * botão "Abrir navegação" existe em lugar nenhum do DOM — a regressão do
 * clique morto não pode voltar; (2) assim que a RPC responde, a navegação e o
 * botão nascem juntos, e o botão funciona de verdade (abre a Gaveta).
 *
 * Nenhum código de produto foi tocado para este teste — a correção já estava
 * no código (dívida 29 do ROADMAP-EMPRESA.md); faltava só a prova.
 *
 * Fix round 1 (achado Important da revisão da fase Hierarquia, 23/09): o
 * segundo teste deste arquivo prova a MESMA janela por um caminho que faltava
 * — `aindaResolvendoNav` também esperar o VÍNCULO (`useMeuVinculo`), não só
 * `carregandoGerencio`. Desta vez o código de produto FOI tocado
 * (`AppShellEmpresa.tsx`) para fechar o flicker que o achado mediu.
 *
 * REGRA DURA DO PROJETO: sessão FALSA em `localStorage`, nenhuma rede real.
 */
import { expect, test } from 'playwright/test';
import { VINCULO_QUE_VE_TUDO, itensParaNav } from '../../src/features/empresa/itensDeNavegacao';
import { interceptarPerfilAcesso, interceptarRest } from '../visual/helpers/mock-rest';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';

const EMPRESA_ID = 'empresa-topbar-resolucao-nav';

/**
 * O tamanho final da nav, DERIVADO de `itensParaNav` (T23 da fase Contas) e
 * nunca cravado: a absorcao de Pendencias pela tela unica de Contas (16/09)
 * tirou um item da barra e o `14` escrito a mao aqui virou falso no mesmo dia.
 * A RPC deste teste devolve a empresa, entao a lista e a COM Hierarquia.
 */
const ITENS_DA_NAV = itensParaNav(true, VINCULO_QUE_VE_TUDO).length;

test('o botão "Abrir navegação" some durante aindaResolvendoNav e volta funcional assim que a RPC responde', async ({
  page,
}) => {
  // O portão que segura `espacos_onde_posso` em voo — a MESMA RPC que mantém
  // `carregandoGerencio` (e portanto `aindaResolvendoNav`) em `true` enquanto
  // não responde (ver `useEspacosOndeGerencio`, `lib/hooks/useEspacoGestao.ts`).
  let abrirPortao: () => void = () => {};
  const portao = new Promise<void>((resolver) => {
    abrirPortao = resolver;
  });

  // Contenção primeiro, específicas depois: o Playwright resolve rotas em
  // LIFO, então as registradas abaixo continuam vencendo esta.
  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  // `espacos` resolve NORMAL e na hora — só `espacos_onde_posso` fica presa.
  // Uma empresa não-pessoal já na lista é o que faz `empresaDoUsuario` deixar
  // de ser `null` e `aindaResolvendoNav` virar `true` (`AppShellEmpresa.tsx:328`).
  await interceptarRest(page, 'espacos', [
    { id: EMPRESA_ID, nome: 'Empresa Topbar Resolução Nav', pessoal: false },
  ]);
  await page.route('**/rest/v1/rpc/espacos_onde_posso*', async (rota) => {
    await portao;
    await rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([EMPRESA_ID]) });
  });

  // Fase Hierarquia (22/09): a barra passa a depender de `useMeuVinculo`. Este
  // arquivo prova a janela `aindaResolvendoNav`, não a permissão -- o vínculo
  // de dono mantém a barra completa quando a RPC libera o portão.
  await interceptarRest(page, 'espaco_membros', [
    { usuario_id: 'usuario-topbar-resolucao-nav', papel: 'dono', cargo_id: null, setor_id: null, ativo: true },
  ]);
  await injetarSessaoFake(page, 'usuario-topbar-resolucao-nav');
  // Abaixo do breakpoint `lg:` — o botão "Abrir navegação" só existe nesta
  // faixa (`lg:hidden` em `TopbarEmpresa.tsx`); acima dele a barra fica
  // sempre de pé (`lg:relative`) e este cenário não se aplica.
  await page.setViewportSize({ width: 800, height: 900 });

  await page.goto('/empresa');

  // ── Âncora positiva: estamos DENTRO da janela certa ───────────────────────
  // "Painel" é o título que só a `TopbarEmpresa` desenha (`itemAtual.rotulo`
  // de `/empresa`) — prova que o ramo "app funcionando" está montado, não um
  // dos outros ramos sem topbar (`carregandoEspacos`, `semEmpresa`) que
  // TAMBÉM suprimem a nav mas por outro motivo. Combinado com a nav ausente
  // logo abaixo, isso pina exatamente `aindaResolvendoNav`.
  await expect(page.locator('main')).toContainText('Painel');
  await expect(page.locator('[data-nav-empresa]')).toHaveCount(0);

  // ── A prova da correção: nenhum "Abrir navegação" morto no DOM ───────────
  // Antes da correção este botão existia e não fazia nada ao clicar. Depois
  // dela, ele simplesmente não existe enquanto a janela dura — nem na topbar
  // (`aoAbrirNavegacao` vira `undefined`), nem no botão irmão da casca
  // (`mostrarBotaoMenuNaCasca` segue a mesma guarda `semNavegacao`).
  await expect(page.getByRole('button', { name: 'Abrir navegação' })).toHaveCount(0);

  // ── Libera o portão: a RPC responde, a janela fecha ───────────────────────
  abrirPortao();

  // A navegação nasce no tamanho final (`espacos_onde_posso` devolveu a
  // empresa, então "Hierarquia" entra) — âncora positiva de que o app saiu da
  // janela de resolução e chegou ao estado normal.
  const nav = page.locator('[data-nav-empresa]');
  await expect(nav.locator('a')).toHaveCount(ITENS_DA_NAV);
  await expect(nav.getByRole('link', { name: 'Contratos' })).toBeVisible();

  // E o botão "Abrir navegação" voltou — desta vez de verdade: clicar nele
  // abre a Gaveta. Mesma prova de "abriu" que `nav-gaveta.spec.ts` usa
  // (`toBeInViewport()` do painel).
  const botaoMenu = page.getByRole('button', { name: 'Abrir navegação' });
  await expect(botaoMenu).toBeVisible();
  await botaoMenu.click();
  await expect(nav).toBeInViewport();
});

// Fix round 1 (achado Important da revisão): `aindaResolvendoNav` só esperava
// `carregandoGerencio` (a RPC `espacos_onde_posso`, presa no teste acima) --
// mas o VÍNCULO (`useMeuVinculo`, que passou a decidir os dez itens de
// módulo) é uma resolução SEPARADA, e na app real ela quase sempre termina
// DEPOIS de `carregandoGerencio` (o `useEffect` que grava `espacoId` só roda
// depois de `empresaDoUsuario` resolver, e é isso que habilita as queries do
// vínculo). Este teste inverte o portão do teste acima: `espacos_onde_posso`
// responde NA HORA, e é `espaco_membros` (uma das três queries de
// `useMeuVinculo`) que fica presa -- exatamente o caminho que o teste de cima
// não cobre.
test('a barra fica ausente até o VÍNCULO resolver, não só a RPC de gerir_pessoas (Fix round 1)', async ({
  page,
}) => {
  let abrirPortaoVinculo: () => void = () => {};
  const portaoVinculo = new Promise<void>((resolver) => {
    abrirPortaoVinculo = resolver;
  });
  let chamouEspacosOndePosso = false;
  const UID = 'usuario-topbar-resolucao-nav-vinculo';

  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [
    { id: EMPRESA_ID, nome: 'Empresa Topbar Resolução Nav', pessoal: false },
  ]);
  // Ao contrário do teste acima: esta RPC responde DE IMEDIATO — o portão
  // está no vínculo, não aqui.
  await page.route('**/rest/v1/rpc/espacos_onde_posso*', (rota) => {
    chamouEspacosOndePosso = true;
    return rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([EMPRESA_ID]) });
  });
  await page.route('**/rest/v1/espaco_membros*', async (rota) => {
    await portaoVinculo;
    return rota.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([{ usuario_id: UID, papel: 'dono', cargo_id: null, setor_id: null, ativo: true }]),
    });
  });

  await injetarSessaoFake(page, UID);
  await page.setViewportSize({ width: 800, height: 900 });

  await page.goto('/empresa');

  // ── Âncora positiva: estamos DENTRO da janela certa ───────────────────────
  await expect(page.locator('main')).toContainText('Painel');
  await expect(page.locator('[data-nav-empresa]')).toHaveCount(0);

  // A RPC de `gerir_pessoas` JÁ respondeu — sem o fix, é exatamente aqui que
  // `aindaResolvendoNav` teria virado `false` e a barra teria nascido PEQUENA
  // (fail-closed, só Painel/Lançamentos) antes de saltar para o tamanho
  // final quando o vínculo chegasse. Com o fix, ela continua ausente.
  await expect.poll(() => chamouEspacosOndePosso).toBe(true);
  await expect(page.locator('[data-nav-empresa]')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Abrir navegação' })).toHaveCount(0);

  // ── Libera o vínculo: a barra nasce no tamanho FINAL de uma vez ──────────
  abrirPortaoVinculo();

  const nav = page.locator('[data-nav-empresa]');
  await expect(nav.locator('a')).toHaveCount(ITENS_DA_NAV);
  await expect(nav.getByRole('link', { name: 'Contratos' })).toBeVisible();
});
