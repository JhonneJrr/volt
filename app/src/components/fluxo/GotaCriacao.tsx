import { useEffect, useState } from 'react';

/** Duração da viagem da gota, em ms. Casa com o `1s` do keyframe `gotejar`. */
const MS_VIAGEM = 1000;

/**
 * A gota: feedback de criação. Parte do canto do botão flutuante em direção ao
 * Reservatório (que fica no topo) e some ao "cair na água".
 *
 * Com `prefers-reduced-motion`, não anima nada — chama `aoTerminar` no próximo
 * tique, para o nível e o número atualizarem direto.
 *
 * ⚠️ `aoTerminar` entra nas dependências do efeito: quem monta este componente
 * deve passar uma função ESTÁVEL (`useCallback` com deps vazias). Uma arrow
 * inline reinicia o timer a cada render do pai.
 */
export function GotaCriacao({ ativa, aoTerminar }: { ativa: boolean; aoTerminar: () => void }) {
  const [reduzido, definirReduzido] = useState(false);

  useEffect(() => {
    definirReduzido(window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }, []);

  useEffect(() => {
    if (!ativa) return;
    const ms = reduzido ? 0 : MS_VIAGEM;
    const t = window.setTimeout(aoTerminar, ms);
    return () => window.clearTimeout(t);
  }, [ativa, reduzido, aoTerminar]);

  if (!ativa || reduzido) return null;

  return (
    <span
      aria-hidden
      className="pointer-events-none fixed bottom-[7rem] right-[2.2rem] z-[55] size-3.5 animate-[gotejar_1s_cubic-bezier(0.5,0.05,0.85,0.4)_forwards] bg-accent"
      style={{
        borderRadius: '60% 60% 60% 60% / 70% 70% 50% 50%',
        boxShadow: '0 0 14px var(--color-accent)',
      }}
    />
  );
}
