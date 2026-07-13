import { useEffect, useState } from 'react';
import { Download, X } from 'lucide-react';
import { cn } from './utils';

/** Evento não-padrão do Chrome/Android para instalação (A2HS). */
type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
};

const CHAVE_DISPENSADO = 'a2hs-dispensado';

/**
 * Banner discreto de "Instalar o app". Aparece só quando o navegador dispara
 * `beforeinstallprompt` (Android/Chrome, e não já instalado) e o usuário não o
 * dispensou nesta sessão. Toca no botão → abre o prompt nativo de instalação.
 */
export function InstallPrompt() {
  const [evento, setEvento] = useState<BeforeInstallPromptEvent | null>(null);
  const [dispensado, setDispensado] = useState(
    () => typeof sessionStorage !== 'undefined' && sessionStorage.getItem(CHAVE_DISPENSADO) === '1',
  );

  useEffect(() => {
    function onBeforeInstall(e: Event) {
      e.preventDefault(); // impede o mini-infobar; controlamos o momento
      setEvento(e as BeforeInstallPromptEvent);
    }
    function onInstalado() {
      setEvento(null);
    }
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalado);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalado);
    };
  }, []);

  if (!evento || dispensado) return null;

  async function instalar() {
    if (!evento) return;
    await evento.prompt();
    await evento.userChoice.catch(() => undefined);
    setEvento(null);
  }

  function dispensar() {
    sessionStorage.setItem(CHAVE_DISPENSADO, '1');
    setDispensado(true);
  }

  return (
    <div
      className={cn(
        'fixed inset-x-4 bottom-[calc(6.5rem_+_env(safe-area-inset-bottom))] z-40 mx-auto flex max-w-md items-center gap-3',
        'rounded-glass border border-border-glass bg-surface-strong p-3 shadow-glass-lg backdrop-blur-2xl',
        'lg:inset-x-auto lg:bottom-6 lg:left-6',
      )}
      role="dialog"
      aria-label="Instalar o aplicativo"
    >
      <span className="flex size-10 shrink-0 items-center justify-center rounded-glass-sm bg-accent-soft text-accent-strong">
        <Download size={20} strokeWidth={2} aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-text-primary">Instalar o app</p>
        <p className="truncate text-xs text-text-muted">Acesso rápido e uso offline.</p>
      </div>
      <button
        type="button"
        onClick={instalar}
        className={cn(
          'shrink-0 rounded-pill bg-accent-strong px-3.5 py-2 text-sm font-medium text-accent-contrast shadow-accent-glow',
          'transition-[filter,transform] duration-[var(--duration-fast)] ease-glass hover:brightness-110 active:scale-95',
          'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
        )}
      >
        Instalar
      </button>
      <button
        type="button"
        onClick={dispensar}
        aria-label="Dispensar"
        className={cn(
          'flex size-8 shrink-0 items-center justify-center rounded-pill text-text-muted',
          'transition-colors duration-[var(--duration-fast)] ease-glass hover:bg-surface-hover hover:text-text-primary',
          'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
        )}
      >
        <X size={16} strokeWidth={2} aria-hidden />
      </button>
    </div>
  );
}
