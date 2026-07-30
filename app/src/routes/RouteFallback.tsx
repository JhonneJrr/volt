/**
 * Fallback do `Suspense` enquanto o chunk de uma rota lazy carrega. Reaproveita
 * a mesma linguagem visual dos skeletons de cada página (blocos
 * `animate-pulse`), só que genérico — o chunk normalmente chega rápido
 * (poucos KB, já pré-conectado), então isso raramente fica visível por mais
 * que uma fração de segundo.
 */
export function RouteFallback() {
  return (
    <div className="flex flex-col gap-6" role="status" aria-live="polite">
      <span className="sr-only">Carregando…</span>
      <div className="h-8 w-40 animate-pulse rounded-glass-sm bg-surface" />
      <div className="grid gap-4 sm:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-28 animate-pulse rounded-glass bg-surface" />
        ))}
      </div>
      <div className="h-64 animate-pulse rounded-glass bg-surface" />
    </div>
  );
}
