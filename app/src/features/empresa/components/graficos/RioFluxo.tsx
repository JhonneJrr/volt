/** @jsxImportSource react */
// Ver o comentário em `components/ui/movimento.tsx` (D-P6): sem esta
// anotação, o `.tsx` renderiza com o JSX-runtime FALSO do próprio Playwright.
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { animate } from 'motion/react';
import { montarSerieDoRio, type PontoMensal } from '../../../../lib/agregacao';
import { formatBRL, formatBRLCompacto } from '../../../../lib/format';
import { DURACAO } from '../../../../lib/movimento';
import { ChartTooltipRow, ChartTooltipShell } from '../../../../components/charts/ChartTooltip';
import { useApareceu } from '../../../../components/ui/useApareceu';
import { useMenosMovimento } from '../../../../components/ui/useMenosMovimento';
import { cn } from '../../../../components/ui';
import { BASE, H, MARGEM_DIR, MARGEM_ESQ, W, geometriaDoRio, interpolarSerie, suavizar } from './geometriaDoRio';
import { useMiraDeTeclado } from './miraDeTeclado';
import { ParticulasDoRio } from './ParticulasDoRio';

export interface RioFluxoProps {
  serie: PontoMensal[];
  /**
   * O 7º "mês" tracejado (forecast aritmético, Task 7 antiga): o MESMO mês do
   * último ponto, estendido pelo que ainda falta receber/pagar. Ausente: seis
   * pontos, geometria idêntica.
   */
  projecao?: { entradas: number; saidas: number };
  /** Painel novo (§8.3): o bloco recolhido pausa as partículas. */
  pausado?: boolean;
  /** D29: no toque não há mira -- tocar abre este destino. */
  destinoNoToque?: string | null;
  /** A mira fixa `ATÉ dd/mm` no último ponto real (só no mês corrente). */
  ate?: string;
}

function chaveDaSerie(s: readonly PontoMensal[]): string {
  return s.map((p) => `${p.mesRef}:${p.entradas}:${p.saidas}`).join('|');
}

/**
 * "RioFluxo" -- o gráfico borboleta do fluxo de caixa mensal: entradas sobem
 * acima da linha de base, saídas descem, com a linha pontilhada de saldo. A
 * geometria é a do protótipo v4, agora em `geometriaDoRio.ts`.
 *
 * Painel novo (spec 2026-09-26-painel-novo §8.3; D9, D29): a troca de dado
 * INTERPOLA a curva (morph); a primeira aparição revela a curva por uma
 * varredura; a mira segue o ponteiro e, no teclado, as setas percorrem os
 * meses (`role="listbox"`); as partículas correm em canvas, entradas para a
 * direita e saídas para a esquerda. No toque, tocar abre o módulo.
 *
 * Acessibilidade: `role="img"` com `aria-label` descritivo e a tabela
 * `sr-only` com os valores exatos (a alternativa textual, §8.6).
 */
export function RioFluxo({ serie, projecao, pausado = false, destinoNoToque = null, ate }: RioFluxoProps) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const menos = useMenosMovimento();
  const navegar = useNavigate();
  const caixa = useRef<HTMLDivElement>(null);
  const apareceu = useApareceu(caixa);

  //  `projecao` ausente => a série é a de sempre, sem 7º ponto.
  const emProjecao = projecao !== undefined && serie.length > 0;
  const serieAlvo = useMemo(() => montarSerieDoRio(serie, projecao ?? null), [serie, projecao]);
  const chaveAlvo = chaveDaSerie(serieAlvo);

  //  O morph: a série EXIBIDA persegue a série alvo.
  const [exibida, setExibida] = useState<PontoMensal[]>(serieAlvo);
  const exibidaRef = useRef(exibida);
  useEffect(() => {
    exibidaRef.current = exibida;
  }, [exibida]);
  useEffect(() => {
    const de = exibidaRef.current;
    if (menos || de.length !== serieAlvo.length) {
      setExibida(serieAlvo);
      return;
    }
    const controles = animate(0, 1, {
      duration: DURACAO.contagem / 1000,
      ease: [0.16, 1, 0.3, 1],
      onUpdate: (t) => setExibida(interpolarSerie(de, serieAlvo, t)),
    });
    return () => controles.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chaveAlvo, menos]);

  const g = useMemo(() => geometriaDoRio(exibida), [exibida]);
  const { ativo, setAtivo, aoTeclar } = useMiraDeTeclado(g.n);
  const idxProjecao = g.n - 1;
  const idxReal = emProjecao ? g.n - 2 : g.n - 1;

  if (serie.length === 0) {
    return (
      <div className="flex min-h-[180px] flex-col items-center justify-center gap-2 text-center">
        <p className="text-sm font-medium text-text-primary">Sem período para desenhar o rio</p>
        <p className="text-xs text-text-muted">A série mensal veio vazia.</p>
      </div>
    );
  }

  const X = (i: number) => g.xs[i] ?? MARGEM_ESQ;
  const areaE = `${suavizar(g.pe)} L${X(g.n - 1)},${BASE} L${X(0)},${BASE} Z`;
  const areaS = `${suavizar(g.ps)} L${X(g.n - 1)},${BASE} L${X(0)},${BASE} Z`;
  const peReais = emProjecao ? g.pe.slice(0, -1) : g.pe;
  const peProj = emProjecao ? g.pe.slice(-2) : [];
  const psReais = emProjecao ? g.ps.slice(0, -1) : g.ps;
  const psProj = emProjecao ? g.ps.slice(-2) : [];
  const netReais = emProjecao ? g.net.slice(0, -1) : g.net;
  const netProj = emProjecao ? g.net.slice(-2) : [];

  const primeiroRotulo = serieAlvo[0]?.rotulo ?? '';
  const ultimoRotulo = serieAlvo.at(-1)?.rotulo ?? '';
  const ariaLabel = `Fluxo de caixa mensal: entradas e saídas de ${primeiroRotulo} a ${ultimoRotulo}, com a linha de saldo entre elas.${
    emProjecao ? ' O último mês inclui um trecho projetado até o fim do período, sem certeza garantida.' : ''
  }`;
  const nomeDoPonto = (p: PontoMensal, i: number) =>
    `${p.rotulo}${emProjecao && i === idxProjecao ? ' (projetado)' : ''}: entradas ${formatBRL(p.entradas)}, saídas ${formatBRL(p.saidas)}, saldo ${formatBRL(p.entradas - p.saidas)}`;

  const emFoco = ativo !== null ? serieAlvo[ativo] : undefined;
  const pontoEmFoco = ativo !== null ? g.net[ativo] : undefined;
  const ultimoPonto = serieAlvo.at(-1);
  const volumeReais = ultimoPonto === undefined ? 0 : ultimoPonto.entradas + ultimoPonto.saidas;
  const revelado = menos || apareceu;

  return (
    <div
      ref={caixa}
      className="relative w-full"
      style={{ aspectRatio: `${W} / ${H}` }}
      onPointerUp={(e) => {
        if (e.pointerType === 'touch' && destinoNoToque) navegar(destinoNoToque);
      }}
    >
      <ParticulasDoRio pe={g.pe} ps={g.ps} volumeReais={volumeReais} pausado={pausado} />
      <svg role="img" aria-label={ariaLabel} viewBox={`0 0 ${W} ${H}`} width="100%" height="100%" className="relative overflow-visible">
        <defs>
          <linearGradient id={`gE-${uid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--color-accent)" stopOpacity=".34" />
            <stop offset="100%" stopColor="var(--color-accent)" stopOpacity=".03" />
          </linearGradient>
          <linearGradient id={`gS-${uid}`} x1="0" y1="1" x2="0" y2="0">
            <stop offset="0%" stopColor="var(--color-negative)" stopOpacity=".3" />
            <stop offset="100%" stopColor="var(--color-negative)" stopOpacity=".03" />
          </linearGradient>
          <pattern id={`hatE-${uid}`} patternUnits="userSpaceOnUse" width="7" height="7" patternTransform="rotate(45)">
            <line x1="0" y1="0" x2="0" y2="7" stroke="var(--color-accent)" strokeWidth="1" opacity={0.14} />
          </pattern>
          <pattern id={`hatS-${uid}`} patternUnits="userSpaceOnUse" width="7" height="7" patternTransform="rotate(-45)">
            <line x1="0" y1="0" x2="0" y2="7" stroke="var(--color-negative)" strokeWidth="1" opacity={0.14} />
          </pattern>
          {/* A varredura da primeira aparição: a máscara cresce por scaleX. */}
          <clipPath id={`rev-${uid}`}>
            <rect
              x="0"
              y="0"
              width={W}
              height={H}
              style={{
                transformOrigin: '0 0',
                transform: `scaleX(${revelado ? 1 : 0})`,
                transition: menos ? 'none' : `transform ${DURACAO.chegada}ms var(--ease-glass)`,
              }}
            />
          </clipPath>
        </defs>

        {g.gridlines.map((linha, i) => (
          <g key={i}>
            <line x1={MARGEM_ESQ - 6} y1={linha.y} x2={W - MARGEM_DIR} y2={linha.y} stroke="var(--color-border-glass)" strokeDasharray="3 5" />
            <text x={MARGEM_ESQ - 10} y={linha.y + 3} fontSize="10" fill="var(--color-text-muted)" textAnchor="end" className="font-dado">
              {linha.rotulo}
            </text>
          </g>
        ))}

        {ate !== undefined && idxReal >= 0 ? (
          <g data-mira-ate>
            <rect x={X(idxReal) - 34} y={14} width={68} height={H - 44} fill="var(--color-accent)" opacity=".07" />
            <rect x={X(idxReal) - 34} y={2} width={68} height={16} rx={3} fill="var(--color-accent)" />
            <text x={X(idxReal)} y={13.5} fontSize="10" fontWeight="700" textAnchor="middle" fill="var(--color-accent-contrast)" className="font-dado">
              {`ATÉ ${ate}`}
            </text>
          </g>
        ) : null}

        <g clipPath={`url(#rev-${uid})`}>
          <path d={areaE} fill={`url(#gE-${uid})`} />
          <path d={areaE} fill={`url(#hatE-${uid})`} />
          <path d={suavizar(peReais)} fill="none" stroke="var(--color-accent)" strokeWidth="2.5" />
          {emProjecao && <path d={suavizar(peProj)} fill="none" stroke="var(--color-accent)" strokeWidth="2.5" strokeDasharray="5 4" />}
          <path d={areaS} fill={`url(#gS-${uid})`} />
          <path d={areaS} fill={`url(#hatS-${uid})`} />
          <path d={suavizar(psReais)} fill="none" stroke="var(--color-negative)" strokeWidth="2.5" />
          {emProjecao && <path d={suavizar(psProj)} fill="none" stroke="var(--color-negative)" strokeWidth="2.5" strokeDasharray="5 4" />}
          <line x1={MARGEM_ESQ - 6} y1={BASE} x2={W - MARGEM_DIR} y2={BASE} stroke="var(--color-text-muted)" strokeWidth="1.5" opacity=".4" />
          <path d={suavizar(netReais)} fill="none" stroke="var(--color-surface)" strokeWidth="6" strokeLinecap="round" />
          <path d={suavizar(netReais)} fill="none" stroke="var(--color-text-primary)" strokeWidth="2" strokeDasharray="1 6" strokeLinecap="round" />
          {emProjecao && (
            <>
              <path d={suavizar(netProj)} fill="none" stroke="var(--color-surface)" strokeWidth="6" strokeLinecap="round" />
              <path d={suavizar(netProj)} fill="none" stroke="var(--color-text-primary)" strokeWidth="2" strokeDasharray="1 6" strokeLinecap="round" opacity=".7" />
            </>
          )}
          {g.net.map((p, i) => (
            <circle key={i} cx={p[0]} cy={p[1]} r="3.5" fill="var(--color-text-primary)" stroke="var(--color-surface)" strokeWidth="2" />
          ))}
        </g>

        {g.net.map((p, i) => {
          const saldo = (serieAlvo[i]?.entradas ?? 0) - (serieAlvo[i]?.saidas ?? 0);
          return (
            <text key={`v-${i}`} x={p[0]} y={p[1] + (saldo >= 0 ? 16 : -9)} fontSize="10" fontWeight="600" textAnchor="middle" fill="var(--color-text-secondary)" className="font-dado">
              {`${saldo >= 0 ? '+' : '-'}${formatBRLCompacto(Math.abs(saldo))}`}
            </text>
          );
        })}

        {/* Os rótulos ANDAM (transform) quando o número de pontos muda (6 <-> 7). */}
        {serieAlvo.map((p, i) => (
          <text
            key={p.mesRef}
            x={0}
            y={H - 6}
            fontSize="10.5"
            fill="var(--color-text-muted)"
            textAnchor="middle"
            className={cn(
              'transition-transform duration-[var(--duration-base)] ease-glass motion-reduce:transition-none',
              emProjecao && i === idxProjecao ? 'capitalize italic' : 'capitalize',
            )}
            style={{ transform: `translateX(${X(i)}px)` }}
          >
            {p.rotulo}
          </text>
        ))}

        {/* A mira: linha-guia vertical que segue o item ativo, suavizada. */}
        {(ativo ?? (ate !== undefined ? idxReal : null)) !== null ? (
          <line
            aria-hidden
            x1={0}
            y1={12}
            x2={0}
            y2={H - 24}
            stroke="var(--color-accent)"
            strokeWidth="1"
            opacity="0.5"
            className="transition-transform duration-[var(--duration-fast)] ease-glass motion-reduce:transition-none"
            style={{ transform: `translateX(${X(ativo ?? idxReal)}px)` }}
          />
        ) : null}

        {serieAlvo.map((p, i) => (
          <rect
            key={p.mesRef}
            x={X(i) - g.espacamento / 2}
            y={0}
            width={g.espacamento || W}
            height={H}
            fill="transparent"
            onPointerEnter={(e) => {
              if (e.pointerType !== 'touch') setAtivo(i);
            }}
            onPointerLeave={() => setAtivo(null)}
          />
        ))}
      </svg>

      {/* Teclado (§8.6): Tab entra, as setas percorrem os meses; o mês ativo é o nome acessível. */}
      <div
        role="listbox"
        tabIndex={0}
        aria-label="Meses do fluxo de caixa. Use as setas para percorrer."
        aria-activedescendant={ativo !== null ? `${uid}-mes-${ativo}` : undefined}
        onKeyDown={aoTeclar}
        onBlur={() => setAtivo(null)}
        className="pointer-events-none absolute inset-0 rounded-glass-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        {serieAlvo.map((p, i) => (
          <div key={p.mesRef} id={`${uid}-mes-${i}`} role="option" aria-selected={ativo === i} className="sr-only">
            {nomeDoPonto(p, i)}
          </div>
        ))}
      </div>

      {emFoco && pontoEmFoco ? (
        <div
          className="pointer-events-none absolute z-10"
          style={{ left: `${(pontoEmFoco[0] / W) * 100}%`, top: `${(pontoEmFoco[1] / H) * 100}%`, transform: 'translate(-50%, -120%)' }}
        >
          <ChartTooltipShell>
            <p className="mb-1.5 font-semibold text-text-primary capitalize">
              {emFoco.rotulo}
              {emProjecao && ativo === idxProjecao ? ' (projetado)' : ''}
            </p>
            <div className="space-y-1">
              <ChartTooltipRow cor="var(--color-accent)" rotulo="Entradas" valor={formatBRL(emFoco.entradas)} />
              <ChartTooltipRow cor="var(--color-negative)" rotulo="Saídas" valor={formatBRL(emFoco.saidas)} />
              <div className="mt-1 border-t border-border-glass pt-1">
                <ChartTooltipRow rotulo="Saldo" valor={formatBRL(emFoco.entradas - emFoco.saidas)} />
              </div>
            </div>
          </ChartTooltipShell>
        </div>
      ) : null}

      <table className="sr-only" aria-label="Fluxo de caixa mensal, entradas, saídas e saldo">
        <thead>
          <tr>
            <th>Mês</th>
            <th>Entradas</th>
            <th>Saídas</th>
            <th>Saldo</th>
          </tr>
        </thead>
        <tbody>
          {serieAlvo.map((p, i) => (
            <tr key={p.mesRef}>
              <td>
                {p.rotulo}
                {emProjecao && i === idxProjecao ? ' (projetado)' : ''}
              </td>
              <td>{formatBRL(p.entradas)}</td>
              <td>{formatBRL(p.saidas)}</td>
              <td>{formatBRL(p.entradas - p.saidas)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
