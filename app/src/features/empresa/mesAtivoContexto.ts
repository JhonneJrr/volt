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

export interface ValorMesAtivo {
  /** Ano do mês ativo (ex.: 2026). */
  ano: number;
  /** Mês ativo, 1-12 (NÃO o índice 0-11 do `Date` nativo). */
  mes: number;
  /** Período (`dataInicio`/`dataFim`/`rotulo`) derivado de `ano`/`mes`. */
  periodo: { dataInicio: string; dataFim: string; rotulo: string };
  /** `'AAAA-MM'` — chave estável para cache/query-key de quem consumir o mês ativo. */
  mesReferencia: string;
  /** `true` quando `ano`/`mes` é o mês corrente (o calendário real, agora). */
  ehMesCorrente: boolean;
  /** Volta um mês. Sem limite inferior. */
  anterior(): void;
  /** Avança um mês. NO-OP no mês corrente — nunca navega para o futuro. */
  proximo(): void;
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

  function anterior() {
    setAnoMes((atual) => {
      const proximoMes = atual.mes === 1 ? 12 : atual.mes - 1;
      const proximoAno = atual.mes === 1 ? atual.ano - 1 : atual.ano;
      return { ano: proximoAno, mes: proximoMes };
    });
  }

  function proximo() {
    setAnoMes((atual) => {
      const atualEhCorrente = atual.ano === corrente.ano && atual.mes === corrente.mes;
      if (atualEhCorrente) return atual; // nunca navega para o futuro
      const proximoMes = atual.mes === 12 ? 1 : atual.mes + 1;
      const proximoAno = atual.mes === 12 ? atual.ano + 1 : atual.ano;
      return { ano: proximoAno, mes: proximoMes };
    });
  }

  return {
    ano,
    mes,
    periodo: periodoDoMes(ano, mes),
    mesReferencia: `${ano}-${String(mes).padStart(2, '0')}`,
    ehMesCorrente,
    anterior,
    proximo,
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
