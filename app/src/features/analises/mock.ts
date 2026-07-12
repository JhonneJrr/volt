/**
 * Dados MOCK da aba Análises — usados enquanto o Supabase não está plugado.
 *
 * Espelha o padrão de `features/carteira/mock.ts` e `features/metas/mock.ts`:
 * esta é a "fonte de dados" temporária, consumida SEMPRE através do hook
 * `useAnalisesData` (nunca importada direto pela página). Quando o Supabase
 * entrar, o hook passa a devolver os dados reais (agregações em `lib/hooks`)
 * sem que a UI mude.
 *
 * A aba Análises é a visão de CRUZAMENTO: ela não lança nada, apenas resume as
 * outras. Por isso o mock traz uma base coerente de ~12 meses de histórico
 * (entradas, saídas e patrimônio acumulado por mês) mais o detalhe de gasto por
 * categoria do mês corrente e do anterior (para o donut e o comparativo).
 *
 * COERÊNCIA INTERNA:
 * - `patrimonio[n] = patrimonio[n-1] + (entradas[n] − saidas[n])`, então a
 *   curva de evolução "fecha" com o fluxo mensal.
 * - `saidas` dos dois últimos meses = soma das suas categorias, então o donut,
 *   o comparativo e o gráfico de fluxo contam a mesma história.
 *
 * CONSOLIDAÇÃO FUTURA: hoje a Análises tem seu próprio conjunto de números
 * (independente dos mocks de Gastos/Carteira/Metas, mas com valores plausíveis e
 * na mesma ordem de grandeza). Ao plugar o Supabase, todas as abas passam a ler
 * a MESMA fonte e este arquivo é descartado.
 */

/** Um mês na série histórica: fluxo + patrimônio acumulado ao fim do mês. */
export type PontoMesAnalise = {
  /** Mês no formato `YYYY-MM` (ex.: '2026-07'). */
  mes: string;
  /** Total que entrou no mês (R$). */
  entradas: number;
  /** Total que saiu no mês (R$). */
  saidas: number;
  /** Saldo/patrimônio total ACUMULADO ao fim do mês (R$). */
  patrimonio: number;
};

/** Gasto de uma categoria no mês atual vs. no mês anterior. */
export type GastoCategoriaAnalise = {
  /** Nome da categoria. */
  categoria: string;
  /** Cor de identidade (mesma paleta das outras abas). */
  cor: string;
  /** Gasto no mês corrente (R$). */
  atual: number;
  /** Gasto no mês anterior (R$). */
  anterior: number;
};

/**
 * Gasto por categoria — mês corrente (`atual`, Jul/2026) vs. anterior
 * (`anterior`, Jun/2026). A soma de `atual` = saídas de Jul; a de `anterior` =
 * saídas de Jun (ver `mesesMock`). Variações desenhadas para gerar insights:
 * Lazer disparou (+68%), Compras e Saúde recuaram bastante.
 */
export const categoriasAnaliseMock: GastoCategoriaAnalise[] = [
  { categoria: 'Moradia', cor: '#7C6FE8', atual: 1450, anterior: 1450 },
  { categoria: 'Mercado', cor: '#5A9E4B', atual: 980, anterior: 1040 },
  { categoria: 'Compras', cor: '#C6538C', atual: 799, anterior: 1363 },
  { categoria: 'Lazer', cor: '#E0A02E', atual: 690, anterior: 410 },
  { categoria: 'Alimentação', cor: '#E8663C', atual: 640, anterior: 720 },
  { categoria: 'Transporte', cor: '#4C6FE0', atual: 520, anterior: 610 },
  { categoria: 'Contas', cor: '#D65763', atual: 420, anterior: 398 },
  { categoria: 'Saúde', cor: '#12A594', atual: 180, anterior: 520 },
  { categoria: 'Assinaturas', cor: '#8A7355', atual: 129, anterior: 129 },
];

/**
 * 12 meses de histórico (ago/2025 → jul/2026), com meses melhores e piores:
 * janeiro e maio fecham no vermelho (resultado negativo), abril e julho são os
 * mais fortes. O patrimônio parte de ~R$ 8.000 e é sempre derivado do resultado
 * do mês, então a curva acompanha essas oscilações.
 */
export const mesesMock: PontoMesAnalise[] = construirSerie(
  8000,
  [
    { mes: '2025-08', entradas: 7000, saidas: 6200 },
    { mes: '2025-09', entradas: 6900, saidas: 6600 },
    { mes: '2025-10', entradas: 7300, saidas: 7100 },
    { mes: '2025-11', entradas: 8100, saidas: 6800 },
    { mes: '2025-12', entradas: 9200, saidas: 8700 },
    { mes: '2026-01', entradas: 7000, saidas: 7400 },
    { mes: '2026-02', entradas: 7100, saidas: 5980 },
    { mes: '2026-03', entradas: 6800, saidas: 6420 },
    { mes: '2026-04', entradas: 8200, saidas: 6010 },
    { mes: '2026-05', entradas: 6950, saidas: 7180 },
    { mes: '2026-06', entradas: 7780, saidas: 6640 },
    { mes: '2026-07', entradas: 8284, saidas: 5808 },
  ],
);

/** Total já guardado nas metas (espelha a ordem de grandeza da aba Metas). */
export const totalGuardadoMetasMock = 8650;

/** Quantidade de metas ativas (para o rótulo do indicador). */
export const metasAtivasMock = 3;

/**
 * Acumula o patrimônio mês a mês a partir de um saldo-base inicial. Mantido como
 * função para que a curva NUNCA saia incoerente com o fluxo (resultado do mês).
 */
function construirSerie(
  saldoBase: number,
  fluxos: Array<Pick<PontoMesAnalise, 'mes' | 'entradas' | 'saidas'>>,
): PontoMesAnalise[] {
  let acumulado = saldoBase;
  return fluxos.map((f) => {
    acumulado += f.entradas - f.saidas;
    return { ...f, patrimonio: Math.round(acumulado * 100) / 100 };
  });
}
