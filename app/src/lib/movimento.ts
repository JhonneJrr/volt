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
