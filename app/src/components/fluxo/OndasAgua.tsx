import type { EstadoAgua, NivelAgua } from '../../lib/fluxo';

/** Cor da onda de cima por estado — a de baixo é sempre a positiva esmaecida. */
const COR_POR_ESTADO: Record<EstadoAgua, string> = {
  neutro: 'var(--agua-2)',
  normal: 'var(--agua-1)',
  alerta: 'var(--agua-alerta)',
  excedido: 'var(--agua-excedida)',
};

const CAMINHO_A =
  'M0,16 C40,8 80,24 140,16 C200,8 240,24 280,16 C320,8 360,24 420,16 C480,8 520,24 560,16 L560,120 L0,120 Z';
const CAMINHO_B =
  'M0,20 C50,12 90,28 150,20 C210,12 250,28 290,20 C330,12 370,28 430,20 C490,12 530,28 560,20 L560,120 L0,120 Z';

/**
 * As duas ondas do Reservatório. A altura do bloco é o nível; as ondas deslizam
 * em velocidades diferentes para dar sensação de líquido.
 *
 * `motion-reduce:animate-none` respeita quem pediu menos movimento — a água
 * continua no nível certo, só para de ondular.
 */
export function OndasAgua({ nivel }: { nivel: NivelAgua }) {
  return (
    <div
      aria-hidden
      className="absolute inset-x-0 bottom-0 transition-[height] duration-[900ms] ease-glass motion-reduce:transition-none"
      style={{ height: `${nivel.fracao * 100}%`, filter: 'var(--agua-brilho)' }}
    >
      <div className="absolute left-0 h-full w-[200%] animate-[ondular_7s_linear_infinite] motion-reduce:animate-none">
        <svg viewBox="0 0 560 120" preserveAspectRatio="none" className="h-full w-full">
          <path d={CAMINHO_A} fill={COR_POR_ESTADO[nivel.estado]} />
        </svg>
      </div>
      <div className="absolute left-0 top-[5px] h-full w-[200%] opacity-60 animate-[ondular_11s_linear_infinite_reverse] motion-reduce:animate-none">
        <svg viewBox="0 0 560 120" preserveAspectRatio="none" className="h-full w-full">
          <path d={CAMINHO_B} fill="var(--agua-2)" />
        </svg>
      </div>
    </div>
  );
}
