import { createContext, useContext, useEffect } from 'react';
import type { NivelAgua } from '../../lib/fluxo';

export type ValorMar = {
  nivel: NivelAgua | null;
  definirNivel: (nivel: NivelAgua | null) => void;
};

/**
 * O nível do mar vem por CONTEXTO, não por prop drilling: o `<Mar>` é montado
 * uma única vez pelo `AppShell` e cada página publica (ou não) o `NivelAgua`
 * que ela já calcula com `lib/fluxo.ts`. Nenhum dado novo, nenhuma consulta
 * nova — `lib/` continua a única porta ao backend.
 */
export const MarContexto = createContext<ValorMar>({
  nivel: null,
  definirNivel: () => {},
});

/** Lido pelo `<Mar>`. `null` significa CALMARIA: mar sem linha d'água. */
export function useNivelDoMar(): NivelAgua | null {
  return useContext(MarContexto).nivel;
}

/**
 * Publica o nível desta página enquanto ela estiver montada, e devolve o mar à
 * calmaria ao sair. Páginas sem número-síntese (Ajustes, Análises, Consultor)
 * simplesmente não chamam — a ausência da linha d'água é a informação de que
 * não há medidor nesta sala.
 */
export function useMar(nivel: NivelAgua | null): void {
  const { definirNivel } = useContext(MarContexto);
  useEffect(() => {
    definirNivel(nivel);
    return () => definirNivel(null);
  }, [nivel, definirNivel]);
}
