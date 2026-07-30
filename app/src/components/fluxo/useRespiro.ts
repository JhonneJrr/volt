import { useEffect, useState } from 'react';

/** Rolagem (px) em que o Reservatório termina de virar barra compacta. */
const CURSO = 110;

/**
 * Progresso do "Respiro": 0 no topo da página, 1 com o Reservatório totalmente
 * compacto. Quem rola no app é a JANELA (não há container com overflow próprio
 * — ver AppShell), por isso ouvimos `window`.
 */
export function useRespiro(): { progresso: number } {
  const [progresso, definirProgresso] = useState(0);

  useEffect(() => {
    const aoRolar = () => definirProgresso(Math.min(1, window.scrollY / CURSO));
    aoRolar();
    window.addEventListener('scroll', aoRolar, { passive: true });
    return () => window.removeEventListener('scroll', aoRolar);
  }, []);

  return { progresso };
}
