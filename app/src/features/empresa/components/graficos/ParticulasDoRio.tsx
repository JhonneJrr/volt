/** @jsxImportSource react */
// Ver o comentário em `components/ui/movimento.tsx` (D-P6): sem esta
// anotação, o `.tsx` renderiza com o JSX-runtime FALSO do próprio Playwright.
import { useEffect, useRef, useState } from 'react';
import { useMenosMovimento } from '../../../../components/ui/useMenosMovimento';
import { H, MARGEM_DIR, MARGEM_ESQ, W, avancarParticula, criarParticulas, quantasParticulas, yNaCurva, BASE } from './geometriaDoRio';
import type { Particula, Ponto } from './geometriaDoRio';

function lerCor(token: string): string {
  if (typeof window === 'undefined') return '#000';
  return getComputedStyle(document.documentElement).getPropertyValue(token).trim() || '#000';
}

/** As cores das pernas, relidas quando o tema troca (a classe `dark` do `html`, §8.7). */
function useCoresDoRio(): { entrada: string; saida: string } {
  const [cores, setCores] = useState(() => ({ entrada: lerCor('--color-accent'), saida: lerCor('--color-negative') }));
  useEffect(() => {
    if (typeof MutationObserver === 'undefined') return;
    const obs = new MutationObserver(() =>
      setCores({ entrada: lerCor('--color-accent'), saida: lerCor('--color-negative') }),
    );
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'data-theme'] });
    return () => obs.disconnect();
  }, []);
  return cores;
}

/**
 * As partículas do rio (spec §8.3; D9): um `canvas` atrás do SVG. Entradas
 * correm para a direita acima da base; saídas para a esquerda abaixo. Param
 * fora da tela, com a aba oculta e com o bloco recolhido; NÃO MONTAM no
 * movimento reduzido.
 */
export function ParticulasDoRio({
  pe,
  ps,
  volumeReais,
  pausado,
}: {
  pe: readonly Ponto[];
  ps: readonly Ponto[];
  volumeReais: number;
  pausado: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const menos = useMenosMovimento();
  const cores = useCoresDoRio();
  const [emTela, setEmTela] = useState(false);
  const [abaVisivel, setAbaVisivel] = useState(true);
  const particulas = useRef<Particula[]>([]);

  useEffect(() => {
    const el = ref.current;
    if (el === null || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(([e]) => setEmTela(e?.isIntersecting ?? false));
    io.observe(el);
    return () => io.disconnect();
  }, [menos]);

  useEffect(() => {
    const aoMudar = () => setAbaVisivel(document.visibilityState === 'visible');
    aoMudar();
    document.addEventListener('visibilitychange', aoMudar);
    return () => document.removeEventListener('visibilitychange', aoMudar);
  }, []);

  useEffect(() => {
    particulas.current = criarParticulas(quantasParticulas(volumeReais), Math.random);
  }, [volumeReais]);

  const rodando = !menos && !pausado && emTela && abaVisivel;

  useEffect(() => {
    const canvas = ref.current;
    if (!rodando || canvas === null) return;
    const ctx = canvas.getContext('2d');
    if (ctx === null) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(canvas.clientWidth * dpr);
    canvas.height = Math.round(canvas.clientHeight * dpr);
    const sx = canvas.width / W;
    const sy = canvas.height / H;
    let anterior = performance.now();
    let quadro = 0;
    const desenhar = (agora: number) => {
      const dt = Math.min(0.05, (agora - anterior) / 1000);
      anterior = agora;
      //  O rastro: apaga só um pouco do quadro anterior.
      ctx.globalCompositeOperation = 'destination-out';
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.globalCompositeOperation = 'source-over';
      particulas.current = particulas.current.map((p) => avancarParticula(p, dt, MARGEM_ESQ, W - MARGEM_DIR));
      for (const p of particulas.current) {
        const curva = p.perna === 'entrada' ? pe : ps;
        const yLinha = yNaCurva(curva, p.x);
        const y = p.naLinha ? yLinha : BASE + (yLinha - BASE) * p.desvio;
        ctx.globalAlpha = p.naLinha ? 0.85 : 0.4;
        ctx.fillStyle = p.perna === 'entrada' ? cores.entrada : cores.saida;
        ctx.beginPath();
        ctx.arc(p.x * sx, y * sy, p.tamanho * dpr, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      quadro = requestAnimationFrame(desenhar);
    };
    quadro = requestAnimationFrame(desenhar);
    return () => {
      cancelAnimationFrame(quadro);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    };
  }, [rodando, pe, ps, cores]);

  if (menos) return null;
  return <canvas ref={ref} aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full" />;
}
