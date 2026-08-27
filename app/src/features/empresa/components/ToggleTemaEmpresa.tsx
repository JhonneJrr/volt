import { useEffect } from 'react';
import type { MouseEvent } from 'react';
import { Moon, Sun } from 'lucide-react';
import { useTheme } from '../../../components/ui';
import { cn } from '../../../components/ui';
import { alternarTemaCircular, registrarMudarTema } from './alternarTemaCircular';

/**
 * O toggle de tema da casca de Empresa — visual "pill sol/lua" do protótipo
 * v4 (`prototipo-funcional/index.html`), NÃO o `ThemeToggle` compartilhado
 * (`components/ui`, que continua servindo o app Pessoal sem mudar 1px).
 *
 * A troca em si (`alternarTemaCircular`, a transição circular) mora em
 * `alternarTemaCircular.ts` — ver o cabeçalho lá para o "por quê" do arquivo
 * próprio. Reexportada aqui porque a Task 11 (paleta de comandos) importa
 * `alternarTemaCircular` DESTE arquivo, por contrato de interface.
 */
// oxlint-disable-next-line react/only-export-components -- reexport de propósito (contrato de interface da Task 11); a implementação em si mora em alternarTemaCircular.ts, sem JSX.
export { alternarTemaCircular } from './alternarTemaCircular';

export interface ToggleTemaEmpresaProps {
  className?: string;
  /**
   * `'pilula'` (padrão) é o visual de sempre — 60×36px, Aberta e Gaveta.
   * `'trilha'` é a variante fechada pela direção visual da Tarefa 3
   * (docs/superpowers/plans/2026-08-26-nav-retratil-direcao-visual.md, §3.6):
   * um botão de 40×44px na MESMA geometria de uma linha da lista, porque a
   * pílula não cabe nos 40px úteis do trilho e `className="w-10"` não a
   * encolheria — o `cn()` deste projeto é `join(' ')` puro e a largura da
   * base venceria (armadilha do `CLAUDE.md`, §5.17 do documento).
   */
  modo?: 'pilula' | 'trilha';
}

export function ToggleTemaEmpresa({ className, modo = 'pilula' }: ToggleTemaEmpresaProps = {}) {
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === 'dark';

  useEffect(() => {
    registrarMudarTema(toggleTheme);
  }, [toggleTheme]);

  const aoClicar = (evento: MouseEvent<HTMLButtonElement>) => {
    // Um único handler, não um em `onClick` e outro em `onKeyDown`: o
    // <button> nativo já dispara `click` para Enter/Espaço sozinho, e
    // tratar os dois separadamente arriscava disparar a troca DUAS vezes
    // pelo teclado (Espaço ativa no `keyup`, depois do `keydown` que
    // preveniria o padrão) — o toggle "voltaria" no mesmo evento e
    // pareceria travado. Um clique de mouse/toque real chega com
    // `clientX`/`clientY` diferentes de zero; a ativação por teclado
    // (Enter/Espaço) chega com `0,0` — nesse caso a origem do círculo é o
    // centro do próprio botão, não o canto da tela.
    const doTeclado = evento.clientX === 0 && evento.clientY === 0;
    if (doTeclado) {
      const retangulo = evento.currentTarget.getBoundingClientRect();
      alternarTemaCircular(retangulo.left + retangulo.width / 2, retangulo.top + retangulo.height / 2);
    } else {
      alternarTemaCircular(evento.clientX, evento.clientY);
    }
  };

  const rotulo = isDark ? 'Mudar para tema claro' : 'Mudar para tema escuro';

  if (modo === 'trilha') {
    // A geometria de uma linha da lista (`w-10 min-h-11 px-3 rounded-lg`), o
    // MESMO tooltip sem biblioteca dos itens da Trilha (§3.7 do documento —
    // `invisible`/`opacity-0` é a técnica que também resolve `toBeInViewport`
    // nos testes) e o `group` que a ancora — a base da pílula tem `relative`,
    // não tem `group`.
    return (
      <button
        type="button"
        role="switch"
        aria-checked={isDark}
        aria-label={rotulo}
        onClick={aoClicar}
        className={cn(
          'group relative flex w-10 min-h-11 items-center justify-center rounded-lg px-3',
          'text-text-secondary hover:bg-surface-hover',
          'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
          className,
        )}
      >
        {isDark ? <Moon size={16} strokeWidth={2} aria-hidden /> : <Sun size={16} strokeWidth={2} aria-hidden />}
        <span
          data-dica
          aria-hidden
          className={cn(
            'pointer-events-none invisible absolute top-1/2 left-[calc(100%+4px)] z-50',
            'flex h-11 -translate-y-1/2 items-center whitespace-nowrap',
            'rounded-l-none rounded-r-lg border border-l-0 border-border-glass-strong',
            'bg-surface-strong px-3 text-[13px] text-text-primary shadow-glass-sm',
            'opacity-0 transition-opacity duration-[var(--duration-fast)] ease-glass',
            'group-hover:visible group-hover:opacity-100',
            'group-focus-visible:visible group-focus-visible:opacity-100',
            'motion-reduce:transition-none',
          )}
        >
          {rotulo}
        </span>
      </button>
    );
  }

  return (
    <button
      type="button"
      role="switch"
      aria-checked={isDark}
      aria-label={rotulo}
      onClick={aoClicar}
      className={cn(
        'relative inline-flex h-9 w-[60px] shrink-0 items-center rounded-pill border border-border-glass',
        'bg-surface px-1 shadow-glass-sm',
        'transition-colors duration-[var(--duration-base)] ease-glass',
        'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
        className,
      )}
    >
      <span
        className={cn(
          'flex h-7 w-7 items-center justify-center rounded-pill',
          'bg-accent-strong text-accent-contrast shadow-glass-sm',
          'transition-transform duration-[var(--duration-base)] ease-glass',
          isDark ? 'translate-x-[26px]' : 'translate-x-0',
        )}
      >
        {isDark ? <Moon size={15} strokeWidth={2} aria-hidden /> : <Sun size={15} strokeWidth={2} aria-hidden />}
      </span>
    </button>
  );
}
