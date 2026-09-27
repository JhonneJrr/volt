/**
 * O espelho TS dos tempos de movimento do Painel (spec 2026-09-26-painel-novo
 * §8.3). Nasce aqui só com a cascata de chegada e o tom do flash (Task 1); a
 * Task 11 acrescenta os tokens de `index.css` e as molas.
 *
 * Mora em `lib/` porque `components/ui` (o `NumeroVivo`) e `features/` (o
 * Painel) leem as mesmas constantes — nenhum dos dois importa do outro.
 */

/** O passo entre dois elementos da chegada em cascata (D9). */
export const PASSO_DA_CASCATA_MS = 60;
/** O último elemento acima da dobra começa até aqui (D9). */
export const TETO_DO_ULTIMO_ATRASO_MS = 900;
/** Tudo acima da dobra termina até aqui (D9: "chegada em cascata < 1,2 s"). */
export const DURACAO_DA_CHEGADA_MS = 1200;
/** Quanto dura a entrada de UM elemento da cascata. 900 + 300 = 1.200. */
export const DURACAO_DO_ITEM_DA_CHEGADA_MS = 300;

/** A cor do flash de um número que mudou (D19): bom, ruim ou neutro (roxo). */
export type TomDoFlash = 'positivo' | 'negativo' | 'neutro';

/** As durações de movimento, em ms — o espelho TS dos tokens de `index.css` (§8.3). */
export const DURACAO = {
  rapida: 120,
  base: 180,
  lenta: 240,
  folha: 400,
  contagem: 800,
  frente: 620,
  folgaDaFrente: 170,
  chegada: DURACAO_DA_CHEGADA_MS,
} as const;

/**
 * Token CSS → valor em ms. `movimento-tokens.spec.ts` compara cada entrada com
 * o `index.css`: um lado não muda sem o outro (a lição da dívida 303).
 */
export const TOKENS_DE_MOVIMENTO: Readonly<Record<string, number>> = {
  '--duration-fast': DURACAO.rapida,
  '--duration-base': DURACAO.base,
  '--duration-slow': DURACAO.lenta,
  '--duration-folha': DURACAO.folha,
  '--duration-contagem': DURACAO.contagem,
  '--duration-frente': DURACAO.frente,
  '--duration-folga-frente': DURACAO.folgaDaFrente,
  '--duration-chegada': DURACAO.chegada,
  '--passo-cascata': PASSO_DA_CASCATA_MS,
};

/** A mola da B2 (`proposta-B2.html:823`): o FLIP do Personalizar, o recolher, a faixa. */
export const MOLA = { type: 'spring', stiffness: 230, damping: 25, mass: 1 } as const;
/** A mola firme (`:824`): o número-chave que viaja entre o corpo e o resumo. */
export const MOLA_FIRME = { type: 'spring', stiffness: 320, damping: 33, mass: 1 } as const;
