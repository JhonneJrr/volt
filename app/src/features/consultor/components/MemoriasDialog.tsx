import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { cn } from '../../../components/ui';
import { formatData } from '../../../lib/format';
import { useFatos, useRemoverFato } from '../../../lib/hooks';
import { ConfirmDialog } from '../../gastos/components/ConfirmDialog';
import { Dialog } from '../../gastos/components/Dialog';
import type { Fato } from '../../../types';

type MemoriasDialogProps = {
  open: boolean;
  onClose: () => void;
};

/**
 * Painel de gerência da memória de longo prazo do Consultor: lista os fatos que
 * a IA guardou e permite apagar cada um. A IA só grava fatos via card de
 * confirmação no chat; aqui é a visão/limpeza manual.
 */
export function MemoriasDialog({ open, onClose }: MemoriasDialogProps) {
  const { data: fatos, isLoading } = useFatos();
  const removerFato = useRemoverFato();
  const [paraApagar, setParaApagar] = useState<Fato | null>(null);

  const lista = fatos ?? [];

  return (
    <>
      <Dialog
        open={open}
        onClose={onClose}
        titulo="Memórias"
        descricao="Fatos que o consultor guardou sobre você para dar conselhos mais personalizados."
      >
        {isLoading ? (
          <div className="flex flex-col gap-2" role="status" aria-live="polite">
            <span className="sr-only">Carregando memórias…</span>
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-14 animate-pulse rounded-glass bg-surface" />
            ))}
          </div>
        ) : lista.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-8 text-center">
            <span aria-hidden className="text-3xl">
              🧠
            </span>
            <p className="max-w-xs text-sm text-text-secondary">
              A IA ainda não guardou nada sobre você. Conte algo durável (renda, objetivos,
              família) e ela vai propor memorizar.
            </p>
          </div>
        ) : (
          <ul className="flex flex-col divide-y divide-border-glass">
            {lista.map((fato) => (
              <li key={fato.id} className="flex items-start gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    {fato.chave ? (
                      <span className="rounded-pill bg-accent-soft px-2 py-0.5 text-xs font-medium text-accent-strong">
                        {fato.chave}
                      </span>
                    ) : null}
                    <p className="text-sm text-text-primary">{fato.conteudo}</p>
                  </div>
                  <p className="mt-0.5 text-xs text-text-muted">Guardado em {formatData(fato.criado_em)}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setParaApagar(fato)}
                  aria-label={`Apagar memória: ${fato.conteudo}`}
                  title="Apagar memória"
                  className={cn(
                    'flex size-9 shrink-0 items-center justify-center rounded-glass-sm text-text-secondary',
                    'transition-colors duration-[var(--duration-fast)] ease-glass',
                    'hover:bg-negative-soft hover:text-negative',
                    'focus-visible:outline-2 focus-visible:outline-negative focus-visible:outline-offset-2',
                  )}
                >
                  <Trash2 size={17} aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Dialog>

      <ConfirmDialog
        open={paraApagar !== null}
        onClose={() => setParaApagar(null)}
        titulo="Apagar esta memória?"
        descricao={
          paraApagar
            ? `O consultor vai esquecer: "${paraApagar.conteudo}". Isso não pode ser desfeito.`
            : ''
        }
        confirmLabel="Apagar"
        onConfirm={() => {
          if (paraApagar) removerFato.mutate(paraApagar.id);
          setParaApagar(null);
        }}
      />
    </>
  );
}
