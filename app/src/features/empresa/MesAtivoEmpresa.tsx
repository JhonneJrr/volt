import { useMemo, useState, type ReactNode } from 'react';
import { ContextoMesAtivo, derivarValorMesAtivo, mesCorrente } from './mesAtivoContexto';

/**
 * Provider do mês ativo. O contexto, o hook (`useMesAtivo`) e a derivação do
 * valor moram em `mesAtivoContexto.ts` — leia lá o "por quê" do desenho (e o
 * paralelo com `lib/espacoAtivoContexto.ts` + `lib/espacoAtivo.tsx`).
 *
 * Montado em `AppShellEmpresa.tsx`, envolvendo a casca inteira.
 */
export function ProvedorMesAtivo({ children }: { children: ReactNode }) {
  const [{ ano, mes }, setAnoMes] = useState(mesCorrente);
  const valor = useMemo(() => derivarValorMesAtivo(ano, mes, setAnoMes), [ano, mes]);

  return <ContextoMesAtivo.Provider value={valor}>{children}</ContextoMesAtivo.Provider>;
}
