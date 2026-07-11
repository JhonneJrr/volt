/**
 * Helpers de formatação — moeda BRL e datas pt-BR.
 *
 * Fonte única de verdade para exibir números/datas na UI. Gráficos, KPIs e
 * listas devem consumir estas funções para manter consistência (R$ 1.842,30,
 * "10 de jul.", percentuais, etc.).
 */

const brlFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
});

const brlNoCentsFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

const brlCompactFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  notation: 'compact',
  maximumFractionDigits: 1,
});

/**
 * Formata um valor numérico como moeda brasileira: `formatBRL(1842.3)` →
 * "R$ 1.842,30". Aceita `null`/`undefined` retornando "R$ 0,00".
 */
export function formatBRL(valor: number | null | undefined): string {
  return brlFormatter.format(Number.isFinite(valor) ? (valor as number) : 0);
}

/** Como {@link formatBRL}, mas sem centavos: `formatBRLSemCentavos(1842)` → "R$ 1.842". */
export function formatBRLSemCentavos(valor: number | null | undefined): string {
  return brlNoCentsFormatter.format(Number.isFinite(valor) ? (valor as number) : 0);
}

/**
 * Versão compacta para eixos e valores grandes: `formatBRLCompacto(1842300)` →
 * "R$ 1,8 mi". Útil em ticks de gráfico onde espaço é escasso.
 */
export function formatBRLCompacto(valor: number | null | undefined): string {
  return brlCompactFormatter.format(Number.isFinite(valor) ? (valor as number) : 0);
}

/**
 * Formata uma fração (0–1) ou um percentual já em base 100 como texto pt-BR.
 * `formatPercent(0.1234)` → "12,3%". Passe `{ base100: true }` quando o valor
 * já estiver na escala 0–100.
 */
export function formatPercent(
  valor: number,
  options: { casas?: number; base100?: boolean; sinal?: boolean } = {},
): string {
  const { casas = 1, base100 = false, sinal = false } = options;
  const fracao = base100 ? valor / 100 : valor;
  const texto = new Intl.NumberFormat('pt-BR', {
    style: 'percent',
    minimumFractionDigits: casas,
    maximumFractionDigits: casas,
    signDisplay: sinal ? 'exceptZero' : 'auto',
  }).format(Number.isFinite(fracao) ? fracao : 0);
  return texto;
}

/** Aceita `Date`, timestamp (número) ou string ISO e devolve um `Date` válido. */
function paraData(valor: Date | string | number): Date {
  return valor instanceof Date ? valor : new Date(valor);
}

/** Data curta pt-BR: `formatData("2026-07-10")` → "10/07/2026". */
export function formatData(valor: Date | string | number): string {
  return new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short' }).format(paraData(valor));
}

/** Dia + mês abreviado: `formatDiaMes("2026-07-10")` → "10 de jul.". */
export function formatDiaMes(valor: Date | string | number): string {
  return new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short' }).format(
    paraData(valor),
  );
}

/** Mês + ano: `formatMesAno("2026-07-10")` → "jul. de 2026". */
export function formatMesAno(valor: Date | string | number): string {
  return new Intl.DateTimeFormat('pt-BR', { month: 'short', year: 'numeric' }).format(
    paraData(valor),
  );
}

/** Mês abreviado, ideal para eixos: `formatMesCurto("2026-07-10")` → "jul.". */
export function formatMesCurto(valor: Date | string | number): string {
  return new Intl.DateTimeFormat('pt-BR', { month: 'short' }).format(paraData(valor));
}
