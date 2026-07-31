import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { EstadoAgua, NivelAgua } from '../../lib/fluxo';
import { MarContexto, useNivelDoMar } from './marContexto';

/** Rolagem (px) em que o mergulho satura: daqui para baixo é fundo total. */
const CURSO_MERGULHO = 700;

/**
 * Cor do corpo d'água por estado. Cor NUNCA é o único portador: quem informa o
 * estado é o rótulo escrito do Reservatório e o próprio nível.
 *
 * Todos os tokens são gradientes, então entram em `backgroundImage` (longhand),
 * nunca no atalho `background`: o CSSOM serializa atalho-com-`var()` como
 * string vazia, e o teste da Tarefa 9 precisa LER de volta qual token foi
 * aplicado.
 */
const AGUA_POR_ESTADO: Record<EstadoAgua, string> = {
  neutro: 'var(--mare-agua)',
  normal: 'var(--mare-agua)',
  alerta: 'var(--mare-agua-alerta)',
  excedido: 'var(--mare-agua-excedida)',
};

/** Mesmos caminhos das ondas do Reservatório — a superfície é a mesma água. */
const ONDA_ALTA =
  'M0,16 C40,8 80,24 140,16 C200,8 240,24 280,16 C320,8 360,24 420,16 C480,8 520,24 560,16 L560,120 L0,120 Z';
const ONDA_BAIXA =
  'M0,20 C50,12 90,28 150,20 C210,12 250,28 290,20 C330,12 370,28 430,20 C490,12 530,28 560,20 L560,120 L0,120 Z';

/** [esquerda %, lado px, duração, atraso] — cinco, e só cinco. */
const BOLHAS: ReadonlyArray<readonly [number, number, string, string]> = [
  [8, 12, '14s', '0s'],
  [22, 6, '18s', '3s'],
  [45, 9, '16s', '7s'],
  [63, 5, '20s', '1.5s'],
  [78, 10, '15s', '9s'],
];

/**
 * Recorte das bolhas: elas são o único elemento do mar que atravessa a tela
 * verticalmente, e cruzar por baixo de uma superfície com `backdrop-filter`
 * obriga o compositor a refiltrá-la a cada quadro. São pura decoração sem papel
 * informativo, então recortá-las é grátis. A faixa da SUPERFÍCIE não é
 * recortada — ela carrega o nível.
 */
const RECORTE_BOLHAS =
  'inset(var(--mare-faixa-topo) 0 calc(var(--mare-faixa-base) + env(safe-area-inset-bottom, 0px)) var(--mare-faixa-lateral))';

function mesmoNivel(a: NivelAgua | null, b: NivelAgua | null): boolean {
  if (a === null || b === null) return a === b;
  return (
    a.fracao === b.fracao &&
    a.estado === b.estado &&
    a.temBase === b.temBase &&
    a.rotulo === b.rotulo
  );
}

/**
 * Guarda o nível publicado pela página ativa. Fica no `AppShell`, acima de
 * tudo. Como `children` é o mesmo elemento entre renders, uma troca de nível
 * re-renderiza só o `<Mar>` (React propaga contexto mesmo através de bailout);
 * a árvore da página não é tocada.
 */
export function MarProvider({ children }: { children: ReactNode }) {
  const [nivel, definirEstado] = useState<NivelAgua | null>(null);

  // Ignora publicação EQUIVALENTE: republicar um nível numericamente igual não
  // troca o estado, então não re-renderiza ninguém. Este guarda sozinho NÃO
  // impede realimentação — ele compara contra o estado atual, e a sequência
  // `null` (do cleanup) → objeto novo escapa dele nas duas comparações. Quem
  // fecha o laço é a lista de dependências por campo do `useMar`; ver o
  // comentário em `marContexto.ts`.
  const definirNivel = useCallback((proximo: NivelAgua | null) => {
    definirEstado((atual) => (mesmoNivel(atual, proximo) ? atual : proximo));
  }, []);

  const valor = useMemo(() => ({ nivel, definirNivel }), [nivel, definirNivel]);

  return <MarContexto.Provider value={valor}>{children}</MarContexto.Provider>;
}

/**
 * O Mar: a viewport inteira é o reservatório.
 *
 * Céu opaco, corpo d'água deslocado por `translateY` (nunca `height`),
 * superfície ondulando na fronteira, bolhas recortadas e o véu do mergulho por
 * cima de tudo. `fixed inset-0`: contribuição para o fluxo do documento = 0px,
 * em todos os estados, em todas as rotas.
 */
export function Mar() {
  const nivel = useNivelDoMar();
  const fundo = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Movimento reduzido: o listener nem é registrado, e o véu fica em 0 para
    // sempre (a opacidade inicial vem do CSS, não de prop do React).
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let quadro = 0;
    const aoRolar = () => {
      if (quadro !== 0) return;
      quadro = window.requestAnimationFrame(() => {
        // NUNCA setState aqui: este componente vive no AppShell, e um setState
        // por quadro de rolagem re-renderizaria a árvore inteira a 60 Hz.
        const el = fundo.current;
        if (el) el.style.opacity = String(Math.min(1, window.scrollY / CURSO_MERGULHO));
        quadro = 0;
      });
    };
    aoRolar();
    window.addEventListener('scroll', aoRolar, { passive: true });
    return () => {
      window.removeEventListener('scroll', aoRolar);
      // Sem isto, um quadro já agendado ainda rodaria depois do desmonte e
      // escreveria num elemento órfão.
      if (quadro !== 0) window.cancelAnimationFrame(quadro);
    };
  }, []);

  // Calmaria: sem denominador real não há linha d'água nenhuma. Não é um mar em
  // 0% — é um mar SEM linha, e essa ausência é a mensagem.
  const temAgua = nivel !== null && nivel.temBase;

  return (
    <div
      aria-hidden
      data-mare
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
    >
      <div className="absolute inset-0" style={{ backgroundImage: 'var(--mare-ceu)' }} />

      {temAgua ? (
        <div
          data-mare-agua
          className="absolute inset-0 transition-transform duration-[900ms] ease-glass motion-reduce:transition-none"
          style={{ transform: `translateY(${(1 - nivel.fracao) * 100}%)` }}
        >
          {/* Corpo primeiro, superfície depois: a faixa de ondas tem de PINTAR
              POR CIMA do corpo, senão o gradiente a cobriria pela metade. */}
          <div
            className="absolute inset-0"
            style={{ backgroundImage: AGUA_POR_ESTADO[nivel.estado] }}
          />
          <div
            data-mare-superficie
            className="absolute inset-x-0 top-[-14px] h-[30px] overflow-hidden"
          >
            <div className="absolute left-0 top-0 h-full w-[200%] animate-[ondular_16s_linear_infinite] motion-reduce:animate-none">
              <svg viewBox="0 0 560 120" preserveAspectRatio="none" className="block h-full w-full">
                <path d={ONDA_ALTA} fill="var(--mare-onda-a)" />
              </svg>
            </div>
            <div className="absolute left-0 top-[6px] h-full w-[200%] opacity-70 animate-[ondular_23s_linear_infinite_reverse] motion-reduce:animate-none">
              <svg viewBox="0 0 560 120" preserveAspectRatio="none" className="block h-full w-full">
                <path d={ONDA_BAIXA} fill="var(--mare-onda-b)" />
              </svg>
            </div>
          </div>
        </div>
      ) : null}

      {temAgua ? (
        <div className="absolute inset-0 overflow-hidden" style={{ clipPath: RECORTE_BOLHAS }}>
          {BOLHAS.map(([esquerda, lado, duracao, atraso]) => (
            <span
              key={`${esquerda}-${lado}`}
              data-mare-bolha
              className="absolute bottom-[-20px] rounded-full opacity-0 animate-[subir-bolha_linear_infinite] motion-reduce:hidden"
              style={{
                left: `${esquerda}%`,
                width: `${lado}px`,
                height: `${lado}px`,
                border: '1.5px solid var(--mare-bolha)',
                animationDuration: duracao,
                animationDelay: atraso,
              }}
            />
          ))}
        </div>
      ) : null}

      <div ref={fundo} data-mare-fundo />
    </div>
  );
}
