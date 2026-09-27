/**
 * VARREDURA (spec 10.1; a rede 2 da Escala 1 aplicada ao Painel): nenhum
 * arquivo do Painel soma lista crua. Le os arquivos como TEXTO.
 *
 * Fix round 1 (achado #1, revisao Codex): a varredura de `.reduce` filtrava
 * por "importa lib/hooks" ANTES de checar o `.reduce` -- um helper puro novo
 * do Painel (ex.: uma funcao em `graficos/` ou `terminal/` que recebesse uma
 * lista e a somasse) NAO importa hooks e escaparia da checagem inteira. A
 * varredura agora cobre as TRES pastas exclusivas do Painel (nenhuma delas e
 * importada por nada fora de `features/empresa/components/painel/`, medido
 * com grep) mais a pagina, SEM filtro por import -- e uma excecao nomeada
 * cobre o unico `.reduce` legitimo hoje.
 */
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'playwright/test';

const RAIZ = join(process.cwd(), 'src', 'features', 'empresa');
const PASTA = join(RAIZ, 'components', 'painel');
const PASTA_GRAFICOS = join(RAIZ, 'components', 'graficos');
const PASTA_TERMINAL = join(RAIZ, 'components', 'terminal');
const PAGINA = join(RAIZ, 'pages', 'PainelPage.tsx');

function arquivos(dir: string): string[] {
  return readdirSync(dir).flatMap((nome) => {
    const caminho = join(dir, nome);
    return statSync(caminho).isDirectory() ? arquivos(caminho) : /\.tsx?$/.test(nome) ? [caminho] : [];
  });
}

/** TODOS os arquivos do Painel: as tres pastas exclusivas dele + a pagina. */
function arquivosDoPainel(): string[] {
  return [...arquivos(PASTA), ...arquivos(PASTA_GRAFICOS), ...arquivos(PASTA_TERMINAL), PAGINA];
}

const LISTA_CRUA = /\buse(Transacoes|TitulosEmAberto|TitulosPorFaixa)\s*\(/;
const REDUCE = /\.reduce\s*\(/;

test('10.1: nenhum arquivo do Painel chama hook de lista crua', () => {
  const todos = arquivosDoPainel();
  // ANCORA: a varredura acha a pagina e os onze conteineres.
  expect(todos.filter((f) => /[\\/]Corpo[A-Z]\w+\.tsx$/.test(f))).toHaveLength(11);
  // ANCORA: a regex casa o que tem de casar.
  expect(LISTA_CRUA.test('const t = useTransacoes({ dataInicio })')).toBe(true);
  for (const f of todos) expect(LISTA_CRUA.test(readFileSync(f, 'utf8')), f).toBe(false);
});

/**
 * A UNICA excecao a regra do `.reduce`: `fracoesDaPilha` (graficos/escalas.ts)
 * soma FRACOES que o banco JA devolve agregadas por trilha (ex.:
 * `resumo_de_suporte().pilha_sla`), para desenhar a pilha do grafico em
 * proporcao -- nao e soma de lista crua de chamado/transacao/titulo. Qualquer
 * OUTRO arquivo com `.reduce(` reprova; uma excecao nova exige justificativa
 * igual a esta, escrita aqui.
 */
const EXCECOES: ReadonlySet<string> = new Set([join(PASTA_GRAFICOS, 'escalas.ts')]);

test('10.1: nenhum arquivo do Painel (painel, graficos, terminal e a pagina) faz .reduce sobre lista, fora da excecao nomeada', () => {
  const todos = arquivosDoPainel();
  // ANCORA: a varredura alcanca as tres pastas -- nao so quem importa lib/hooks
  // (o gap que o achado #1 da revisao apontou).
  expect(todos.some((f) => /[\\/]graficos[\\/]/.test(f))).toBe(true);
  expect(todos.some((f) => /[\\/]terminal[\\/]/.test(f))).toBe(true);
  // ANCORA: a regex casa o que tem de casar.
  expect(REDUCE.test('lista.reduce((s, x) => s + x, 0)')).toBe(true);
  for (const f of todos) {
    if (EXCECOES.has(f)) continue;
    expect(REDUCE.test(readFileSync(f, 'utf8')), f).toBe(false);
  }
});

test('10.1: a varredura de .reduce alcanca um arquivo-isca mesmo sem import de lib/hooks (prova do mecanismo)', () => {
  // Prova o mecanismo que fecha o achado #1: `arquivos()` + `REDUCE` nao
  // dependem de import de hooks -- um arquivo puro, sem nenhum import, com
  // `.reduce` sobre uma lista, e achado igual.
  const tmp = mkdtempSync(join(tmpdir(), 'painel-isca-'));
  try {
    const isca = join(tmp, 'ajudanteSemHooks.ts');
    writeFileSync(isca, 'export function somarSemHooks(lista: readonly number[]): number {\n  return lista.reduce((s, x) => s + x, 0);\n}\n');
    const achados = arquivos(tmp).filter((f) => REDUCE.test(readFileSync(f, 'utf8')));
    expect(achados).toEqual([isca]);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});
