import { useId } from 'react';
import type { PontoMensal } from '../../../lib/agregacao';
import { formatBRL, formatBRLCompacto } from '../../../lib/format';

export interface SerieDeResultadoProps {
  serie: PontoMensal[];
  /**
   * Achado residual da revisão final da Fase B: a consulta da janela de 6
   * meses (`itensDaSerie`, `DrePage.tsx`) só tinha `refetch`, nunca
   * `isPending`/`isError` -- uma falha SÓ nela virava `serieMensal([], ...)`
   * e este componente desenhava os seis meses achatados em R$ 0,00, como se
   * fosse apuração real (mesma classe de defeito que `comparacaoIndisponivel`
   * já corrigiu nos medidores/Demonstrativo). `true` troca o desenho pelo
   * aviso; `undefined`/`false` (o padrão) mantém o caminho feliz idêntico.
   */
  indisponivel?: boolean;
}

/* Geometria portada do canvas aprovado (quadro "Demonstrativo"). */
const W = 660;
const H = 176;
const MARGEM_ESQ = 40;
const MARGEM_DIR = 12;

/**
 * O resultado da janela (3/6/12 meses, `SeletorDeJanela.tsx`, Fase C Task 1),
 * em área — a peça grande do topo da DRE (microprocesso `2.3`). Cada ponto
 * carrega o próprio valor escrito, como o canvas pede: sem hover não se
 * perde nada — exceto acima de 6 pontos, onde os valores escritos rareiam de
 * dois em dois (o rótulo de MÊS embaixo continua em todos) para não colidir.
 *
 * ⚠️ Os rótulos são HTML posicionado por cima do SVG, nunca `<text>`: o
 * desenho depende da tipografia real (`num font-dado`), e texto dentro do
 * SVG não a herda de forma confiável.
 *
 * A linha do ZERO está sempre no domínio, mesmo quando todos os meses são
 * positivos — é ela que deixa um mês negativo legível quando aparecer.
 */
export function SerieDeResultado({ serie, indisponivel = false }: SerieDeResultadoProps) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');

  // Nem o gráfico achatado em zero, nem os rótulos de mês sozinhos: os dois
  // afirmariam uma forma (seis meses fechando exatamente em zero) que pode
  // não ser verdade. Mesma altura fixa (`H`) do desenho de sempre, para não
  // deslocar o resto da tela -- é o mesmo motivo do gate de estados da Task 8.
  //
  // Achado da revisão de código: `indisponivel` é `isPending || isError`
  // (`DrePage.tsx`) -- as duas coisas, sem distinguir. Um texto de FALHA
  // ("não consegui carregar") afirmaria erro mesmo no caso comum de só
  // ainda estar pendente (a janela da série é 6x maior que as outras duas
  // consultas, sem stagger/dedupe entre elas -- plausível ela ainda estar
  // em voo quando o resto da tela já resolveu). O texto fica NEUTRO, no
  // mesmo tom do `aria-label` -- não assevera nem falha nem pendência.
  if (indisponivel) {
    return (
      <div
        data-testid="dre-serie-resultado"
        role="img"
        aria-label="Resultado mensal indisponível no momento."
        className="flex flex-col items-center justify-center gap-1 text-center"
        style={{ height: H }}
      >
        <p className="text-sm text-text-secondary">Resultado mensal indisponível no momento.</p>
      </div>
    );
  }

  const valores = serie.map((p) => p.entradas - p.saidas);
  const maximo = Math.max(0, ...valores);
  const minimo = Math.min(0, ...valores);
  const folga = (maximo - minimo) * 0.14 || 1;
  const topo = maximo + folga;
  const base = minimo - folga;

  const y = (v: number) => ((topo - v) / (topo - base)) * H;
  const espacamento = serie.length > 1 ? (W - MARGEM_ESQ - MARGEM_DIR) / (serie.length - 1) : 0;
  const x = (i: number) => MARGEM_ESQ + i * espacamento;

  const pontos = valores.map((v, i) => `${x(i)},${y(v)}`).join(' L');
  const linha = `M${pontos}`;
  const area = `${linha} L${x(serie.length - 1)},${H} L${x(0)},${H} Z`;
  const yZero = y(0);

  const rotuloPrimeiro = serie[0]?.rotulo ?? '';
  const rotuloUltimo = serie.at(-1)?.rotulo ?? '';

  return (
    <div className="flex flex-col gap-2">
      {/*
       * ⚠️ `dre-serie-mes` mora DENTRO deste `role="img"` (não como irmão):
       * o teste (`dre-medidores.spec.ts`) busca `serie.getByTestId('dre-serie-mes')`
       * escopado ao próprio `dre-serie-resultado`. A tabela `sr-only` abaixo
       * fica de FORA de propósito -- `role="img"` acha a árvore de
       * acessibilidade dos descendentes (fica só o `aria-label`), e é
       * exatamente a tabela que o leitor de tela precisa enxergar inteira.
       */}
      <div
        data-testid="dre-serie-resultado"
        role="img"
        aria-label={`Resultado mensal dos últimos ${serie.length} meses, de ${rotuloPrimeiro} a ${rotuloUltimo}.`}
        className="flex flex-col gap-2"
      >
        <div className="relative">
          <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} preserveAspectRatio="none" aria-hidden className="block">
            <defs>
              <linearGradient id={`area-${uid}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--color-positive)" stopOpacity="0.3" />
                <stop offset="100%" stopColor="var(--color-positive)" stopOpacity="0.02" />
              </linearGradient>
            </defs>
            {/* Grade horizontal (Fase C, Task 6 — vocabulário de terminal
                financeiro): três linhas de referência, atrás do desenho. */}
            {[0.25, 0.5, 0.75].map((f) => (
              <line
                key={f}
                x1={MARGEM_ESQ}
                y1={H * f}
                x2={W - MARGEM_DIR}
                y2={H * f}
                stroke="var(--color-border-glass)"
                strokeWidth="1"
              />
            ))}
            <path d={area} fill={`url(#area-${uid})`} />
            <path d={linha} fill="none" stroke="var(--color-positive)" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
            <line
              x1={MARGEM_ESQ}
              y1={yZero}
              x2={W - MARGEM_DIR}
              y2={yZero}
              stroke="var(--color-negative)"
              strokeWidth="1.2"
              strokeDasharray="4 5"
              opacity="0.7"
            />
            {valores.map((v, i) => (
              <circle
                key={serie[i]!.mesRef}
                cx={x(i)}
                cy={y(v)}
                r={i === valores.length - 1 ? 5 : 4}
                fill={i === valores.length - 1 ? 'var(--color-positive)' : 'var(--color-surface)'}
                stroke={v < 0 ? 'var(--color-negative)' : 'var(--color-positive)'}
                strokeWidth="2.5"
              />
            ))}
          </svg>

          <span data-testid="dre-serie-zero" className="num font-dado absolute left-0 text-[9.5px] text-negative" style={{ top: `${(yZero / H) * 100}%` }}>
            {formatBRLCompacto(0)}
          </span>

          {valores.map((v, i) =>
            serie.length > 6 && (serie.length - 1 - i) % 2 === 1 ? null : (
              <span
                key={serie[i]!.mesRef}
                className={`num font-dado absolute -translate-x-1/2 text-[10px] font-semibold ${v < 0 ? 'text-negative' : 'text-text-secondary'}`}
                style={{
                  left: `${(x(i) / W) * 100}%`,
                  top: `${((v < 0 ? y(v) + 8 : y(v) - 18) / H) * 100}%`,
                }}
              >
                {formatBRLCompacto(v)}
              </span>
            ),
          )}
        </div>

        <div className="flex" style={{ paddingLeft: `${(MARGEM_ESQ / W) * 100}%` }}>
          {serie.map((p) => (
            <span
              key={p.mesRef}
              data-testid="dre-serie-mes"
              className="num font-dado flex-1 text-center text-[9.5px] font-semibold tracking-[0.1em] text-text-muted uppercase"
            >
              {p.rotulo}
            </span>
          ))}
        </div>
      </div>

      {/* Leitor de tela lê a tabela, não o desenho. */}
      <table className="sr-only" aria-label={`Resultado mensal dos últimos ${serie.length} meses`}>
        <thead>
          <tr><th>Mês</th><th>Resultado</th></tr>
        </thead>
        <tbody>
          {serie.map((p, i) => (
            <tr key={p.mesRef}><td>{p.rotulo}</td><td>{formatBRL(valores[i]!)}</td></tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
