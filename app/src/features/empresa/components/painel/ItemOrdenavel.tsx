/** @jsxImportSource react */
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { useSortable } from '@dnd-kit/sortable';
import { useMenosMovimento } from '../../../../components/ui/useMenosMovimento';
import { ControlesDoBloco } from './ControlesDoBloco';
import { estiloDoOrdenavel } from './personalizar';
import type { IdDoBloco } from './registroDeBlocos';

/**
 * Um bloco "solto" no modo Personalizar (spec §8.3): ergue com sombra e leve
 * escala; segue o ponteiro (transform do dnd-kit) e os outros abrem espaço.
 */
export function ItemOrdenavel({
  id,
  titulo,
  primeiro,
  ultimo,
  aoSubir,
  aoDescer,
  aoEsconder,
  refDaAlca,
  children,
}: {
  id: IdDoBloco;
  titulo: string;
  primeiro: boolean;
  ultimo: boolean;
  aoSubir: () => void;
  aoDescer: () => void;
  aoEsconder: () => void;
  refDaAlca: (el: HTMLButtonElement | null) => void;
  children: ReactNode;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id });
  const menos = useMenosMovimento();
  //  O SyntheticListenerMap do dnd-kit e um Record<string, Function> -- so os
  //  dois handlers dos sensores configurados (PointerSensor, KeyboardSensor)
  //  existem, mas o tipo nao deixa espalhar `Function` num handler tipado sem
  //  um `as`. Envolver cada um numa funcao concreta resolve sem cast.
  const propsDaAlca: ButtonHTMLAttributes<HTMLButtonElement> = {
    ...attributes,
    onPointerDown: (e) => listeners?.onPointerDown?.(e),
    onKeyDown: (e) => listeners?.onKeyDown?.(e),
  };
  return (
    <div
      ref={setNodeRef}
      data-item-ordenavel={id}
      data-arrastando={isDragging || undefined}
      className="flex flex-col gap-2 rounded-glass shadow-glass-lg ring-1 ring-border-glass-strong motion-safe:scale-[1.005]"
      style={{
        ...estiloDoOrdenavel(transform, transition, menos),
        zIndex: isDragging ? 20 : undefined,
      }}
    >
      <div className="flex justify-end px-3 pt-2">
        <ControlesDoBloco
          titulo={titulo}
          primeiro={primeiro}
          ultimo={ultimo}
          aoSubir={aoSubir}
          aoDescer={aoDescer}
          aoEsconder={aoEsconder}
          propsDaAlca={propsDaAlca}
          refDaAlca={(el) => {
            setActivatorNodeRef(el);
            refDaAlca(el);
          }}
        />
      </div>
      {children}
    </div>
  );
}
