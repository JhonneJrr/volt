import { formatBRLCompacto, formatPercent } from '../../../lib/format';
import type { UUID } from '../../../types';

/** Uma fatia do anel — a cor SEMPRE vem de `corDoSetor()` (de quem chama,
 * `DrePage`), nunca de posição na lista. */
export interface FatiaDoAnel {
  setorId: UUID | null;
  nome: string;
  cor: string;
  receita: number;
  /** Fração (0–1) da receita total. */
  pct: number;
}

export interface AnelPorSetorProps {
  fatias: FatiaDoAnel[];
  receitaTotal: number;
}

/* Geometria portada do canvas aprovado (quadro "Demonstrativo — escuro"). */
const CX = 72;
const CY = 72;
const RAIO = 54;
const ESPESSURA = 19;
const CIRCUNFERENCIA = 2 * Math.PI * RAIO;
/** Respiro entre fatias, em px de arco. */
const RESPIRO = 3;
/** Fatia com menos de 1% ainda recebe um traço mínimo visível — senão o
 * setor some do desenho sem sumir da legenda (Task 4, Global Constraints). */
const ARCO_MINIMO = 3;

/**
 * O anel "de onde vem a receita, por setor" (microprocesso `2.3`, Fase B
 * Task 4) — SEMPRE a receita da EMPRESA INTEIRA, nunca do setor filtrado: ele
 * responde "de onde vem a receita"; filtrá-lo mostraria uma fatia de 100%,
 * uma pergunta sem resposta.
 *
 * A cor de cada fatia é a que `fatias[i].cor` traz (sempre `corDoSetor()`, de
 * quem monta a prop) — este componente só desenha, nunca decide cor por
 * posição. `<circle>` com `strokeDasharray`/`strokeDashoffset`, dentro de um
 * `<g transform="rotate(-90 …)">` para começar às 12h, é a MESMA técnica de
 * `SerieDeResultado` (SVG sem `<text>`, rótulos em HTML por cima quando
 * precisam de tipografia real — aqui a legenda já é HTML à parte).
 */
export function AnelPorSetor({ fatias, receitaTotal }: AnelPorSetorProps) {
  let acumulado = 0;
  const arcos = fatias.map((f) => {
    const comprimentoBruto = f.pct * CIRCUNFERENCIA;
    const comprimento = Math.max(comprimentoBruto - RESPIRO, ARCO_MINIMO);
    const offset = -acumulado;
    acumulado += comprimentoBruto;
    return { ...f, comprimento, offset };
  });

  return (
    <div className="flex min-h-0 flex-1 items-center gap-4">
      <ul data-testid="dre-anel-legenda" className="flex min-w-0 flex-1 flex-col gap-2.5">
        {fatias.map((f) => (
          <li key={f.setorId ?? 'sem-setor'} className="flex items-center gap-2.5">
            <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-[2px]" style={{ background: f.cor }} />
            <span className="min-w-0 flex-1 truncate text-[12px] font-medium text-text-primary">{f.nome}</span>
            <span className="num font-dado text-[12px] font-bold text-text-primary">{formatPercent(f.pct)}</span>
          </li>
        ))}
      </ul>

      <div className="relative flex-none" style={{ width: 144, height: 144 }}>
        <svg
          data-testid="dre-anel-setores"
          role="img"
          aria-label={`Receita por setor: ${formatBRLCompacto(receitaTotal)} no total.`}
          viewBox="0 0 144 144"
          width={144}
          height={144}
        >
          <g transform={`rotate(-90 ${CX} ${CY})`} fill="none" strokeWidth={ESPESSURA} strokeLinecap="butt">
            {arcos.map((a) => (
              <circle
                key={a.setorId ?? 'sem-setor'}
                data-testid="dre-anel-fatia"
                cx={CX}
                cy={CY}
                r={RAIO}
                stroke={a.cor}
                strokeDasharray={`${a.comprimento} ${CIRCUNFERENCIA}`}
                strokeDashoffset={a.offset}
              />
            ))}
          </g>
        </svg>
        <div aria-hidden className="absolute inset-0 flex flex-col items-center justify-center gap-0.5">
          <span className="num font-dado text-[8.5px] font-semibold tracking-[0.14em] text-text-muted uppercase">
            Receita
          </span>
          <span className="num font-numero text-[15px] font-bold text-text-primary">{formatBRLCompacto(receitaTotal)}</span>
        </div>
      </div>
    </div>
  );
}
