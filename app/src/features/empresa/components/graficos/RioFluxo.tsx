/** @jsxImportSource react */
// Ver o comentário em `components/ui/movimento.tsx` (D-P6): sem esta
// anotação, o `.tsx` renderiza com o JSX-runtime FALSO do próprio Playwright.
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { animate } from 'motion/react';
import { montarSerieDoRio, type PontoMensal } from '../../../../lib/agregacao';
import { formatBRL } from '../../../../lib/format';
import { formatarCompactoComSinal } from '../painel/formatacaoDoPainel';
import { DURACAO } from '../../../../lib/movimento';
import { ChartTooltipRow, ChartTooltipShell } from '../../../../components/charts/ChartTooltip';
import { useApareceu } from '../../../../components/ui/useApareceu';
import { useMenosMovimento } from '../../../../components/ui/useMenosMovimento';
import { cn } from '../../../../components/ui';
import { BASE, H, MARGEM_DIR, MARGEM_ESQ, RODAPE, TOPO, W, geometriaDoRio, interpolarSerie, suavizar } from './geometriaDoRio';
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

  const centroDe = (i: number) => X(i);
  const saldoDe = (i: number) => (serieAlvo[i]?.entradas ?? 0) - (serieAlvo[i]?.saidas ?? 0);
  const nasBordas = (x: number) => (x < MARGEM_ESQ + 26 ? 'start' : x > W - MARGEM_DIR - 26 ? 'end' : 'middle');

  return (
    <div
      ref={caixa}
      data-rio
      className={cn('rio', ativo !== null && 'mirando')}
      onPointerUp={(e) => {
        if (e.pointerType === 'touch' && destinoNoToque) navegar(destinoNoToque);
      }}
    >
      <ParticulasDoRio pe={g.pe} ps={g.ps} volumeReais={volumeReais} pausado={pausado} />
      <svg role="img" aria-label={ariaLabel} viewBox={`0 0 ${W} ${H}`} width="100%" height="100%">
        <defs>
          <linearGradient id={`gE-${uid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" style={{ stopColor: 'var(--accent)', stopOpacity: 0.3 }} />
            <stop offset="1" style={{ stopColor: 'var(--accent)', stopOpacity: 0.03 }} />
          </linearGradient>
          <linearGradient id={`gS-${uid}`} x1="0" y1="1" x2="0" y2="0">
            <stop offset="0" style={{ stopColor: 'var(--negative)', stopOpacity: 0.26 }} />
            <stop offset="1" style={{ stopColor: 'var(--negative)', stopOpacity: 0.03 }} />
          </linearGradient>
          <pattern id={`hatE-${uid}`} patternUnits="userSpaceOnUse" width="7" height="7" patternTransform="rotate(45)">
            <line x1="0" y1="0" x2="0" y2="7" style={{ stroke: 'var(--accent)', strokeWidth: 1, opacity: 0.16 }} />
          </pattern>
          <pattern id={`hatS-${uid}`} patternUnits="userSpaceOnUse" width="7" height="7" patternTransform="rotate(-45)">
            <line x1="0" y1="0" x2="0" y2="7" style={{ stroke: 'var(--negative)', strokeWidth: 1, opacity: 0.16 }} />
          </pattern>
          <clipPath id={`rcl-${uid}`}>
            <rect x={MARGEM_ESQ - 10} y="0" width={W - MARGEM_ESQ - MARGEM_DIR + 20} height={H} />
          </clipPath>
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

        <g className="rgrade">
          {g.gridlines.map((linha, i) => (
            <g key={i}>
              <line x1={MARGEM_ESQ - 6} x2={W - MARGEM_DIR} y1={linha.y} y2={linha.y} className="rg" />
              <text x={MARGEM_ESQ - 12} y={linha.y + 3} textAnchor="end" className="rt">
                {linha.rotulo}
              </text>
            </g>
          ))}
          <text x={MARGEM_ESQ - 12} y={BASE + 3} textAnchor="end" className="rt">
            0
          </text>
        </g>

        <g clipPath={`url(#rcl-${uid})`}>
          <g className="rvg">
            {g.net.map((p, i) => (
              <line key={i} x1={p[0]} x2={p[0]} y1={TOPO - 8} y2={H - RODAPE + 2} className="rvl" opacity={i === idxProjecao && emProjecao ? 0.6 : 1} />
            ))}
          </g>
          {idxReal >= 0 ? (
            <rect
              className="rbanda"
              x={centroDe(idxReal) - g.espacamento / 2}
              y={TOPO - 16}
              width={g.espacamento}
              height={H - TOPO - RODAPE + 22}
              rx="2"
            />
          ) : null}
          <g clipPath={`url(#rev-${uid})`}>
            <path d={areaE} fill={`url(#gE-${uid})`} />
            <path d={areaE} fill={`url(#hatE-${uid})`} />
            <path d={areaS} fill={`url(#gS-${uid})`} />
            <path d={areaS} fill={`url(#hatS-${uid})`} />
            <path d={suavizar(peReais)} className="rlE" />
            {emProjecao && <path d={suavizar(peProj)} className="rlEp" />}
            <path d={suavizar(psReais)} className="rlS" />
            {emProjecao && <path d={suavizar(psProj)} className="rlSp" />}
            <line x1={MARGEM_ESQ - 6} x2={W - MARGEM_DIR} y1={BASE} y2={BASE} className="rbase" />
            <path d={suavizar(netReais)} className="rlNh" />
            <path d={suavizar(netReais)} className="rlN" />
            {emProjecao && (
              <>
                <path d={suavizar(netProj)} className="rlNph" />
                <path d={suavizar(netProj)} className="rlNp" />
              </>
            )}
            <g className="rpts">
              {g.net.map((p, i) => (
                <circle
                  key={i}
                  cx={p[0]}
                  cy={p[1]}
                  r={emProjecao && i === idxProjecao ? 3.8 : 3.5}
                  className={cn('rpt', emProjecao && i === idxProjecao && 'proj', ativo === i && 'foco')}
                />
              ))}
            </g>
            <g className="rrot">
              {g.net.map((p, i) => {
                const saldo = saldoDe(i);
                const ehProj = emProjecao && i === idxProjecao;
                const ancora = nasBordas(p[0]);
                return (
                  <text
                    key={`v-${i}`}
                    x={ancora === 'start' ? p[0] - 5 : ancora === 'end' ? p[0] + 5 : p[0]}
                    y={saldo >= 0 && !ehProj ? p[1] - 10 : p[1] + 17}
                    textAnchor={ancora}
                    className={cn('rrt', saldo < 0 && 'neg', i === idxReal && 'ativo', ehProj && 'proj', ativo === i && 'foco')}
                  >
                    {(ehProj ? '≈ ' : '') + formatarCompactoComSinal(saldo)}
                  </text>
                );
              })}
            </g>
          </g>
          <g className="rmes">
            {/* Os rótulos ANDAM (transform) quando o número de pontos muda (6 <-> 7). */}
            {serieAlvo.map((p, i) => (
              <text
                key={p.mesRef}
                x={0}
                y={H - 12}
                textAnchor="middle"
                className={cn(
                  'rmt transition-transform duration-[var(--duration-base)] ease-glass motion-reduce:transition-none',
                  i === idxReal && 'ativo',
                )}
                style={{ transform: `translateX(${X(i)}px)` }}
              >
                {emProjecao && i === idxProjecao ? 'PROJ.' : p.rotulo.toUpperCase()}
              </text>
            ))}
          </g>
        </g>

        {/* A mira: o anel corre em cima do ponto do saldo em foco. */}
        {ativo !== null && g.net[ativo] ? <circle className="rmira" r="5.5" cx={g.net[ativo]![0]} cy={g.net[ativo]![1]} /> : null}

        {/* O selo do mês ativo: `ATÉ 26/09` no corrente, `FECHADO` nos fechados. */}
        {idxReal >= 0 ? (
          <g data-mira-ate transform={`translate(${Math.min(Math.max(centroDe(idxReal), MARGEM_ESQ + 27), W - 27).toFixed(2)},${TOPO - 26})`}>
            <rect className="rbtag" x="-27" y="0" width="54" height="14" rx="2" />
            <text className="rbtt" x="0" y="10" textAnchor="middle">
              {ate !== undefined ? `ATÉ ${ate}` : 'FECHADO'}
            </text>
          </g>
        ) : null}

        {/* A linha-guia que segue o item ativo, suavizada. */}
        {ativo !== null ? (
          <line
            aria-hidden
            x1={0}
            y1={TOPO - 8}
            x2={0}
            y2={H - RODAPE + 2}
            stroke="var(--accent)"
            strokeWidth="1"
            strokeDasharray="3 3"
            className="transition-transform duration-[var(--duration-fast)] ease-glass motion-reduce:transition-none"
            style={{ transform: `translateX(${X(ativo)}px)` }}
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
