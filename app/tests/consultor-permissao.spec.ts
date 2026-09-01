import { expect, test } from 'playwright/test';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { podeUsarConsultor } from '../../supabase/functions/consultor-ia/permissao';

const ESPACO = '11111111-1111-1111-1111-111111111111';

test('o dono sempre passa, mesmo sem o verbo no cargo', () => {
  expect(podeUsarConsultor('dono', [], ESPACO)).toBe(true);
});

test('membro com o verbo passa — a rpc devolve o espaco', () => {
  expect(podeUsarConsultor('membro', [ESPACO], ESPACO)).toBe(true);
});

test('membro SEM o verbo e barrado — a prova no outro sentido', () => {
  // Testar so quem pode e nao testar. Ancora positiva acima; este e o nao.
  expect(podeUsarConsultor('membro', ['22222222-2222-2222-2222-222222222222'], ESPACO)).toBe(false);
  expect(podeUsarConsultor('membro', [], ESPACO)).toBe(false);
});

test('a rpc no formato de OBJETO tambem e entendida', () => {
  // `espacos_onde_posso` devolve `setof uuid`; o PostgREST serializa ora como
  // lista de strings, ora como lista de objetos. `criar-funcionario/
  // autorizacao.ts:95-115` documenta o mesmo caso — nao tratar as duas formas
  // deixa uma gerente com o verbo trancada do lado de fora.
  expect(podeUsarConsultor('membro', [{ espacos_onde_posso: ESPACO }], ESPACO)).toBe(true);
});

/**
 * Achado 5 da revisão final: `supabase-js` descarta o corpo JSON de toda
 * resposta não-2xx — um `json({ erro }, 403)` para `usar_consultor` faltando
 * nunca chegava ao cliente com a mensagem específica, só um erro genérico.
 * A function roda em Deno (`npm:` e `.ts` nos imports) e não há como
 * exercitá-la de verdade aqui sem rede — mesmo limite honesto documentado em
 * `consultor-espaco.spec.ts`. Este teste é TEXTO, não execução: confirma que
 * o bloco que nega `usar_consultor` usa o MESMO padrão que o caso do rate
 * limit (429) já usa algumas linhas abaixo — 200 com `erro` no corpo, nunca
 * um status HTTP de erro. Se alguém reverter para `403`, este teste quebra.
 */
test('usar_consultor faltando devolve 200 com o erro no corpo -- nao 403 mudo', () => {
  function raizDoRepo(): string {
    let dir = process.cwd();
    for (let i = 0; i < 5; i += 1) {
      if (existsSync(join(dir, 'supabase', 'functions', 'consultor-ia', 'index.ts'))) return dir;
      dir = join(dir, '..');
    }
    throw new Error('não achei a raiz do repo subindo a partir de ' + process.cwd());
  }
  const caminho = join(raizDoRepo(), 'supabase', 'functions', 'consultor-ia', 'index.ts');
  const codigo = readFileSync(caminho, 'utf8');

  const indicePodeUsar = codigo.indexOf('if (!podeUsarConsultor(');
  expect(indicePodeUsar).toBeGreaterThan(-1);
  const bloco = codigo.slice(indicePodeUsar, indicePodeUsar + 700);

  // Ancora positiva: o bloco existe e devolve ERRO_SEM_PERMISSAO_CONSULTOR.
  expect(bloco).toContain('ERRO_SEM_PERMISSAO_CONSULTOR');
  // Ancora positiva: no formato que o app consegue LER (200, corpo com erro).
  expect(bloco).toMatch(/json\(\{\s*erro:\s*ERRO_SEM_PERMISSAO_CONSULTOR,\s*reply:\s*''\s*\},\s*200\s*\)/);
  // Ancora negativa: nao mais o 403 que o supabase-js descarta em silencio.
  expect(bloco).not.toMatch(/ERRO_SEM_PERMISSAO_CONSULTOR\s*\},\s*403\s*\)/);
});
