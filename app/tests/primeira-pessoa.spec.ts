/**
 * O GATE da camada de primeiro acesso — `decidirPrimeiraPessoa`, em Node puro.
 *
 * ── Por que este arquivo é obrigatório, e não zelo ──────────────────────────
 * A coisa que esta função guarda é uma camada MODAL: quando ela abre, cobre o
 * app inteiro, trava a rolagem e prende o foco. Um falso positivo aqui não é um
 * detalhe visual — é o Volt Empresa inacessível até alguém clicar em "Agora
 * não". Por isso a régua não é "o caminho feliz funciona", e sim **ela falha
 * fechado em tudo que não reconhece**: `null`, JSON quebrado, campo faltando,
 * tipo errado, espaço de OUTRA empresa, marca vencida e marca do FUTURO.
 *
 * A função é pura de propósito (recebe o texto cru e o relógio, não toca em
 * `window`) — é o que permite provar tudo isso aqui, sem browser, no projeto
 * `unit`. Mesmo desenho de `lib/onboarding.ts` e do teste irmão
 * `tests/onboarding.spec.ts`.
 */
import { expect, test } from 'playwright/test';
import {
  CHAVE_PRIMEIRA_PESSOA,
  VALIDADE_PRIMEIRA_PESSOA_MS,
  decidirPrimeiraPessoa,
  lerMarcaPrimeiraPessoa,
  limparPrimeiraPessoa,
  marcarPrimeiraPessoa,
} from '../src/lib/primeiraPessoa';

const AGORA = Date.UTC(2026, 7, 21, 15, 0, 0);
const ESPACO = 'espaco-torres-consultoria';
const OUTRO_ESPACO = 'espaco-padaria-do-joao';

/** A marca como o app a escreve — objeto, serializado. */
function marca(espacoId: string, em: number): string {
  return JSON.stringify({ espacoId, em });
}

// ── O caminho feliz, primeiro: sem ele o resto não prova nada ───────────────

test('marca recém-escrita para ESTE espaço abre a camada', () => {
  expect(decidirPrimeiraPessoa(marca(ESPACO, AGORA), ESPACO, AGORA)).toBe(true);
  // E um instante depois também — o normal é a marca ser lida segundos depois
  // de escrita, no primeiro render da casca.
  expect(decidirPrimeiraPessoa(marca(ESPACO, AGORA - 3_000), ESPACO, AGORA)).toBe(true);
});

// ── Falha FECHADO: a entrada que não dá para reconhecer ─────────────────────

test('sem marca nenhuma (o caso de TODA visita que não é a primeira) não abre nada', () => {
  // `getItem` de chave ausente devolve exatamente `null`. Este é o estado do
  // app em 100% das visitas menos uma, e é o que a camada existe para respeitar.
  expect(decidirPrimeiraPessoa(null, ESPACO, AGORA)).toBe(false);
});

test('JSON quebrado não abre nada', () => {
  expect(decidirPrimeiraPessoa('{isto não é json', ESPACO, AGORA)).toBe(false);
  expect(decidirPrimeiraPessoa('', ESPACO, AGORA)).toBe(false);
  expect(decidirPrimeiraPessoa('undefined', ESPACO, AGORA)).toBe(false);
});

test('JSON válido que não é um objeto de marca não abre nada', () => {
  // `JSON.parse('null')` devolve `null`, e `typeof null === 'object'` — é a
  // armadilha clássica, e ela tem um `if` só para ela na função.
  expect(decidirPrimeiraPessoa('null', ESPACO, AGORA)).toBe(false);
  expect(decidirPrimeiraPessoa(`"${ESPACO}"`, ESPACO, AGORA)).toBe(false);
  expect(decidirPrimeiraPessoa('42', ESPACO, AGORA)).toBe(false);
  expect(decidirPrimeiraPessoa('true', ESPACO, AGORA)).toBe(false);
});

test('campo faltando não abre nada', () => {
  expect(decidirPrimeiraPessoa(JSON.stringify({ em: AGORA }), ESPACO, AGORA)).toBe(false);
  expect(decidirPrimeiraPessoa(JSON.stringify({ espacoId: ESPACO }), ESPACO, AGORA)).toBe(false);
  expect(decidirPrimeiraPessoa('{}', ESPACO, AGORA)).toBe(false);
});

test('tipo errado em qualquer um dos dois campos não abre nada', () => {
  expect(decidirPrimeiraPessoa(JSON.stringify({ espacoId: 7, em: AGORA }), ESPACO, AGORA)).toBe(false);
  expect(decidirPrimeiraPessoa(JSON.stringify({ espacoId: null, em: AGORA }), ESPACO, AGORA)).toBe(false);
  expect(decidirPrimeiraPessoa(JSON.stringify({ espacoId: ESPACO, em: 'ontem' }), ESPACO, AGORA)).toBe(false);
  // `NaN`/`Infinity` não sobrevivem ao `JSON.stringify` (viram `null`), mas
  // sobrevivem a um `localStorage` escrito por outra versão do app — e a
  // aritmética de idade com eles nunca é maior que a validade, então sem o
  // `Number.isFinite` a marca eterna passaria.
  expect(decidirPrimeiraPessoa('{"espacoId":"' + ESPACO + '","em":null}', ESPACO, AGORA)).toBe(false);
  expect(decidirPrimeiraPessoa('{"espacoId":"' + ESPACO + '","em":1e999}', ESPACO, AGORA)).toBe(false);
});

// ── Presa ao ESPAÇO: quem tem duas empresas não vê a cerimônia da outra ─────

test('marca de OUTRO espaço não abre a camada neste', () => {
  expect(decidirPrimeiraPessoa(marca(OUTRO_ESPACO, AGORA), ESPACO, AGORA)).toBe(false);
  // Par positivo do mesmo dado: trocado o espaço atual, a MESMA marca abre.
  expect(decidirPrimeiraPessoa(marca(OUTRO_ESPACO, AGORA), OUTRO_ESPACO, AGORA)).toBe(true);
});

test('espaço atual vazio (a casca ainda não resolveu qual é a empresa) não abre nada', () => {
  // Sem isto, uma marca `{espacoId: ""}` casaria com o "espaço" ainda não
  // resolvido e a camada abriria por cima de uma casca que nem sabe onde está.
  expect(decidirPrimeiraPessoa(marca('', AGORA), '', AGORA)).toBe(false);
});

// ── Presa ao TEMPO, nos dois sentidos ───────────────────────────────────────

test('marca vencida (aba fechada no meio, aberta de novo depois) não emboscar ninguém', () => {
  const naBorda = marca(ESPACO, AGORA - VALIDADE_PRIMEIRA_PESSOA_MS);
  expect(decidirPrimeiraPessoa(naBorda, ESPACO, AGORA), 'a borda exata ainda vale').toBe(true);

  const passada = marca(ESPACO, AGORA - VALIDADE_PRIMEIRA_PESSOA_MS - 1);
  expect(decidirPrimeiraPessoa(passada, ESPACO, AGORA), 'um milissegundo além não vale').toBe(false);

  // E o caso do mundo: a pessoa volta no dia seguinte. Boas-vindas que aparecem
  // um dia depois não são boas-vindas, são um susto.
  expect(decidirPrimeiraPessoa(marca(ESPACO, AGORA - 24 * 60 * 60 * 1000), ESPACO, AGORA)).toBe(false);
});

test('marca do FUTURO (relógio do aparelho adiantado) não abre nada', () => {
  expect(decidirPrimeiraPessoa(marca(ESPACO, AGORA + 1), ESPACO, AGORA)).toBe(false);
  expect(decidirPrimeiraPessoa(marca(ESPACO, AGORA + 60_000), ESPACO, AGORA)).toBe(false);
  // Sem o `idade < 0`, uma marca carimbada adiante do relógio ficaria válida
  // por tanto tempo quanto o desvio — a camada voltaria a cada visita.
  expect(decidirPrimeiraPessoa(marca(ESPACO, AGORA + 365 * 24 * 60 * 60 * 1000), ESPACO, AGORA)).toBe(false);
});

// ── A chave, que é contrato com o teste de browser ──────────────────────────

test('a chave do localStorage é a literal que o teste de browser lê', () => {
  // `tests/visual-empresa/primeira-pessoa.spec.ts` semeia e lê
  // `volt.primeira-pessoa` à mão — é assim que ele mede o FORMATO DE FIO em vez
  // de concordar com o código por construção. Esta linha é o que impede os dois
  // lados de divergirem em silêncio quando alguém renomear a constante.
  expect(CHAVE_PRIMEIRA_PESSOA).toBe('volt.primeira-pessoa');
  // Prefixo `volt.`, como `volt.onboarding` e `volt.espacoAtivo`.
  expect(CHAVE_PRIMEIRA_PESSOA.startsWith('volt.')).toBe(true);
});

// ── O envelope de `localStorage` não derruba a tela ─────────────────────────

test('sem localStorage (Node, e o Safari privado) as três funções não lançam', () => {
  // `comStorage` existe para isto: `localStorage` lança no Safari em navegação
  // privada, e `marcarPrimeiraPessoa` roda DENTRO de
  // `concluirCadastroEmpresa` — uma exceção ali derrubaria a criação da empresa
  // por causa de uma cerimônia de boas-vindas. Aqui, em Node, não existe
  // `localStorage` nenhum: se a guarda sumir, estes três estouram.
  expect(() => marcarPrimeiraPessoa(ESPACO)).not.toThrow();
  expect(() => limparPrimeiraPessoa()).not.toThrow();
  expect(lerMarcaPrimeiraPessoa()).toBeNull();
});
