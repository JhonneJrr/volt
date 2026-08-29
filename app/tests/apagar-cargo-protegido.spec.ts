/**
 * `apagarCargo` traduz o `55000` do gatilho de cargo protegido (migration
 * 0050) — a mesma forma que `apagarSetor` já usa para o gatilho da 0049
 * (`hierarquia.ts:206-213`).
 *
 * Por que isto é teste de FONTE e não de banco: a tradução mora entre o
 * PostgREST e a tela, e nem a suíte `unit` (PGlite, sem PostgREST) nem a
 * `visual` (rede mockada, sem gatilho) exercitam o par erro-do-banco →
 * mensagem-do-usuário de ponta a ponta. O que dá para prender aqui é o que
 * quebraria de verdade: sem o `if (error.code === '55000')`, o `throw error`
 * genérico manda o texto cru do Postgres ("cargo protegido: Admin nao pode ser
 * apagado", ASCII sem acento) para a tela. O gatilho em si está provado em
 * `app/tests/migration-0050.spec.ts`.
 *
 * A ORDEM importa e é o que o teste principal prende: o `55000` tem de ser
 * tratado ANTES do `throw error` genérico e ANTES do ramo de "zero linhas".
 * "Você não tem autoridade" seria FALSO aqui — o dono tem autoridade sobre o
 * Admin (ele acabou de renomeá-lo); o que não existe é a ação.
 */
import { test, expect } from 'playwright/test';
import { readFileSync } from 'node:fs';

const FONTE = readFileSync(new URL('../src/lib/services/hierarquia.ts', import.meta.url), 'utf8');

/** O corpo de UMA função exportada — mesmo helper de `setor-servico.spec.ts`. */
function corpoDa(nome: string): string {
  const inicio = FONTE.indexOf(`export async function ${nome}`);
  expect(inicio, `a funcao ${nome} existe na fonte`).toBeGreaterThan(-1);
  // `\r?\n` porque o arquivo está em CRLF.
  const deslocamento = FONTE.slice(inicio).search(/\r?\n\}\r?\n/);
  expect(deslocamento, `a funcao ${nome} tem corpo delimitado`).toBeGreaterThan(0);
  return FONTE.slice(inicio, inicio + deslocamento);
}

test('apagarCargo trata o 55000 do cargo protegido ANTES do throw genérico', () => {
  const corpo = corpoDa('apagarCargo');
  const posIf = corpo.indexOf("error.code === '55000'");
  const posThrowGenerico = corpo.indexOf('throw error;');
  expect(posIf, 'há o ramo do 55000').toBeGreaterThan(-1);
  expect(posThrowGenerico, 'há o throw genérico').toBeGreaterThan(-1);
  expect(posIf, 'o 55000 é tratado antes de o erro cru vazar').toBeLessThan(posThrowGenerico);
});

test('a mensagem do cargo protegido não é a de autoridade -- são recusas diferentes', () => {
  const corpo = corpoDa('apagarCargo');
  const posProtegido = corpo.indexOf("error.code === '55000'");
  const posAutoridade = corpo.indexOf('autoridade para apagar este cargo');
  expect(posAutoridade, 'o ramo de zero linhas continua existindo').toBeGreaterThan(-1);
  expect(posProtegido, 'e o 55000 vem antes dele, com mensagem própria').toBeLessThan(posAutoridade);
  // A mensagem do protegido diz o que DÁ para fazer (renomear) — é a diferença
  // entre "você não pode" e "isto não se apaga".
  const mensagem = corpo.slice(posProtegido, posAutoridade);
  expect(mensagem).toContain('não pode ser apagado');
  expect(mensagem).toContain('renomeá-lo');
  expect(mensagem, 'e não repete "autoridade", que aqui seria falso').not.toContain('autoridade');
});

test('apagarSetor continua com a tradução dele -- a 0050 não mexeu no vizinho', () => {
  // Não-regressão barata: as duas funções passam a ter um ramo `55000` e é
  // fácil um refactor futuro fundir as duas mensagens numa só, apagando a
  // distinção entre "setor em uso" e "cargo protegido".
  const corpo = corpoDa('apagarSetor');
  expect(corpo).toContain("error.code === '55000'");
  expect(corpo).toContain('ainda está em uso');
});
