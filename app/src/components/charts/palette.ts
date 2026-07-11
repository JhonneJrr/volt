/**
 * Paleta categórica para gráficos de gasto/receita.
 *
 * Critérios (skill `dataviz`):
 * - Acessível e distinguível para daltonismo: hues bem espalhados no círculo
 *   cromático, evitando pares problemáticos adjacentes (a ordem intercala
 *   azul/laranja/teal/rosa — o par mais seguro para deuteranopia/protanopia).
 * - Luminosidade média-saturada: cada cor mantém contraste tanto sobre o vidro
 *   claro (base ~#eef1f7) quanto sobre o vidro escuro (base ~#0b0e17), então a
 *   MESMA cor serve light e dark sem precisar de dois conjuntos.
 * - Cor nunca é o único canal de informação: componentes que usam esta paleta
 *   sempre acompanham rótulo/valor (legenda, tooltip, texto).
 *
 * Uso: prefira {@link corDaCategoria} para obter uma cor estável a partir do
 * nome da categoria — a mesma categoria recebe sempre a mesma cor.
 */

/** Rampa categórica base, ordenada para máxima distinção entre vizinhos. */
export const CATEGORICAL_PALETTE = [
  '#4C6FE0', // azul
  '#E8663C', // laranja
  '#12A594', // teal
  '#C6538C', // magenta
  '#E0A02E', // âmbar
  '#7C6FE8', // violeta
  '#5A9E4B', // verde
  '#D65763', // vermelho-rosado
  '#3E8FB0', // ciano
  '#8A7355', // marrom neutro
] as const;

export type CategoricalColor = (typeof CATEGORICAL_PALETTE)[number];

/** Cor neutra para fatias "Outros"/sem categoria, distinta da rampa acima. */
export const COR_OUTROS = '#8A90A6';

/**
 * Mapa estável nome→cor para as categorias mais comuns do app. Índices
 * escolhidos à mão para que categorias frequentemente exibidas juntas fiquem
 * com cores bem separadas.
 */
const CORES_POR_CATEGORIA: Record<string, CategoricalColor> = {
  alimentacao: CATEGORICAL_PALETTE[1], // laranja
  transporte: CATEGORICAL_PALETTE[0], // azul
  moradia: CATEGORICAL_PALETTE[5], // violeta
  lazer: CATEGORICAL_PALETTE[4], // âmbar
  saude: CATEGORICAL_PALETTE[2], // teal
  educacao: CATEGORICAL_PALETTE[8], // ciano
  compras: CATEGORICAL_PALETTE[3], // magenta
  mercado: CATEGORICAL_PALETTE[6], // verde
  assinaturas: CATEGORICAL_PALETTE[9], // marrom
  contas: CATEGORICAL_PALETTE[7], // vermelho-rosado
};

/** Faixa Unicode dos sinais diacríticos combinantes (U+0300–U+036F). */
const DIACRITICOS = new RegExp('[\\u0300-\\u036f]', 'g');

/** Normaliza um nome para chave: minúsculas, sem acentos, sem espaços nas pontas. */
function normalizar(nome: string): string {
  return nome.trim().toLowerCase().normalize('NFD').replace(DIACRITICOS, '');
}

/** Hash determinístico simples (djb2) → índice na rampa. Nomes iguais = cor igual. */
function hashParaIndice(texto: string, tamanho: number): number {
  let hash = 5381;
  for (let i = 0; i < texto.length; i += 1) {
    hash = (hash * 33) ^ texto.charCodeAt(i);
  }
  return Math.abs(hash) % tamanho;
}

/**
 * Retorna uma cor estável para uma categoria.
 *
 * 1. "Outros"/sem nome → {@link COR_OUTROS} (cinza neutro).
 * 2. Categorias conhecidas → cor fixa curada.
 * 3. Demais → cor derivada por hash do nome (sempre a mesma para o mesmo nome).
 */
export function corDaCategoria(nome: string | null | undefined): string {
  if (!nome) return COR_OUTROS;
  const chave = normalizar(nome);
  if (chave === 'outros' || chave === 'outro' || chave === '') return COR_OUTROS;
  if (chave in CORES_POR_CATEGORIA) return CORES_POR_CATEGORIA[chave];
  return CATEGORICAL_PALETTE[hashParaIndice(chave, CATEGORICAL_PALETTE.length)];
}

/**
 * Distribui cores por posição, garantindo que fatias adjacentes numa lista não
 * repitam cor mesmo quando os nomes colidem no hash. Útil quando você não tem
 * (ou não confia n)a cor vinda do backend e quer apenas um mapeamento visual.
 */
export function coresPorIndice(quantidade: number, offset = 0): string[] {
  return Array.from(
    { length: quantidade },
    (_, i) => CATEGORICAL_PALETTE[(i + offset) % CATEGORICAL_PALETTE.length],
  );
}
