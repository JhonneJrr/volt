import { MESES_CURTOS } from './formulasDoPainel';

/**
 * A régua de meses da barra do Painel (spec §5.1, §8.5; D28). Pura.
 * Doze meses terminando no limite de `proximo()` (dois à frente do corrente);
 * se o mês ativo ficou antes dessa janela (a pessoa voltou pela topbar), a
 * régua começa nele. O ano aparece no primeiro mês e em janeiro.
 */
export interface MesDaRegua {
  ano: number;
  mes: number;
  rotulo: string;
  ativo: boolean;
}

export function mesesDaRegua(
  ativo: { ano: number; mes: number },
  corrente: { ano: number; mes: number },
  limiteFuturo = 2,
  total = 12,
): MesDaRegua[] {
  const abs = (x: { ano: number; mes: number }) => x.ano * 12 + (x.mes - 1);
  const a = abs(ativo);
  let inicio = abs(corrente) + limiteFuturo - (total - 1);
  if (a < inicio) inicio = a;
  return Array.from({ length: total }, (_, i) => {
    const x = inicio + i;
    const ano = Math.floor(x / 12);
    const mes = (x % 12) + 1;
    const curto = MESES_CURTOS[mes - 1] ?? '';
    return { ano, mes, rotulo: i === 0 || mes === 1 ? `${curto}/${String(ano).slice(2)}` : curto, ativo: x === a };
  });
}
