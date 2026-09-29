/** @jsxImportSource react */
import { useEffect, useRef } from 'react';
import type { PointerEvent as ReactPointerEvent, MouseEvent as ReactMouseEvent } from 'react';
import { Link } from 'react-router-dom';
import { m } from 'motion/react';
import { cn } from '../../../../components/ui';
import { useMenosMovimento } from '../../../../components/ui/useMenosMovimento';
import { formatBRL } from '../../../../lib/format';
import { MOLA_FIRME } from '../../../../lib/movimento';
import { paths } from '../../../../routes/paths';
import type { ItemDaFita } from '../../../../lib/fitaCaixa';

export interface FitaCaixaProps {
  /** Lançamentos do mês ativo, já ordenados e limitados por `itensDaFita` (`lib/fitaCaixa.ts`). */
  itens: ItemDaFita[];
  /** Painel novo (§8.3): o bloco recolhido continua montado e a fita não pode rolar sozinha. */
  pausado?: boolean;
  /** O valor do 1º item é a CHAVE que viaja ao resumo (`layoutId`, §5.6); só a cópia real, nunca a repetida do laço. */
  chave?: { layoutId: string; mostrar: boolean; testId?: string };
}

/** Velocidade do rolar sozinho, em px/s. */
const VELOCIDADE_PX_S = 30;
/** Deslocamento (px) a partir do qual o gesto é arrasto e o clique no link é engolido. */
const LIMIAR_ARRASTO_PX = 6;

/**
 * A fita de caixa (B2, canvas `Claro-5` "Últimos lançamentos"; CSS
 * `proposta-B2.html:581-589`; fase FitaCaixa, `13.1`): uma faixa tracejada de
 * itens de 214 px -- data, descrição e valor (verde na entrada) --, do mais
 * recente ao mais antigo. Rola sozinha devagar (pausa com o ponteiro ou o
 * foco), arrasta com o mouse, e some o rolar sozinho em "menos movimento" e
 * com o bloco recolhido. Cada item é um link ao lançamento.
 */
export function FitaCaixa({ itens, pausado = false, chave }: FitaCaixaProps) {
  const reduceMotion = useMenosMovimento();
  const trilhoRef = useRef<HTMLDivElement>(null);
  const pausadoRef = useRef(false);
  const arrastandoRef = useRef(false);
  const inicioXRef = useRef(0);
  const inicioScrollRef = useRef(0);
  const deslocadoRef = useRef(0);

  //  Com movimento, a lista se REPETE para o laço fechar sem emenda.
  const duplicada = !reduceMotion && itens.length > 0;
  const linha = duplicada ? [...itens, ...itens] : itens;

  useEffect(() => {
    const el = trilhoRef.current;
    if (!el || reduceMotion || pausado || itens.length === 0) return;

    let quadro = 0;
    let ultimo = performance.now();
    const passo = (agora: number) => {
      const dt = Math.min(64, agora - ultimo);
      ultimo = agora;
      if (!pausadoRef.current && !arrastandoRef.current) {
        el.scrollLeft += (VELOCIDADE_PX_S * dt) / 1000;
        const metade = el.scrollWidth / 2;
        if (metade > 0 && el.scrollLeft >= metade) el.scrollLeft -= metade;
      }
      quadro = requestAnimationFrame(passo);
    };
    quadro = requestAnimationFrame(passo);
    return () => cancelAnimationFrame(quadro);
  }, [reduceMotion, pausado, itens.length]);

  function aoPointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    const el = trilhoRef.current;
    if (!el) return;
    arrastandoRef.current = true;
    deslocadoRef.current = 0;
    inicioXRef.current = e.clientX;
    inicioScrollRef.current = el.scrollLeft;
    el.setPointerCapture(e.pointerId);
  }

  function aoPointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    if (!arrastandoRef.current) return;
    const el = trilhoRef.current;
    if (!el) return;
    const dx = e.clientX - inicioXRef.current;
    deslocadoRef.current = Math.max(deslocadoRef.current, Math.abs(dx));
    let alvo = inicioScrollRef.current - dx;
    if (duplicada) {
      const metade = el.scrollWidth / 2;
      if (metade > 0) {
        if (alvo < 0) {
          alvo += metade;
          inicioScrollRef.current += metade;
        } else if (alvo >= metade) {
          alvo -= metade;
          inicioScrollRef.current -= metade;
        }
      }
    }
    el.scrollLeft = alvo;
  }

  function aoPointerUp(e: ReactPointerEvent<HTMLDivElement>) {
    if (!arrastandoRef.current) return;
    arrastandoRef.current = false;
    trilhoRef.current?.releasePointerCapture(e.pointerId);
  }

  /** Um arrasto NÃO é um clique: engole o `click` do link quando o gesto passou do limiar. */
  function aoClicarItem(e: ReactMouseEvent<HTMLAnchorElement>) {
    if (deslocadoRef.current > LIMIAR_ARRASTO_PX) {
      e.preventDefault();
      e.stopPropagation();
      deslocadoRef.current = 0;
    }
  }

  if (itens.length === 0) {
    return <div className="nota">Nenhum lançamento neste mês.</div>;
  }

  return (
    <div className="fita-wrap" aria-label="Últimos lançamentos">
      <div
        ref={trilhoRef}
        data-testid="fita-caixa-trilho"
        className={cn('fita', '[scrollbar-width:none] [&::-webkit-scrollbar]:hidden', reduceMotion && 'cursor-auto')}
        onPointerEnter={() => {
          pausadoRef.current = true;
        }}
        onPointerLeave={() => {
          pausadoRef.current = false;
        }}
        onFocusCapture={() => {
          pausadoRef.current = true;
        }}
        onBlurCapture={() => {
          pausadoRef.current = false;
        }}
        onPointerDown={aoPointerDown}
        onPointerMove={aoPointerMove}
        onPointerUp={aoPointerUp}
        onPointerCancel={aoPointerUp}
      >
        {linha.map((t, i) => {
          const entrada = t.tipo === 'entrada';
          const copia = duplicada && i >= itens.length;
          const textoDoValor = `${entrada ? '+' : '−'}${formatBRL(t.valor)}`;
          return (
            <Link
              key={`${t.id}-${i}`}
              to={`${paths.empresaLancamentos}?item=${t.id}`}
              draggable={false}
              onClick={aoClicarItem}
              tabIndex={copia ? -1 : 0}
              aria-hidden={copia || undefined}
              className="fita-i"
            >
              <span className="fita-data">{t.rotuloData}</span>
              <span className="fita-desc">{t.descricao || 'Sem descrição'}</span>
              {!t.efetivada ? <span className="selo ale">pendente</span> : null}
              <span className={cn('fita-val', entrada && 'v-pos')}>
                {chave && i === 0 ? (
                  chave.mostrar ? (
                    <m.span layoutId={chave.layoutId} transition={MOLA_FIRME} data-testid={chave.testId}>
                      {textoDoValor}
                    </m.span>
                  ) : (
                    <span aria-hidden="true" className="invisible">
                      {textoDoValor}
                    </span>
                  )
                ) : (
                  textoDoValor
                )}
              </span>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
