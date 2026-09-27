/**
 * TESTE-ARMADILHA do aviso de lista parcial (spec 10.1, revisao 3), no molde
 * de `guarda-de-periodo-fechado.spec.ts:119-135`: le as telas de destino como
 * TEXTO e cobra o aviso ligado a contagem do resumo. Pega um destino esquecido
 * sem um segundo teste de browser.
 *
 * 🔴 Fix round 1 (achado Codex): as ancoras casavam TAMBEM dentro de
 * comentario -- um `<AvisoDeListaParcial ...>` ou um `.get('faixa')` escritos
 * num `//...` ou `/* ... *​/` (codigo morto, ou um trecho-isca de proposito)
 * aprovavam a tela mesmo sem o aviso de VERDADE renderizado. `removerComentarios`
 * roda ANTES de qualquer regex, e tem o proprio teste-ancora (positiva: string
 * com `//` sobrevive; negativa: comentario com o trecho-isca some).
 */
import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'playwright/test';
import { DESTINOS_DO_HOJE } from '../src/features/empresa/components/painel/destinosDoHoje';

const SRC = join(process.cwd(), 'src');
const RE_AVISO = /<AvisoDeListaParcial\b/;
const RE_CONTAGEM = /<AvisoDeListaParcial\b[^>]*contagem=\{[^}]*contagemDoHoje\(/s;
const reParametro = (p: string) => new RegExp(`\\.get\\(\\s*'${p}'\\s*\\)`);

/**
 * Remove `//...` (até a quebra de linha) e `/* ... *​/` de um `.tsx`/`.ts`,
 * SEM apagar o que está dentro de uma string (`'...'`, `"..."`, `` `...` ``)
 * -- rastreia em que tipo de string está (ou fora de qualquer uma) e só
 * reconhece início de comentário fora de string. `\` dentro da string escapa
 * o caractere seguinte (nunca fecha a string nem abre comentário no meio).
 */
function removerComentarios(codigo: string): string {
  let saida = '';
  let dentroDe: '"' | "'" | '`' | null = null;
  for (let i = 0; i < codigo.length; i += 1) {
    const atual = codigo[i];
    const proximo = codigo[i + 1];
    if (dentroDe !== null) {
      saida += atual;
      if (atual === '\\' && i + 1 < codigo.length) {
        saida += codigo[i + 1];
        i += 1;
      } else if (atual === dentroDe) {
        dentroDe = null;
      }
      continue;
    }
    if (atual === '"' || atual === "'" || atual === '`') {
      dentroDe = atual;
      saida += atual;
      continue;
    }
    if (atual === '/' && proximo === '/') {
      while (i < codigo.length && codigo[i] !== '\n') i += 1;
      saida += '\n';
      continue;
    }
    if (atual === '/' && proximo === '*') {
      i += 2;
      while (i < codigo.length && !(codigo[i] === '*' && codigo[i + 1] === '/')) i += 1;
      i += 1; // no '/' do fechamento; o for i+=1 avanca pro proximo caractere
      continue;
    }
    saida += atual;
  }
  return saida;
}

const CORTAVEIS = Object.values(DESTINOS_DO_HOJE).filter((d) => d.listaPodeCortar);
const ARQUIVOS = [...new Set(CORTAVEIS.map((d) => d.arquivoDaLista))];

test('10.1 ancora: exatamente as SEIS listas da 8.9, e cada arquivo existe no disco', () => {
  expect(ARQUIVOS.sort()).toEqual([
    'features/empresa/ContratosPage.tsx',
    'features/empresa/FaturamentoPage.tsx',
    'features/empresa/SuportePage.tsx',
    'features/empresa/components/OportunidadesDoEspaco.tsx',
    'features/empresa/components/PedidosDoEspaco.tsx',
    'features/empresa/components/financeiro/TitulosPorFaixa.tsx',
  ]);
  for (const f of ARQUIVOS) expect(statSync(join(SRC, f)).isFile(), f).toBe(true);
});

test('10.1 ancora: a regex casa o modelo certo e NAO casa a contagem pela lista; a PainelPage nao desenha fila', () => {
  const certo = `<AvisoDeListaParcial linhas={lista.length} contagem={idDoHoje === null ? null : contagemDoHoje(resumo.data, idDoHoje)} />`;
  const errado = `<AvisoDeListaParcial linhas={lista.length} contagem={linhas.length} />`;
  expect(RE_CONTAGEM.test(certo)).toBe(true);
  expect(RE_CONTAGEM.test(errado)).toBe(false);
  expect(RE_AVISO.test(removerComentarios(readFileSync(join(SRC, 'features/empresa/pages/PainelPage.tsx'), 'utf8')))).toBe(false);
});

test('fix round 1 (item 6): removerComentarios -- string com "//" sobrevive; comentario com o trecho-isca some', () => {
  // ANCORA POSITIVA: uma string de VERDADE que contem "//" nao pode ser tratada como comentario.
  const comUrl = `const href = 'https://x'; const y = 1;`;
  expect(removerComentarios(comUrl)).toContain(`'https://x'`);
  // O trecho-isca: o aviso e a leitura do parametro escritos SO em comentario --
  // depois de remover comentarios, nenhuma das duas ancoras deve casar.
  const isca = [
    `// <AvisoDeListaParcial linhas={lista.length} contagem={idDoHoje === null ? null : contagemDoHoje(resumo.data, idDoHoje)} />`,
    `/* parametros.get('faixa') */`,
    `export function Tela() { return null; }`,
  ].join('\n');
  const limpo = removerComentarios(isca);
  expect(RE_AVISO.test(limpo), 'a isca em // ainda casou depois de limpar').toBe(false);
  expect(RE_CONTAGEM.test(limpo), 'a isca em // ainda casou depois de limpar').toBe(false);
  expect(/\.get\(\s*'faixa'\s*\)/.test(limpo), 'a isca em /* */ ainda casou depois de limpar').toBe(false);
  // Bloco de comentario que ATRAVESSA varias linhas some por completo.
  const blocoMultilinha = `/*\n<AvisoDeListaParcial linhas={x} contagem={contagemDoHoje(a, b)} />\n*/\nconst z = 2;`;
  expect(RE_CONTAGEM.test(removerComentarios(blocoMultilinha))).toBe(false);
});

for (const d of CORTAVEIS) {
  test(`8.9: ${d.id} -- ${d.arquivoDaLista} tem o aviso ligado a contagemDoHoje e le ?${d.parametro}`, () => {
    const texto = removerComentarios(readFileSync(join(SRC, d.arquivoDaLista), 'utf8'));
    expect(RE_AVISO.test(texto), `${d.arquivoDaLista} sem <AvisoDeListaParcial`).toBe(true);
    expect(RE_CONTAGEM.test(texto), `${d.arquivoDaLista}: contagem= nao vem de contagemDoHoje(`).toBe(true);
    if (d.parametro !== null) expect(reParametro(d.parametro).test(texto), `${d.arquivoDaLista} nao le ?${d.parametro}`).toBe(true);
  });
}
