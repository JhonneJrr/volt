import { useEffect, useRef, useState } from 'react';
import { LogOut } from 'lucide-react';
import { useSair } from '../../../lib/hooks';
import { cn } from '../../../components/ui';

/**
 * O menu do avatar — a única porta de SAIR da casca de Empresa.
 *
 * Achado real (não hipotético): até esta task, o Volt Empresa não tinha
 * NENHUM jeito de encerrar a sessão a partir da própria casca — quem entrava
 * pela porta de empresa ficava sem saída visível. `useSair` (`lib/hooks`, o
 * mesmo hook que `ProtectedRoute.tsx` usa para expulsar por "porta errada")
 * já existia; faltava só um lugar para chamá-lo.
 *
 * Array `ITENS_MENU` porque este menu só tem UM item hoje ("Sair"), mas a
 * estrutura de lista já existe para telas futuras (perfil, preferências)
 * sem precisar reescrever o menu inteiro.
 */

interface ItemMenu {
  rotulo: string;
  Icone: typeof LogOut;
  aoClicar: () => void;
}

export function MenuAvatar() {
  const [aberto, setAberto] = useState(false);
  const sair = useSair();
  const containerRef = useRef<HTMLDivElement>(null);
  const primeiroItemRef = useRef<HTMLButtonElement>(null);
  const fechamentoAdiado = useRef<ReturnType<typeof setTimeout> | null>(null);

  const ITENS_MENU: ItemMenu[] = [
    {
      rotulo: 'Sair',
      Icone: LogOut,
      aoClicar: () => {
        setAberto(false);
        // `.catch()`, não `void` puro: `useSair` lança em erro de rede (sem
        // `onError`) — mesmo cuidado que `ProtectedRoute.tsx` já documenta
        // para este hook.
        sair.mutateAsync().catch(() => {});
      },
    },
  ];

  function cancelarFechamentoAdiado() {
    if (fechamentoAdiado.current !== null) {
      clearTimeout(fechamentoAdiado.current);
      fechamentoAdiado.current = null;
    }
  }

  function agendarFechamento() {
    cancelarFechamentoAdiado();
    fechamentoAdiado.current = setTimeout(() => setAberto(false), 300);
  }

  useEffect(() => {
    if (!aberto) return;

    function aoClicarFora(evento: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(evento.target as Node)) {
        setAberto(false);
      }
    }

    function aoTeclar(evento: KeyboardEvent) {
      if (evento.key === 'Escape') setAberto(false);
    }

    document.addEventListener('mousedown', aoClicarFora);
    document.addEventListener('keydown', aoTeclar);
    primeiroItemRef.current?.focus();

    return () => {
      document.removeEventListener('mousedown', aoClicarFora);
      document.removeEventListener('keydown', aoTeclar);
    };
  }, [aberto]);

  useEffect(() => () => cancelarFechamentoAdiado(), []);

  return (
    <div
      ref={containerRef}
      className="relative"
      onMouseEnter={() => {
        cancelarFechamentoAdiado();
        setAberto(true);
      }}
      onMouseLeave={agendarFechamento}
    >
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={aberto}
        aria-label="Menu da conta"
        onClick={() => setAberto((atual) => !atual)}
        className={cn(
          'size-11 shrink-0 rounded-pill',
          'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
        )}
        style={{ background: 'linear-gradient(135deg, var(--accent), #e14f9a)' }}
      />
      {aberto && (
        <div
          role="menu"
          aria-label="Menu da conta"
          className={cn(
            'absolute right-0 top-[calc(100%+8px)] z-20 min-w-[160px] overflow-hidden',
            'rounded-glass-sm border border-border-glass bg-surface shadow-glass-sm',
          )}
        >
          {ITENS_MENU.map(({ rotulo, Icone, aoClicar }, indice) => (
            <button
              key={rotulo}
              ref={indice === 0 ? primeiroItemRef : undefined}
              type="button"
              role="menuitem"
              onClick={aoClicar}
              className={cn(
                'flex w-full items-center gap-2 px-4 py-2.5 text-left text-sm text-text-primary',
                'hover:bg-surface-hover',
                'focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent',
              )}
            >
              <Icone size={16} aria-hidden />
              {rotulo}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
