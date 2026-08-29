/**
 * Tarefa 7 do plano de polimento (2026-08-27): `CriacaoInline` (compartilhado
 * por Cargo, Setor e Categoria) sai da caixa inline que empurrava o layout e
 * vira popover ancorado no gatilho -- `role="dialog"`, foco no campo de nome
 * ao abrir, Esc/clique-fora fecham sem salvar e devolvem o foco ao gatilho.
 *
 * Testado pela aba Cargo (`ListaCargos`), mas a lógica mora inteira em
 * `CriacaoInline` -- a mudança propaga sozinha para Setor/Categoria.
 *
 * Mock copiado do padrão de `pessoas-acoes.spec.ts`/`hierarquia-autoridade.spec.ts`:
 * DONO, com `espacos_onde_posso` liberado (`RotaHierarquia` guarda dono OU
 * `gerir_pessoas`) -- dono não precisa calcular `gerir_cargos`/nível para ver
 * o gatilho "Novo cargo" (`possoCriarCargo = souDono || ...`).
 *
 * ── Sobre o teste de foco preso (risco Critical de uma rodada anterior) ────
 * A rodada de nav retrátil teve dois bugs Critical de verdade: a Gaveta
 * escapava da viewport em página rolada, e o foco "preso" não estava preso
 * de verdade -- o trap incluía um elemento `display:none` no seletor de
 * focáveis, e o teste só "provava" contenção por ACIDENTE de wrap-around do
 * documento (Tab repetido o bastante sempre volta para dentro de QUALQUER
 * elemento, trap funcionando ou não, porque o navegador dá a volta no fim da
 * árvore inteira). O teste `'o Tab não escapa do popover'` abaixo evita os
 * dois erros: foca EXPLICITAMENTE o último focável do popover (não chega lá
 * via Tab repetido) e confirma que UM Tab a partir dali entra no primeiro --
 * não em qualquer lugar da página. Mesmo padrão do teste corrigido de
 * `nav-gaveta.spec.ts` ("com a Gaveta aberta o foco entra nela e o Tab não
 * escapa (contenção real)").
 */
import { expect, test } from 'playwright/test';
import { interceptarPerfilAcesso, interceptarRest } from '../visual/helpers/mock-rest';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';

const EMPRESA_ID = 'empresa-criacao-inline-popover';
const DONO_ID = 'dona-criacao-inline-popover';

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
  // Rede de contenção primeiro (LIFO: rota específica registrada depois vence).
  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await injetarSessaoFake(page, DONO_ID);
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [{ id: EMPRESA_ID, nome: 'Empresa Criação Inline Popover', pessoal: false }]);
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
});

test('o popover de criação abre ancorado no gatilho, com foco no campo de nome', async ({ page }) => {
  await page.goto('/empresa/pessoas');
  await page.getByRole('tab', { name: 'Cargo' }).click();
  const gatilho = page.getByRole('button', { name: /Novo cargo/ });
  await gatilho.click();

  const popover = page.getByRole('dialog', { name: /Novo cargo/ });
  await expect(popover).toBeVisible();
  await expect(page.getByLabel('Nome do cargo')).toBeFocused();
});

test('Esc fecha o popover e devolve o foco ao gatilho', async ({ page }) => {
  await page.goto('/empresa/pessoas');
  await page.getByRole('tab', { name: 'Cargo' }).click();
  const gatilho = page.getByRole('button', { name: /Novo cargo/ });
  await gatilho.click();
  await expect(page.getByRole('dialog', { name: /Novo cargo/ })).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: /Novo cargo/ })).toHaveCount(0);
  await expect(gatilho).toBeFocused();
});

test('clicar fora do popover fecha sem salvar', async ({ page }) => {
  await page.goto('/empresa/pessoas');
  await page.getByRole('tab', { name: 'Cargo' }).click();
  await page.getByRole('button', { name: /Novo cargo/ }).click();
  await page.getByLabel('Nome do cargo').fill('Cargo Que Não Deve Salvar');

  await page.mouse.click(5, 5); // canto da tela, fora do popover
  await expect(page.getByRole('dialog', { name: /Novo cargo/ })).toHaveCount(0);
  await expect(page.getByText('Cargo Que Não Deve Salvar')).toHaveCount(0);
});

// Ver o comentário do topo do arquivo sobre por que este teste foca o
// último elemento EXPLICITAMENTE em vez de chegar lá com Tabs repetidos.
test('o Tab não escapa do popover -- contenção real, não wrap-around do documento', async ({ page }) => {
  await page.goto('/empresa/pessoas');
  await page.getByRole('tab', { name: 'Cargo' }).click();
  await page.getByRole('button', { name: /Novo cargo/ }).click();

  const popover = page.getByRole('dialog', { name: /Novo cargo/ });
  const primeiro = popover.getByLabel('Nome do cargo');
  const ultimo = popover.getByRole('button', { name: 'Cancelar' });

  // (1) abrir já move o foco para o primeiro focável do popover.
  await expect(primeiro).toBeFocused();

  // (2) do ÚLTIMO focável (focado EXPLICITAMENTE, não alcançado via Tab), um
  // Tab tem de voltar ao PRIMEIRO -- não escapar para o resto da página.
  await ultimo.focus();
  await page.keyboard.press('Tab');
  await expect(primeiro).toBeFocused();

  // (3) o inverso: do primeiro, Shift+Tab volta ao último.
  await page.keyboard.press('Shift+Tab');
  await expect(ultimo).toBeFocused();
});
