/**
 * Tripwire dos cabeçalhos do Volt Empresa (rodada de polimento, 2026-08-26).
 *
 * Oito telas perderam o parágrafo descritivo sob o `<h1>` (spec §6.2). Sem
 * este arquivo, a decisão vive só no diff: alguém reintroduz a prosa na
 * próxima tela nova e nada fica vermelho.
 *
 * A exceção é `PessoasPage`: o subtítulo dela é GERADO e é a única pista na
 * tela de que a lista está recortada por setor (spec §6.3). Ele não é prosa —
 * é informação de escopo de permissão, e este teste também guarda a
 * PERMANÊNCIA dele.
 *
 * LIMITE HONESTO: é tripwire de texto, não prova de renderização. Alguém que
 * escreva a mesma frase com outras palavras passa por ele. Pega o caso
 * realista — a frase antiga voltando por copiar-colar de uma tela irmã.
 */
import { test, expect } from 'playwright/test';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/** Sobe a partir do cwd até achar `app/src` (npm test roda de `app/`). */
function raizDoSrc(): string {
  let dir = process.cwd();
  for (let i = 0; i < 5; i += 1) {
    if (existsSync(join(dir, 'src', 'features'))) return join(dir, 'src', 'features');
    if (existsSync(join(dir, 'app', 'src', 'features'))) return join(dir, 'app', 'src', 'features');
    dir = join(dir, '..');
  }
  throw new Error('nao achei app/src subindo a partir de ' + process.cwd());
}

const PAGINAS = join(raizDoSrc(), 'empresa', 'pages');

/** Fragmento exato do subtítulo que SAIU, por arquivo (spec §6.2). */
const SUBTITULOS_REMOVIDOS: ReadonlyArray<readonly [string, string]> = [
  ['PainelPage.tsx', 'o que fechou, o que está por vir'],
  ['LancamentosPage.tsx', 'registre e edite as saídas e entradas da empresa'],
  ['PendenciasPage.tsx', 'O que ainda não foi liquidado'],
  ['DrePage.tsx', 'Resultado gerencial de'],
  ['OrcamentoPage.tsx', 'Orçado × realizado por centro de custo'],
  ['ContasPage.tsx', 'Onde o dinheiro está'],
  ['AnalisesEmpresaPage.tsx', 'Tendência dos últimos'],
  ['HierarquiaPage.tsx', 'o cadastro que define o que cada pessoa vê'],
];

for (const [arquivo, frase] of SUBTITULOS_REMOVIDOS) {
  test(`${arquivo} não tem mais o parágrafo descritivo sob o título`, () => {
    const codigo = readFileSync(join(PAGINAS, arquivo), 'utf8');
    expect(codigo).not.toContain(frase);
  });
}

test('PessoasPage MANTÉM a frase de recorte por setor — ela é informação, não prosa', () => {
  const codigo = readFileSync(join(PAGINAS, 'PessoasPage.tsx'), 'utf8');
  expect(codigo).toContain('acesso no seu setor.');
  expect(codigo).toContain('acesso, sem setor definido.');
});
