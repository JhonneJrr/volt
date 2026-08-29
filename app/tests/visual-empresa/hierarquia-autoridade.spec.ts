/**
 * A autoridade e o Remover na Hierarquia (Task 5, dívidas 14/15 do spec §4,
 * decisões d/f) — quem NÃO é dono, mas tem `gerir_pessoas`, passa a
 * administrar pessoas do PRÓPRIO setor: os `<select>` de cargo/setor e o
 * botão Desligar deixam de ser `souDono &&` puro
 * (`podeAdministrar = (souDono || temVerbo(meuCargo, 'gerir_pessoas')) &&
 * membro.papel !== 'dono' && membro.usuario_id !== usuarioId`).
 *
 * ── Por que `/empresa/pessoas` de verdade, não `/__preview/empresa-hierarquia` ─
 * `tests/visual/hierarquia.spec.ts` já cobre a tela isolada, com sessão fixa.
 * Este arquivo mora em `visual-empresa/` porque testa a AUTORIDADE por trás da
 * rota real — `RotaHierarquia` (`router.tsx`) guarda `/empresa/pessoas` com a
 * MESMA pergunta (`espacos_onde_posso('gerir_pessoas')`, dono OU o verbo) que
 * decide os controles nesta tela: quem chega aqui já tem o mínimo para
 * administrar ALGUMA COISA — o recorte por setor/cargo é o que os testes
 * abaixo provam.
 *
 * O terceiro teste (analista comum) não precisa mockar `espacos_onde_posso`:
 * a rede de contenção (`**\/rest/v1/**` → `[]`) já faz a guarda de rota
 * recusar e redirecionar para o Painel — nem chega a montar `PessoasPage`.
 * Isso é MAIS forte que "a tela esconde os controles", não mais fraco: quem
 * não tem `gerir_pessoas` nem dono não vê nem a rota.
 */
import { expect, test } from 'playwright/test';
import { interceptarPerfilAcesso, interceptarRest } from '../visual/helpers/mock-rest';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';

const EMPRESA_ID = 'empresa-hierarquia-autoridade';
const USUARIO_MOCK = 'gerente-hierarquia-autoridade';
const CARLA_ID = 'colega-carla-hierarquia-autoridade';

const SETOR_COMERCIAL = { id: 'setor-comercial-ha', nome: 'Comercial' };

const CARGO_ANALISTA = {
  id: 'cargo-analista-ha',
  nome: 'Analista',
  escopo: 'proprios',
  permissoes: ['lancar'],
};

const CARGO_GERENTE = {
  id: 'cargo-gerente-ha',
  nome: 'Gerente',
  escopo: 'setor',
  permissoes: ['lancar', 'gerir_pessoas'],
};

const CARGO_DIRETOR = {
  id: 'cargo-diretor-ha',
  nome: 'Diretor',
  escopo: 'tudo',
  permissoes: ['lancar', 'gerir_pessoas', 'apagar_lancamento'],
};

test.beforeEach(async ({ page }) => {
  // Rede de contenção primeiro (LIFO: rota específica registrada depois vence).
  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await injetarSessaoFake(page, USUARIO_MOCK);
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [{ id: EMPRESA_ID, nome: 'Empresa Hierarquia Autoridade', pessoal: false }]);
});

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

/** Deixa a guarda de rota (`RotaHierarquia`) passar: dono OU `gerir_pessoas`. */
async function liberarRotaHierarquia(page: import('playwright/test').Page) {
  await page.route('**/rest/v1/rpc/espacos_onde_posso*', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([EMPRESA_ID]) }),
  );
}

test('gerente com gerir_pessoas VE os controles de cargo, setor e Desligar', async ({ page }) => {
  await liberarRotaHierarquia(page);
  await interceptarRest(page, 'setores', [SETOR_COMERCIAL]);
  await interceptarRest(page, 'cargos', [CARGO_ANALISTA, CARGO_GERENTE]);
  await interceptarRest(page, 'espaco_membros', [
    { usuario_id: USUARIO_MOCK, papel: 'membro', cargo_id: CARGO_GERENTE.id, setor_id: SETOR_COMERCIAL.id, ativo: true },
    { usuario_id: CARLA_ID, papel: 'membro', cargo_id: CARGO_ANALISTA.id, setor_id: SETOR_COMERCIAL.id, ativo: true },
  ]);
  await interceptarRest(page, 'rpc/membros_do_espaco', [
    { usuario_id: USUARIO_MOCK, nome: 'Gerente Teste', avatar_url: null, papel: 'membro' },
    { usuario_id: CARLA_ID, nome: 'Carla', avatar_url: null, papel: 'membro' },
  ]);

  await page.goto('/empresa/pessoas');

  await expect(page.getByRole('combobox', { name: /cargo de Carla/i })).toBeVisible();
  await expect(page.getByRole('button', { name: /desligar Carla/i })).toBeVisible();
});

test('o select de cargo do gerente NAO oferece cargo maior que o dele', async ({ page }) => {
  await liberarRotaHierarquia(page);
  await interceptarRest(page, 'setores', [SETOR_COMERCIAL]);
  await interceptarRest(page, 'cargos', [CARGO_ANALISTA, CARGO_GERENTE, CARGO_DIRETOR]);
  await interceptarRest(page, 'espaco_membros', [
    { usuario_id: USUARIO_MOCK, papel: 'membro', cargo_id: CARGO_GERENTE.id, setor_id: SETOR_COMERCIAL.id, ativo: true },
    { usuario_id: CARLA_ID, papel: 'membro', cargo_id: CARGO_ANALISTA.id, setor_id: SETOR_COMERCIAL.id, ativo: true },
  ]);
  await interceptarRest(page, 'rpc/membros_do_espaco', [
    { usuario_id: USUARIO_MOCK, nome: 'Gerente Teste', avatar_url: null, papel: 'membro' },
    { usuario_id: CARLA_ID, nome: 'Carla', avatar_url: null, papel: 'membro' },
  ]);

  await page.goto('/empresa/pessoas');

  const select = page.getByRole('combobox', { name: /cargo de Carla/i });
  await expect(select.getByRole('option', { name: 'Analista' })).toHaveCount(1);
  await expect(select.getByRole('option', { name: 'Diretor' })).toHaveCount(0);
});

test('analista comum NAO ve nenhum controle de administracao', async ({ page }) => {
  await interceptarRest(page, 'setores', [SETOR_COMERCIAL]);
  await interceptarRest(page, 'cargos', [CARGO_ANALISTA]);
  await interceptarRest(page, 'espaco_membros', [
    { usuario_id: USUARIO_MOCK, papel: 'membro', cargo_id: CARGO_ANALISTA.id, setor_id: SETOR_COMERCIAL.id, ativo: true },
    { usuario_id: CARLA_ID, papel: 'membro', cargo_id: CARGO_ANALISTA.id, setor_id: SETOR_COMERCIAL.id, ativo: true },
  ]);
  await interceptarRest(page, 'rpc/membros_do_espaco', [
    { usuario_id: USUARIO_MOCK, nome: 'Analista Teste', avatar_url: null, papel: 'membro' },
    { usuario_id: CARLA_ID, nome: 'Carla', avatar_url: null, papel: 'membro' },
  ]);
  // Sem `liberarRotaHierarquia`: a rede de contenção devolve `[]` para
  // `espacos_onde_posso`, e a guarda de rota redireciona para o Painel.

  await page.goto('/empresa/pessoas');

  await expect(page.getByRole('combobox', { name: /cargo de/i })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /desligar|remover/i })).toHaveCount(0);
});
