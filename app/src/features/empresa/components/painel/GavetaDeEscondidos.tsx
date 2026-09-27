/** @jsxImportSource react */
import { Eye } from 'lucide-react';
import type { IdDoBloco } from './registroDeBlocos';

/**
 * "Blocos escondidos" (spec §5.5): no modo, cada um com Trazer de volta; fora
 * do modo, só leitura — a pessoa sabe onde o bloco foi. Bloco SEM VERBO não
 * aparece aqui: ele não existe para aquele cargo (a lista já vem do alcance).
 */
export function GavetaDeEscondidos({
  escondidos,
  aoTrazerDeVolta,
}: {
  escondidos: readonly { id: IdDoBloco; titulo: string }[];
  aoTrazerDeVolta?: (id: IdDoBloco) => void;
}) {
  if (escondidos.length === 0) return null;
  return (
    <section data-gaveta-de-escondidos aria-labelledby="t-gaveta" tabIndex={-1} className="flex flex-col gap-2 rounded-glass border border-dashed border-border-glass-strong p-4">
      <h3 id="t-gaveta" className="num font-dado text-[10px] font-semibold tracking-[0.14em] text-text-muted uppercase">
        Blocos escondidos
      </h3>
      <ul className="flex flex-wrap gap-2">
        {escondidos.map((b) => (
          <li key={b.id} className="flex items-center gap-2 text-sm text-text-secondary">
            {b.titulo}
            {aoTrazerDeVolta ? (
              <button
                type="button"
                aria-label={`Trazer de volta ${b.titulo}`}
                onClick={() => aoTrazerDeVolta(b.id)}
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-control text-accent-strong hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                <Eye size={16} aria-hidden />
              </button>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
