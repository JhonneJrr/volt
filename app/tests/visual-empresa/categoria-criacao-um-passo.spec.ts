/**
 * Tarefa 8 do plano de polimento (RETARGETADA de Setor para Categoria --
 * ver `.superpowers/sdd/2026-08-27-polimento-visual-empresa/
 * task-8-brief-correcao.md`): o "problema relatado" da seção 4 do spec
 * (`docs/superpowers/specs/2026-08-27-hierarquia-polimento-visual-design.md`)
 * descreve literalmente o fluxo de CATEGORIA (`CategoriasDoSetor.tsx`, usa
 * `Icone` + `ICONES_CATEGORIA`), não de Setor -- Setor nunca teve `icone`/
 * `cor` em nenhuma camada (tipo, serviço, hook, tabela `setores`), achado do
 * primeiro round desta tarefa, confirmado pelo controlador. Migration ficaria
 * fora do Global Constraint do plano e é explicitamente vetada pelo próprio
 * spec ("nada aqui toca RLS, migration").
 *
 * Categoria já grava `icone`/`cor` hoje (`criarCategoria`, `lib/services/
 * categorias.ts`) -- o popover de CRIAR categoria (`CriacaoInline`,
 * `camposExtras` da Tarefa 7) ganha o seletor de ícone+cor no MESMO
 * formulário, com padrões pré-selecionados (`ICONES_CATEGORIA[0]`,
 * `CATEGORICAL_PALETTE[0]`) -- quem quer só criar rápido aceita o padrão e
 * digita só o nome; quem quer personalizar mexe ali mesmo.
 *
 * Alvo do teste: o bloco "Básicas da empresa" (`setorId={null}` em
 * `CategoriasDoSetor.tsx`) -- existe sempre, sem precisar criar um setor
 * primeiro. O MESMO componente (`SeletorDeIconeECor`) é usado dentro de cada
 * setor também, mas não há necessidade de duplicar a cobertura aqui: a lógica
 * mora inteira em `CategoriasDoSetor.tsx`, compartilhada pelas duas
 * instâncias (mesmo raciocínio do relatório da Tarefa 7 sobre `CriacaoInline`
 * ser testado só pela aba Cargo).
 *
 * ── Por que `categorias` ganha um mock COM ESTADO, diferente do
 *    `interceptarRest` estático usado no resto da suíte ──────────────────────
 * `useCriarCategoria` (`lib/hooks/crud.ts`) faz update OTIMISTA no cache do
 * React Query (`onMutate`) e depois `onSettled: invalidateQueries` -- um
 * refetch de verdade assim que o POST resolve. Um mock ESTÁTICO de
 * `categorias` (devolvendo sempre `[]`) corre contra esse refetch: a
 * categoria otimista aparece, e o GET disparado pela invalidação some com
 * ela de volta ANTES da asserção rodar -- corrida medida nesta tarefa (a
 * mesma asserção `getByText('Marketing')` falhava de forma determinística
 * quando outra asserção rodava antes dela, dando tempo do refetch completar,
 * e "passava" quando não havia asserção extra no meio -- sinal de timing, não
 * de comportamento). O stub abaixo devolve no GET o que já foi aceito no
 * POST, fechando a corrida sem depender de sorte.
 */
import { expect, test } from 'playwright/test';
import { interceptarPerfilAcesso, interceptarRest } from '../visual/helpers/mock-rest';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';

const EMPRESA_ID = 'empresa-categoria-criacao-um-passo';
const DONO_ID = 'dona-categoria-criacao-um-passo';

/** Categorias "gravadas" pelo POST mockado nesta rodada de teste -- ver o
 *  comentário do topo do arquivo. Resetado no `beforeEach`. */
let categoriasStub: Record<string, unknown>[] = [];

/**
 * O alternador da Hierarquia passou a ter duas opções (Grade e Lista) e o
 * padrão virou Grade (redesign de 29/08). Este arquivo exercita o conteúdo das
 * ABAS, que continua existindo e só ficou inalcançável pelo alternador —
 * gravar a escolha `'abas'` (o mesmo mecanismo de preferência da tela) reabre
 * o caminho sem afrouxar asserção nenhuma.
 */
async function forcarAbas(page: import('playwright/test').Page) {
  await page.addInitScript(() => {
    try {
      window.localStorage.setItem('volt.hierarquia.visao', 'abas');
    } catch {
      // Safari em navegação privada lança no próprio acessor.
    }
  });
}

test.beforeEach(async ({ page }) => {
  await forcarAbas(page);
  categoriasStub = [];

  // Rede de contenção primeiro (LIFO: rota específica registrada depois vence).
  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await injetarSessaoFake(page, DONO_ID);
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [
    { id: EMPRESA_ID, nome: 'Empresa Categoria Criação Um Passo', pessoal: false },
  ]);
  // Deixa a guarda de rota (`RotaHierarquia`) passar: dono OU `gerir_pessoas`.
  await page.route('**/rest/v1/rpc/espacos_onde_posso*', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([EMPRESA_ID]) }),
  );
  await interceptarRest(page, 'setores', []);
  await interceptarRest(page, 'cargos', []);
  await interceptarRest(page, 'espaco_membros', [
    { usuario_id: DONO_ID, papel: 'dono', cargo_id: null, setor_id: null, ativo: true },
  ]);
  await interceptarRest(page, 'rpc/membros_do_espaco', [
    { usuario_id: DONO_ID, nome: 'Dona Teste', avatar_url: null, papel: 'dono' },
  ]);

  // Ver o comentário do topo do arquivo: GET devolve o que o POST já aceitou.
  await page.route('**/rest/v1/categorias*', async (rota) => {
    const req = rota.request();
    if (req.method() === 'POST') {
      const corpo = req.postDataJSON() as Record<string, unknown>;
      const nova = {
        id: `nova-${categoriasStub.length}`,
        espaco_id: EMPRESA_ID,
        arquivada: false,
        setor_id: null,
        ...corpo,
      };
      categoriasStub = [...categoriasStub, nova];
      return rota.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify(nova) });
    }
    return rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(categoriasStub) });
  });
});

test('criar categoria em um passo só: nome, ícone e cor no mesmo popover', async ({ page }) => {
  await page.goto('/empresa/pessoas');
  await page.getByRole('tab', { name: 'Setores' }).click();
  await page.getByRole('button', { name: /Nova categoria básica/ }).click();

  const popover = page.getByRole('dialog', { name: /categoria básica/ });
  await expect(popover).toBeVisible();
  await expect(popover.getByLabel('Nome da categoria básica')).toBeFocused();
  // Campos de personalização já aparecem, com um valor padrão pré-selecionado.
  await expect(popover.getByRole('radiogroup', { name: /Ícone/ })).toBeVisible();
  await expect(popover.getByRole('radiogroup', { name: /Cor/ })).toBeVisible();

  await popover.getByLabel('Nome da categoria básica').fill('Marketing');
  await popover.getByRole('button', { name: /Salvar categoria básica/ }).click();

  await expect(popover).toHaveCount(0);
  await expect(page.getByText('Marketing')).toBeVisible();
});

test('aceitar o padrão sem mexer em ícone/cor ainda cria a categoria', async ({ page }) => {
  await page.goto('/empresa/pessoas');
  await page.getByRole('tab', { name: 'Setores' }).click();
  await page.getByRole('button', { name: /Nova categoria básica/ }).click();
  await page.getByLabel('Nome da categoria básica').fill('Logística');
  await page.getByRole('button', { name: /Salvar categoria básica/ }).click();
  await expect(page.getByText('Logística')).toBeVisible();

  expect(categoriasStub).toHaveLength(1);
  expect(categoriasStub[0].icone).toBe('utensils'); // ICONES_CATEGORIA[0]
  expect(categoriasStub[0].cor).toBe('#4C6FE0'); // CATEGORICAL_PALETTE[0]
});

test('escolher outro ícone/cor manda os valores escolhidos no corpo do POST', async ({ page }) => {
  await page.goto('/empresa/pessoas');
  await page.getByRole('tab', { name: 'Setores' }).click();
  await page.getByRole('button', { name: /Nova categoria básica/ }).click();

  const popover = page.getByRole('dialog', { name: /categoria básica/ });
  await popover.getByLabel('Nome da categoria básica').fill('Publicidade');
  await popover.getByRole('radio', { name: 'Ícone car' }).click();
  await popover.getByRole('radio', { name: 'Cor #E8663C' }).click();
  await popover.getByRole('button', { name: /Salvar categoria básica/ }).click();

  await expect(page.getByText('Publicidade')).toBeVisible();
  expect(categoriasStub).toHaveLength(1);
  expect(categoriasStub[0].icone).toBe('car');
  expect(categoriasStub[0].cor).toBe('#E8663C');
});
