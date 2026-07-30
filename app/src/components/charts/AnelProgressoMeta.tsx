import { cn } from '../ui/utils';
import { formatBRL, formatBRLSemCentavos } from '../../lib/format';

export type AnelProgressoMetaProps = {
  /** Valor já acumulado na meta (soma dos aportes, R$). */
  valorAtual: number;
  /** Valor-alvo da meta (R$). */
  valorAlvo: number;
  /** Cor de identificação da meta (hex ou var CSS). Padrão: cor de destaque. */
  cor?: string;
  /** Diâmetro do anel em px. Padrão: 160. */
  tamanho?: number;
  /**
   * Sobrepõe o cálculo interno de "concluída" (valorAtual >= valorAlvo). Uma
   * meta REABERTA pelo dono está acima do alvo e mesmo assim não é concluída —
   * sem este override o anel ficaria verde escrito "Concluída" e o botão
   * Reabrir pareceria quebrado.
   */
  concluida?: boolean;
  className?: string;
};

/**
 * Anel de progresso circular de uma meta.
 *
 * SVG puro (não Recharts): é um único valor num único arco, e precisamos de
 * texto rico centralizado, cap arredondado e controle exato do traço. Um
 * `RadialBarChart` traria um `ResponsiveContainer` inteiro e ainda dificultaria
 * o overlay central — SVG com `stroke-dasharray` é mais leve, nítido e simples.
 *
 * - % concluída preenchendo o anel; valor "R$ x / R$ y" no centro.
 * - Ao atingir 100%+, entra no estado "concluída": anel cheio em cor positive
 *   com selo de check — nunca depende só da cor (há o texto "Concluída").
 * - Trilha desenhada com a própria cor da meta em baixa opacidade, garantindo
 *   contraste sobre o vidro tanto no tema claro quanto no escuro.
 * - Acessível: `role="progressbar"` com `aria-valuenow/min/max` e `aria-valuetext`.
 */
export function AnelProgressoMeta({
  valorAtual,
  valorAlvo,
  cor = 'var(--color-accent)',
  tamanho = 160,
  concluida: concluidaProp,
  className,
}: AnelProgressoMetaProps) {
  const fracao = valorAlvo > 0 ? valorAtual / valorAlvo : 0;
  const concluida = concluidaProp ?? (valorAlvo > 0 && valorAtual >= valorAlvo);
  const preenchimento = Math.max(0, Math.min(fracao, 1));
  const percentInteiro = Math.round(fracao * 100);

  const corProgresso = concluida ? 'var(--color-positive)' : cor;

  const traco = Math.max(8, Math.round(tamanho * 0.09));
  const raio = (tamanho - traco) / 2;
  const circunferencia = 2 * Math.PI * raio;
  const offset = circunferencia * (1 - preenchimento);

  const valueText = `${formatBRL(valorAtual)} de ${formatBRL(valorAlvo)} (${percentInteiro}%${
    concluida ? ', concluída' : ''
  })`;

  // Fontes proporcionais ao tamanho, para o anel escalar bem em card e hero.
  const fonteDestaque = Math.round(tamanho * 0.2);
  const fonteValores = Math.max(10, Math.round(tamanho * 0.078));

  return (
    <div
      role="progressbar"
      aria-label="Progresso da meta"
      aria-valuenow={percentInteiro}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuetext={valueText}
      className={cn('relative inline-flex shrink-0 items-center justify-center', className)}
      style={{ width: tamanho, height: tamanho }}
    >
      <svg
        width={tamanho}
        height={tamanho}
        viewBox={`0 0 ${tamanho} ${tamanho}`}
        aria-hidden
        className="-rotate-90"
      >
        {/* Trilha: cor da meta esmaecida — legível sobre vidro claro e escuro. */}
        <circle
          cx={tamanho / 2}
          cy={tamanho / 2}
          r={raio}
          fill="none"
          stroke={corProgresso}
          strokeOpacity={0.18}
          strokeWidth={traco}
        />
        {/* Arco de progresso. */}
        <circle
          cx={tamanho / 2}
          cy={tamanho / 2}
          r={raio}
          fill="none"
          stroke={corProgresso}
          strokeWidth={traco}
          strokeLinecap="round"
          strokeDasharray={circunferencia}
          strokeDashoffset={offset}
          className="transition-[stroke-dashoffset] duration-[var(--duration-slow)] ease-glass"
        />
      </svg>

      {/* Overlay central (não gira com o SVG). */}
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
        {concluida ? (
          <span
            aria-hidden
            className="flex items-center justify-center rounded-full text-positive"
            style={{
              width: fonteDestaque,
              height: fonteDestaque,
              backgroundColor: 'var(--color-positive-soft)',
            }}
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={3}
              strokeLinecap="round"
              strokeLinejoin="round"
              style={{ width: fonteDestaque * 0.62, height: fonteDestaque * 0.62 }}
            >
              <path d="M20 6 9 17l-5-5" />
            </svg>
          </span>
        ) : (
          <span
            className="font-bold leading-none tabular-nums text-text-primary"
            style={{ fontSize: fonteDestaque }}
          >
            {percentInteiro}%
          </span>
        )}

        <span
          className={cn(
            'font-semibold leading-tight',
            concluida ? 'mt-1 text-positive' : 'mt-1.5 text-text-secondary',
          )}
          style={{ fontSize: fonteValores }}
        >
          {concluida ? 'Concluída' : formatBRLSemCentavos(valorAtual)}
        </span>
        {!concluida ? (
          <span
            className="leading-tight tabular-nums text-text-muted"
            style={{ fontSize: fonteValores }}
          >
            de {formatBRLSemCentavos(valorAlvo)}
          </span>
        ) : (
          <span
            className="mt-0.5 leading-tight tabular-nums text-text-muted"
            style={{ fontSize: fonteValores }}
          >
            {formatBRLSemCentavos(valorAtual)}
          </span>
        )}
      </div>
    </div>
  );
}
