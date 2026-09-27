/** @jsxImportSource react */
// Ver o comentário em `components/ui/movimento.tsx` (D-P6): sem esta
// anotação, o `.tsx` renderiza com o JSX-runtime FALSO do próprio Playwright
// -- e isto é a PRIMEIRA vez que `FitaCaixa` roda em Node (VistaLancamentos,
// Task 18); até aqui só era montada em browser (PainelPage, visual-empresa).
import { useEffect, useRef } from 'react';
import type { PointerEvent as ReactPointerEvent, MouseEvent as ReactMouseEvent } from 'react';
import { Link } from 'react-router-dom';
import { Scissors } from 'lucide-react';
import { cn } from '../../../../components/ui';
import { useMenosMovimento } from '../../../../components/ui/useMenosMovimento';
import { formatBRL } from '../../../../lib/format';
import { paths } from '../../../../routes/paths';
import type { ItemDaFita } from '../../../../lib/fitaCaixa';

export interface FitaCaixaProps {
  /** Lançamentos do mês ativo, já ordenados e limitados por `itensDaFita` (`lib/fitaCaixa.ts`). */
  itens: ItemDaFita[];
  /** Painel novo (§8.3): o bloco recolhido continua montado e a fita não pode rolar sozinha. */
  pausado?: boolean;
}

/** Pixels por segundo do passeio automático — devagar o bastante para ler. */
const VELOCIDADE_PX_S = 30;
/** Deslocamento a partir do qual um gesto é arrasto, não clique. */
const LIMIAR_ARRASTO_PX = 6;

/**
 * FitaCaixa — a fita de caixa registradora do Painel (microprocesso `13.1`).
 *
 * Fase FitaCaixa (02/09, nota `docs/superpowers/specs/2026-09-02-fita-caixa-arrastar.md`):
 * o marquee CSS (`.fita-marquee`) saiu. A fita agora é ROLAGEM REAL do
 * container, avançada por `requestAnimationFrame` — é o que permite arrastar
 * com o mouse e retomar do ponto onde a pessoa soltou:
 *
 * - anda sozinha; pousar o mouse ou focar um item pausa;
 * - arrastar (mouse) rola; soltar retoma DALI. No toque a rolagem nativa do
 *   `overflow-x: auto` já serve — nenhum `pointer` de toque é interceptado;
 * - a lista é duplicada para fechar o loop: quando `scrollLeft` passa da
 *   metade, volta meia largura (e o inverso ao arrastar para trás de zero);
 * - cada item é um `<Link>` para Lançamentos com `?item=<id>`; um arrasto
 *   maior que `LIMIAR_ARRASTO_PX` cancela o clique (não abre sem querer).
 *
 * `prefers-reduced-motion`: sem rAF, sem cópia duplicada — fita parada,
 * rolável e arrastável do mesmo jeito.
 */
export function FitaCaixa({ itens, pausado = false }: FitaCaixaProps) {
  //  O movimento reduzido vem do PROVEDOR (spec 2026-09-26-painel-novo §8.3):
  //  um lugar só, e ouvindo a mudança.
  const reduceMotion = useMenosMovimento();
  const trilhoRef = useRef<HTMLDivElement>(null);
  // Estado de gesto em refs (não `useState`): muda a cada quadro/pixel e não
  // deve re-renderizar a lista inteira.
  const pausadoRef = useRef(false);
  const arrastandoRef = useRef(false);
  const inicioXRef = useRef(0);
  const inicioScrollRef = useRef(0);
  const deslocadoRef = useRef(0);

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
    // Só mouse: no toque a rolagem nativa já faz o gesto certo.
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
        // Loop nos dois sentidos: arrastar para trás de zero cai na cópia.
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

  function aoClicarItem(e: ReactMouseEvent<HTMLAnchorElement>) {
    // Arrastou: o `click` que o navegador dispara ao soltar não é intenção
    // de abrir nada.
    if (deslocadoRef.current > LIMIAR_ARRASTO_PX) {
      e.preventDefault();
      e.stopPropagation();
      deslocadoRef.current = 0;
    }
  }

  if (itens.length === 0) {
    return (
      <div className="rounded-glass border-y-2 border-dashed border-border-glass bg-surface px-4 py-3 text-center text-sm text-text-muted">
        Nenhum lançamento neste mês.
      </div>
    );
  }

  return (
    <div className="relative border-y-2 border-dashed border-border-glass bg-surface" aria-label="Últimos lançamentos">
      <span aria-hidden className="absolute -top-[11px] left-4 flex items-center bg-surface px-1.5 text-text-muted">
        <Scissors size={14} strokeWidth={2} />
      </span>
      <div
        ref={trilhoRef}
        data-testid="fita-caixa-trilho"
        className={cn(
          'overflow-x-auto py-2 select-none',
          // Barra escondida: o passeio automático e o arrasto são a rolagem.
          '[scrollbar-width:none] [&::-webkit-scrollbar]:hidden',
          reduceMotion ? 'cursor-auto' : 'cursor-grab active:cursor-grabbing',
        )}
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
        <ul className="flex w-max">
          {linha.map((t, i) => {
            const entrada = t.tipo === 'entrada';
            const copia = duplicada && i >= itens.length;
            return (
              <li key={`${t.id}-${i}`} className="flex shrink-0 border-r border-dashed border-border-glass">
                <Link
                  to={`${paths.empresaLancamentos}?item=${t.id}`}
                  draggable={false}
                  onClick={aoClicarItem}
                  // A cópia do loop é só visual: fora da ordem de Tab e do
                  // leitor de tela, para não anunciar cada lançamento duas vezes.
                  tabIndex={copia ? -1 : 0}
                  aria-hidden={copia || undefined}
                  className={cn(
                    'flex min-h-11 items-center gap-2.5 px-6 font-dado text-xs whitespace-nowrap',
                    'rounded-control hover:bg-surface-hover',
                    'focus-visible:outline-2 focus-visible:outline-accent focus-visible:-outline-offset-2',
                  )}
                >
                  <span className="num font-semibold tracking-[0.08em] text-text-muted">{t.rotuloData}</span>
                  <span className="text-text-secondary">{t.descricao || 'Sem descrição'}</span>
                  {!t.efetivada ? (
                    <span className="rounded-pill bg-alerta-soft px-2 py-0.5 text-[9px] font-semibold tracking-wide text-alerta uppercase">
                      pendente
                    </span>
                  ) : null}
                  <span className={cn('num font-semibold', entrada ? 'text-positive' : 'text-negative')}>
                    {entrada ? '+' : '−'} {formatBRL(t.valor)}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
