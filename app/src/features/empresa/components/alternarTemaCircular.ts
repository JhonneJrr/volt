import { flushSync } from 'react-dom';

/**
 * `alternarTemaCircular(x, y)` — replica a função `flipTheme` do protótipo v4
 * (`prototipo-funcional/index.html:485-492`): com a View Transitions API
 * disponível E sem `prefers-reduced-motion`, a troca de tema anima um
 * `clipPath: circle()` crescendo a partir do ponto de origem (o clique, ou o
 * centro do botão quando acionado pelo teclado); senão, é só a troca — sem
 * nenhuma animação.
 *
 * Vive num arquivo `.ts` próprio (sem JSX), separado de `ToggleTemaEmpresa.tsx`
 * (que reexporta esta função para a Task 11, a paleta de comandos, que dispara
 * a troca a partir do centro da tela) pelo mesmo motivo de
 * `lib/espacoAtivoContexto.ts`: um arquivo que exporta componente não deve
 * exportar mais nada, para não somar avisos `react(only-export-components)`
 * ao baseline do lint.
 */

let mudarTemaGlobal: (() => void) | null = null;

/** Injetado por `ToggleTemaEmpresa` ao montar — o hook `useTheme()` mora lá. */
export function registrarMudarTema(mudarTema: () => void): void {
  mudarTemaGlobal = mudarTema;
}

export function alternarTemaCircular(x: number, y: number): void {
  const mudarTema = mudarTemaGlobal;
  if (mudarTema === null) return;

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!document.startViewTransition || reducedMotion) {
    mudarTema();
    return;
  }

  const root = document.documentElement;
  // `flushSync`: sem isto, o `setState` de `toggleTheme` fica pendente no
  // fim do callback (React 19 batching) e o navegador tira a "foto nova" da
  // transição ainda com o tema antigo na tela — a animação clareia/escurece
  // do jeito errado, ou simplesmente não muda nada visível.
  const transicao = document.startViewTransition(() => flushSync(() => mudarTema()));
  transicao.ready
    .then(() => {
      const raio = Math.hypot(
        Math.max(x, window.innerWidth - x),
        Math.max(y, window.innerHeight - y),
      );
      root.animate(
        { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${raio}px at ${x}px ${y}px)`] },
        { duration: 480, easing: 'ease-in', pseudoElement: '::view-transition-new(root)' },
      );
    })
    .catch(() => {}); // `ready` pode rejeitar (transição abandonada) — não é erro para o usuário.
}
