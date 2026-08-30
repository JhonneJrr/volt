import { useEffect, useId, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '../../../components/ui/utils';
import { corDoSetor } from '../hierarquia/corDoSetor';
import type { Setor } from '../../../lib/services/hierarquia';
import type { UUID } from '../../../types';

export interface ControlesDaDreProps {
  setores: Setor[];
  /** `null` = "Todos os setores". */
  setorId: UUID | null;
  aoMudarSetor: (setorId: UUID | null) => void;
}

interface OpcaoDeSetor {
  id: UUID | null;
  nome: string;
  cor: string;
}

/**
 * A faixa de controles da DRE (microprocesso `2.3`, Fase B) — criada aqui na
 * Task 4 com só o filtro de setor; a Task 6 completa com o alternador de
 * visão (Demonstrativo/Matriz), o "vs. mês" e o CSV, que o canvas já desenha
 * na mesma faixa.
 *
 * O filtro é botão + listbox no padrão ARIA APG (`aria-activedescendant`,
 * roving via `<ul tabIndex={-1}>`) — a MESMA técnica de `IconeSelect`
 * (`components/ui/IconeSelect.tsx`), mas não é reaproveitado: `IconeSelect`
 * SEMPRE desenha um `<span>` de rótulo persistente e visível acima do
 * controle (ex.: "Setor"), e o canvas pede um chip compacto, sem esse
 * rótulo — só a bolinha de cor + o valor + o chevron, na faixa de controles.
 * (`IconeSelect` já é dinâmico no nome acessível quando usado sem
 * `aria-label` — via `aria-labelledby`, que inclui o próprio texto do botão;
 * a razão de não reaproveitar é o rótulo fixo obrigatório, não isso.)
 *
 * A escolha NÃO é lembrada em `localStorage` — só a visão é (Task 6); o setor
 * em foco é uma pergunta do momento, nunca um estado que sobrevive à troca de
 * mês ou de aba.
 */
export function ControlesDaDre({ setores, setorId, aoMudarSetor }: ControlesDaDreProps) {
  const baseId = useId();
  const listaId = `${baseId}-lista`;
  const optId = (i: number) => `${baseId}-opt-${i}`;

  const opcoes: OpcaoDeSetor[] = [
    { id: null, nome: 'Todos os setores', cor: 'var(--color-accent)' },
    ...setores.map((s) => ({ id: s.id, nome: s.nome, cor: corDoSetor(s) })),
  ];
  const selecionadoIdx = Math.max(
    0,
    opcoes.findIndex((o) => o.id === setorId),
  );
  const selecionado = opcoes[selecionadoIdx]!;

  const [aberto, setAberto] = useState(false);
  const [ativo, setAtivo] = useState(selecionadoIdx);
  const raizRef = useRef<HTMLDivElement>(null);
  const botaoRef = useRef<HTMLButtonElement>(null);
  const listaRef = useRef<HTMLUListElement>(null);

  // Ao abrir, foca a opção selecionada e leva o foco pra lista (mesmo padrão de `IconeSelect`).
  useEffect(() => {
    if (!aberto) return;
    setAtivo(selecionadoIdx);
    listaRef.current?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberto]);

  // Fecha ao clicar fora.
  useEffect(() => {
    if (!aberto) return;
    function aoClicarFora(e: MouseEvent) {
      if (!raizRef.current?.contains(e.target as Node)) setAberto(false);
    }
    document.addEventListener('mousedown', aoClicarFora);
    return () => document.removeEventListener('mousedown', aoClicarFora);
  }, [aberto]);

  function escolher(i: number) {
    const opt = opcoes[i];
    if (!opt) return;
    aoMudarSetor(opt.id);
    setAberto(false);
    botaoRef.current?.focus();
  }

  function onKeyDownBotao(e: KeyboardEvent<HTMLButtonElement>) {
    if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      setAberto(true);
    }
  }

  function onKeyDownLista(e: KeyboardEvent<HTMLUListElement>) {
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        setAtivo((i) => Math.min(i + 1, opcoes.length - 1));
        break;
      case 'ArrowUp':
        e.preventDefault();
        setAtivo((i) => Math.max(i - 1, 0));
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
        break;
    }
  }

  return (
    <div className="relative inline-flex" ref={raizRef}>
      <button
        ref={botaoRef}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={aberto}
        aria-controls={listaId}
        onClick={() => setAberto((v) => !v)}
        onKeyDown={onKeyDownBotao}
        className={cn(
          // `min-h-11` = o piso de 44px do dedo, que a altura visual de 34px
          // (o chip do canvas) não alcança sozinha -- mesmo conserto de
          // `CategoriasDoSetor.tsx` (`renderGatilho`): `min-height` e
          // `height` são propriedades DIFERENTES, a maior vence na caixa, e
          // `cn()` deste projeto não faz merge (é `join(' ')` puro), então
          // as duas classes convivem sem conflito.
          'flex h-[34px] min-h-11 items-center gap-2 rounded-control border border-border-glass bg-surface px-3',
          'text-xs font-semibold text-text-primary outline-none',
          'transition-[border-color,box-shadow,background-color] duration-[var(--duration-fast)] ease-glass motion-reduce:transition-none',
          'focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/40',
        )}
      >
        <span aria-hidden className="h-3.5 w-1 shrink-0 rounded-full" style={{ background: selecionado.cor }} />
        <span className="max-w-[160px] truncate">{selecionado.nome}</span>
        <ChevronDown
          aria-hidden
          size={13}
          className={cn(
            'shrink-0 text-text-muted transition-transform duration-[var(--duration-fast)] motion-reduce:transition-none',
            aberto && 'rotate-180',
          )}
        />
      </button>

      {aberto ? (
        // padrão ARIA APG "listbox" com aria-activedescendant — ul/li com role é o correto aqui
        <ul
          ref={listaRef}
          id={listaId}
          // eslint-disable-next-line jsx-a11y/no-noninteractive-element-to-interactive-role
          role="listbox"
          tabIndex={-1}
          aria-label="Setor"
          aria-activedescendant={optId(ativo)}
          onKeyDown={onKeyDownLista}
          className={cn(
            'absolute top-full left-0 z-50 mt-1.5 max-h-64 min-w-full overflow-y-auto rounded-control border border-border-glass whitespace-nowrap',
            'bg-surface-strong p-1.5 shadow-glass-lg outline-none',
          )}
        >
          {opcoes.map((opt, i) => {
            const escolhido = opt.id === setorId;
            const focado = i === ativo;
            return (
              // oxlint-disable-next-line jsx-a11y/click-events-have-key-events -- navegação por teclado é no <ul> pai (aria-activedescendant)
              <li
                key={opt.id ?? 'todos'}
                id={optId(i)}
                // eslint-disable-next-line jsx-a11y/no-noninteractive-element-to-interactive-role
                role="option"
                aria-selected={escolhido}
                onClick={() => escolher(i)}
                onMouseEnter={() => setAtivo(i)}
                className={cn(
                  'flex cursor-pointer items-center gap-2.5 rounded-glass-sm px-2.5 py-2 text-sm text-text-primary',
                  focado && 'bg-surface-hover',
                  escolhido && 'font-semibold text-accent-strong',
                )}
              >
                <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: opt.cor }} />
                {opt.nome}
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
