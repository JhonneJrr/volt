/** @jsxImportSource react */
// Ver o comentário em `components/ui/movimento.tsx` (D-P6): sem esta
// anotação, o `.tsx` renderiza com o JSX-runtime FALSO do próprio Playwright.
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { m } from 'motion/react';
import { useMenosMovimento } from '../../../../components/ui/useMenosMovimento';
import { DURACAO } from '../../../../lib/movimento';
import { sentidoDaTroca } from './formulasDoPainel';
import type { SentidoDaTroca } from './formulasDoPainel';
import { ContextoDaFrente, atrasoDaFrente } from './frenteDoTempo';

/**
 * O provedor da frente do tempo (spec §8.3). Na troca de mês: (1) lê, DE UMA
 * VEZ SÓ e antes de mexer no DOM, a posição de todo `[data-segue-o-mes]`
 * (ler e escrever intercalado força um layout por elemento — B2,
 * `proposta-B2.html:868-872`); (2) guarda o atraso de cada um; (3) desenha a
 * linha de acento que varre a página por `transform` (`x`). Os números DE HOJE
 * não têm o atributo: a frente passa por cima sem mexer neles (§6.0a).
 * Movimento reduzido: sem linha, atraso zero.
 */
export function FrenteDoTempo({ mes, children }: { mes: { ano: number; mes: number }; children: ReactNode }) {
  const menos = useMenosMovimento();
  const raiz = useRef<HTMLDivElement>(null);
  const anterior = useRef(mes);
  const atrasos = useRef(new WeakMap<Element, number>());
  const [passagem, setPassagem] = useState<{ versao: number; sentido: SentidoDaTroca; largura: number } | null>(null);

  useLayoutEffect(() => {
    const sentido = sentidoDaTroca(anterior.current, mes);
    anterior.current = mes;
    const el = raiz.current;
    if (sentido === 'nenhum' || menos || el === null) {
      atrasos.current = new WeakMap();
      return;
    }
    const caixa = el.getBoundingClientRect();
    const mapa = new WeakMap<Element, number>();
    el.querySelectorAll('[data-segue-o-mes]').forEach((alvo) => {
      const r = alvo.getBoundingClientRect();
      mapa.set(alvo, atrasoDaFrente(r.left + r.width / 2 - caixa.left, caixa.width, sentido));
    });
    atrasos.current = mapa;
    setPassagem((p) => ({ versao: (p?.versao ?? 0) + 1, sentido, largura: caixa.width }));
    // `mes.ano`/`mes.mes` (primitivos) são o que decide se o efeito roda;
    // incluir o objeto `mes` inteiro repetiria a passagem sempre que o pai
    // criar uma instância nova com os MESMOS ano/mês.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mes.ano, mes.mes, menos]);

  const valor = useMemo(
    () => ({ versao: passagem?.versao ?? 0, atrasoDe: (alvo: Element | null) => (alvo ? atrasos.current.get(alvo) ?? 0 : 0) }),
    [passagem],
  );

  return (
    <ContextoDaFrente.Provider value={valor}>
      <div ref={raiz} className="relative">
        {passagem !== null && !menos ? (
          // `shadow-accent-glow` (token existente, §3.1) dá à linha um brilho
          // suave em vez de uma barra chapada — a mesma ideia do rastro em
          // gradiente da B2 (`proposta-B2.html:610`), só que por um token já
          // calibrado nos dois temas em vez de um `linear-gradient` novo.
          <m.div
            key={passagem.versao}
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-0 z-10 w-0.5 rounded-full bg-accent shadow-accent-glow"
            initial={{ x: passagem.sentido === 'frente' ? passagem.largura : 0, opacity: 0.9 }}
            animate={{ x: passagem.sentido === 'frente' ? 0 : passagem.largura, opacity: 0 }}
            transition={{ duration: (DURACAO.frente + DURACAO.folgaDaFrente) / 1000, ease: 'linear' }}
          />
        ) : null}
        {children}
      </div>
    </ContextoDaFrente.Provider>
  );
}
