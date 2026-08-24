import { useEffect } from 'react';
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
}

export function ToggleTemaEmpresa({ className }: ToggleTemaEmpresaProps = {}) {
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === 'dark';

  useEffect(() => {
    registrarMudarTema(toggleTheme);
  }, [toggleTheme]);

  return (
    <button
      type="button"
      role="switch"
      aria-checked={isDark}
      aria-label={isDark ? 'Mudar para tema claro' : 'Mudar para tema escuro'}
      onClick={(evento) => alternarTemaCircular(evento.clientX, evento.clientY)}
      onKeyDown={(evento) => {
        if (evento.key !== 'Enter' && evento.key !== ' ') return;
        // O clique nativo do <button> já dispara pelo Enter/Espaço — evita
        // disparar a troca duas vezes; só usamos este handler para calcular
        // o ponto de origem quando o acionamento veio do teclado (sem
        // coordenadas de clique), usando o centro do próprio botão.
        evento.preventDefault();
        const retangulo = evento.currentTarget.getBoundingClientRect();
        alternarTemaCircular(retangulo.left + retangulo.width / 2, retangulo.top + retangulo.height / 2);
      }}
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
