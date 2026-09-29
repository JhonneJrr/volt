/**
 * Fumaça da fase Hierarquia (verbos `ver_<modulo>`, 22/09) — microprocessos
 * `3.1` matriz de alçadas e `3.5` controle de acessos.
 *
 * O QUE ELE PROVA, e só isto: a barra e a rota obedecem ao CARGO. A prova de
 * aceitação do dono, literal — *"se eu botar só consultor, eu veria apenas o
 * consultor e os lançamentos?"*.
 *
 * O que ele NÃO prova (e o dono valida à mão, como combinado desde 02/09): o
 * Painel bloco a bloco e a matriz de cargo. E o que barra de verdade continua
 * sendo o RLS da 0071, provado no PGlite pelas Tasks 3–7 — uma barra escondida
 * não protege ninguém.
 *
 * REGRA DURA DO PROJETO: sessão FALSA em `localStorage`, nenhuma rede real.
 */
import { expect, test } from 'playwright/test';
import { itensParaNav } from '../../src/features/empresa/itensDeNavegacao';
import { PERMISSOES } from '../../src/lib/permissoes';
import type { Permissao, VinculoParaModulo } from '../../src/lib/permissoes';
import { interceptarPerfilAcesso, interceptarRest } from '../visual/helpers/mock-rest';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';

const UID = 'usuario-ver-por-modulo';
const EMPRESA_ID = 'empresa-ver-por-modulo';
const CARGO_ID = 'cargo-ver-por-modulo';

const SO_CONSULTOR: Permissao[] = ['lancar', 'anexar_nota', 'editar_proprio', 'usar_consultor'];
const TODOS: Permissao[] = [...PERMISSOES];
// Achado ao rodar o Step 2 (T13): `SO_CONSULTOR` TEM `usar_consultor`, e o
// módulo `consultor` (`MODULOS`) é `ver: 'usar_consultor'` -- então
// `/empresa/consultor` é justamente uma das rotas que este cargo ALCANÇA (é
// por isso que "Consultor" está entre os três itens visíveis no primeiro
// teste). Reusar `SO_CONSULTOR` nas DOZE rotas contradiria a própria régua da
// fase: uma delas não redirecionaria. O teste do laço usa um cargo SEM
// NENHUM verbo de módulo -- só o chão de todo cargo (`lancar`, `anexar_nota`,
// `editar_proprio`, o mesmo default da 0030/`VERBOS_DE_PARTIDA`) -- para que
// as doze, de fato, redirecionem todas.
const SEM_VERBO_DE_MODULO: Permissao[] = ['lancar', 'anexar_nota', 'editar_proprio'];

// As duas contagens DERIVADAS de `itensParaNav`, nunca cravadas — a mesma
// disciplina que `nav-por-permissao.spec.ts` adotou na T23 da fase Contas.
function esperados(permissoes: Permissao[]): string[] {
  const vinculo: VinculoParaModulo = { papel: 'membro', permissoes };
  return itensParaNav(false, vinculo).map((i) => i.rotulo);
}

const ROTULOS_SO_CONSULTOR = esperados(SO_CONSULTOR);
const ROTULOS_TODOS = esperados(TODOS);

async function prepararRede(
  page: import('playwright/test').Page,
  permissoes: Permissao[],
): Promise<void> {
  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [
    { id: EMPRESA_ID, nome: 'Empresa Ver Por Módulo', pessoal: false },
  ]);

  // O VÍNCULO — é ele que a barra, a rota e o Painel leem (`useMeuVinculo`).
  // As três tabelas: `espaco_membros` dá papel/cargo/setor, `cargos` dá o
  // escopo e os verbos, `setores` dá o nome.
  await interceptarRest(page, 'espaco_membros', [
    {
      espaco_id: EMPRESA_ID, usuario_id: UID, papel: 'membro',
      cargo_id: CARGO_ID, setor_id: null, ativo: true, criado_em: '2026-01-01T00:00:00Z',
    },
  ]);
  await interceptarRest(page, 'cargos', [
    {
      id: CARGO_ID, espaco_id: EMPRESA_ID, nome: 'Cargo de teste',
      nivel: 5, escopo: 'proprios', protegido: false, permissoes,
    },
  ]);
  await interceptarRest(page, 'setores', []);

  // Sem `gerir_pessoas`: a barra não ganha Hierarquia por este caminho.
  await page.route('**/rest/v1/rpc/espacos_onde_posso*', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );

  await injetarSessaoFake(page, UID);
}

test(`7.1: cargo só com Consultor — a barra tem ${ROTULOS_SO_CONSULTOR.length} itens`, async ({ page }) => {
  await prepararRede(page, SO_CONSULTOR);

  await page.goto('/empresa');
  await expect(page.getByRole('main').getByRole('heading', { name: 'Painel' })).toBeVisible();

  const nav = page.locator('[data-nav-empresa]');
  await expect(nav.locator('a')).toHaveCount(ROTULOS_SO_CONSULTOR.length);
  // ÂNCORAS POSITIVAS: os três que ELE DEVE ver estão lá...
  await expect(nav.getByRole('link', { name: 'Lançamentos' })).toBeVisible();
  // Escopado a `[data-nav-empresa]`: o Painel novo (Task 19/23) deu ao bloco
  // Consultor um TÍTULO que também é link com o texto exato "Consultor"
  // (`registroDeBlocos.ts`, mesmo href `/empresa/consultor`) -- outros seis
  // blocos repetem o mesmo padrão (Comercial, Vendas, Contratos, Faturamento,
  // Suporte, Orçamento: o título do bloco nomeia o módulo que ele resume).
  // Não é ambiguidade real para quem usa a tela (nav e conteúdo são landmarks
  // distintos, o mesmo padrão de qualquer dashboard com atalho no card), mas
  // SEM o escopo o `getByRole` de página inteira resolve para os dois em modo
  // estrito -- o mesmo achado do Step 2 sobre "não inventar o seletor", uma
  // camada acima.
  await expect(nav.getByRole('link', { name: 'Consultor', exact: true })).toBeVisible();
  // ...e os que ele não deve, não.
  await expect(nav.getByRole('link', { name: 'Contratos' })).toHaveCount(0);
  await expect(nav.getByRole('link', { name: 'Contas' })).toHaveCount(0);
  await expect(nav.getByRole('link', { name: 'Faturamento' })).toHaveCount(0);
});

test('7.1: cargo sem nenhum verbo de módulo — as DOZE rotas de módulo caem no Painel', async ({ page }) => {
  await prepararRede(page, SEM_VERBO_DE_MODULO);

  // 🔴 AS DOZE, EM LAÇO, NUM TESTE SÓ. Provar `/empresa/contratos` e parar
  // aferiria `RotaPorModulo` numa das doze aplicações — e é justamente a rota
  // esquecida no registro (Task 9, Step 2) que este teste existe para pegar.
  // A lista é a MESMA do Step 2 da Task 9, na mesma ordem.
  const ROTAS_DE_MODULO = [
    '/empresa/contas',
    '/empresa/comercial',
    '/empresa/vendas',
    '/empresa/contratos',
    '/empresa/faturamento',
    '/empresa/suporte',
    '/empresa/dre',
    '/empresa/analises',
    '/empresa/orcamento',
    '/empresa/consultor',
    '/empresa/perfil/fiscal',
    '/empresa/perfil/suporte',
  ];
  expect(ROTAS_DE_MODULO).toHaveLength(12); // âncora: a lista não encolheu

  for (const rota of ROTAS_DE_MODULO) {
    await page.goto(rota);
    // A URL prova o redirect — uma tela em branco no caminho certo passaria por
    // uma asserção só de conteúdo.
    await expect(page, rota).toHaveURL(/\/empresa$/);
  }

  // ÂNCORA POSITIVA, no fim: o Painel realmente monta (D2 — ele é visível para
  // todo membro). Sem ela, doze redirects para uma tela quebrada passariam.
  await expect(page.getByRole('main').getByRole('heading', { name: 'Painel' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Contratos' })).toHaveCount(0);
});

test('7.1: cargo só com Consultor — o seletor de conta da linha rápida TEM opções', async ({ page }) => {
  // 🔴 ESTA É A PROVA REAL DO CAMINHO DA VIEW, e é o caso 1 de aceitação da spec
  // §7, literal: *"Lançar funciona (view de contas responde)"*. Um cargo com
  // `lancar` e sem `ver_contas` não alcança `public.contas`; se a linha rápida
  // ainda lesse a tabela, o seletor viria VAZIO — e nada mais nesta fase acusaria
  // isso, porque a tela não dá erro, ela só não oferece conta nenhuma.
  await prepararRede(page, SO_CONSULTOR);
  // A view é a fonte da linha rápida (Task 11). A tabela `contas` fica no
  // `page.route` genérico, devolvendo `[]`: é o que a policy da 0071 faria.
  await interceptarRest(page, 'contas_para_escolha', [
    { id: 'conta-fumaca', espaco_id: EMPRESA_ID, nome: 'Banco Principal', tipo: 'banco', arquivada: false },
  ]);

  await page.goto('/empresa/lancamentos');

  // `exact: true`: SEM ele, `getByLabel('Conta')` casa por substring com o
  // botão "Menu da conta" da Topbar TAMBÉM (acha ele primeiro no DOM) -- e
  // `.first()` resolveria para o botão errado. Um `toBeVisible()` sobre ele
  // passaria por acaso (o botão está visível); é o `getByRole('option')`
  // logo abaixo que denuncia o seletor errado (0 opções num botão que não é
  // `<select>`). Achado do Step 2, exatamente o alerta do brief da Task 13:
  // "não invente o seletor".
  const seletor = page.getByLabel('Conta', { exact: true });
  // ÂNCORA POSITIVA: o seletor existe...
  await expect(seletor.first()).toBeVisible();
  // ...e tem a conta que a VIEW devolveu.
  await expect(seletor.first().getByRole('option', { name: 'Banco Principal' })).toHaveCount(1);
});

test(`7.5: cargo com todos os verbos — a barra tem ${ROTULOS_TODOS.length} itens e Contratos abre`, async ({ page }) => {
  await prepararRede(page, TODOS);

  await page.goto('/empresa/contratos');

  await expect(page).toHaveURL(/\/empresa\/contratos$/);
  await expect(page.locator('[data-nav-empresa] a')).toHaveCount(ROTULOS_TODOS.length);
  // ÂNCORAS POSITIVAS: os itens que a contagem sozinha não garante.
  await expect(page.getByRole('link', { name: 'Contas' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Faturamento' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Suporte' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Consultor' })).toBeVisible();
  // E Hierarquia NÃO está lá: o cenário mocka `espacos_onde_posso` com `[]`, e
  // ela é decidida pela RPC. São doze, não treze — e é por isso que a contagem
  // acima é DERIVADA de `itensParaNav`, nunca cravada.
  await expect(page.getByRole('link', { name: 'Hierarquia' })).toHaveCount(0);
});
