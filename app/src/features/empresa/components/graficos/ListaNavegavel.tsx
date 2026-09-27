/** @jsxImportSource react */
import { useId } from 'react';
import type { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { cn } from '../../../../components/ui';
import { useMiraDeTeclado } from './miraDeTeclado';

/**
 * A mira dos gráficos do Painel (spec §8.3, §8.6; D29): Tab entra, as setas
 * percorrem os itens e o item ativo é o nome acessível (`listbox` +
 * `aria-activedescendant`). A camada de teclado não recebe ponteiro — o mouse
 * aponta pelos próprios itens (`aoApontar`). No toque, tocar abre o módulo.
 */
export function ListaNavegavel({
  rotulo,
  nomes,
  destinoNoToque = null,
  className,
  children,
}: {
  rotulo: string;
  nomes: readonly string[];
  destinoNoToque?: string | null;
  className?: string;
  children: (mira: { ativo: number | null; aoApontar: (i: number | null) => void }) => ReactNode;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const navegar = useNavigate();
  const { ativo, setAtivo, aoTeclar } = useMiraDeTeclado(nomes.length);
  return (
    <div
      className={cn('relative', className)}
      onPointerUp={(e) => {
        if (e.pointerType === 'touch' && destinoNoToque) navegar(destinoNoToque);
      }}
    >
      {children({ ativo, aoApontar: setAtivo })}
      <div
        role="listbox"
        tabIndex={0}
        aria-label={`${rotulo}. Use as setas para percorrer.`}
        aria-activedescendant={ativo !== null ? `${uid}-${ativo}` : undefined}
        onKeyDown={aoTeclar}
        onBlur={() => setAtivo(null)}
        className="pointer-events-none absolute inset-0 rounded-glass-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        {nomes.map((nome, i) => (
          <div key={i} id={`${uid}-${i}`} role="option" aria-selected={ativo === i} className="sr-only">
            {nome}
          </div>
        ))}
      </div>
    </div>
  );
}
