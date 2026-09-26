/**
 * O resumo do cargo e a caixa-mãe (spec 2026-09-24-tela-de-cargo-folha §5.2,
 * §5.3 e §6.2). O texto do resumo na tela é comparado com `fraseDoResumo` --
 * a função pura é a fonte, a tela só desenha.
 */
import { expect, test } from 'playwright/test';
import type { Locator, Page } from 'playwright/test';
import { PERMISSOES, ROTULO_PERMISSAO, ehVerboDeLeitura } from '../../src/lib/permissoes';
import type { Escopo, Permissao } from '../../src/lib/permissoes';
import { fraseDoResumo, resumoDoCargo } from '../../src/lib/resumoDoCargo';
import { interceptarPerfilAcesso, interceptarRest } from '../visual/helpers/mock-rest';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';

const UID = 'usuario-resumo-cargo';
const EMPRESA_ID = 'empresa-resumo-cargo';
const FATURISTA = { id: 'cargo-faturista-rc', nome: 'Faturista', nivel: 3, escopo: 'setor' as Escopo, permissoes: ['lancar'] as Permissao[] };
/** O cargo de um DELEGADO: alcança só Contas e Faturamento entre os `ver_*`. */
const COORDENADORA = {
  id: 'cargo-coordenadora-rc',
  nome: 'Coordenadora',
  nivel: 2,
  escopo: 'setor' as Escopo,
  permissoes: ['lancar', 'gerir_pessoas', 'gerir_cargos', 'ver_contas', 'ver_faturamento', 'faturar'] as Permissao[],
};

async function prepararRede(page: Page, como: 'dono' | 'delegado') {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [{ id: EMPRESA_ID, nome: 'Empresa Resumo', pessoal: false }]);
  await interceptarRest(page, 'espaco_membros', [
    como === 'dono'
      ? { usuario_id: UID, papel: 'dono', cargo_id: null, setor_id: null, ativo: true }
      : { usuario_id: UID, papel: 'membro', cargo_id: COORDENADORA.id, setor_id: null, ativo: true },
  ]);
  await interceptarRest(page, 'cargos', [FATURISTA, COORDENADORA]);
  await page.route('**/rest/v1/rpc/espacos_onde_posso*', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([EMPRESA_ID]) }),
  );
  await interceptarRest(page, 'rpc/membros_do_espaco', [
    { usuario_id: UID, nome: 'Pessoa Teste', avatar_url: null, papel: como === 'dono' ? 'dono' : 'membro' },
  ]);
  await injetarSessaoFake(page, UID);
}

async function abrirCargo(page: Page, nome: string): Promise<Locator> {
  await page.goto('/empresa/pessoas');
  await page.getByRole('button', { name: 'Grade' }).click();
  await page.getByRole('button', { name: new RegExp(`Cargo ${nome},`) }).click();
  const painel = page.getByRole('dialog', { name: 'Cargo' });
  await expect(painel).toBeVisible();
  return painel;
}

async function alternar(painel: Locator, rotulo: string) {
  await painel.getByText(rotulo, { exact: true }).click();
}

test('o resumo abre dizendo o que o cargo já pode, e se reescreve a cada clique', async ({ page }) => {
  await prepararRede(page, 'dono');
  const painel = await abrirCargo(page, 'Faturista');
  const frase = painel.locator('[data-frase-do-resumo]');
  await expect(frase).toHaveText(fraseDoResumo(resumoDoCargo('setor', ['lancar'])));

  await alternar(painel, 'Ver faturas');
  await alternar(painel, 'Emitir faturas');
  await expect(frase).toHaveText(fraseDoResumo(resumoDoCargo('setor', ['lancar', 'ver_faturamento', 'faturar'])));
  await expect(painel.locator('[data-resumo-do-cargo]')).toContainText('2 módulos com acesso · 2 ações');
});

test('o resumo NÃO é aria-live -- um parágrafo a cada clique atrapalharia o leitor de tela', async ({ page }) => {
  await prepararRede(page, 'dono');
  const painel = await abrirCargo(page, 'Faturista');
  const resumo = painel.locator('[data-resumo-do-cargo]');
  await expect(resumo).toBeVisible();
  await expect(resumo).not.toHaveAttribute('aria-live', /.+/);
  await expect(resumo.locator('[aria-live]')).toHaveCount(0);
});

test('caixa-mãe: parcial, todos e nenhum -- liga só o "Ver", nunca ação nem Fiscal/Consultor/Equipe', async ({ page }) => {
  await prepararRede(page, 'dono');
  const painel = await abrirCargo(page, 'Faturista');
  const mae = painel.getByRole('checkbox', { name: 'Ver todos os módulos' });
  await expect(mae).not.toBeChecked();

  await alternar(painel, 'Ver contratos');
  expect(await mae.evaluate((el) => (el as HTMLInputElement).indeterminate)).toBe(true);
  await expect(painel.locator('[data-contador-da-caixa-mae]')).toHaveText('1 de 8 ligados');

  await alternar(painel, 'Ver todos os módulos');
  await expect(mae).toBeChecked();
  for (const verbo of PERMISSOES.filter(ehVerboDeLeitura)) {
    await expect(painel.getByRole('checkbox', { name: ROTULO_PERMISSAO[verbo] }), verbo).toBeChecked();
  }
  await expect(painel.getByRole('checkbox', { name: 'Gerir pessoas e cargos' })).not.toBeChecked();
  await expect(painel.getByRole('checkbox', { name: 'Definir os parâmetros fiscais da empresa' })).not.toBeChecked();
  await expect(painel.getByRole('checkbox', { name: 'Falar com o Consultor' })).not.toBeChecked();
  await expect(painel.getByRole('checkbox', { name: 'Emitir faturas' })).not.toBeChecked();
  await expect(painel.locator('[data-contador-da-caixa-mae]')).toHaveText('8 de 8 ligados');

  // Desligar tudo: a ação marcada cai junto (cascata).
  await alternar(painel, 'Emitir faturas');
  await alternar(painel, 'Ver todos os módulos');
  await expect(mae).not.toBeChecked();
  await expect(painel.getByRole('checkbox', { name: 'Ver faturas' })).not.toBeChecked();
  await expect(painel.getByRole('checkbox', { name: 'Emitir faturas' })).toHaveCount(0);
  // Sumir da tela não prova que foi DESMARCADA (achado I-1 da revisão da
  // Task 4): religar o "Ver" e conferir que a ação volta desmarcada.
  await alternar(painel, 'Ver faturas');
  await expect(painel.getByRole('checkbox', { name: 'Emitir faturas' })).not.toBeChecked();
});

test('B6 -- o contador da caixa-mãe entra no rótulo acessível via aria-describedby', async ({ page }) => {
  await prepararRede(page, 'dono');
  const painel = await abrirCargo(page, 'Faturista');
  const mae = painel.getByRole('checkbox', { name: 'Ver todos os módulos' });
  const contador = painel.locator('[data-contador-da-caixa-mae]');

  const idDoContador = await contador.getAttribute('id');
  expect(idDoContador, 'o contador precisa de id para o aria-describedby apontar').not.toBeNull();
  await expect(mae).toHaveAttribute('aria-describedby', idDoContador ?? '');

  // Âncora positiva: o texto que o describedby aponta é de fato o contador visível.
  await expect(contador).toHaveText('0 de 8 ligados');
});

test('delegado: a caixa-mãe só liga o que ele alcança, e "todos" é relativo ao alcance', async ({ page }) => {
  await prepararRede(page, 'delegado');
  const painel = await abrirCargo(page, 'Faturista');
  const mae = painel.getByRole('checkbox', { name: 'Ver todos os módulos' });

  await alternar(painel, 'Ver todos os módulos');
  await expect(mae).toBeChecked();
  await expect(painel.locator('[data-contador-da-caixa-mae]')).toHaveText('2 de 2 ao seu alcance');
  await expect(painel.getByRole('checkbox', { name: 'Ver contas, saldos e títulos' })).toBeChecked();
  await expect(painel.getByRole('checkbox', { name: 'Ver faturas' })).toBeChecked();
  const verContratos = painel.getByRole('checkbox', { name: 'Ver contratos' });
  await expect(verContratos).not.toBeChecked();
  await expect(verContratos).toBeDisabled();
});

test('a visão só-leitura também mostra o resumo', async ({ page }) => {
  await prepararRede(page, 'delegado');
  // O delegado abre o PRÓPRIO cargo: `possoMexerEm` recusa (grau não
  // estritamente abaixo do dele) e o painel mostra a só-leitura.
  const painel = await abrirCargo(page, 'Coordenadora');
  await expect(painel.getByRole('button', { name: 'Salvar alterações' })).toHaveCount(0);
  await expect(painel.locator('[data-frase-do-resumo]')).toHaveText(
    fraseDoResumo(resumoDoCargo(COORDENADORA.escopo, COORDENADORA.permissoes)),
  );
});
