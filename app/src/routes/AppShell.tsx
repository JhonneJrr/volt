import type { ReactNode } from 'react';
import { Link, NavLink } from 'react-router-dom';
import type { LucideIcon } from 'lucide-react';
import { Receipt, Wallet, Target, ChartLine, Sparkles, Settings, Zap } from 'lucide-react';
import { Mar, MarProvider } from '../components/fluxo/Mar';
import { ThemeToggle } from '../components/ui';
import { cn } from '../components/ui/utils';
import { useNomeDoEspacoAtivo } from '../features/espacos/useNomeDoEspacoAtivo';
import { paths } from './paths';

type NavItem = {
  to: string;
  label: string;
  Icone: LucideIcon;
};

/**
 * As abas da barra. CINCO — e continuam cinco depois da Fase 7b.
 *
 * PLANO B, EXECUTADO EM 2026-08-01. O spec da 7b (premissa 3) previa uma sexta
 * aba "Investir" com um portão: sem overflow horizontal a 320px, "decisão tomada
 * pelo TESTE, não por opinião". O teste mediu e REPROVOU:
 *
 *   320px → a barra precisa de 340px e tem 304 ⇒ o 6º item termina em
 *           x = 348,28: 28,3px fora da tela. "Consultor" sai cortado e a parte
 *           VISÍVEL do alvo tocável cai para ~32px, abaixo do piso de 44px.
 *   360px → couberam na régua, no limite.  390px → folga.
 *
 * O cheque de overflow do documento é CEGO para isso: a barra é `position: fixed`
 * e elemento fixo não entra no overflow rolável do Chrome. Por isso o portão de
 * verdade mede item a item com `getBoundingClientRect` — ver
 * `tests/visual/investir.spec.ts`, que falha se a 6ª aba voltar para cá.
 *
 * A rota `/investir`, a tela, os hooks e a Edge Function CONTINUAM existindo: o
 * ponto de entrada mudou para um card dentro da Carteira
 * (`features/carteira/components/CardInvestimentos.tsx`).
 */
const NAV_ITEMS: NavItem[] = [
  { to: paths.gastos, label: 'Gastos', Icone: Receipt },
  { to: paths.carteira, label: 'Carteira', Icone: Wallet },
  { to: paths.metas, label: 'Metas', Icone: Target },
  { to: paths.analises, label: 'Análises', Icone: ChartLine },
  { to: paths.consultor, label: 'Consultor', Icone: Sparkles },
];

/**
 * O INDICADOR DE ESPAÇO — o único sinal da fase Empresa dentro da casca.
 *
 * Ele ocupa a SEGUNDA LINHA da marca, a mesma da assinatura NOVRA, e só quando
 * há empresa ativa. Escolha deliberada: a 320px o cabeçalho não tem 100px
 * sobrando para um seletor com nome de empresa, e empurrar um controle novo para
 * lá repetiria o erro que a 6ª aba da Fase 7b cometeu na bottom nav. Reaproveitar
 * a linha custa zero pixel de largura e zero de altura — e, no momento em que o
 * app está mostrando o caixa de OUTRA pessoa jurídica, dizer de quem é o dinheiro
 * vale mais do que repetir quem fez o app.
 *
 * Quem é pessoa física nunca vê isto: `useNomeDoEspacoAtivo()` devolve `null` no
 * espaço pessoal e a assinatura fica exatamente como sempre foi.
 *
 * A troca de espaço não acontece aqui — acontece em Ajustes, que é para onde
 * este atalho leva.
 */
function Brand() {
  const nomeEspaco = useNomeDoEspacoAtivo();

  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <span
        aria-hidden
        className="flex size-9 shrink-0 items-center justify-center rounded-glass-sm bg-accent-soft text-accent-strong shadow-glass-sm"
      >
        <Zap size={20} strokeWidth={2.25} />
      </span>
      <div className="flex min-w-0 flex-col">
        {/* O wordmark carrega a face display (Space Grotesk), não a de texto —
            era o inverso: a assinatura levava a display e o nome do produto não. */}
        <span className="font-display text-[1.0625rem] leading-none font-bold tracking-[-0.035em] text-text-primary">
          Volt
        </span>
        {nomeEspaco === null ? (
          <span className="mt-1 flex items-center gap-1.5 text-[0.55rem] leading-none text-text-muted">
            {/* A ênfase é uma luz de standby, não o texto piscando: oscilar a
                opacidade da frase derrubaria o contraste AA no meio do ciclo. */}
            <span aria-hidden className="led-novra size-[5px] shrink-0 rounded-full bg-accent" />
            <span>
              Desenvolvido por{' '}
              <span className="font-semibold tracking-[0.1em] text-text-secondary">NOVRA</span>
            </span>
          </span>
        ) : (
          <Link
            to={paths.ajustes}
            className={cn(
              'mt-1 -mb-0.5 flex min-w-0 items-center gap-1.5 rounded-pill py-0.5 pr-1',
              'text-[0.625rem] leading-none text-text-secondary',
              'transition-colors duration-[var(--duration-fast)] ease-glass hover:text-text-primary',
              'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
            )}
          >
            <span aria-hidden className="size-[5px] shrink-0 rounded-full bg-accent" />
            <span className="sr-only">Espaço ativo:</span>
            <span className="max-w-[8rem] truncate font-medium">{nomeEspaco}</span>
          </Link>
        )}
      </div>
    </div>
  );
}

/**
 * AppShell — casca visual de navegação (apresentacional, sem lógica de dados).
 *
 * Mobile-first: navegação inferior (bottom nav) glass fixa no Android/telas
 * pequenas; em telas grandes, uma barra lateral. O estado ativo é destacado e
 * exposto por `aria-current` (via NavLink). Recebe o conteúdo por `children`
 * para poder ser reusada tanto pelo `AppLayout` (rota real) quanto pela rota de
 * preview de desenvolvimento.
 */
export function AppShell({ children }: { children: ReactNode }) {
  return (
    <MarProvider>
      <div className="min-h-svh lg:flex">
        {/*
          A camada de ambiente, montada UMA vez para o app inteiro: trocar de aba
          não a remonta. É `fixed`, logo 0px de altura no fluxo — e nenhum
          ancestral dela pode ganhar `transform`, `filter` ou
          `will-change: transform`, ou o `fixed` deixa de valer pela viewport.
        */}
        <Mar />
        {/* Sidebar — desktop */}
        <aside className="sticky top-0 hidden h-svh w-64 shrink-0 flex-col gap-8 border-r border-border-glass bg-surface p-5 backdrop-blur-xl lg:flex">
          <Brand />
          <nav aria-label="Navegação principal" className="flex flex-col gap-1.5">
            {NAV_ITEMS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  cn(
                    'flex items-center gap-3 rounded-glass-sm px-3.5 py-2.5 text-sm font-medium',
                    'transition-[background-color,color] duration-[var(--duration-base)] ease-glass',
                    'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
                    isActive
                      ? 'bg-accent-soft text-accent-strong'
                      : 'text-text-secondary hover:bg-surface-hover hover:text-text-primary',
                  )
                }
              >
                <item.Icone size={20} strokeWidth={2} aria-hidden />
                {item.label}
              </NavLink>
            ))}
          </nav>
          <div className="mt-auto flex flex-col gap-3">
            <NavLink
              to={paths.ajustes}
              className={({ isActive }) =>
                cn(
                  'flex items-center gap-3 rounded-glass-sm px-3.5 py-2.5 text-sm font-medium',
                  'transition-[background-color,color] duration-[var(--duration-base)] ease-glass',
                  'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
                  isActive
                    ? 'bg-accent-soft text-accent-strong'
                    : 'text-text-secondary hover:bg-surface-hover hover:text-text-primary',
                )
              }
            >
              <Settings size={20} strokeWidth={2} aria-hidden />
              Ajustes
            </NavLink>
            <div className="flex items-center justify-between">
              <span className="text-xs text-text-muted">Tema</span>
              <ThemeToggle />
            </div>
          </div>
        </aside>

        {/* Top bar — mobile */}
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-border-glass bg-surface px-4 py-3 backdrop-blur-xl lg:hidden">
          <Brand />
          <div className="flex items-center gap-1">
            <NavLink
              to={paths.ajustes}
              aria-label="Ajustes"
              className={({ isActive }) =>
                cn(
                  'flex size-9 items-center justify-center rounded-pill text-lg leading-none',
                  'transition-colors duration-[var(--duration-fast)] ease-glass',
                  'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
                  isActive
                    ? 'bg-accent-soft text-accent-strong'
                    : 'text-text-secondary hover:bg-surface-hover hover:text-text-primary',
                )
              }
            >
              <Settings size={20} strokeWidth={2} aria-hidden />
            </NavLink>
            <ThemeToggle />
          </div>
        </header>

        {/* Conteúdo */}
        {/*
          `relative` SEM z-index: basta para pintar acima do Mar (que é
          `fixed z-0`), porque ambos caem no mesmo grupo de pintura e o <main>
          vem depois em ordem de árvore. Um z-index numérico aqui criaria
          CONTEXTO DE EMPILHAMENTO e clamparia tudo que é filho do <main> —
          inclusive o diálogo `fixed z-50` e o véu do leque `z-40`, que ficariam
          por baixo da bottom nav `fixed z-30`, irmã do <main>. Ver o teste
          "a barra de navegação não sobe por cima do diálogo aberto".
        */}
        <main className="relative min-w-0 flex-1 px-4 pb-[calc(7rem_+_env(safe-area-inset-bottom))] pt-5 sm:px-6 lg:px-10 lg:pb-10 lg:pt-8">
          <div className="mx-auto w-full max-w-5xl">{children}</div>
        </main>

        {/* Bottom nav — mobile */}
        <nav
          aria-label="Navegação principal"
          className="fixed inset-x-0 bottom-0 z-30 border-t border-border-glass bg-surface-strong px-2 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl lg:hidden"
        >
          <ul className="mx-auto flex max-w-md items-stretch justify-around">
            {NAV_ITEMS.map((item) => (
              <li key={item.to} className="flex-1">
                <NavLink
                  to={item.to}
                  className={({ isActive }) =>
                    cn(
                      'flex flex-col items-center gap-0.5 rounded-glass-sm px-1 py-2 text-[0.7rem] font-medium',
                      'transition-colors duration-[var(--duration-base)] ease-glass',
                      'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
                      isActive ? 'text-accent-strong' : 'text-text-muted',
                    )
                  }
                >
                  {({ isActive }) => (
                    <>
                      <span
                        aria-hidden
                        className={cn(
                          'flex h-8 w-12 items-center justify-center rounded-pill',
                          'transition-colors duration-[var(--duration-base)] ease-glass',
                          isActive && 'bg-accent-soft',
                        )}
                      >
                        <item.Icone size={20} strokeWidth={2} />
                      </span>
                      {item.label}
                    </>
                  )}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </MarProvider>
  );
}
