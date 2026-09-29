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

/**
 * Ano/mês (1-12) a partir de uma data `AAAA-MM-DD`. Pura -- não lê relógio
 * nenhum; existe para converter o "hoje" DO ESPAÇO (`useHojeDoEspaco`, fuso
 * da empresa) no formato que `mesesDaRegua` espera como "corrente".
 *
 * ONDA FINAL (achado do Codex): `mesesDaRegua` era chamada com `mesCorrente()`
 * — o mês do RELÓGIO LOCAL — em vez do hoje da empresa. Perto de uma virada
 * de mês, um fuso à frente do navegador (ou vice-versa) fazia a régua terminar
 * um mês adiantada ou atrasada em relação ao dia de negócio real.
 */
export function anoMesDeISO(dataISO: string): { ano: number; mes: number } {
  const [anoTxt, mesTxt] = dataISO.split('-');
  return { ano: Number(anoTxt), mes: Number(mesTxt) };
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

// ── A régua do B2 (JAN–DEZ do ano do mês ativo) ─────────────────────────────

export interface MesDaReguaB2 {
  ano: number;
  mes: number;
  /** `JAN`… (o CSS põe em caixa alta). */
  rotulo: string;
  nomeCompleto: string;
  ativo: boolean;
  /** Mês ainda não alcançável: depois do limite de `proximo()` (D28). */
  desabilitado: boolean;
}

const NOMES_DOS_MESES = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
] as const;

export function nomeDoMes(mes: number): string {
  return NOMES_DOS_MESES[mes - 1] ?? '';
}

/**
 * A régua do mockup B2 (`proposta-B2.html:2564`): os doze meses do ANO do mês
 * ativo. Mês além de `limiteFuturo` meses depois do corrente fica desabilitado
 * (no B2, "mês ainda não aconteceu"; no app o limite é o de `proximo()`).
 */
export function reguaDoAno(
  ativo: { ano: number; mes: number },
  corrente: { ano: number; mes: number },
  limiteFuturo = 2,
): MesDaReguaB2[] {
  const abs = (x: { ano: number; mes: number }) => x.ano * 12 + (x.mes - 1);
  return Array.from({ length: 12 }, (_, i) => {
    const mes = i + 1;
    const x = { ano: ativo.ano, mes };
    return {
      ano: ativo.ano,
      mes,
      rotulo: MESES_CURTOS[i] ?? '',
      nomeCompleto: `${NOMES_DOS_MESES[i] ?? ''} de ${ativo.ano}`,
      ativo: mes === ativo.mes,
      desabilitado: abs(x) - abs(corrente) > limiteFuturo,
    };
  });
}

/** Onde o traço "hoje" cai na régua: índice do mês (0-11) + fração do mês já andada; `null` fora do ano ativo. */
export function marcaDeHojeNaRegua(hojeISO: string, anoAtivo: number): { indice: number; fracao: number } | null {
  const [a, m, d] = hojeISO.split('-').map(Number);
  if (a !== anoAtivo || !m || !d) return null;
  const diasNoMes = new Date(Date.UTC(a, m, 0)).getUTCDate();
  return { indice: m - 1, fracao: d / diasNoMes };
}

/** `abr–set` (ou `dez/25–mai` quando cruza o ano): a janela de 6 meses do rio que termina no mês ativo. */
export function janelaDoRio(ativo: { ano: number; mes: number }): string {
  const x = ativo.ano * 12 + (ativo.mes - 1) - 5;
  const ano = Math.floor(x / 12);
  const mes = (x % 12) + 1;
  const ini = `${MESES_CURTOS[mes - 1] ?? ''}${ano !== ativo.ano ? `/${String(ano).slice(2)}` : ''}`;
  return `${ini}–${MESES_CURTOS[ativo.mes - 1] ?? ''}`;
}

/** "Bom dia" / "Boa tarde" / "Boa noite" pela hora do dia. */
export function saudacaoDaHora(hora: number): string {
  if (hora >= 5 && hora < 12) return 'Bom dia';
  if (hora >= 12 && hora < 18) return 'Boa tarde';
  return 'Boa noite';
}
