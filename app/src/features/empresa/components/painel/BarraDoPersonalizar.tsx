/** @jsxImportSource react */
import type { RefObject } from 'react';
import { Button } from '../../../../components/ui';

/** A barra do modo Personalizar (spec §5.5): o título recebe o foco ao entrar (§8.6). */
export function BarraDoPersonalizar({
  refDoTitulo,
  aoRestaurar,
  aoCancelar,
  aoConcluir,
}: {
  refDoTitulo: RefObject<HTMLHeadingElement | null>;
  aoRestaurar: () => void;
  aoCancelar: () => void;
  aoConcluir: () => void;
}) {
  return (
    <div data-barra-do-personalizar className="flex flex-wrap items-center justify-between gap-3 rounded-glass border border-accent/40 bg-accent-soft px-4 py-3">
      <h2
        id="t-personalizar"
        ref={refDoTitulo}
        tabIndex={-1}
        className="font-numero text-[13px] font-bold tracking-[0.1em] text-accent-strong uppercase focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
      >
        Personalizar o Painel
      </h2>
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="md" variant="secondary" onClick={aoRestaurar}>
          Restaurar padrão
        </Button>
        <Button type="button" size="md" variant="secondary" onClick={aoCancelar}>
          Cancelar
        </Button>
        <Button type="button" size="md" onClick={aoConcluir}>
          Concluir
        </Button>
      </div>
    </div>
  );
}
