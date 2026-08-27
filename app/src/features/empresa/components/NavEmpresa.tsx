import { Fragment, useSyncExternalStore } from 'react';
import { NavLink } from 'react-router-dom';
import { PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { cn } from '../../../components/ui';
import { ToggleTemaEmpresa } from './ToggleTemaEmpresa';
import { itensParaNav, ORDEM_DOS_GRUPOS, type ItemDeNavegacao } from '../itensDeNavegacao';
import { paths } from '../../../routes/paths';

/**
 * A navegação lateral do Volt Empresa em três modos (spec §4.3):
 *
 * | Modo    | Quando                        | Largura | Comportamento              |
 * |---------|-------------------------------|---------|----------------------------|
 * | Aberta  | ≥1024px, padrão               | 256px   | ícone + rótulo             |
 * | Trilha  | ≥1024px, recolhida pelo user  | 48px    | só ícone, rótulo `sr-only` |
 * | Gaveta  | <1024px, sempre               | 288px   | sobreposta, com véu        |
 *
 * O véu, a armadilha de foco e o `Esc` da Gaveta vivem em `AppShellEmpresa`
 * (Tarefa 6) — aqui o `<nav>` só reage a `gavetaAberta` (a classe
 * `translate-x-0`/`-translate-x-full`) e, quando ela está FECHADA abaixo de
 * 1024px, ganha `inert` — requisito herdado de uma ruling da revisão da
 * Tarefa 5 (ver `useAbaixoDoBreakpointLg` abaixo): sem isso os 9 links + 3
 * botões continuavam alcançáveis por Tab mesmo fora da tela.
 *
 * Todo valor exato (larguras, transição, filete, tooltip, wordmark, a
 * variante `'trilha'` do `ToggleTemaEmpresa`) vem da direção visual fechada
 * pela Tarefa 3:
 * `docs/superpowers/plans/2026-08-26-nav-retratil-direcao-visual.md`.
 * Nenhuma classe abaixo veio de template pronto — o `cn()` deste projeto é
 * `join(' ')` puro (`components/ui/utils.ts`), então classe de template
 * colidiria em silêncio com a da base (armadilha do `CLAUDE.md`).
 *
 * ── O que NÃO pode mudar aqui (seis arquivos de teste dependem) ─────────────
 * `data-nav-empresa` no `<nav>`; os itens são os ÚNICOS `<a>` dentro dele; a
 * contagem é 9 (8 sem `gerir_pessoas`); `aria-current="page"` e o
 * `box-shadow: inset 3px 0 0 var(--color-accent)` do item ativo — o único
 * traço de cor de marca nesta casca. O rótulo NUNCA sai do DOM: na Trilha ele
 * vira `sr-only`, o que preserva o nome acessível do link.
 */

export const ID_NAV_EMPRESA = 'nav-empresa';

// O breakpoint `lg:` do Tailwind deste projeto é `min-width: 1024px` (sem
// override de `screens`) — o complemento exato é `max-width: 1023.98px`
// (a mesma convenção que o próprio Tailwind usa para variantes `max-lg:`),
// para não haver 1px de sobreposição/lacuna entre as duas consultas.
const CONSULTA_ABAIXO_DO_BREAKPOINT_LG = '(max-width: 1023.98px)';

/**
 * `true` abaixo de 1024px — usado só para decidir o `inert` do `<nav>`
 * quando a Gaveta está fechada (Tarefa 6, ruling da revisão da Tarefa 5).
 * CSS não pode condicionar um atributo HTML, então o breakpoint precisa ser
 * lido em JS; `useSyncExternalStore` + `matchMedia` é o jeito sem duplicar a
 * media query como número mágico em outro lugar e sem `useEffect`+`useState`
 * (que pintaria um frame com o valor errado antes do efeito rodar).
 */
function useAbaixoDoBreakpointLg(): boolean {
  return useSyncExternalStore(
    (notificarMudanca) => {
      const consulta = window.matchMedia(CONSULTA_ABAIXO_DO_BREAKPOINT_LG);
      consulta.addEventListener('change', notificarMudanca);
      return () => consulta.removeEventListener('change', notificarMudanca);
    },
    () => window.matchMedia(CONSULTA_ABAIXO_DO_BREAKPOINT_LG).matches,
    // Server snapshot: este projeto é SPA puro (Vite), sem SSR — `false` aqui
    // nunca é servido ao usuário; existe só para satisfazer a assinatura.
    () => false,
  );
}

export interface NavEmpresaProps {
  podeGerirPessoas: boolean;
  /** Aberta (`false`) ou Trilha (`true`). Só tem efeito a partir de `lg:`. */
  recolhida: boolean;
  aoAlternarRecolhida: () => void;
  /** Gaveta aberta (<1024px). */
  gavetaAberta: boolean;
  aoFecharGaveta: () => void;
}

export function NavEmpresa({
  podeGerirPessoas,
  recolhida,
  aoAlternarRecolhida,
  gavetaAberta,
  aoFecharGaveta,
}: NavEmpresaProps) {
  const itens = itensParaNav(podeGerirPessoas);
  const IconeDoBotao = recolhida ? PanelLeftOpen : PanelLeftClose;
  const abaixoDoBreakpointLg = useAbaixoDoBreakpointLg();
  // Requisito herdado da revisão da Tarefa 5: abaixo de 1024px, com a Gaveta
  // FECHADA, o `<nav>` precisa ficar inalcançável por teclado e leitor de
  // tela — hoje ele só sai da tela visualmente (`-translate-x-full`), mas os
  // 9 links + 3 botões continuam no tab order. A ≥1024px `inert` NUNCA se
  // aplica: a barra ali está sempre alcançável (Aberta ou Trilha).
  const gavetaInalcancavel = abaixoDoBreakpointLg && !gavetaAberta;

  return (
    <nav
      id={ID_NAV_EMPRESA}
      data-nav-empresa
      data-modo={recolhida ? 'trilha' : 'aberta'}
      aria-label="Navegação principal"
      inert={gavetaInalcancavel ? true : undefined}
      className={cn(
        // Comum aos três modos.
        'flex flex-col gap-1 bg-surface-strong py-4 text-text-secondary px-4',
        recolhida && 'lg:px-1',
        // Base (<1024px): a Gaveta. `absolute` + `translateX` — nunca `left`
        // solto. Sem elemento intermediário entre o `<nav>` e os `<a>` (spec
        // §5.5). `z-50` (Tarefa 6) — a mesma família de sobreposição do
        // `PaletaComandos`/`DrawerDetalhes` — para o painel ficar ACIMA do
        // véu (`z-40`, `AppShellEmpresa.tsx`); a `lg:z-30` abaixo neutraliza
        // isso quando a barra volta a ser trilho/coluna.
        'absolute inset-y-0 left-0 z-50 w-72 border-r border-border-glass shadow-glass-lg',
        'transition-transform duration-[var(--duration-slow)] ease-glass motion-reduce:transition-none',
        gavetaAberta ? 'translate-x-0' : '-translate-x-full',
        // ≥1024px: coluna no fluxo (contrapesos obrigatórios — §4 do
        // documento: sem eles o trilho herdaria a borda/sombra/translate da
        // Gaveta e sairia da tela, ou vestiria a borda que a dobra do
        // tooltip precisa atravessar sem costura).
        'lg:relative lg:z-30 lg:translate-x-0 lg:border-r-0 lg:shadow-none',
        'lg:w-[var(--nav-empresa-largura)]',
        'lg:transition-[width,padding] lg:duration-[var(--duration-base)] lg:ease-glass lg:motion-reduce:transition-none',
      )}
    >
      {/* ── Cabeçalho: wordmark + botão de recolher ─────────────────────── */}
      <div className="flex min-h-11 items-center justify-between border-b border-border-glass-strong pb-2">
        <span
          className={cn(
            'px-2 text-[15px] font-extrabold tracking-[0.13em] text-text-primary',
            recolhida && 'lg:sr-only',
          )}
        >
          VOLT
        </span>
        <button
          type="button"
          onClick={aoAlternarRecolhida}
          aria-expanded={!recolhida}
          aria-controls={ID_NAV_EMPRESA}
          className={cn(
            'hidden min-h-11 w-10 items-center justify-center rounded-lg px-3 text-text-secondary lg:flex',
            'hover:bg-surface-hover',
            'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
          )}
        >
          {/* Nome acessível TEXTUAL, não `aria-label` num ícone mudo. */}
          <IconeDoBotao size={16} aria-hidden />
          <span className="sr-only">{recolhida ? 'Expandir navegação' : 'Recolher navegação'}</span>
        </button>
        {/* Só na Gaveta: fechar sem depender do véu nem do Esc (Tarefa 6). */}
        <button
          type="button"
          onClick={aoFecharGaveta}
          className={cn(
            'flex size-9 items-center justify-center rounded-lg text-text-secondary lg:hidden',
            'hover:bg-surface-hover',
            'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
          )}
        >
          <PanelLeftClose size={16} aria-hidden />
          <span className="sr-only">Fechar navegação</span>
        </button>
      </div>

      {/* ── Os três grupos, separados por filete, SEM título de grupo ───── */}
      {ORDEM_DOS_GRUPOS.map((grupo, indice) => {
        const doGrupo = itens.filter((item) => item.grupo === grupo);
        if (doGrupo.length === 0) return null;
        return (
          // `<Fragment>`, não um `<div className="contents">`: `display: contents`
          // deixa o LAYOUT idêntico, mas no DOM os `<a>` viram netos do `<nav>`,
          // não filhos — contradiz o contrato literal que o spec §5.5 exige e que
          // o documento da Tarefa 3 (§5.15) declara impossível de contornar com
          // wrapper nenhum. `Fragment` produz zero nós DOM: os `<a>` continuam
          // filhos diretos do `<nav>`.
          <Fragment key={grupo}>
            {indice > 0 && <div aria-hidden className="my-2 border-t border-border-glass" />}
            {doGrupo.map((item) => (
              <ItemDaNav key={item.para} item={item} recolhida={recolhida} aoFecharGaveta={aoFecharGaveta} />
            ))}
          </Fragment>
        );
      })}

      {/* ── Rodapé: tema ────────────────────────────────────────────────── */}
      <div className="mt-auto border-t border-border-glass-strong pt-2">
        <ToggleTemaEmpresa modo={recolhida ? 'trilha' : 'pilula'} className="ml-1 lg:ml-0" />
      </div>
    </nav>
  );
}

/**
 * Um item. O tooltip da Trilha é um `<span aria-hidden>` posicionado à
 * direita — "a metade que faltava da linha" (documento da Tarefa 3, §2),
 * revelado por `group-hover:` / `group-focus-visible:`. **Nunca o atributo
 * `title`**: ele não aparece por teclado e não existe no toque (spec §4.5).
 *
 * ── A bifurcação do tooltip (`invisible` + `opacity-0`) ─────────────────────
 * `opacity-0` sozinho não tira o elemento do viewport (`not.toBeInViewport()`
 * continuaria vendo uma caixa transparente, mas presente). O documento da
 * Tarefa 3 (§3.7) fecha a técnica: `invisible` (não `hidden`, para a
 * opacidade ter o que animar) + `opacity-0`, revelados juntos por
 * `group-hover:visible group-hover:opacity-100` /
 * `group-focus-visible:visible group-focus-visible:opacity-100`. É a mesma
 * técnica usada no tooltip do `ToggleTemaEmpresa` em modo `'trilha'`.
 */
function ItemDaNav({
  item,
  recolhida,
  aoFecharGaveta,
}: {
  item: ItemDeNavegacao;
  recolhida: boolean;
  aoFecharGaveta: () => void;
}) {
  const { para, rotulo, Icone } = item;
  return (
    <NavLink
      to={para}
      onClick={aoFecharGaveta}
      // Só o Painel precisa de `end`: `/empresa` é PREFIXO de toda outra rota
      // da seção, então sem isto ele ficaria "ativo" em qualquer aba — dois
      // `aria-current` ao mesmo tempo.
      end={para === paths.empresaPainel}
      className={({ isActive }) =>
        cn(
          'group relative flex min-h-11 items-center gap-2 whitespace-nowrap rounded-lg px-3 text-[13px]',
          'transition-colors duration-[var(--duration-fast)] ease-glass motion-reduce:transition-none',
          recolhida && 'lg:w-10',
          'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
          // A régua vertical de destaque. Não é decoração opcional — é o único
          // traço de cor de marca nesta casca, e `empresa-shell-item-ativo`
          // mede o valor computado dela.
          isActive
            ? 'bg-accent-soft font-semibold text-text-primary shadow-[inset_3px_0_0_var(--color-accent)]'
            : 'hover:bg-surface-hover',
        )
      }
    >
      <Icone size={16} aria-hidden className="shrink-0" />
      {/* O rótulo NUNCA sai do DOM — na Trilha vira `sr-only`, o que preserva
          o nome acessível do link (e mantém `toHaveText` dos testes casando). */}
      <span className={recolhida ? 'lg:sr-only' : undefined}>{rotulo}</span>
      {recolhida && (
        <span
          data-dica
          aria-hidden
          className={cn(
            'pointer-events-none invisible absolute top-1/2 left-[calc(100%+4px)] z-50',
            'hidden h-11 -translate-y-1/2 items-center whitespace-nowrap',
            'rounded-l-none rounded-r-lg border border-l-0 border-border-glass-strong',
            'bg-surface-strong px-3 text-[13px] text-text-primary shadow-glass-sm',
            'lg:flex',
            'opacity-0 transition-opacity duration-[var(--duration-fast)] ease-glass',
            'group-hover:visible group-hover:opacity-100',
            'group-focus-visible:visible group-focus-visible:opacity-100',
            'motion-reduce:transition-none',
          )}
        >
          {rotulo}
        </span>
      )}
    </NavLink>
  );
}
