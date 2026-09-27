/**
 * VARREDURA (spec 10.1; a rede 2 da Escala 1 aplicada ao Painel): nenhum
 * arquivo do Painel soma lista crua. Le os arquivos como TEXTO.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'playwright/test';

const RAIZ = join(process.cwd(), 'src', 'features', 'empresa');
const PASTA = join(RAIZ, 'components', 'painel');
const PAGINA = join(RAIZ, 'pages', 'PainelPage.tsx');

function arquivos(dir: string): string[] {
  return readdirSync(dir).flatMap((nome) => {
    const caminho = join(dir, nome);
    return statSync(caminho).isDirectory() ? arquivos(caminho) : /\.tsx?$/.test(nome) ? [caminho] : [];
  });
}

const LISTA_CRUA = /\buse(Transacoes|TitulosEmAberto|TitulosPorFaixa)\s*\(/;
const REDUCE = /\.reduce\s*\(/;

test('10.1: nenhum arquivo do Painel chama hook de lista crua', () => {
  const todos = [...arquivos(PASTA), PAGINA];
  // ANCORA: a varredura acha a pagina e os onze conteineres.
  expect(todos.filter((f) => /[\\/]Corpo[A-Z]\w+\.tsx$/.test(f))).toHaveLength(11);
  // ANCORA: a regex casa o que tem de casar.
  expect(LISTA_CRUA.test('const t = useTransacoes({ dataInicio })')).toBe(true);
  for (const f of todos) expect(LISTA_CRUA.test(readFileSync(f, 'utf8')), f).toBe(false);
});

test('10.1: nenhum conteiner (arquivo que le o backend) faz .reduce sobre lista', () => {
  const conteineres = [...arquivos(PASTA), PAGINA].filter((f) => /from '[./]*\/?(\.\.\/)*lib\/hooks'/.test(readFileSync(f, 'utf8')));
  // ANCORA: os onze Corpo* e a pagina leem o backend.
  expect(conteineres.length).toBeGreaterThanOrEqual(12);
  expect(REDUCE.test('lista.reduce((s, x) => s + x, 0)')).toBe(true);
  for (const f of conteineres) expect(REDUCE.test(readFileSync(f, 'utf8')), f).toBe(false);
});
