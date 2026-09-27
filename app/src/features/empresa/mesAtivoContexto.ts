import { createContext, useContext } from 'react';
import { periodoDoMes } from '../../lib/format';

/**
 * O MÊS ATIVO da casca de Empresa — qual mês a topbar (seletor `‹ rótulo ›`)
 * e as telas que dele dependem estão mostrando. Hoje só a topbar lê isto
 * (Task 2); tarefas futuras da Onda B/C trocam `useMemo(periodoDoMesCorrente, [])`
 * das páginas por este hook, para que trocar o mês na topbar mude o que elas
 * mostram.
 *
 * Contexto e hook moram neste arquivo `.ts` (sem JSX) e o provider mora em
 * `MesAtivoEmpresa.tsx` — mesma separação de `lib/espacoAtivoContexto.ts` +
 * `lib/espacoAtivo.tsx`: um arquivo que exporta componente não deve exportar
 * mais nada, para não somar avisos `react(only-export-components)` ao
 * baseline do lint.
 */

/**
 * Quantos meses além do corrente `proximo()` deixa navegar. Achado do dono
 * (27/08/2026): um lançamento datado pro mês seguinte nunca aparecia em
 * Lançamentos porque não existia NENHUM jeito de avançar — a tela ficava
 * presa no mês corrente pra sempre. 2 meses cobre o caso comum (contas e
 * lançamentos de curto prazo) sem virar um calendário sem fim.
 */
export const LIMITE_MESES_FUTURO = 2;

export interface ValorMesAtivo {
  /** Ano do mês ativo (ex.: 2026). */
  ano: number;
  /** Mês ativo, 1-12 (NÃO o índice 0-11 do `Date` nativo). */
  mes: number;
  /** Período (`dataInicio`/`dataFim`/`rotulo`) derivado de `ano`/`mes`. */
  periodo: { dataInicio: string; dataFim: string; rotulo: string };
  /** `'AAAA-MM'` — chave estável para cache/query-key de quem consumir o mês ativo. */
  mesReferencia: string;
  /** `'AAAA-MM-01'` — o 1º dia do mês ativo, o parâmetro `p_competencia` das RPCs do Painel. */
  competencia: string;
  /** `true` quando `ano`/`mes` é o mês corrente (o calendário real, agora). */
  ehMesCorrente: boolean;
  /** `true` enquanto `proximo()` ainda avança — `false` no limite de `LIMITE_MESES_FUTURO`. */
  podeAvancar: boolean;
  /** Volta um mês. Sem limite inferior. */
  anterior(): void;
  /** Avança um mês, até `LIMITE_MESES_FUTURO` além do mês corrente. NO-OP no limite. */
  proximo(): void;
  /**
   * Vai direto a um mês (a régua de meses clicável do Painel, D28). Respeita o
   * mesmo limite de `LIMITE_MESES_FUTURO` que `proximo()`; mês fora de 1..12 é NO-OP.
   */
  irPara(ano: number, mes: number): void;
}

export const ContextoMesAtivo = createContext<ValorMesAtivo | null>(null);

/** Ano/mês (1-12) de hoje, no calendário local. */
export function mesCorrente(): { ano: number; mes: number } {
  const hoje = new Date();
  return { ano: hoje.getFullYear(), mes: hoje.getMonth() + 1 };
}

/** Deriva o valor completo do contexto a partir de `ano`/`mes` + os dois navegadores. */
export function derivarValorMesAtivo(
  ano: number,
  mes: number,
  setAnoMes: (atualizar: (atual: { ano: number; mes: number }) => { ano: number; mes: number }) => void,
): ValorMesAtivo {
  const corrente = mesCorrente();
  const ehMesCorrente = ano === corrente.ano && mes === corrente.mes;
  // Diferença em meses entre ano/mes e o corrente, positiva quando ano/mes
  // está no futuro. Conta em meses absolutos (ano*12+mês) — evita todo o
  // acidente de borda de vira-ano que uma subtração ingênua de ano teria.
  const mesesAFrente = ano * 12 + mes - (corrente.ano * 12 + corrente.mes);
  const podeAvancar = mesesAFrente < LIMITE_MESES_FUTURO;

  function anterior() {
    setAnoMes((atual) => {
      const proximoMes = atual.mes === 1 ? 12 : atual.mes - 1;
      const proximoAno = atual.mes === 1 ? atual.ano - 1 : atual.ano;
      return { ano: proximoAno, mes: proximoMes };
    });
  }

  function proximo() {
    setAnoMes((atual) => {
      const atualMesesAFrente = atual.ano * 12 + atual.mes - (corrente.ano * 12 + corrente.mes);
      if (atualMesesAFrente >= LIMITE_MESES_FUTURO) return atual; // no limite, NO-OP
      const proximoMes = atual.mes === 12 ? 1 : atual.mes + 1;
      const proximoAno = atual.mes === 12 ? atual.ano + 1 : atual.ano;
      return { ano: proximoAno, mes: proximoMes };
    });
  }

  function irPara(anoAlvo: number, mesAlvo: number) {
    if (!Number.isInteger(anoAlvo) || !Number.isInteger(mesAlvo) || mesAlvo < 1 || mesAlvo > 12) return;
    setAnoMes((atual) => {
      const alvoAFrente = anoAlvo * 12 + mesAlvo - (corrente.ano * 12 + corrente.mes);
      if (alvoAFrente > LIMITE_MESES_FUTURO) return atual;
      return { ano: anoAlvo, mes: mesAlvo };
    });
  }

  return {
    ano,
    mes,
    periodo: periodoDoMes(ano, mes),
    mesReferencia: `${ano}-${String(mes).padStart(2, '0')}`,
    competencia: `${ano}-${String(mes).padStart(2, '0')}-01`,
    ehMesCorrente,
    podeAvancar,
    anterior,
    proximo,
    irPara,
  };
}

/** Mês ativo da casca de Empresa. Lança se usado fora de `<ProvedorMesAtivo>`. */
export function useMesAtivo(): ValorMesAtivo {
  const valor = useContext(ContextoMesAtivo);
  if (valor === null) {
    throw new Error('useMesAtivo precisa estar dentro de <ProvedorMesAtivo>');
  }
  return valor;
}
