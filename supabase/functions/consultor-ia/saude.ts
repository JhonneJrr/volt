// supabase/functions/consultor-ia/saude.ts
// A NOTA é determinística e nasce AQUI — o modelo escreve o parecer, nunca o
// número (mesmo espírito do "nível é dado ou não existe" da MARÉ).
// Importado pelo index.ts (Deno) e pelos testes em Node: manter puro.

export type EntradasSaude = {
  entradasMes: number; saidasMes: number;
  orcamentos: { gasto: number; limite: number }[];
  saldoGeral: number; mediaSaidas3m: number;
  metas: { guardado: number; alvo: number }[];
};
export type ComponenteSaude = {
  id: 'poupanca' | 'orcamentos' | 'reserva' | 'metas';
  valor: number; peso: number;
};
export type ResultadoSaude = {
  nota: number; faixa: 'saudavel' | 'atencao' | 'critico';
  componentes: ComponenteSaude[]; ausentes: string[];
};

const PESOS = { poupanca: 0.3, orcamentos: 0.25, reserva: 0.25, metas: 0.2 } as const;
const MESES_RESERVA_CHEIA = 6;
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

export function calcularSaudeFinanceira(e: EntradasSaude): ResultadoSaude {
  const componentes: ComponenteSaude[] = [];
  const ausentes: string[] = [];

  if (e.entradasMes > 0) {
    componentes.push({ id: 'poupanca', peso: PESOS.poupanca,
      valor: clamp01((e.entradasMes - e.saidasMes) / e.entradasMes) });
  } else ausentes.push('poupanca');

  const validos = e.orcamentos.filter((o) => o.limite > 0);
  if (validos.length > 0) {
    const media = validos.reduce((s, o) => s + clamp01(2 - o.gasto / o.limite), 0) / validos.length;
    componentes.push({ id: 'orcamentos', peso: PESOS.orcamentos, valor: media });
  } else ausentes.push('orcamentos');

  if (e.mediaSaidas3m > 0) {
    componentes.push({ id: 'reserva', peso: PESOS.reserva,
      valor: clamp01(e.saldoGeral / e.mediaSaidas3m / MESES_RESERVA_CHEIA) });
  } else ausentes.push('reserva');

  const alvoTotal = e.metas.reduce((s, m) => s + m.alvo, 0);
  if (alvoTotal > 0) {
    const guardado = e.metas.reduce((s, m) => s + m.guardado, 0);
    componentes.push({ id: 'metas', peso: PESOS.metas, valor: clamp01(guardado / alvoTotal) });
  } else ausentes.push('metas');

  const pesoTotal = componentes.reduce((s, c) => s + c.peso, 0);
  const nota = pesoTotal === 0 ? 0
    : Math.round((componentes.reduce((s, c) => s + c.valor * c.peso, 0) / pesoTotal) * 100) / 10;
  const faixa = nota >= 8 ? 'saudavel' : nota >= 5 ? 'atencao' : 'critico';
  return { nota, faixa, componentes, ausentes };
}
