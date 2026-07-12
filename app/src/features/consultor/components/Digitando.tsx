/** Indicador "digitando…" mostrado enquanto se aguarda a resposta da IA. */
export function Digitando() {
  return (
    <div className="flex items-start" role="status" aria-live="polite">
      <span className="sr-only">O consultor está digitando…</span>
      <div className="flex items-center gap-1.5 rounded-glass border border-border-glass bg-surface px-4 py-3 backdrop-blur-xl">
        {[0, 1, 2].map((i) => (
          <span
            key={i}
            aria-hidden
            className="size-2 animate-bounce rounded-pill bg-text-muted"
            style={{ animationDelay: `${i * 0.15}s` }}
          />
        ))}
      </div>
    </div>
  );
}
