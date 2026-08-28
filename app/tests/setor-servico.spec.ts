import { test, expect } from 'playwright/test';
import { readFileSync } from 'node:fs';
import { corHexValida } from '../src/lib/corSetorValidacao';

const FONTE = readFileSync(new URL('../src/lib/services/hierarquia.ts', import.meta.url), 'utf8');

/**
 * O corpo de UMA funcao exportada, do cabecalho ate a chave que a fecha na
 * coluna zero. Existe para as asserçoes falarem sobre a funcao que o nome do
 * teste promete, em vez de sobre o arquivo inteiro (achado Minor 5 da revisao
 * final) -- e o mesmo `FONTE.slice` que o teste de `apagarSetor` ja usava,
 * so que reutilizavel.
 */
function corpoDa(nome: string): string {
  const inicio = FONTE.indexOf(`export async function ${nome}`);
  expect(inicio, `a funcao ${nome} existe na fonte`).toBeGreaterThan(-1);
  // `\r?\n` porque o arquivo esta em CRLF -- procurar so por `\n}\n` nao acha
  // nada aqui e o helper devolveria a fonte inteira em silencio.
  const deslocamento = FONTE.slice(inicio).search(/\r?\n\}\r?\n/);
  expect(deslocamento, `a funcao ${nome} tem corpo delimitado`).toBeGreaterThan(0);
  return FONTE.slice(inicio, inicio + deslocamento);
}

test('Setor carrega cor e icone', () => {
  expect(FONTE).toContain('cor: string | null');
  expect(FONTE).toContain('icone: string | null');
});

test('as tres funcoes de setor existem', () => {
  expect(FONTE).toContain('export async function criarSetor');
  expect(FONTE).toContain('export async function atualizarSetor');
  expect(FONTE).toContain('export async function apagarSetor');
});

test('listar, criar e atualizar selecionam os quatro campos', () => {
  // Achado Minor 5 da revisao final: contar ocorrencias do literal no arquivo
  // INTEIRO (`FONTE.match(...).length === 3`) era fragil dos dois lados. Uma
  // quarta funcao legitima que selecionasse os mesmos campos reprovava o teste
  // por motivo benigno, e NADA garantia que as tres ocorrencias contadas
  // estivessem justamente nestas tres funcoes -- as duas podiam migrar para
  // qualquer canto do arquivo e a contagem continuaria batendo.
  for (const nome of ['listarSetores', 'criarSetor', 'atualizarSetor']) {
    expect(corpoDa(nome), `${nome} seleciona id, nome, cor e icone`).toContain(
      "'id, nome, cor, icone'",
    );
  }
});

test('apagarSetor CONTA antes de apagar -- a ordem e o ponto, e a contagem e um PORTAO de verdade', () => {
  // Achado Important da revisao da Tarefa 2: o teste original so provava a
  // ordem de dois literais ('count: exact' antes de '.delete()') -- uma
  // implementacao que contasse e IGNORASSE o resultado (ou monta `emUso` e
  // nunca da `throw`) passava igual. Agora exige que exista um
  // `throw new Error(` ENTRE a contagem e o delete, e que o corpo cheque
  // `emUso.length > 0` -- ou seja, que a contagem alimente um portao que de
  // fato interrompe a funcao, nao so um calculo que ninguem le.
  const corpo = FONTE.slice(FONTE.indexOf('export async function apagarSetor'));
  const posContagem = corpo.indexOf("count: 'exact'");
  const posDelete = corpo.indexOf('.delete()');
  const posThrow = corpo.indexOf('throw new Error(', posContagem);
  expect(posContagem, 'ha contagem').toBeGreaterThan(-1);
  expect(posDelete, 'ha delete').toBeGreaterThan(-1);
  expect(posContagem, 'contagem antes do delete').toBeLessThan(posDelete);
  expect(corpo, 'o portao le o resultado acumulado da contagem').toContain('emUso.length > 0');
  expect(posThrow, 'ha um throw depois da contagem').toBeGreaterThan(-1);
  expect(posThrow, 'o throw fica ANTES do delete -- e o portao, nao so a contagem').toBeLessThan(
    posDelete,
  );
});

test('apagarSetor falha FECHADO com contagem nula -- "nao sei" nunca vira "nenhum uso"', () => {
  // Achado Minor 6 da revisao final: o ramo `count === null` nasceu num fix
  // round da Tarefa 2 e era o UNICO tratamento de erro novo do diff sem teste
  // nenhum -- o tripwire vizinho so exige `emUso.length > 0` e a ordem do
  // throw, e passaria igual com o nulo voltando a ser tratado como zero. E
  // exatamente a inversao que aquele fix round existiu para consertar.
  const corpo = corpoDa('apagarSetor');
  // `if (...)` inteiro, nao o predicado solto: o comentario dentro da funcao
  // cita `count !== null && count > 0` (a versao ANTIGA, que o fix round
  // consertou), e procurar so `count > 0` acha o comentario primeiro.
  const posNulo = corpo.indexOf('if (count === null)');
  const posThrowDoNulo = corpo.indexOf('throw new Error(', posNulo);
  const posUso = corpo.indexOf('if (count > 0)');
  const posDelete = corpo.indexOf('.delete()');
  expect(posNulo, 'existe um ramo explicito para a contagem nula').toBeGreaterThan(-1);
  expect(posThrowDoNulo, 'o ramo do nulo termina em throw, nao em `continue` nem em zero').toBeGreaterThan(-1);
  // A ORDEM e o que prova "fecha em vez de abrir": o throw do nulo precede
  // qualquer leitura de `count > 0` e o delete. Se o `=== null` virasse
  // `!== null && count > 0` (a versao antiga), nao haveria throw entre os
  // dois e estas duas asserçoes reprovariam.
  expect(posUso, 'ha a leitura de uso depois').toBeGreaterThan(-1);
  expect(posThrowDoNulo, 'o nulo interrompe ANTES de virar contagem de uso').toBeLessThan(posUso);
  expect(posThrowDoNulo, 'o nulo interrompe ANTES do delete').toBeLessThan(posDelete);
});

test('apagarSetor confere as CINCO tabelas que apontam para setor', () => {
  const corpo = FONTE.slice(FONTE.indexOf('TABELAS_QUE_USAM_SETOR'));
  for (const tabela of ['espaco_membros', 'transacoes', 'categorias', 'orcamentos', 'metas']) {
    expect(corpo, `confere ${tabela}`).toContain(`'${tabela}'`);
  }
});

// ============================================================================
// corHexValida -- validacao pura de #RRGGBB (Tarefa 1 do plano A2).
//
// Importada de verdade (nao FONTE.indexOf) porque `corSetorValidacao.ts` nao
// importa `lib/supabase.ts` -- ver o docblock do proprio arquivo. Os testes
// acima usam leitura de texto porque `hierarquia.ts` importa `supabase`
// (que lanca sem VITE_SUPABASE_URL/ANON_KEY fora do bundle do Vite); aqui a
// funcao pode rodar de verdade, entao a REGRA e provada, nao so o texto dela.
// ============================================================================

test('corHexValida aceita #RRGGBB bem formado', () => {
  expect(corHexValida('#7C6FE8')).toBe(true);
  expect(corHexValida('#000000')).toBe(true);
  expect(corHexValida('#ffffff')).toBe(true);
});

test('corHexValida recusa sem #', () => {
  expect(corHexValida('7C6FE8')).toBe(false);
});

test('corHexValida recusa 3 digitos (forma curta CSS, nao aceita aqui)', () => {
  expect(corHexValida('#fff')).toBe(false);
});

test('corHexValida recusa 8 digitos (RRGGBBAA)', () => {
  expect(corHexValida('#7C6FE8FF')).toBe(false);
});

test('corHexValida recusa string vazia', () => {
  expect(corHexValida('')).toBe(false);
});

test('corHexValida aceita null e undefined -- "sem cor escolhida" e estado legitimo', () => {
  expect(corHexValida(null)).toBe(true);
  expect(corHexValida(undefined)).toBe(true);
});

test('criarSetor e atualizarSetor chamam corHexValida antes de escrever', () => {
  // Achado do proprio processo desta tarefa: sem isto, alguem podia reescrever
  // a validacao inline (duplicando a regex, ou esquecendo de chamar em uma das
  // duas funcoes) e nenhum teste acima perceberia -- eles testam a FUNCAO pura,
  // nao QUEM a chama.
  for (const nome of ['criarSetor', 'atualizarSetor']) {
    expect(corpoDa(nome), `${nome} valida a cor antes do insert/update`).toContain(
      'corHexValida(entrada.cor)',
    );
  }
});

test('apagarSetor traduz o erro 55000 do trigger do servidor', () => {
  // O trigger `impedir_apagar_setor_em_uso` (migration 0049) levanta
  // `errcode 55000` quando o servidor -- nao mais so o cliente -- recusa
  // apagar um setor em uso. Sem esta traducao, o usuario veria o texto ASCII
  // cru da excecao do banco ("setor em uso: 3 lancamento(s)").
  const corpo = corpoDa('apagarSetor');
  expect(corpo, "checa error.code === '55000'").toContain("error.code === '55000'");
  const posCodigo = corpo.indexOf("error.code === '55000'");
  const posThrow = corpo.indexOf('throw new Error(', posCodigo);
  const posThrowGenerico = corpo.indexOf('throw error;', posCodigo);
  expect(posCodigo, 'o check existe').toBeGreaterThan(-1);
  expect(posThrow, 'ha throw com mensagem traduzida logo depois do check').toBeGreaterThan(-1);
  expect(posThrowGenerico, 'ha um throw error; generico para os demais codigos').toBeGreaterThan(-1);
  expect(posThrow, 'a mensagem traduzida vem ANTES do throw generico').toBeLessThan(posThrowGenerico);
});
