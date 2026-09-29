/** @jsxImportSource react */
// Ver o comentário em `movimento.tsx` (D-P6): sem esta anotação, o `.tsx`
// renderiza com o JSX-runtime FALSO do próprio Playwright.
import { useEffect, useReducer, useRef, useState } from 'react';
import type { TomDoFlash } from '../../lib/movimento';
import { celulasDoOdometro, estadoInicialDaFita, indiceDaFita, reduzirFita } from './odometro';
import type { EventoDaFita } from './odometro';
import { useApareceu } from './useApareceu';
import { useMenosMovimento } from './useMenosMovimento';
import { cn } from './utils';

export interface NumeroVivoProps {
  /** O valor (em centavos, para dinheiro). A animação e o flash comparam valores, nunca textos. */
  valor: number;
  formatar: (v: number) => string;
  /** Dinheiro: os centavos dão uma volta a mais na primeira contagem. */
  dinheiro?: boolean;
  /** A cor do flash quando o valor muda (D19) — `corDoFlash(metrica, …)` do Painel. */
  tomDoFlash?: (anterior: number, atual: number) => TomDoFlash | null;
  /** O atraso desta atualização (a frente do tempo, §8.3). */
  atrasoMs?: number;
  className?: string;
  testId?: string;
}

/**
 * O tom do flash usa os tokens SUAVES (`*-soft`, já com alfa embutido nos
 * dois temas) mais uma borda inferior na cor cheia — a mesma dupla camada da
 * B2 (`proposta-B2.html:409`: `--positive-soft` de fundo, `inset 0 -2px 0
 * var(--positive)` de sublinhado). Só a opacidade do CONJUNTO anima
 * (`flash-numero`); a cor de cada camada é estática.
 */
const CLASSE_DO_TOM: Readonly<Record<TomDoFlash, string>> = {
  positivo: 'bg-positive-soft shadow-[inset_0_-2px_0_var(--positive)]',
  negativo: 'bg-negative-soft shadow-[inset_0_-2px_0_var(--negative)]',
  neutro: 'bg-accent-soft shadow-[inset_0_-2px_0_var(--accent)]',
};

/**
 * O número vivo (spec 2026-09-26-painel-novo §8.3, §8.6; D9, D18, D19).
 *
 * - Cada dígito é uma fita vertical movida SÓ por `transform`, com
 *   `tabular-nums` e a largura final reservada desde o zero (nada pula).
 * - Conta quando APARECE (`useApareceu`), uma vez por valor; se o valor mudou
 *   fora da tela, rola quando a pessoa chegar nele.
 * - O flash é uma camada por cima animando `opacity`, na cor do bom/ruim.
 * - O leitor de tela ouve o VALOR FINAL (`sr-only`) desde a primeira pintura;
 *   as fitas são `aria-hidden`.
 * - Movimento reduzido: as fitas nascem no dígito final, sem transição e sem flash.
 */
export function NumeroVivo({ valor, formatar, dinheiro = false, tomDoFlash, atrasoMs = 0, className, testId }: NumeroVivoProps) {
  const ref = useRef<HTMLSpanElement>(null);
  const menos = useMenosMovimento();
  const apareceu = useApareceu(ref);
  const texto = formatar(valor);
  const celulas = celulasDoOdometro(texto, { centavosComVolta: dinheiro });
  const anterior = useRef<number | null>(null);
  const [flash, setFlash] = useState<{ tom: TomDoFlash; chave: number } | null>(null);

  useEffect(() => {
    if (!apareceu) return;
    const antes = anterior.current;
    anterior.current = valor;
    if (antes === null || antes === valor || menos) return;
    const tom = tomDoFlash?.(antes, valor) ?? null;
    if (tom !== null) setFlash({ tom, chave: Date.now() });
  }, [valor, apareceu, menos, tomDoFlash]);

  return (
    <span ref={ref} className={cn('relative inline-flex tabular-nums', className)}>
      {/* O `data-testid` fica no TEXTO FINAL: `toHaveText` le o valor, nunca a fita 0-9. */}
      <span className="sr-only" data-testid={testId}>
        {texto}
      </span>
      <span aria-hidden="true" data-odometro className="inline-flex">
        {celulas.map((c, i) =>
          c.tipo === 'fixo' ? (
            <span key={i} className="whitespace-pre">
              {c.texto}
            </span>
          ) : (
            <FitaDeDigito key={i} alvo={c.digito} comVolta={c.comVolta} pronto={menos || apareceu} animar={!menos && apareceu} atrasoMs={atrasoMs} />
          ),
        )}
      </span>
      {flash !== null ? (
        <span
          key={flash.chave}
          aria-hidden="true"
          // O halo estoura um pouco a caixa do texto (B2: `inset:-.08em -.2em`)
          // para não parecer um recorte colado nos dígitos.
          className={cn(
            'pointer-events-none absolute -inset-y-[0.08em] -inset-x-[0.2em] rounded-[3px] opacity-0 animate-[flash-numero_600ms_ease-out_1]',
            CLASSE_DO_TOM[flash.tom],
          )}
        />
      ) : null}
    </span>
  );
}

function FitaDeDigito({
  alvo,
  comVolta,
  pronto,
  animar,
  atrasoMs,
}: {
  alvo: number;
  comVolta: boolean;
  pronto: boolean;
  animar: boolean;
  atrasoMs: number;
}) {
  const celulas = comVolta ? 20 : 10;
  //  Depois da PRIMEIRA volta dos centavos, a fita "assenta" em `alvo` sem
  //  transição (mesmo dígito, na primeira dezena): a próxima mudança rola
  //  direto, sem dar outra volta. A máquina de estado (pura, `odometro.ts`)
  //  garante que essa suspensão vale só para o PRÓPRIO salto de ancoragem —
  //  nunca para a mudança de valor seguinte (onda final, achado do Codex).
  const [estado, despachar] = useReducer((s: ReturnType<typeof estadoInicialDaFita>, e: EventoDaFita) => reduzirFita(s, e, comVolta), alvo, estadoInicialDaFita);
  //  "Ajustar estado durante a renderização" (padrão do React): o alvo novo
  //  tem de derrubar a suspensão da transição NESTE MESMO render, antes de
  //  o DOM committar o transform novo -- um `useEffect` chegaria tarde (o
  //  navegador já teria pintado o salto seco com a transição ainda cortada).
  if (alvo !== estado.ultimoAlvo) despachar({ tipo: 'alvo_mudou', alvo });
  const indice = indiceDaFita(estado, alvo, comVolta, animar, pronto);
  return (
    // A altura da célula é 1.18em, não 1em (a mesma proporção da B2,
    // `proposta-B2.html:407`): dígitos tabulares encostam no teto de uma
    // caixa de 1em e a fita corta o topo em movimento; 1.18em dá a folga.
    <span className="relative inline-block h-[1.18em] w-[1ch] overflow-hidden leading-[1.18]">
      {/* A LINHA-BASE (medido no B2/canvas): a fita é `absolute` e não deixa linha nenhuma
       * em fluxo -- sem isto o dígito ficava ~0,25em acima do texto ao lado. O "0"
       * invisível é a linha de base; a fita escorrega por cima dele. */}
      <span aria-hidden="true" className="invisible block h-[1.18em] leading-[1.18]">
        0
      </span>
      <span
        data-alvo={alvo}
        data-indice={indice}
        className="absolute inset-x-0 top-0 flex flex-col"
        style={{
          transform: `translateY(-${(indice / celulas) * 100}%)`,
          transition: animar && !estado.semTransicao ? `transform var(--duration-contagem) var(--ease-glass) ${atrasoMs}ms` : 'none',
        }}
        onTransitionEnd={() => despachar({ tipo: 'transicao_terminou' })}
      >
        {Array.from({ length: celulas }, (_, i) => (
          <span key={i} className="block h-[1.18em] leading-[1.18]">
            {i % 10}
          </span>
        ))}
      </span>
    </span>
  );
}
