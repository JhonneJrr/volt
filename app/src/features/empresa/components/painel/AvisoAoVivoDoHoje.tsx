/** @jsxImportSource react */
// Ver o comentário em `components/ui/movimento.tsx` (D-P6): sem esta
// anotação, o `.tsx` renderiza com o JSX-runtime FALSO do próprio Playwright.

/**
 * A ÚNICA região viva da faixa (spec §8.6): fora da vista, educada, atômica.
 * Fala só o que `mensagemAoVivo` devolve — vazio na primeira carga, na troca
 * de mês e quando nada mudou.
 */
export function AvisoAoVivoDoHoje({ mensagem }: { mensagem: string }) {
  return (
    <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">
      {mensagem}
    </div>
  );
}
