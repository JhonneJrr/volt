/**
 * A gestão de categorias dentro do setor (Task 14, spec §7, dívida 22) —
 * `CategoriasDoSetor.tsx`.
 *
 * ── RE-APONTADO em 2026-08-29 (portão de cobertura do corte das abas) ──────
 * Este arquivo navegava para `/empresa/pessoas?aba=setores` e contava com o
 * ramo `visao === 'abas'` de `HierarquiaPage`. O redesign de 29/08 deixou o
 * alternador com Grade | Lista: `?aba=` continua sendo lido, mas o ramo que
 * o consome só é alcançável por quem tem `volt.hierarquia.visao = 'abas'`
 * gravado no `localStorage` — que este arquivo nunca semeou. Resultado: seis
 * cenários vermelhos, e DOIS verdes falsos (os que só tinham asserções
 * negativas passavam contra uma tela que não renderizava nada do assunto).
 *
 * A casa nova de `CategoriasDoSetor` **por setor** é `PainelDeSetor.tsx:284`
 * (Tarefa 3 do plano A2), aberto clicando na coluna/cartão do setor — o
 * componente inteiro, não uma casca. Todos os cenários abaixo foram
 * re-apontados para lá, com os `expect` de contrato (o `setor_id` no corpo,
 * as três ausências de controle de escrita, o alerta inline) intactos.
 *
 * ── E O VERMELHO INTENCIONAL FOI FECHADO em 2026-08-29 ─────────────────────
 * O primeiro teste ficou VERMELHO de propósito enquanto o bloco "Básicas da
 * empresa" (`CategoriasDoSetor` com `setorId={null}`) não tinha caminho no
 * produto: ele só era montado no ramo `abas`, e `PainelDeSetor` monta o
 * componente apenas com setor REAL. O sinal cumpriu o papel — o dono decidiu
 * onde a capacidade passa a morar: o **cartão "Categorias"** da visão em
 * LISTA (`ListaHierarquia.tsx`, `CartaoDeCategorias`), abaixo do painel
 * "Cargos por grau". Ele monta o MESMO `CategoriasDoSetor` com
 * `setorId={null}`, então o teste foi re-apontado para lá **sem afrouxar
 * nenhum `expect`**: as três asserções (o heading, a básica dentro do grupo, a
 * de setor FORA dele) continuam palavra por palavra, só que depois de
 * `irParaLista` em vez de `irParaHierarquia`. O único jeito de fazê-las
 * passar é a capacidade existir de verdade.
 *
 * Mesma rede de contenção + guarda de rota de `hierarquia-autoridade.spec.ts`:
 * `RotaHierarquia` exige dono OU `gerir_pessoas` (`espacos_onde_posso`) antes
 * de montar `HierarquiaPage` — sem liberar a RPC, TODOS os cenários (dono
 * incluso) cairiam no redirect para o Painel.
 *
 * `nivel` entrou nos cargos mockados (mesma correção de fidelidade do portão
 * anterior): `montarMatriz` deriva as faixas de grau de `cargos.nivel`.
 */
import { expect, test } from 'playwright/test';
import type { Page } from 'playwright/test';
import { interceptarPerfilAcesso, interceptarRest } from '../visual/helpers/mock-rest';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';

const EMPRESA_ID = 'empresa-categorias-por-setor';
const USUARIO_MOCK = 'usuario-categorias-por-setor';

const SETOR_COMERCIAL = { id: 'set-com', espaco_id: EMPRESA_ID, nome: 'Comercial', cor: null, icone: null };
const SETOR_OPERACOES = { id: 'set-ope', espaco_id: EMPRESA_ID, nome: 'Operações', cor: null, icone: null };

const CARGO_GERENTE = {
  id: 'cargo-gerente-cps',
  espaco_id: EMPRESA_ID,
  nome: 'Gerente',
  escopo: 'setor',
  permissoes: ['lancar', 'gerir_pessoas'],
  nivel: 3,
};

// I2 da revisão final: `gerir_pessoas` sem escopo `setor`/`tudo` -- a RLS
// (`meus_setores()`, 0032) recusaria a escrita mesmo dentro do próprio setor.
const CARGO_GERENTE_ESCOPO_PROPRIOS = {
  id: 'cargo-gerente-proprios-cps',
  espaco_id: EMPRESA_ID,
  nome: 'Gerente (escopo estreito)',
  escopo: 'proprios',
  permissoes: ['lancar', 'gerir_pessoas'],
  nivel: 3,
};

test.beforeEach(async ({ page }) => {
  // Rede de contenção primeiro (LIFO: rota específica registrada depois vence).
  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await injetarSessaoFake(page, USUARIO_MOCK);
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [{ id: EMPRESA_ID, nome: 'Empresa Categorias Por Setor', pessoal: false }]);
  // Deixa a guarda de rota (`RotaHierarquia`) passar: dono OU `gerir_pessoas`.
  await page.route('**/rest/v1/rpc/espacos_onde_posso*', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([EMPRESA_ID]) }),
  );
});

/**
 * O caminho novo até as categorias de um setor: a Hierarquia → o
 * cartão/coluna do setor → o painel único (`PainelHierarquia`,
 * `role="dialog"` de nome "Setor"), que monta `CategoriasDoSetor` por
 * inteiro. Mesmo helper de `painel-setor.spec.ts` — os dois arquivos nunca
 * podem divergir sobre como se chega lá.
 */
async function abrirPainelDoSetor(page: Page, nome: string) {
  await page.getByRole('button', { name: new RegExp(`^Setor ${nome}`) }).click();
  return page.getByRole('dialog', { name: 'Setor' });
}

async function irParaHierarquia(page: Page) {
  await page.goto('/empresa/pessoas');
  await page.getByRole('button', { name: 'Grade' }).click();
}

/**
 * O caminho até as categorias SEM setor: a visão em Lista, onde o cartão
 * "Categorias" mora na coluna da direita. É a única visão que o monta — a
 * Grade continua sem ele por decisão de desenho (a coluna da direita não
 * existe lá).
 */
async function irParaLista(page: Page) {
  await page.goto('/empresa/pessoas');
  await page.getByRole('button', { name: 'Lista', exact: true }).click();
}

/**
 * O teste que ficou VERMELHO DE PROPÓSITO entre 29/08 e o fechamento do
 * buraco, re-apontado agora que o bloco das básicas voltou a ter casa (ver o
 * docblock do topo). Nada foi afrouxado: as três asserções são as mesmas —
 * mudou só o caminho até a tela, de `irParaHierarquia` para `irParaLista`.
 */
test('cada setor lista as categorias dele, e as basicas ficam num bloco a parte', async ({ page }) => {
  await interceptarRest(page, 'espaco_membros', [
    { usuario_id: USUARIO_MOCK, papel: 'dono', cargo_id: null, setor_id: null, ativo: true },
  ]);
  await interceptarRest(page, 'setores', [SETOR_COMERCIAL]);
  await interceptarRest(page, 'categorias', [
    { id: 'c1', espaco_id: EMPRESA_ID, nome: 'Aluguel', setor_id: null, tipo: 'despesa', icone: 'house', cor: '#6d5efc', arquivada: false },
    { id: 'c2', espaco_id: EMPRESA_ID, nome: 'Comissão', setor_id: 'set-com', tipo: 'despesa', icone: 'percent', cor: '#6d5efc', arquivada: false },
  ]);

  await irParaLista(page);

  await expect(page.getByRole('heading', { name: /Básicas da empresa/i })).toBeVisible();
  const basicas = page.getByRole('group', { name: /Básicas da empresa/i });
  await expect(basicas.getByText('Aluguel')).toBeVisible();
  await expect(basicas.getByText('Comissão')).toHaveCount(0);
});

/**
 * A metade VIVA do teste acima: o painel de um setor lista as categorias
 * DELE e nenhuma de fora (nem a básica de `setor_id` nulo, nem a de outro
 * setor). O filtro é `c.setor_id === setorId` em `CategoriasDoSetor.tsx:282`
 * — a mesma linha que o bloco das básicas usava do outro lado.
 * `painel-setor.spec.ts` prova que o componente está montado, mas com a
 * lista VAZIA; esta é a prova com dado real, que ficaria descoberta.
 */
test('o painel do setor lista so as categorias dele -- nem basica, nem de outro setor', async ({ page }) => {
  await interceptarRest(page, 'espaco_membros', [
    { usuario_id: USUARIO_MOCK, papel: 'dono', cargo_id: null, setor_id: null, ativo: true },
  ]);
  await interceptarRest(page, 'setores', [SETOR_COMERCIAL, SETOR_OPERACOES]);
  await interceptarRest(page, 'categorias', [
    { id: 'c1', espaco_id: EMPRESA_ID, nome: 'Aluguel', setor_id: null, tipo: 'despesa', icone: 'house', cor: '#6d5efc', arquivada: false },
    { id: 'c2', espaco_id: EMPRESA_ID, nome: 'Comissão', setor_id: 'set-com', tipo: 'despesa', icone: 'percent', cor: '#6d5efc', arquivada: false },
    { id: 'c3', espaco_id: EMPRESA_ID, nome: 'Frota', setor_id: 'set-ope', tipo: 'despesa', icone: 'truck', cor: '#6d5efc', arquivada: false },
  ]);

  await irParaHierarquia(page);
  const painel = await abrirPainelDoSetor(page, 'Comercial');

  await expect(painel.getByText('Comissão')).toBeVisible();
  await expect(painel.getByText('Aluguel')).toHaveCount(0);
  await expect(painel.getByText('Frota')).toHaveCount(0);
});

test('criar categoria no setor manda setor_id no corpo -- nao null', async ({ page }) => {
  await interceptarRest(page, 'espaco_membros', [
    { usuario_id: USUARIO_MOCK, papel: 'dono', cargo_id: null, setor_id: null, ativo: true },
  ]);
  await interceptarRest(page, 'setores', [SETOR_COMERCIAL]);
  await interceptarRest(page, 'categorias', []);

  let corpo: Record<string, unknown> | null = null;
  await page.route('**/rest/v1/categorias*', async (rota) => {
    if (rota.request().method() === 'POST') {
      corpo = rota.request().postDataJSON() as Record<string, unknown>;
      return rota.fulfill({ status: 201, contentType: 'application/json', body: '[]' });
    }
    return rota.fallback();
  });

  await irParaHierarquia(page);
  const painel = await abrirPainelDoSetor(page, 'Comercial');

  await painel.getByRole('button', { name: /nova categoria em Comercial/i }).click();
  // O popover de criação (`CriacaoInline.tsx`) tem `role="dialog"` PRÓPRIO, e
  // é obrigatório escopar nele: `PainelDeSetor` tem o seu próprio campo
  // "Nome do setor" e o seu próprio "Salvar" logo acima, que casariam os
  // mesmos regex.
  const popover = page.getByRole('dialog', { name: /categoria em Comercial/ });
  await popover.getByRole('textbox', { name: /nome/i }).fill('Frete');
  await popover.getByRole('button', { name: /salvar/i }).click();

  await expect.poll(() => corpo).not.toBeNull();
  expect((corpo as unknown as Record<string, unknown>).setor_id).toBe('set-com');
});

/**
 * ── A TRAVA DONO-SÓ DA CATEGORIA BÁSICA, COM FORÇA DE VOLTA ────────────────
 * A asserção "nenhum gatilho de categoria básica" passou um tempo VÁCUA:
 * enquanto o bloco das básicas não tinha casa, ela passava contra uma tela que
 * não desenhava nada do assunto — verde sem provar nada. Com o cartão
 * "Categorias" de pé, ela volta a medir o que foi escrita para medir, e as
 * ÂNCORAS POSITIVAS abaixo são o que garante isso: o cartão existe, o bloco
 * das básicas existe DENTRO dele e a básica é LIDA pelo gerente (a 0040 Bloco
 * C abre a leitura de básica a qualquer membro). Só depois de afirmar tudo
 * isso é que as ausências significam "a trava recusou", e não "a tela não
 * carregou".
 *
 * A trava real: `categorias_insert`/`update`/`delete` (0040 Bloco C) isolam o
 * ramo `setor_id is null` dentro de `espacos_meus_como_dono()`, SEM OR de
 * escopo — escrever categoria sem setor é privilégio do DONO, e nem
 * `gerir_pessoas` nem escopo `tudo` o alcançam. O espelho na tela é
 * `podeEscrever = ehBasica ? souDono : …` (`CategoriasDoSetor.tsx`).
 */
test('gerente ve o gatilho de categoria no PROPRIO setor -- e nenhum de categoria basica', async ({ page }) => {
  await interceptarRest(page, 'espaco_membros', [
    { usuario_id: USUARIO_MOCK, papel: 'membro', cargo_id: CARGO_GERENTE.id, setor_id: SETOR_COMERCIAL.id, ativo: true },
  ]);
  await interceptarRest(page, 'cargos', [CARGO_GERENTE]);
  await interceptarRest(page, 'setores', [SETOR_COMERCIAL]);
  await interceptarRest(page, 'categorias', [
    { id: 'c1', espaco_id: EMPRESA_ID, nome: 'Aluguel', setor_id: null, tipo: 'despesa', icone: 'house', cor: '#6d5efc', arquivada: false },
  ]);

  await irParaLista(page);

  // ── Âncoras POSITIVAS: a tela do assunto está de pé para este gerente ────
  const cartao = page.getByRole('region', { name: 'Categorias' });
  await expect(cartao).toBeVisible();
  const basicas = page.getByRole('group', { name: /Básicas da empresa/i });
  await expect(basicas.getByText('Aluguel')).toBeVisible();

  // ── E, sobre ela, as ausências que a trava dono-só exige ─────────────────
  // A busca é de PÁGINA inteira, não do cartão, para pegar o gatilho onde
  // quer que alguém o reintroduza.
  await expect(page.getByRole('button', { name: /nova categoria básica/i })).toHaveCount(0);
  // Editar/apagar básica é o MESMO privilégio do dono (a 0040 isola os três
  // verbos no mesmo ramo) — sem estas duas, um `podeEscrever` que só
  // escondesse o botão de criar passaria batido.
  await expect(page.getByRole('button', { name: /editar categoria aluguel/i })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /excluir categoria aluguel/i })).toHaveCount(0);

  // A metade VIVA do outro lado: `podeEscrever` de `CategoriasDoSetor.tsx` —
  // dono OU membro do PRÓPRIO setor com escopo que a RLS aceita.
  const painel = await abrirPainelDoSetor(page, 'Comercial');
  await expect(painel.getByRole('button', { name: /nova categoria em Comercial/i })).toBeVisible();
});

test('gerente nem enxerga o setor alheio -- entao nao ha onde criar categoria nele', async ({ page }) => {
  await interceptarRest(page, 'espaco_membros', [
    { usuario_id: USUARIO_MOCK, papel: 'membro', cargo_id: CARGO_GERENTE.id, setor_id: SETOR_COMERCIAL.id, ativo: true },
  ]);
  await interceptarRest(page, 'cargos', [CARGO_GERENTE]);
  await interceptarRest(page, 'setores', [SETOR_COMERCIAL, SETOR_OPERACOES]);
  await interceptarRest(page, 'categorias', []);

  await irParaHierarquia(page);

  // Âncora POSITIVA primeiro: sem ela as duas ausências abaixo passariam
  // numa tela que não desenhou setor nenhum -- foi assim que este teste
  // ficou verde falso enquanto o produto perdia a aba
  // (`setoresVisiveis`, `recortePorQuemOlha.ts`).
  await expect(page.getByRole('button', { name: /^Setor Comercial/ })).toBeVisible();
  await expect(page.getByText('Operações')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /nova categoria em Operações/i })).toHaveCount(0);
});

test('gerir_pessoas com escopo PROPRIOS nao ve controles de escrita no proprio setor (I2)', async ({ page }) => {
  await interceptarRest(page, 'espaco_membros', [
    {
      usuario_id: USUARIO_MOCK,
      papel: 'membro',
      cargo_id: CARGO_GERENTE_ESCOPO_PROPRIOS.id,
      setor_id: SETOR_COMERCIAL.id,
      ativo: true,
    },
  ]);
  await interceptarRest(page, 'cargos', [CARGO_GERENTE_ESCOPO_PROPRIOS]);
  await interceptarRest(page, 'setores', [SETOR_COMERCIAL]);
  await interceptarRest(page, 'categorias', [
    {
      id: 'c-prop',
      espaco_id: EMPRESA_ID,
      nome: 'Comissão',
      setor_id: SETOR_COMERCIAL.id,
      tipo: 'despesa',
      icone: 'percent',
      cor: '#6d5efc',
      arquivada: false,
    },
  ]);

  await irParaHierarquia(page);
  const painel = await abrirPainelDoSetor(page, 'Comercial');

  // Âncora POSITIVA: a categoria é LIDA (a RLS libera a leitura a qualquer
  // membro do espaço) -- sem isto as três ausências abaixo passariam numa
  // lista que nem chegou a renderizar, que é como este teste ficou verde
  // falso depois do corte das abas.
  await expect(painel.getByText('Comissão')).toBeVisible();

  // A RLS (`meus_setores()`, 0032) só devolve o setor de quem tem escopo
  // `setor`/`tudo` -- com `proprios`, `podeEscrever` tem de recusar mesmo
  // sendo o próprio setor, senão o botão oferece uma escrita que o banco
  // recusaria em silêncio (I2).
  await expect(painel.getByRole('button', { name: /nova categoria em Comercial/i })).toHaveCount(0);
  await expect(painel.getByRole('button', { name: /editar categoria comissão/i })).toHaveCount(0);
  await expect(painel.getByRole('button', { name: /excluir categoria comissão/i })).toHaveCount(0);
});

test('erro ao EXCLUIR categoria vira toast -- nao falha em silencio, nao duplica inline', async ({ page }) => {
  await interceptarRest(page, 'espaco_membros', [
    { usuario_id: USUARIO_MOCK, papel: 'dono', cargo_id: null, setor_id: null, ativo: true },
  ]);
  await interceptarRest(page, 'setores', [SETOR_COMERCIAL]);
  await interceptarRest(page, 'categorias', [
    {
      id: 'c-del',
      espaco_id: EMPRESA_ID,
      nome: 'Comissão',
      setor_id: SETOR_COMERCIAL.id,
      tipo: 'despesa',
      icone: 'percent',
      cor: '#6d5efc',
      arquivada: false,
    },
  ]);
  await page.route('**/rest/v1/categorias*', async (rota) => {
    if (rota.request().method() === 'DELETE') {
      return rota.fulfill({
        status: 403,
        contentType: 'application/json',
        body: JSON.stringify({ code: '42501', message: 'permission denied' }),
      });
    }
    return rota.fallback();
  });

  await irParaHierarquia(page);
  const painel = await abrirPainelDoSetor(page, 'Comercial');

  await painel.getByRole('button', { name: /excluir categoria comissão/i }).click();
  await page.getByRole('button', { name: 'Excluir', exact: true }).click();

  // Antes do I1: `mutateAsync` sem try/catch virava rejeição não tratada e o
  // dialog de confirmação fechava como se tivesse dado certo.
  //
  // Achado da revisão final de branch inteiro (Task 7, achado 1): o erro NÃO
  // fica mais inline dentro do painel -- `useRemoverCategoria` passa por
  // `criarHooksCrud({ avisos })`, que já dispara toast via `onError` de
  // `crud.ts`. O `<p role="alert">` inline foi removido para não duplicar o
  // sinal (o mesmo raciocínio do "Setor/Cargo salvo." que o dono já mandou
  // tirar).
  //
  // Âncora positiva primeiro: confirma que o dialog fechou e que o toast
  // realmente apareceu com o texto do erro mockado -- só depois de provar
  // que o sinal existe em algum lugar é que a ausência dele no painel (a
  // âncora negativa) prova a duplicação sumida, em vez de provar só que
  // nada renderizou.
  await expect(page.getByRole('dialog', { name: /^Excluir "Comissão"\?$/ })).toHaveCount(0);
  await expect(page.locator('[data-avisos] [role="alert"]')).toContainText('permission denied');
  await expect(painel.getByRole('alert')).toHaveCount(0);
});

test('erro ao EDITAR categoria fecha o dialog e vira toast -- nao duplica inline', async ({ page }) => {
  await interceptarRest(page, 'espaco_membros', [
    { usuario_id: USUARIO_MOCK, papel: 'dono', cargo_id: null, setor_id: null, ativo: true },
  ]);
  await interceptarRest(page, 'setores', [SETOR_COMERCIAL]);
  await interceptarRest(page, 'categorias', [
    {
      id: 'c-edit',
      espaco_id: EMPRESA_ID,
      nome: 'Comissão',
      setor_id: SETOR_COMERCIAL.id,
      tipo: 'despesa',
      icone: 'percent',
      cor: '#6d5efc',
      arquivada: false,
    },
  ]);
  await page.route('**/rest/v1/categorias*', async (rota) => {
    if (rota.request().method() === 'PATCH') {
      return rota.fulfill({
        status: 403,
        contentType: 'application/json',
        body: JSON.stringify({ code: '42501', message: 'permission denied' }),
      });
    }
    return rota.fallback();
  });

  await irParaHierarquia(page);
  const painel = await abrirPainelDoSetor(page, 'Comercial');

  await painel.getByRole('button', { name: /editar categoria comissão/i }).click();
  const edicao = page.getByRole('dialog', { name: 'Editar categoria' });
  // Escopado no dialog de edição: o painel de Setor tem o SEU "Salvar"
  // (nome/cor/ícone do setor) atrás do modal.
  await edicao.getByRole('button', { name: /salvar/i }).click();

  // Mesma correção da Task 7 aplicada ao teste de exclusão acima: âncora
  // positiva (dialog fechou, toast apareceu com o texto do erro) antes da
  // negativa (o alerta inline dentro do painel NÃO existe mais).
  await expect(page.getByRole('dialog', { name: 'Editar categoria' })).toHaveCount(0);
  await expect(page.locator('[data-avisos] [role="alert"]')).toContainText('permission denied');
  await expect(painel.getByRole('alert')).toHaveCount(0);
});

test('o DONO ve os dois setores e pode criar categoria em cada um', async ({ page }) => {
  await interceptarRest(page, 'espaco_membros', [
    { usuario_id: USUARIO_MOCK, papel: 'dono', cargo_id: null, setor_id: null, ativo: true },
  ]);
  await interceptarRest(page, 'setores', [SETOR_COMERCIAL, SETOR_OPERACOES]);
  await interceptarRest(page, 'categorias', []);

  await irParaHierarquia(page);

  // Um painel por vez: o gatilho de cada setor vive DENTRO do painel dele
  // (`PainelDeSetor.tsx:284`), então a prova de "em cada um" é abrir os dois.
  const comercial = await abrirPainelDoSetor(page, 'Comercial');
  await expect(comercial.getByRole('button', { name: /nova categoria em Comercial/i })).toBeVisible();
  await comercial.getByRole('button', { name: 'Fechar', exact: true }).click();

  const operacoes = await abrirPainelDoSetor(page, 'Operações');
  await expect(operacoes.getByRole('button', { name: /nova categoria em Operações/i })).toBeVisible();

  // A terceira asserção original -- `nova categoria básica` visível para o
  // dono -- não vive aqui, e de propósito: ela é sobre o cartão "Categorias"
  // da Lista, e este cenário é sobre os painéis de SETOR na Grade. Ela está
  // em `cartao-categorias.spec.ts` ("o dono cria categoria sem setor pelo
  // cartão"), com a prova de que o POST sai com `setor_id: null`.
});
