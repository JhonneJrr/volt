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
import { existsSync, readdirSync, readFileSync } from 'node:fs';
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

/**
 * Fragmento exato do subtítulo que SAIU (spec §6.2).
 *
 * 🔴 A varredura é da PASTA, não de arquivo nomeado (T20, rede da absorção,
 * ponto a). Até 16/09 cada par era lido por
 * `readFileSync(join(PAGINAS, arquivo))` — e a fase Contas apaga
 * `PendenciasPage.tsx` (absorção por `ContasPage`). O teste antigo morreria
 * em `ENOENT`: falha por SUMIÇO, não por regressão, e a mensagem não explica
 * nada. Varrendo a pasta, a frase some junto com o arquivo e o contrato
 * continua valendo — e passa a pegar também a frase RENASCENDO numa tela nova
 * por copiar-colar, que é o caso realista.
 */
const SUBTITULOS_REMOVIDOS: readonly string[] = [
  'o que fechou, o que está por vir',
  'registre e edite as saídas e entradas da empresa',
  'O que ainda não foi liquidado',
  'Resultado gerencial de',
  'Orçado × realizado por centro de custo',
  'Onde o dinheiro está',
  'Tendência dos últimos',
  'o cadastro que define o que cada pessoa vê',
];

function paginasDaEmpresa(): { nome: string; codigo: string }[] {
  return readdirSync(PAGINAS)
    .filter((n) => n.endsWith('.tsx'))
    .map((nome) => ({ nome, codigo: readFileSync(join(PAGINAS, nome), 'utf8') }));
}

test('a varredura de fato leu as páginas da empresa (âncora positiva)', () => {
  const paginas = paginasDaEmpresa();
  // Sem esta âncora, uma pasta vazia (ou um caminho errado) faria os oito
  // testes abaixo passarem por VACUIDADE.
  expect(paginas.length).toBeGreaterThanOrEqual(8);
  expect(paginas.map((p) => p.nome)).toContain('ContasPage.tsx');
  // E a frase que DEVE existir continua existindo em algum lugar da pasta.
  expect(paginas.some((p) => p.codigo.includes('acesso no seu setor.'))).toBe(true);
});

for (const frase of SUBTITULOS_REMOVIDOS) {
  test(`nenhuma página da empresa traz de volta "${frase}"`, () => {
    const culpadas = paginasDaEmpresa()
      .filter((p) => p.codigo.includes(frase))
      .map((p) => p.nome);
    expect(culpadas).toEqual([]);
  });
}

test('PessoasPage MANTÉM a frase de recorte por setor — ela é informação, não prosa', () => {
  const codigo = readFileSync(join(PAGINAS, 'PessoasPage.tsx'), 'utf8');
  expect(codigo).toContain('acesso no seu setor.');
  expect(codigo).toContain('acesso, sem setor definido.');
});
