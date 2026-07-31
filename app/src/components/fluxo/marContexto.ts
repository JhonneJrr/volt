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
 *
 * As dependências são os CAMPOS, nunca a identidade do objeto — e é isso que
 * fecha o laço de realimentação. `useMar` usa `useContext`, então quem chama é
 * consumidor e re-renderiza a cada troca de valor do contexto. Com `[nivel]`,
 * uma página que recalcula o `NivelAgua` a cada render daria uma identidade
 * nova por render, o efeito re-rodaria, o cleanup publicaria `null` e o corpo
 * publicaria o objeto novo; o estado sairia de um objeto para outro (`Object.is`
 * falha o bailout), o contexto mudaria, a página re-renderizaria — até
 * "Maximum update depth exceeded". Comparando por campo, um nível numericamente
 * igual não re-dispara o efeito e o ciclo nunca começa.
 */
export function useMar(nivel: NivelAgua | null): void {
  const { definirNivel } = useContext(MarContexto);

  // Os campos saem do objeto ANTES do efeito, e o efeito só os enxerga. Com
  // isso a lista de dependências é literalmente exaustiva (o `exhaustive-deps`
  // fica satisfeito sem `disable`), e o objeto republicado é reconstruído a
  // partir deles — se algum dia `NivelAgua` ganhar um campo, o literal abaixo
  // deixa de tipar e o `tsc` avisa, em vez de a lista apodrecer em silêncio.
  const fracao = nivel?.fracao;
  const estado = nivel?.estado;
  const temBase = nivel?.temBase;
  const rotulo = nivel?.rotulo;

  useEffect(() => {
    const publicado: NivelAgua | null =
      fracao !== undefined && estado !== undefined && temBase !== undefined && rotulo !== undefined
        ? { fracao, estado, rotulo, temBase }
        : null;
    definirNivel(publicado);
    return () => definirNivel(null);
  }, [fracao, estado, temBase, rotulo, definirNivel]);
}
