/**
 * Os blocos recolhíveis da tela `/empresa/contas` e o mapa âncora → recolhíveis
 * (spec 2026-09-21 §4 e §9).
 *
 * São SETE recolhíveis dentro de SEIS âncoras: `bloco-contas` empilha duas
 * seções com cabeçalho próprio (`CadastroDeContas` e `CartaoDeCredito`), e a
 * unidade que recolhe é a seção com cabeçalho próprio.
 *
 * `RECOLHIVEIS_POR_ANCORA` espelha o mapa `moradia` de
 * `contas-tela-unica.spec.ts`. As chaves são `string` e não o `IdDoBloco` da
 * página porque o array `BLOCOS` NÃO se muda de lugar: `rede-da-absorcao.spec.ts`
 * lê `ContasPage.tsx` como TEXTO e exige `{ id: ANCORA_DOS_TITULOS, rotulo:`
 * lá dentro. Quem prende os dois arquivos um ao outro é
 * `blocos-recolhidos.spec.ts`, em Node, lendo a fonte da página.
 */

export const TELA_CONTAS = 'contas';

export type BlocoDeContas =
  | 'posicao'
  | 'contas'
  | 'cartao'
  | 'titulos'
  | 'conciliacao'
  | 'extrato'
  | 'fluxo';

/** Os SETE, na ordem em que a tela os empilha. */
export const BLOCOS_DE_CONTAS: readonly BlocoDeContas[] = [
  'posicao',
  'contas',
  'cartao',
  'titulos',
  'conciliacao',
  'extrato',
  'fluxo',
];

/** Quais recolhíveis moram em cada âncora `#bloco-*` — as SEIS âncoras. */
export const RECOLHIVEIS_POR_ANCORA: Record<string, readonly BlocoDeContas[]> = {
  'bloco-posicao': ['posicao'],
  'bloco-contas': ['contas', 'cartao'],
  'bloco-titulos': ['titulos'],
  'bloco-conciliacao': ['conciliacao'],
  'bloco-extrato': ['extrato'],
  'bloco-fluxo': ['fluxo'],
};
