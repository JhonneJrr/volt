/** @jsxImportSource react */
import { useRef } from 'react';
import { m } from 'motion/react';
import { cn } from '../../../../components/ui';
import { useApareceu } from '../../../../components/ui/useApareceu';
import { useMenosMovimento } from '../../../../components/ui/useMenosMovimento';
import { MOLA, entradaDaCascata } from '../../../../lib/movimento';
import { diaMes, formatarCentavos } from '../painel/formatacaoDoPainel';
import { ListaNavegavel } from './ListaNavegavel';

/** O viewBox do B2 (`proposta-B2.html:1830`): `S13 = { W: 420, H: 128, ML: 2, MR: 2, TOP: 12, BOT: 20 }`. */
const LARG = 420;
const ALT = 128;
const ML = 2;
const MR = 2;
const TOPO = 12;
const RODAPE = 20;
const LARGURA_DA_BARRA = 18;
const PASSO_DA_CASCATA_S13_MS = 34;

/**
 * A projeção de caixa em 13 semanas (B2, canvas `Claro-2` Caixa "(b) Projeção de
 * 13 semanas"; CSS `proposta-B2.html:481-495`; spec §6.3; `12.5`): uma barra por
 * semana (18 px), acima do zero quando o saldo projetado é positivo, abaixo
 * (vermelha) quando negativo, a linha de referência de R$ 100 mil, os rótulos S1…
 * S13 e a moldura da 1ª semana negativa. Barras por `scaleY`, uma a uma.
 */
export function Projecao13Semanas({
  semanas,
  destinoNoToque = null,
}: {
  semanas: readonly { inicio: string; saldo_cent: number }[];
  destinoNoToque?: string | null;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const apareceu = useApareceu(ref);
  const menos = useMenosMovimento();
  const saldos = semanas.map((s) => s.saldo_cent / 100);
  const maximo = Math.max(0, ...saldos) * 1.05;
  const minimo = Math.min(0, ...saldos) * 1.1;
  const alturaUtil = ALT - TOPO - RODAPE;
  const k = maximo - minimo > 0 ? alturaUtil / (maximo - minimo) : 0;
  const y0 = TOPO + maximo * k;
  const coluna = (LARG - ML - MR) / Math.max(1, semanas.length);
  const referencia = y0 - 100_000 * k;
  const primeiraNegativa = saldos.findIndex((s) => s < 0);
  const nomes = semanas.map((s) => `Semana de ${diaMes(s.inicio)}: saldo projetado ${formatarCentavos(s.saldo_cent)}`);
  return (
    <ListaNavegavel rotulo="Projeção de caixa em 13 semanas" nomes={nomes} destinoNoToque={destinoNoToque}>
      {({ ativo, aoApontar }) => (
        <div ref={ref} data-grafico="projecao-13-semanas" className={cn('s13', ativo !== null && 'mirando')}>
          <svg viewBox={`0 0 ${LARG} ${ALT}`} role="img" aria-label="Saldo projetado ao fim de cada uma das próximas 13 semanas.">
            {referencia > TOPO && referencia < y0 ? (
              <>
                <line className="sg sg0" x1="0" x2={LARG} y1={referencia} y2={referencia} />
                <text className="st" x={LARG} y={referencia - 4} textAnchor="end">
                  R$ 100 mil
                </text>
              </>
            ) : null}
            <g className="sbs">
              {saldos.map((v, i) => {
                const neg = v < 0;
                const h = Math.max(1, Math.abs(v) * k);
                const entrada = entradaDaCascata(menos, 140 + i * PASSO_DA_CASCATA_S13_MS);
                return (
                  <m.rect
                    key={semanas[i]!.inicio}
                    className={cn('sb', neg && 'neg', ativo === i && 'foco')}
                    x={ML + i * coluna + (coluna - LARGURA_DA_BARRA) / 2}
                    y={neg ? y0 : y0 - h}
                    width={LARGURA_DA_BARRA}
                    height={h}
                    rx="1.5"
                    style={{ transformBox: 'fill-box', transformOrigin: neg ? '50% 0%' : '50% 100%' }}
                    initial={entrada.pularEntrada ? false : { scaleY: 0 }}
                    animate={{ scaleY: apareceu || menos ? 1 : 0 }}
                    transition={{ ...MOLA, delay: entrada.atrasoMs / 1000 }}
                    onPointerEnter={(e) => {
                      if (e.pointerType !== 'touch') aoApontar(i);
                    }}
                    onPointerLeave={() => aoApontar(null)}
                  />
                );
              })}
            </g>
            <line className="s0" x1="0" x2={LARG} y1={y0} y2={y0} />
            <g className="sts">
              {saldos.map((_, i) => (
                <text
                  key={i}
                  className={cn('st', i === primeiraNegativa && 'neg', ativo === i && 'foco')}
                  x={ML + i * coluna + coluna / 2}
                  y={ALT - 5}
                  textAnchor="middle"
                >
                  S{i + 1}
                </text>
              ))}
            </g>
            {primeiraNegativa >= 0 ? (
              <rect
                className="smk"
                rx="2"
                width={LARGURA_DA_BARRA + 8}
                x={ML + primeiraNegativa * coluna + (coluna - LARGURA_DA_BARRA) / 2 - 4}
                y={y0 - 4}
                height={Math.max(1, Math.abs(saldos[primeiraNegativa]!) * k) + 8}
              />
            ) : null}
          </svg>
        </div>
      )}
    </ListaNavegavel>
  );
}
