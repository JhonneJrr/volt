import { AlertCircle, Check, X } from 'lucide-react';
import { useEffect } from 'react';
import { dispensar, limpar, pausarExpiracao, useAvisos, LIMITE_DE_AVISOS, type Aviso } from '../../lib/avisos';
import { cn } from './utils';

/**
 * A pilha de avisos flutuantes do Volt Empresa — spec
 * `docs/superpowers/specs/2026-09-01-avisos-feedback-de-gravacao-design.md`
 * §3.2 e §4 (direção B: cartão-terminal em miniatura, canto inferior direito).
 *
 * Monta UMA vez, no `AppShellEmpresa`. NÃO montar no `AppShell` pessoal — é
 * a ausência dele lá que mantém o lado pessoal intacto (D-1). Ao montar,
 * `limpar()` descarta qualquer aviso nascido no lado pessoal antes da troca
 * de casca.
 *
 * Sucesso é `role="status"` (não interrompe o leitor de tela); erro é
 * `role="alert"`. Nenhum `aria-live` explícito — o role já o implica, e
 * duplicar faz alguns leitores anunciarem duas vezes. O cartão nunca rouba
 * foco; o × entra na ordem do Tab no fim do DOM da casca.
 */
export function Avisos() {
  const avisos = useAvisos();

  useEffect(() => {
    limpar();
    return () => pausarExpiracao(false);
  }, []);

  return (
    <div
      data-avisos
      aria-label="Avisos"
      className="pointer-events-none fixed inset-x-4 bottom-[calc(1.25rem+env(safe-area-inset-bottom))] z-50 flex flex-col items-end gap-3 sm:inset-x-auto sm:right-5"
      onMouseEnter={() => pausarExpiracao(true)}
      onMouseLeave={() => pausarExpiracao(false)}
      onFocusCapture={() => pausarExpiracao(true)}
      onBlurCapture={() => pausarExpiracao(false)}
    >
      {avisos.map((aviso, i) => (
        <CartaoAviso
          key={aviso.id}
          aviso={aviso}
          // O mais antigo da pilha cheia recua (70%) — spec §4, "Pilha".
          apagado={avisos.length === LIMITE_DE_AVISOS && i === 0}
        />
      ))}
    </div>
  );
}

function horaDe(ms: number): string {
  return new Date(ms).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

function CartaoAviso({ aviso, apagado }: { aviso: Aviso; apagado: boolean }) {
  const ehErro = aviso.tipo === 'erro';
  return (
    <div
      data-aviso={aviso.tipo}
      role={ehErro ? 'alert' : 'status'}
      className={cn(
        'cartao-terminal-sm pointer-events-auto flex w-full items-center gap-3 rounded-[14px] border border-border-glass-strong border-l-4 bg-surface px-3.5 py-3 text-sm font-medium shadow-glass',
        // Entrada: nasce 8px abaixo e transparente, assenta em `--duration-fast`.
        'transition-[opacity,transform] duration-[var(--duration-fast)] ease-glass starting:translate-y-2 starting:opacity-0 motion-reduce:transition-none',
        ehErro ? 'border-l-negative text-negative sm:w-[360px]' : 'border-l-positive text-text-primary sm:w-[320px]',
        apagado && 'opacity-70',
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'grid size-[22px] flex-none place-items-center rounded-pill',
          ehErro ? 'bg-negative-soft text-negative' : 'bg-positive-soft text-positive',
        )}
      >
        {ehErro ? <AlertCircle className="size-3.5" /> : <Check className="size-3.5" />}
      </span>
      <span className={cn('min-w-0 flex-1', ehErro && 'line-clamp-3')} title={ehErro ? aviso.texto : undefined}>
        {aviso.texto}
      </span>
      <time dateTime={new Date(aviso.criadoEm).toISOString()} className="font-dado text-xs text-text-muted">
        {horaDe(aviso.criadoEm)}
      </time>
      <button
        type="button"
        aria-label="Fechar aviso"
        onClick={() => dispensar(aviso.id)}
        className="grid size-11 flex-none place-items-center rounded-control text-text-muted transition-colors duration-[var(--duration-fast)] ease-glass hover:text-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        <X className="size-4" aria-hidden="true" />
      </button>
    </div>
  );
}
