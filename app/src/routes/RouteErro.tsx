import { RefreshCw } from 'lucide-react';
import { GlassCard, Button } from '../components/ui';

/**
 * `errorElement` das rotas com chunk `lazy()`. Depois do code-splitting
 * (Tarefa 8), um `import()` que falha vira uma exceção não tratada dentro do
 * `Suspense` — e sem `errorElement` isso derruba a árvore inteira em tela
 * branca. O caso mais comum: um deploy novo invalida o hash do chunk antigo
 * que o navegador tinha em cache, e o `vercel.json` devolve 200 text/html
 * (com `nosniff`) no lugar do JS esperado, o que o browser recusa executar.
 * A saída é recarregar a página: o novo `index.html` aponta pros hashes
 * certos.
 */
export function RouteErro() {
  return (
    <div className="flex min-h-[60vh] items-center justify-center p-4">
      <GlassCard className="flex max-w-sm flex-col items-center gap-4 py-14 text-center">
        <span
          aria-hidden
          className="flex size-16 items-center justify-center rounded-glass-lg bg-accent-soft text-accent-strong"
        >
          <RefreshCw size={30} />
        </span>
        <div>
          <p className="text-lg font-semibold text-text-primary">
            Não foi possível carregar esta tela
          </p>
          <p className="mx-auto mt-1 max-w-xs text-sm text-text-secondary">
            Isso costuma acontecer quando o app acabou de ser atualizado.
          </p>
        </div>
        <Button onClick={() => window.location.reload()}>Recarregar</Button>
      </GlassCard>
    </div>
  );
}
