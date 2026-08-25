import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { cn } from '../../../components/ui';
import { formatBRL, formatData, parseValorBRL } from '../../../lib/format';

export interface CelulaEditavelProps {
  /** Valor CRU (não formatado): reais em texto p/ `dinheiro` (ex.: "50.5"),
   *  ISO p/ `data` (ex.: "2026-08-24"), texto puro p/ `texto`. */
  valor: string;
  formato: 'texto' | 'dinheiro' | 'data';
  /** Chamado só se o valor mudou. Recebe o novo valor no mesmo formato CRU
   *  de `valor` — quem consome converte para o input do hook. */
  aoGravar: (novo: string) => void;
  /** aria-label do controle (display e input). */
  rotulo: string;
}

/** Texto exibido quando a célula NÃO está em edição. */
function exibir(valor: string, formato: CelulaEditavelProps['formato']): string {
  if (formato === 'dinheiro') {
    const n = Number(valor);
    return Number.isFinite(n) ? formatBRL(n) : valor;
  }
  if (formato === 'data') {
    return valor ? formatData(valor) : '';
  }
  return valor;
}

/** Valor inicial do `<input>` ao entrar em edição — "o valor cru". */
function paraEdicao(valor: string, formato: CelulaEditavelProps['formato']): string {
  if (formato === 'dinheiro') {
    const n = Number(valor);
    return Number.isFinite(n) ? n.toFixed(2).replace('.', ',') : valor;
  }
  return valor; // texto: já é cru. data: `<input type="date">` usa ISO direto.
}

/**
 * Célula de texto/dinheiro/data que vira `<input>` ao clique (Task 3, Volt
 * Empresa — spec §5). Genérica e reutilizável: não conhece "lançamento",
 * "descrição" nem nenhum domínio — só um valor cru, um formato de
 * exibição/edição e um callback.
 *
 * Regras (brief): Enter grava (só se mudou), Esc cancela, **blur cancela** —
 * decisão conservadora do brief: "gravar é gesto explícito", não um efeito
 * colateral de clicar fora. `gravouRef` existe porque `setEditando(false)`
 * dentro de `gravar()` desmonta o `<input>`, o que pode disparar `onBlur`
 * depois — sem a flag, esse blur cancelaria uma gravação que já aconteceu
 * (não gravaria de novo, mas o efeito colateral seria inofensivo mesmo
 * assim; a flag deixa a intenção explícita em vez de depender de timing do
 * DOM).
 */
export function CelulaEditavel({ valor, formato, aoGravar, rotulo }: CelulaEditavelProps) {
  const [editando, setEditando] = useState(false);
  const [rascunho, setRascunho] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const gravouRef = useRef(false);

  useEffect(() => {
    if (!editando) return;
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [editando]);

  function iniciar() {
    setRascunho(paraEdicao(valor, formato));
    gravouRef.current = false;
    setEditando(true);
  }

  function cancelar() {
    setEditando(false);
  }

  function gravar() {
    gravouRef.current = true;
    setEditando(false);

    if (formato === 'dinheiro') {
      const n = parseValorBRL(rascunho);
      if (!Number.isFinite(n)) return; // entrada inválida — não grava lixo.
      const arredondado = Math.round(n * 100) / 100;
      if (arredondado === Number(valor)) return; // não mudou.
      aoGravar(String(arredondado));
      return;
    }

    if (rascunho === valor) return; // não mudou.
    aoGravar(rascunho);
  }

  function aoTeclar(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter') {
      e.preventDefault();
      gravar();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      cancelar();
    }
  }

  function aoPerderFoco() {
    if (!gravouRef.current) cancelar();
  }

  if (editando) {
    return (
      <input
        ref={inputRef}
        type={formato === 'data' ? 'date' : 'text'}
        aria-label={rotulo}
        value={rascunho}
        onChange={(e) => setRascunho(e.target.value)}
        onKeyDown={aoTeclar}
        onBlur={aoPerderFoco}
        className="h-11 w-full min-w-0 rounded-control border border-accent bg-surface px-2 text-sm text-text-primary outline-none focus:ring-2 focus:ring-accent/40"
      />
    );
  }

  return (
    <button
      type="button"
      aria-label={rotulo}
      onClick={iniciar}
      className={cn(
        'flex h-11 w-full min-w-0 items-center truncate rounded-control px-1 text-left text-inherit',
        'hover:bg-surface-hover',
        'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
      )}
    >
      {exibir(valor, formato) || <span className="text-text-muted">—</span>}
    </button>
  );
}
