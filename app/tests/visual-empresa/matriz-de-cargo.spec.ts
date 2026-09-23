/**
 * A tela de cargo em MATRIZ POR MODULO (Task 12, spec 3.1/6.5 de 22/09).
 *
 * Substitui os dois grupos antigos ("Lançamentos" e "Gestão e equipe") por
 * UMA linha por módulo de `MODULOS`, com o "Ver" que abre a aba de um lado e
 * as ações que ele habilita do outro. A regra de coerência mora em
 * `fecharCoerencia`/`desmarcarModulo` (`lib/permissoes.ts`), nunca aqui.
 *
 * ⚠️ ANEXO 2 (decisão do dono, 23/09): `ACOES_SEM_VER` ficou só com
 * `gerir_categorias` — Equipe ENTROU na coerência. `gerir_cargos` agora
 * arrasta `gerir_pessoas` como qualquer outra ação de módulo; só
 * `gerir_categorias` fica isenta. O teste que provava o contrário (uma
 * exceção de DUAS ações) foi reescrito abaixo para provar a exceção de UMA
 * ação só, nos dois sentidos.
 *
 * ── Duas correções medidas ao rodar, sobre o texto ORIGINAL do brief ────────
 * 1. `.check()`/`.uncheck()` no `<input class="sr-only">` são interceptados
 *    pelo `<span aria-hidden>` decorativo do desenho — o MESMO problema que
 *    `criar-cargo-uma-etapa.spec.ts:220-222` já documenta ("Clique no TEXTO
 *    da linha, não no `<input>`"). Toda marcação abaixo clica no `<span>` de
 *    texto do rótulo, nunca em `.check()`/`.uncheck()`.
 * 2. `page.getByRole('row').filter({ has: page.getByRole('rowheader') })` sem
 *    escopo pega TAMBÉM as linhas da tabela "Grade" que fica por baixo do
 *    painel (`rowheader "Grau 3"`, `rowheader "Novo grau"`) — o painel não a
 *    desmonta. Toda consulta de linha/checkbox abaixo é escopada ao `painel`
 *    (`getByRole('dialog', { name: 'Cargo' })`).
 */
import { expect, test } from 'playwright/test';
import { MODULOS } from '../../src/lib/permissoes';
import { interceptarPerfilAcesso, interceptarRest } from '../visual/helpers/mock-rest';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';

const UID = 'usuario-matriz-cargo';
const EMPRESA_ID = 'empresa-matriz-cargo';
const CARGO_ID = 'cargo-matriz';

async function prepararRede(page: import('playwright/test').Page) {
  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [{ id: EMPRESA_ID, nome: 'Empresa Matriz', pessoal: false }]);
  await interceptarRest(page, 'espaco_membros', [
    { espaco_id: EMPRESA_ID, usuario_id: UID, papel: 'dono', cargo_id: null, setor_id: null, ativo: true, criado_em: '2026-01-01T00:00:00Z' },
  ]);
  await interceptarRest(page, 'cargos', [
    { id: CARGO_ID, espaco_id: EMPRESA_ID, nome: 'Faturista', nivel: 3, escopo: 'setor', protegido: false, permissoes: ['lancar'] },
  ]);
  await page.route('**/rest/v1/rpc/espacos_onde_posso*', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([EMPRESA_ID]) }),
  );
  await page.route('**/rest/v1/rpc/membros_do_espaco*', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await injetarSessaoFake(page, UID);
}

async function abrirPainelDoCargo(page: import('playwright/test').Page) {
  await prepararRede(page);
  await page.goto('/empresa/pessoas');
  await page.getByRole('button', { name: 'Faturista' }).click();
  const painel = page.getByRole('dialog', { name: 'Cargo' });
  await expect(painel).toBeVisible();
  return painel;
}

/** Clica no TEXTO do rótulo -- o `<input>` é `sr-only` e `.check()`/`.uncheck()`
 *  nele é interceptado pelo `<span>` decorativo (ver o docblock do arquivo). */
async function alternar(painel: import('playwright/test').Locator, rotulo: string) {
  await painel.getByText(rotulo, { exact: true }).click();
}

test('3.1: a matriz tem UMA linha por modulo, e nada alem delas', async ({ page }) => {
  const painel = await abrirPainelDoCargo(page);

  // ANCORA POSITIVA: a matriz montou -- os doze rotulos de modulo estao la.
  for (const modulo of MODULOS) {
    await expect(
      painel.getByRole('rowheader', { name: modulo.rotulo }),
      modulo.id,
    ).toBeVisible();
  }
  // E sao EXATAMENTE doze linhas de corpo: uma por modulo, sem linha extra e
  // sem modulo repetido. Sem esta contagem, uma matriz com treze linhas (ou com
  // a mesma linha duas vezes) passaria no laco acima. `tbody tr` (nao `row`
  // com `has:`) porque o `<thead>` fica num `rowgroup` separado -- so o corpo
  // da tabela e um `tr` por modulo.
  await expect(painel.locator('table tbody tr')).toHaveCount(MODULOS.length);
  // E os DOIS grupos ANTIGOS sumiram -- conferir so um deixaria o outro vivo.
  await expect(painel.getByText('Gestão e equipe')).toHaveCount(0);
  await expect(painel.getByRole('group', { name: 'Lançamentos' })).toHaveCount(0);
});

test('3.1: marcar `Emitir faturas` marca `Ver faturas` sozinho (fecharCoerencia)', async ({ page }) => {
  const painel = await abrirPainelDoCargo(page);

  const ver = painel.getByRole('checkbox', { name: 'Ver faturas' });
  const acao = painel.getByRole('checkbox', { name: 'Emitir faturas' });
  // ANCORA POSITIVA: os dois comecam desmarcados.
  await expect(ver).not.toBeChecked();
  await expect(acao).not.toBeChecked();

  await alternar(painel, 'Emitir faturas');
  await expect(acao).toBeChecked();
  await expect(ver).toBeChecked();
});

test('3.1: a implicacao e de MAO UNICA -- desmarcar a acao preserva o `Ver`, desmarcar o `Ver` leva as acoes', async ({ page }) => {
  const painel = await abrirPainelDoCargo(page);

  // 🔴 A REGRA DA SPEC §6.5 TEM UM SENTIDO SO: "marcar acao marca o ver;
  // desmarcar o ver desmarca as acoes". O caminho de volta NAO existe -- modulo
  // so de leitura (`ver` marcado, nenhuma acao) e estado VALIDO e comum: e o
  // cargo que consulta o Faturamento sem poder emitir nada. Um teste que
  // exigisse "desmarcar a ultima acao desmarca o ver" estaria cobrando o
  // contrario da spec, e o conserto seria estragar `alternarAcao`.
  const ver = painel.getByRole('checkbox', { name: 'Ver faturas' });
  const emitir = painel.getByRole('checkbox', { name: 'Emitir faturas' });
  const anular = painel.getByRole('checkbox', { name: 'Anular faturas e emitir notas de crédito' });

  // ANCORA POSITIVA: os tres comecam desmarcados, e marcar as duas acoes
  // arrasta o `Ver` (o mecanismo de `fecharCoerencia` esta vivo).
  await expect(ver).not.toBeChecked();
  await alternar(painel, 'Emitir faturas');
  await alternar(painel, 'Anular faturas e emitir notas de crédito');
  await expect(ver).toBeChecked();

  // IDA: desmarcar UMA acao nao mexe no `Ver` -- e nem na outra acao.
  await alternar(painel, 'Emitir faturas');
  await expect(emitir).not.toBeChecked();
  await expect(ver).toBeChecked();
  await expect(anular).toBeChecked();

  // E desmarcar a ULTIMA acao tambem nao: o modulo fica so de leitura.
  await alternar(painel, 'Anular faturas e emitir notas de crédito');
  await expect(anular).not.toBeChecked();
  await expect(ver).toBeChecked();

  // VOLTA: com as acoes de novo marcadas, desmarcar o `Ver` leva as duas.
  await alternar(painel, 'Emitir faturas');
  await alternar(painel, 'Anular faturas e emitir notas de crédito');
  await expect(ver).toBeChecked();
  await alternar(painel, 'Ver faturas');
  await expect(ver).not.toBeChecked();
  await expect(emitir).not.toBeChecked();
  await expect(anular).not.toBeChecked();
  await expect(painel.getByText('As ações deste módulo foram desmarcadas junto.')).toBeVisible();
});

test('3.1: o modulo BASE nao tem caixa `Ver` -- ele diz "sempre visivel"', async ({ page }) => {
  const painel = await abrirPainelDoCargo(page);

  // Substring, nao `filter({has:})`: o nome acessivel da LINHA e o rowheader
  // mais o texto de todas as celulas, e "Lançamentos" so aparece nesta linha.
  const linhaBase = painel.getByRole('row', { name: 'Lançamentos' });
  // ANCORA POSITIVA: a linha existe e mostra as ACOES de Lancamentos...
  await expect(linhaBase.getByRole('checkbox', { name: 'Lançar despesa e receita' })).toBeVisible();
  // ...e o texto no lugar da caixa "Ver".
  await expect(linhaBase.getByText('sempre visível')).toBeVisible();
  // E NAO ha caixa "Ver" nenhuma nesta linha: uma caixa marcada e desabilitada
  // seria um controle que mente. A contagem e a das acoes, nao acoes + 1.
  await expect(linhaBase.getByRole('checkbox')).toHaveCount(5);
  // E o rotulo inventado nunca existiu na tela.
  await expect(painel.getByRole('checkbox', { name: 'Ver Lançamentos' })).toHaveCount(0);
});

test('3.1: a EXCECAO da coerencia (ANEXO 2, 23/09) e UMA acao so -- `gerir_categorias` NAO arrasta, `gerir_cargos` ARRASTA', async ({ page }) => {
  const painel = await abrirPainelDoCargo(page);

  // O rotulo do `ver` de Equipe e o da §4.1 -- `ROTULO_PERMISSAO.gerir_pessoas`,
  // medido em `app/src/lib/permissoes.ts:115`. "Ver Equipe" nao existe.
  const verEquipe = painel.getByRole('checkbox', { name: 'Gerir pessoas e cargos' });
  const categorias = painel.getByRole('checkbox', { name: 'Criar e apagar categorias do setor' });
  const cargos = painel.getByRole('checkbox', { name: 'Criar e apagar cargos abaixo do dela' });

  // ANCORA POSITIVA: o mecanismo de arrasto ESTA VIVO -- em outro modulo ele
  // funciona. Sem esta ancora, os `not.toBeChecked()`/`toBeChecked()` abaixo
  // passariam com `fecharCoerencia` apagada.
  await alternar(painel, 'Emitir faturas');
  await expect(painel.getByRole('checkbox', { name: 'Ver faturas' })).toBeChecked();

  // `gerir_categorias`: a UNICA excecao (`ACOES_SEM_VER`) -- marcar NAO arrasta.
  await alternar(painel, 'Criar e apagar categorias do setor');
  await expect(categorias).toBeChecked();
  await expect(verEquipe).not.toBeChecked();

  // 🔴 `gerir_cargos` SAIU da excecao em 23/09 (ANEXO 2): marcar ARRASTA o `ver`.
  await alternar(painel, 'Criar e apagar cargos abaixo do dela');
  await expect(cargos).toBeChecked();
  await expect(verEquipe).toBeChecked();

  // E a VOLTA: desmarcar `Gerir pessoas e cargos` leva `gerir_cargos` junto,
  // mas MANTEM `gerir_categorias` -- ele nunca dependeu do `ver`.
  await alternar(painel, 'Gerir pessoas e cargos');
  await expect(verEquipe).not.toBeChecked();
  await expect(cargos).not.toBeChecked();
  await expect(categorias).toBeChecked();
});

test('3.1: o aviso do `anexar_nota` continua na tela', async ({ page }) => {
  const painel = await abrirPainelDoCargo(page);

  // ANCORA POSITIVA: a matriz montou.
  await expect(painel.getByRole('checkbox', { name: 'Anexar nota fiscal' })).toBeVisible();
  await expect(painel.getByText(/qualquer pessoa logada consegue anexar nota hoje/)).toBeVisible();
});

test('3.1: a linha de Faturamento tem o aviso sobre `Ver contratos` (ANEXO 2, 23/09)', async ({ page }) => {
  const painel = await abrirPainelDoCargo(page);

  const linhaFaturamento = painel.getByRole('row', { name: 'Faturamento' });
  await expect(linhaFaturamento.getByRole('checkbox', { name: 'Emitir faturas' })).toBeVisible();
  await expect(
    linhaFaturamento.getByText('Para faturar cobranças de contrato, o cargo também precisa de Ver contratos'),
  ).toBeVisible();
});
