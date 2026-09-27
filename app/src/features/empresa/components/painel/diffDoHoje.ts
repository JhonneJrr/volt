import { IDS_DO_HOJE } from '../../../../lib/painel/tipos';
import type { IdDoItemDoHoje, ItemDoHoje } from '../../../../lib/painel/tipos';
import { DEFINICOES_DO_HOJE, ROTULO_DA_TRILHA, trilhaDe } from './reguaDoHoje';

/**
 * A faixa Hoje VIVA (spec §8.3) e o `aria-live` sem tagarelar (§8.6).
 *
 * `diffDoHoje` classifica o que mudou entre duas respostas; o motion anima e a
 * frase fala a partir dele. Só se compara o tipo presente NAS DUAS listas: um
 * tipo que ainda não chegou (fonte atrasada) não é "entrou", e um que sumiu
 * (fonte em erro) não é "zerou".
 */
export type MudancaDoHoje =
  | { tipo: 'entrou'; id: IdDoItemDoHoje; quantidade: number }
  | { tipo: 'aumentou'; id: IdDoItemDoHoje; de: number; para: number }
  | { tipo: 'diminuiu'; id: IdDoItemDoHoje; de: number; para: number }
  | { tipo: 'zerou'; id: IdDoItemDoHoje; de: number }
  | { tipo: 'atravessou'; de: IdDoItemDoHoje; para: IdDoItemDoHoje; quantidade: number };

/** O mesmo assunto em duas trilhas: o que sai da primeira pode ter entrado na segunda. */
export const PARES_DE_TRAVESSIA: readonly (readonly [IdDoItemDoHoje, IdDoItemDoHoje])[] = [
  ['contas.pagar_7d', 'contas.pagar_vencidos'],
  ['contas.receber_7d', 'contas.receber_vencidos'],
  ['contas.cartao_7d', 'contas.cartao_vencida'],
  ['suporte.sla_em_risco', 'suporte.sla_estourado'],
  ['contratos.aviso_vencimento', 'contratos.vencido'],
];

export function diffDoHoje(anterior: readonly ItemDoHoje[] | null, atual: readonly ItemDoHoje[]): MudancaDoHoje[] {
  if (anterior === null) return [];
  const antes = new Map(anterior.map((i) => [i.id, i.quantidade]));
  const agora = new Map(atual.map((i) => [i.id, i.quantidade]));
  // O que cada tipo "já explicou" pela travessia: sai da base do de-origem e
  // do atual do de-destino antes da classificação individual.
  const ajusteAntes = new Map<IdDoItemDoHoje, number>();
  const ajusteAgora = new Map<IdDoItemDoHoje, number>();
  const saida: MudancaDoHoje[] = [];

  for (const [origem, destino] of PARES_DE_TRAVESSIA) {
    const ao = antes.get(origem);
    const bo = agora.get(origem);
    const ad = antes.get(destino);
    const bd = agora.get(destino);
    if (ao === undefined || bo === undefined || ad === undefined || bd === undefined) continue;
    const k = Math.min(ao - bo, bd - ad);
    if (k <= 0) continue;
    saida.push({ tipo: 'atravessou', de: origem, para: destino, quantidade: k });
    ajusteAntes.set(origem, k);
    ajusteAgora.set(destino, k);
  }

  for (const id of IDS_DO_HOJE) {
    const a0 = antes.get(id);
    const b0 = agora.get(id);
    if (a0 === undefined || b0 === undefined) continue;
    const a = a0 - (ajusteAntes.get(id) ?? 0);
    const b = b0 - (ajusteAgora.get(id) ?? 0);
    if (a === b) continue;
    if (a === 0 && b > 0) saida.push({ tipo: 'entrou', id, quantidade: b });
    else if (a > 0 && b === 0) saida.push({ tipo: 'zerou', id, de: a });
    else if (b > a) saida.push({ tipo: 'aumentou', id, de: a, para: b });
    else saida.push({ tipo: 'diminuiu', id, de: a, para: b });
  }
  return saida;
}

function trilhaMinuscula(id: IdDoItemDoHoje): string {
  return ROTULO_DA_TRILHA[trilhaDe(id)].toLowerCase();
}

/**
 * UMA frase por atualização (§8.6): nunca na primeira carga, nunca na troca de
 * mês, vazia quando nada mudou. As novas vêm primeiro, agrupadas por área; o
 * resto segue a ordem do diff.
 */
export function mensagemAoVivo(
  mudancas: readonly MudancaDoHoje[],
  contexto: { primeiraCarga: boolean; trocaDeMes: boolean },
): string {
  if (contexto.primeiraCarga || contexto.trocaDeMes || mudancas.length === 0) return '';
  const novasPorArea = new Map<string, number>();
  const resto: string[] = [];
  for (const m of mudancas) {
    if (m.tipo === 'entrou') {
      const area = DEFINICOES_DO_HOJE[m.id].area;
      novasPorArea.set(area, (novasPorArea.get(area) ?? 0) + 1);
      continue;
    }
    if (m.tipo === 'atravessou') {
      const area = DEFINICOES_DO_HOJE[m.de].area;
      resto.push(`${area}: ${m.quantidade} passou de ${trilhaMinuscula(m.de)} para ${trilhaMinuscula(m.para)}`);
      continue;
    }
    const d = DEFINICOES_DO_HOJE[m.id];
    if (m.tipo === 'zerou') resto.push(`resolvido em ${d.area}, ${d.plural}`);
    else if (m.tipo === 'diminuiu') resto.push(`${d.area}: ${d.plural} caiu de ${m.de} para ${m.para}`);
    else resto.push(`${d.area}: ${d.plural} subiu de ${m.de} para ${m.para}`);
  }
  const novas = [...novasPorArea].map(([area, n]) =>
    `${n} ${n === 1 ? 'pendência nova' : 'pendências novas'} em ${area}`,
  );
  return `Faixa Hoje: ${[...novas, ...resto].join('; ')}.`;
}
