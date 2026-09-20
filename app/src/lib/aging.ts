import { paraData } from './format';
import type { Transacao } from '../types';

/**
 * Aging de pendências -- as faixas de vencimento que governam a régua de
 * cobrança (microprocesso `12.2`) e a tratativa de inadimplência (`12.6`),
 * ver `docs/MAPA-DE-PROCESSOS.md`. Extraído de `AgendaVencimentos.tsx`
 * (que continua consumindo estas mesmas funções) para ser reaproveitado
 * pela visão em faixas de `PendenciasPage.tsx` (Task 7).
 */

export type FaixaId = 'a_vencer' | 'vence_em_5' | 'vencido_30' | 'vencido_60' | 'vencido_60_mais';

/** Uma faixa de vencimento com os itens que caíram nela. Genérica no item:
 *  a conta usa só `data` (e o número que `valorDe` escolhe), e amarrá-la a
 *  `Transacao` inteira obrigava todo chamador a carregar quinze campos que ela
 *  não lê -- foi o que quebrou quando `pendentes` virou `TituloEmAberto` (0067). */
export interface Faixa<T = Transacao> {
  id: FaixaId;
  rotulo: string;
  itens: T[];
  total: number;
}

/** Dias entre hoje e `iso`: positivo = no futuro, negativo = já venceu.
 *
 * `paraData` (`lib/format.ts`, exportada na I6 desta revisão) faz a mesma
 * conversão LOCAL que a cópia `dataLocal` daqui fazia -- nunca `new
 * Date(string)`, que interpreta a string como meia-noite UTC e "volta" um
 * dia no fuso do Brasil. */
export function diasAteVencer(iso: string, hojeISO: string): number {
  const alvo = paraData(iso).getTime();
  const hoje = paraData(hojeISO).getTime();
  return Math.round((alvo - hoje) / 86_400_000);
}

export const ORDEM_FAIXAS: { id: FaixaId; rotulo: string }[] = [
  { id: 'vencido_60_mais', rotulo: 'Vencido há mais de 60 dias' },
  { id: 'vencido_60', rotulo: 'Vencido há até 60 dias' },
  { id: 'vencido_30', rotulo: 'Vencido há até 30 dias' },
  { id: 'vence_em_5', rotulo: 'Vence em até 5 dias' },
  { id: 'a_vencer', rotulo: 'A vencer' },
];

/** Classifica `dias` (ver `diasAteVencer`) numa das faixas de urgência. */
export function faixaDe(dias: number): FaixaId {
  if (dias > 5) return 'a_vencer';
  if (dias >= 0) return 'vence_em_5';
  if (dias >= -30) return 'vencido_30';
  if (dias >= -60) return 'vencido_60';
  return 'vencido_60_mais';
}

/** Selo de urgência que aparece ao lado de cada título (copy pt-BR). */
export function seloDeVencimento(dias: number): string {
  return dias < 0 ? `venceu há ${Math.abs(dias)}d` : `em ${dias}d`;
}

/**
 * Agrupa `itens` pendentes nas faixas de vencimento, somando o número que
 * `valorDe` escolhe em **centavos inteiros** (nunca float direto -- 0.1 + 0.2
 * não é 0.3) e devolvendo as faixas na ordem de urgência decrescente,
 * omitindo as vazias.
 *
 * 🔴 `valorDe` é OBRIGATÓRIO de propósito (T16, 0067). Desde a baixa parcial,
 * um título tem DOIS números: o valor de FACE (`valor`) e o que AINDA se deve
 * (`saldo`, que vem pronto da view `titulos_em_aberto`). O defeito da fase foi
 * justamente somar face por omissão -- um título de R$ 1.000 com R$ 300 já
 * recebidos aparecia como R$ 1.000 no aging. Sem default, cada chamador diz
 * em voz alta qual número soma, e quem passa `TituloEmAberto` passa
 * `(t) => t.saldo`.
 */
export function agruparPorFaixa<T extends { data: string }>(
  itens: readonly T[],
  hojeISO: string,
  valorDe: (item: T) => number,
): Faixa<T>[] {
  const porFaixa = new Map<FaixaId, { itens: T[]; centavos: number }>();

  for (const item of itens) {
    const dias = diasAteVencer(item.data, hojeISO);
    const id = faixaDe(dias);
    const atual = porFaixa.get(id) ?? { itens: [], centavos: 0 };
    atual.itens.push(item);
    atual.centavos += Math.round(valorDe(item) * 100);
    porFaixa.set(id, atual);
  }

  return ORDEM_FAIXAS.filter(({ id }) => porFaixa.has(id)).map(({ id, rotulo }) => {
    const grupo = porFaixa.get(id)!;
    return { id, rotulo, itens: grupo.itens, total: grupo.centavos / 100 };
  });
}

/** Um balde de vencimento como o BANCO o devolve (`titulos_por_faixa`, 0068 bloco 8B). */
export interface BaldeDoBanco {
  faixa: string;
  quantidade: number;
  total: number;
}

/** Uma faixa cujo `total` e `quantidade` vieram do banco, com os itens da view dentro. */
export type FaixaApurada<T> = Faixa<T> & { quantidade: number };

/**
 * Distribui os títulos da view (`titulos_em_aberto`) nos baldes que o BANCO
 * apurou (`titulos_por_faixa`) — a tela de Contas (T21, bloco 2).
 *
 * 🔴 É o oposto de `agruparPorFaixa`: aqui NENHUM total nasce no cliente. O
 * `total` e a `quantidade` de cada faixa são os da RPC, somados no banco
 * sobre o SALDO; o cliente só decide em que faixa cada LINHA aparece
 * (`faixaDe`, a mesma régua de `0068`). Somar os itens no navegador cairia no
 * teto de 1.000 linhas do PostgREST em silêncio e mostraria uma amostra como
 * se fosse o total.
 *
 * `baldes` pode trazer o mesmo id mais de uma vez (a sub-aba "Conferir" junta
 * a pagar e a receber): os totais do mesmo id se somam em centavos inteiros —
 * são no máximo dez linhas já agregadas, não títulos.
 *
 * 🔴 Título com SALDO ZERADO não entra em faixa nenhuma: a RPC filtra
 * `where p.saldo > 0` (0068:1479) — "título com saldo zerado não é
 * pendência" —, e a view `titulos_em_aberto` ainda devolve o título recém-
 * liquidado com `saldo = 0` enquanto a pessoa olha a tela. O cliente segue a
 * MESMA régua, senão a faixa listaria uma linha que o total do banco não conta.
 *
 * Id desconhecido é descartado (nunca vira faixa sem rótulo). Item cuja faixa
 * o banco NÃO devolveu (o "hoje" do navegador e o do espaço divergem perto da
 * meia-noite) volta em `semFaixa`, para a tela mostrá-lo sem inventar total.
 */
export function distribuirNasFaixasDoBanco<T extends { data: string; saldo: number }>(
  baldes: readonly BaldeDoBanco[],
  itens: readonly T[],
  hojeISO: string,
): { faixas: FaixaApurada<T>[]; semFaixa: T[] } {
  const apurado = new Map<FaixaId, { centavos: number; quantidade: number }>();
  for (const b of baldes) {
    const id = ORDEM_FAIXAS.find((f) => f.id === b.faixa)?.id;
    if (!id) continue;
    const atual = apurado.get(id) ?? { centavos: 0, quantidade: 0 };
    atual.centavos += Math.round(b.total * 100);
    atual.quantidade += b.quantidade;
    apurado.set(id, atual);
  }

  const porFaixa = new Map<FaixaId, T[]>();
  const semFaixa: T[] = [];
  for (const item of itens) {
    if (!(item.saldo > 0)) continue;
    const id = faixaDe(diasAteVencer(item.data, hojeISO));
    if (!apurado.has(id)) {
      semFaixa.push(item);
      continue;
    }
    const lista = porFaixa.get(id) ?? [];
    lista.push(item);
    porFaixa.set(id, lista);
  }

  const faixas = ORDEM_FAIXAS.filter(({ id }) => apurado.has(id)).map(({ id, rotulo }) => {
    const a = apurado.get(id)!;
    return { id, rotulo, itens: porFaixa.get(id) ?? [], total: a.centavos / 100, quantidade: a.quantidade };
  });
  return { faixas, semFaixa };
}
