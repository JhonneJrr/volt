import type { IdDoBloco } from './registroDeBlocos';
import type { ModeloResultadoCaixa } from './modelosDosBlocos';

/**
 * O subtítulo descritivo do cabeçalho de cada bloco (B2, `DEF[id].sub`,
 * `proposta-B2.html:1953-2255`). Os fixos moram aqui; os que dependem do mês
 * (o hero e a fita) têm função própria.
 */
export const SUBTITULO_DO_BLOCO: Readonly<Record<Exclude<IdDoBloco, 'resultado_caixa' | 'lancamentos'>, string>> = {
  caixa: 'saldo por conta, 13 semanas à frente e o que vence primeiro',
  resultado: 'DRE gerencial por vencimento e gasto por setor',
  comercial: 'funil de oportunidades em aberto',
  vendas: 'pedidos aprovados e comissão',
  contratos: 'carteira vigente e renovação',
  faturamento: 'o que já virou fatura e o que ainda falta',
  suporte: 'chamados abertos contra o SLA',
  orcamento: 'orçado × realizado dos 4 maiores centros',
  consultor: 'um insight do dia, lido nos números acima',
};

const DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'] as const;

function partes(iso: string): { ano: number; mes: number; dia: number } {
  const [a, m, d] = iso.split('-').map(Number);
  return { ano: a ?? 1970, mes: m ?? 1, dia: d ?? 1 };
}

/** O último dia do mês como `30/09`. */
export function fimDoMesDdMm(ano: number, mes: number): string {
  const ultimo = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  return `${String(ultimo).padStart(2, '0')}/${String(mes).padStart(2, '0')}`;
}

/** No mes corrente anuncia o 7o ponto apenas quando ele existe no modelo; passado fecha, futuro preve. */
export function subtituloDoHero(
  hoje: string | null,
  ano: number,
  mes: number,
  projecaoDoRio: ModeloResultadoCaixa['projecaoDoRio'],
): string {
  const fim = fimDoMesDdMm(ano, mes);
  if (hoje === null) return 'regime de caixa';
  const h = partes(hoje);
  const corrente = h.ano * 12 + h.mes;
  const ativo = ano * 12 + mes;
  if (ativo === corrente) {
    const dow = DIAS[new Date(Date.UTC(h.ano, h.mes - 1, h.dia)).getUTCDay()] ?? '';
    const realizado = `regime de caixa · realizado até ${dow} ${String(h.dia).padStart(2, '0')}/${String(h.mes).padStart(2, '0')}`;
    return projecaoDoRio === undefined ? realizado : `${realizado} · o 7º ponto do rio é o previsto até ${fim}`;
  }
  if (ativo < corrente) return `regime de caixa · mês fechado em ${fim}`;
  return 'previsto · mês ainda por vir';
}

/** O subtítulo da fita (`DEF.fita.sub`). */
export function subtituloDaFita(nomeDoMes: string): string {
  return `fita de ${nomeDoMes}, do mais recente ao mais antigo · arraste para rolar`;
}
