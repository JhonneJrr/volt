/** @jsxImportSource react */
// Ver o comentário em `components/ui/movimento.tsx` (D-P6): sem esta
// anotação, o `.tsx` renderiza com o JSX-runtime FALSO do próprio Playwright.
// Precisa daqui a partir da Task 12, primeira que renderiza este componente em
// Node via `renderizar()` (dentro de `BlocoDoPainel`).
export interface RotuloDeMicroprocessoProps {
  /** O número do Mapa de Processos, ex.: `2.4` ou `12.1–12.3`. */
  codigo: string;
  texto: string;
  /** `chip`: o código numa etiqueta e sem o fio (o cabeçalho de bloco do Painel). */
  variante?: 'linha' | 'chip';
}

/**
 * O rótulo micro que indexa cada bloco do Volt Empresa pelo microprocesso que
 * ele atende (`docs/MAPA-DE-PROCESSOS.md`) — Fase C, Task 6.
 *
 * Substitui as SETE cópias locais da função `Eyebrow` que existiam desde a
 * Onda B. A duplicação era decisão registrada de uma fase encerrada; a partir
 * daqui o formato — parênteses no código, 9.5px, `tracking-[0.16em]` — é
 * vocabulário entre telas, e sete cópias divergiriam na primeira mudança.
 *
 * ⚠️ A COR é `text-text-muted` e não muda: `contraste-tokens.spec.ts` mede
 * este rótulo sobre `bg-base` exigindo 4,5:1. Mexer na cor aqui repinta a
 * medição do app inteiro.
 */
export function RotuloDeMicroprocesso({ codigo, texto, variante = 'linha' }: RotuloDeMicroprocessoProps) {
  return (
    <div
      data-testid="rotulo-microprocesso"
      className={`num font-dado flex items-center gap-2 text-[9.5px] font-semibold text-text-muted uppercase ${
        variante === 'chip' ? 'tracking-[0.12em]' : 'tracking-[0.16em]'
      }`}
    >
      {/* Espaço explícito (nó de texto), não só o `gap-2` do flex: o
          `gap` é geometria visual, não caractere -- `textContent` juntaria
          "(2.4)resultado" sem ele, e é textContent que testes e leitores de
          tela enxergam. */}
      <span className={variante === 'chip' ? 'rounded-[4px] bg-accent-soft px-1.5 py-px text-accent-strong' : 'text-accent-strong'}>({codigo})</span>{' '}
      <span>{texto}</span>
      {variante === 'linha' ? <span aria-hidden className="h-px flex-1 bg-border-glass" /> : null}
    </div>
  );
}
