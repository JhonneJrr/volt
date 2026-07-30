import { useEffect, useId, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { cn } from './utils';
import { Icone } from './Icone';

export type OpcaoIconeSelect = {
  value: string;
  label: string;
  /** Nome Lucide (ou emoji legado) do ícone da opção. */
  icone?: string | null;
  /** Cor de destaque do ícone (hex da entidade). */
  cor?: string | null;
};

export type IconeSelectProps = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: OpcaoIconeSelect[];
  placeholder?: string;
  error?: string;
  id?: string;
  /** Texto do aria-label quando não se quer rótulo visível. */
  'aria-label'?: string;
};

/**
 * Dropdown acessível que mostra ÍCONE + nome em cada opção — substitui o
 * `<select>` nativo, onde não é possível renderizar um componente de ícone
 * dentro de `<option>`. Implementa o padrão ARIA de listbox (botão
 * `aria-haspopup="listbox"` + `<ul role="listbox">`), com navegação por teclado
 * (setas, Home/End, Enter/Espaço, Esc), type-ahead, `aria-activedescendant` e
 * fechamento por clique fora. Estilo em vidro, coerente com o design system.
 */
export function IconeSelect({
  label,
  value,
  onChange,
  options,
  placeholder = 'Selecione…',
  error,
  id,
  'aria-label': ariaLabel,
}: IconeSelectProps) {
  const gerado = useId();
  const baseId = id ?? gerado;
  const labelId = `${baseId}-label`;
  const listaId = `${baseId}-lista`;
  const erroId = `${baseId}-erro`;
  const optId = (i: number) => `${baseId}-opt-${i}`;

  const [aberto, setAberto] = useState(false);
  const [ativo, setAtivo] = useState(0); // índice em foco visual dentro da lista
  const raizRef = useRef<HTMLDivElement>(null);
  const botaoRef = useRef<HTMLButtonElement>(null);
  const listaRef = useRef<HTMLUListElement>(null);
  const buscaRef = useRef({ termo: '', quando: 0 });

  const selecionadoIdx = options.findIndex((o) => o.value === value);
  const selecionado = selecionadoIdx >= 0 ? options[selecionadoIdx] : undefined;

  // Ao abrir, foca a opção selecionada (ou a primeira) e rola até ela.
  useEffect(() => {
    if (!aberto) return;
    const inicial = selecionadoIdx >= 0 ? selecionadoIdx : 0;
    setAtivo(inicial);
    listaRef.current?.focus();
  }, [aberto, selecionadoIdx]);

  // Rola a opção ativa para dentro da área visível.
  useEffect(() => {
    if (!aberto) return;
    const el = document.getElementById(optId(ativo));
    el?.scrollIntoView({ block: 'nearest' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ativo, aberto]);

  // Fecha ao clicar fora.
  useEffect(() => {
    if (!aberto) return;
    function onDocClick(e: MouseEvent) {
      if (!raizRef.current?.contains(e.target as Node)) setAberto(false);
    }
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [aberto]);

  function escolher(i: number) {
    const opt = options[i];
    if (!opt) return;
    onChange(opt.value);
    setAberto(false);
    botaoRef.current?.focus();
  }

  function typeAhead(tecla: string) {
    const agora = Date.now();
    const b = buscaRef.current;
    b.termo = agora - b.quando > 800 ? tecla : b.termo + tecla;
    b.quando = agora;
    const alvo = options.findIndex((o) => o.label.toLowerCase().startsWith(b.termo.toLowerCase()));
    if (alvo >= 0) setAtivo(alvo);
  }

  function onKeyDownLista(e: React.KeyboardEvent) {
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        setAtivo((i) => Math.min(i + 1, options.length - 1));
        break;
      case 'ArrowUp':
        e.preventDefault();
        setAtivo((i) => Math.max(i - 1, 0));
        break;
      case 'Home':
        e.preventDefault();
        setAtivo(0);
        break;
      case 'End':
        e.preventDefault();
        setAtivo(options.length - 1);
        break;
      case 'Enter':
      case ' ':
        e.preventDefault();
        escolher(ativo);
        break;
      case 'Escape':
        e.preventDefault();
        setAberto(false);
        botaoRef.current?.focus();
        break;
      case 'Tab':
        setAberto(false);
        break;
      default:
        if (e.key.length === 1 && !e.metaKey && !e.ctrlKey && !e.altKey) typeAhead(e.key);
    }
  }

  function onKeyDownBotao(e: React.KeyboardEvent) {
    if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      setAberto(true);
    }
  }

  return (
    <div className="flex flex-col gap-1.5" ref={raizRef}>
      {ariaLabel ? null : (
        <span id={labelId} className="text-sm font-medium text-text-secondary">
          {label}
        </span>
      )}
      <div className="relative">
        <button
          ref={botaoRef}
          type="button"
          id={baseId}
          aria-haspopup="listbox"
          aria-expanded={aberto}
          aria-labelledby={ariaLabel ? undefined : `${labelId} ${baseId}`}
          aria-label={ariaLabel}
          aria-describedby={error ? erroId : undefined}
          onClick={() => setAberto((v) => !v)}
          onKeyDown={onKeyDownBotao}
          className={cn(
            'flex h-11 w-full items-center gap-2.5 rounded-control border bg-surface px-3.5 text-left text-text-primary backdrop-blur-xl',
            'transition-[border-color,box-shadow,background-color] duration-[var(--duration-fast)] ease-glass',
            'outline-none focus-visible:bg-surface-strong focus-visible:ring-2 focus-visible:ring-accent/40',
            error
              ? 'border-negative focus-visible:border-negative'
              : 'border-border-glass focus-visible:border-accent',
          )}
        >
          {selecionado ? (
            <>
              <Icone
                nome={selecionado.icone}
                size={18}
                style={selecionado.cor ? { color: selecionado.cor } : undefined}
                className="shrink-0"
              />
              <span className="truncate">{selecionado.label}</span>
            </>
          ) : (
            <span className="truncate text-text-muted">{placeholder}</span>
          )}
          <ChevronDown
            size={18}
            aria-hidden
            className={cn(
              'ml-auto shrink-0 text-text-muted transition-transform duration-[var(--duration-fast)] ease-glass',
              aberto && 'rotate-180',
            )}
          />
        </button>

        {aberto ? (
          /* padrão ARIA APG "listbox" com aria-activedescendant — ul/li com role é o correto aqui */
          <ul
            ref={listaRef}
            id={listaId}
            // eslint-disable-next-line jsx-a11y/no-noninteractive-element-to-interactive-role
            role="listbox"
            tabIndex={-1}
            aria-labelledby={ariaLabel ? undefined : labelId}
            aria-label={ariaLabel}
            aria-activedescendant={optId(ativo)}
            onKeyDown={onKeyDownLista}
            className={cn(
              'absolute z-50 mt-1.5 max-h-64 w-full overflow-y-auto rounded-control border border-border-glass',
              'bg-surface-strong p-1.5 shadow-glass-lg backdrop-blur-2xl outline-none',
            )}
          >
            {options.map((opt, i) => {
              const escolhido = opt.value === value;
              const focado = i === ativo;
              return (
                // oxlint-disable-next-line jsx-a11y/click-events-have-key-events -- navegação por teclado é no <ul> pai (aria-activedescendant)
                <li
                  key={opt.value}
                  id={optId(i)}
                  // eslint-disable-next-line jsx-a11y/no-noninteractive-element-to-interactive-role
                  role="option"
                  aria-selected={escolhido}
                  onClick={() => escolher(i)}
                  onMouseEnter={() => setAtivo(i)}
                  className={cn(
                    'flex cursor-pointer items-center gap-2.5 rounded-glass-sm px-2.5 py-2 text-sm text-text-primary',
                    focado && 'bg-surface-hover',
                    escolhido && 'font-medium text-accent-strong',
                  )}
                >
                  <Icone
                    nome={opt.icone}
                    size={18}
                    style={opt.cor ? { color: opt.cor } : undefined}
                    className="shrink-0"
                  />
                  <span className="truncate">{opt.label}</span>
                  {escolhido ? (
                    <Check size={16} aria-hidden className="ml-auto shrink-0 text-accent-strong" />
                  ) : null}
                </li>
              );
            })}
          </ul>
        ) : null}
      </div>
      {error ? (
        <span id={erroId} className="text-sm text-negative">{error}</span>
      ) : null}
    </div>
  );
}
