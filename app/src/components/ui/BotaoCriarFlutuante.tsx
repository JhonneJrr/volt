import { useEffect, useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import { cn } from './utils';

/**
 * Observa uma sentinela (colocada logo após o cabeçalho da página) e diz se ela
 * já saiu da tela. Usado para só mostrar o FAB quando o botão "criar" do
 * cabeçalho (escondido no mobile) não está mais visível — sem isso os dois
 * cumprem o mesmo papel ao mesmo tempo, e o FAB some sempre encostado no topo
 * de qualquer conteúdo que caiba na dobra.
 */
export function useFabAoRolar<T extends HTMLElement>() {
  const sentinelaRef = useRef<T>(null);
  const [visivel, setVisivel] = useState(false);

  useEffect(() => {
    const alvo = sentinelaRef.current;
    if (!alvo) return;
    const observer = new IntersectionObserver(
      ([entrada]) => setVisivel(!entrada.isIntersecting),
      { threshold: 0 },
    );
    observer.observe(alvo);
    return () => observer.disconnect();
  }, []);

  return { sentinelaRef, visivel };
}

export type BotaoCriarFlutuanteProps = {
  label: string;
  onClick: () => void;
  /** Controla show/hide por opacidade — nunca desmonta, pra não perder a transição. */
  visivel: boolean;
};

/**
 * FAB de "criar" — substitui o botão do cabeçalho quando ele sai da vista no
 * mobile (ver `useFabAoRolar`). Some (não desmonta) enquanto o cabeçalho está
 * visível, para não sobrepor conteúdo à toa.
 */
export function BotaoCriarFlutuante({ label, onClick, visivel }: BotaoCriarFlutuanteProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      aria-hidden={!visivel}
      tabIndex={visivel ? 0 : -1}
      className={cn(
        'fixed bottom-[calc(6rem_+_env(safe-area-inset-bottom))] right-4 z-40 flex size-14 items-center justify-center rounded-pill bg-accent-strong text-accent-contrast shadow-accent-glow transition-[transform,filter,opacity] duration-[var(--duration-fast)] ease-glass hover:brightness-110 active:scale-95 focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2 sm:hidden',
        visivel ? 'opacity-100' : 'pointer-events-none opacity-0',
      )}
    >
      <Plus size={26} strokeWidth={2.5} aria-hidden />
    </button>
  );
}
