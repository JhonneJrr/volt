import { Fragment, useSyncExternalStore } from 'react';
import { NavLink } from 'react-router-dom';
import { PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { cn } from '../../../components/ui';
import { ToggleTemaEmpresa } from './ToggleTemaEmpresa';
import { itensParaNav, ORDEM_DOS_GRUPOS, type ItemDeNavegacao } from '../itensDeNavegacao';
import { paths } from '../../../routes/paths';
import type { VinculoParaModulo } from '../../../lib/permissoes';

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
 * `data-nav-empresa` no `<nav>`; os itens são os ÚNICOS `<a>` dentro dele;
 * `aria-current="page"` e o `box-shadow: inset 3px 0 0 var(--color-accent)` do
 * item ativo — o único traço de cor de marca nesta casca. O rótulo NUNCA sai do
 * DOM: na Trilha ele vira `sr-only`, o que preserva o nome acessível do link.
 *
 * ⚠️ A CONTAGEM NÃO É FIXA, e o número que morava nesta frase ("a contagem é
 * 9") estava errado desde a fase Comercial. Desde a fase Hierarquia (22/09) ela
 * depende do CARGO: os testes derivam de `itensParaNav(...).length`, nunca de
 * um literal.
 */

export const ID_NAV_EMPRESA = 'nav-empresa';

// O breakpoint `lg:` do Tailwind deste projeto é `min-width: 1024px` (sem
// override de `screens`) — o complemento exato é `max-width: 1023.98px`
// (a mesma convenção que o próprio Tailwind usa para variantes `max-lg:`),
// para não haver 1px de sobreposição/lacuna entre as duas consultas.
const CONSULTA_ABAIXO_DO_BREAKPOINT_LG = '(max-width: 1023.98px)';

/**
 * `true` abaixo de 1024px. Usado para decidir o `inert` do `<nav>` quando a
 * Gaveta está fechada (Tarefa 6, ruling da revisão da Tarefa 5) E, desde a
 * revisão do Fix round 1, também por `AppShellEmpresa` (fecha a Gaveta
 * sozinha ao cruzar para ≥1024px — Important 5) e por este arquivo (decide a
 * variante do `ToggleTemaEmpresa` — Important 3). Exportado por isso: um
 * segundo `matchMedia` duplicado em `AppShellEmpresa.tsx` seria a mesma
 * consulta escrita duas vezes, com risco real de divergir.
 *
 * CSS não pode condicionar um atributo HTML, então o breakpoint precisa ser
 * lido em JS; `useSyncExternalStore` + `matchMedia` é o jeito sem duplicar a
 * media query como número mágico em outro lugar e sem `useEffect`+`useState`
 * (que pintaria um frame com o valor errado antes do efeito rodar).
 */
// oxlint-disable-next-line react/only-export-components -- hook reexportado de propósito (ToggleTemaEmpresa.tsx tem o mesmo padrão para alternarTemaCircular): evita duplicar o matchMedia em AppShellEmpresa.tsx.
export function useAbaixoDoBreakpointLg(): boolean {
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
  /** O vinculo de quem olha. `null` enquanto carrega -- fail-closed. */
  vinculo: VinculoParaModulo;
  /** Aberta (`false`) ou Trilha (`true`). Só tem efeito a partir de `lg:`. */
  recolhida: boolean;
  aoAlternarRecolhida: () => void;
  /** Gaveta aberta (<1024px). */
  gavetaAberta: boolean;
  aoFecharGaveta: () => void;
}

export function NavEmpresa({
  podeGerirPessoas,
  vinculo,
  recolhida,
  aoAlternarRecolhida,
  gavetaAberta,
  aoFecharGaveta,
}: NavEmpresaProps) {
  const itens = itensParaNav(podeGerirPessoas, vinculo);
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
      data-modo={abaixoDoBreakpointLg ? 'gaveta' : recolhida ? 'trilha' : 'aberta'}
      aria-label="Navegação principal"
      inert={gavetaInalcancavel ? true : undefined}
      className={cn(
        // Comum aos três modos.
        'flex flex-col gap-1 bg-surface-strong py-4 text-text-secondary px-4',
        recolhida && 'lg:px-1',
        // Base (<1024px): a Gaveta. `fixed` (NÃO `absolute`) + `translateX`
        // — nunca `left` solto. Fix round 1 (Critical 1 da revisão): o
        // `<nav>` é filho direto do flex row de `AppShellEmpresa.tsx`, que
        // não tem `position: relative` — um `<nav>` `absolute` sem ancestral
        // posicionado usa o INITIAL CONTAINING BLOCK como referência, que
        // ROLA junto com o documento (ao contrário de `fixed`, ancorado na
        // viewport). Numa página já rolada (Lançamentos, DRE — onde a Gaveta
        // mais importa), o painel nascia no topo do DOCUMENTO, fora da
        // viewport visível, atrás do véu (que É `fixed`). `fixed` resolve
        // sem precisar do invólucro que o documento da Tarefa 3 (§3.3)
        // descreve — ver o relatório da Tarefa 6, seção "Fix round 1", para
        // o raciocínio completo dessa escolha (menos reestruturação que
        // envolver nav+véu num wrapper novo).
        //
        // Sem elemento intermediário entre o `<nav>` e os `<a>` (spec §5.5).
        // `z-50` (Tarefa 6) — a mesma família de sobreposição do
        // `PaletaComandos`/`DrawerDetalhes` — para o painel ficar ACIMA do
        // véu (`AppShellEmpresa.tsx`, sem `z-index` próprio — um valor
        // explícito sempre vence `auto` na mesma pilha); a `lg:z-30` abaixo
        // neutraliza isso quando a barra volta a ser trilho/coluna.
        'fixed inset-y-0 left-0 z-50 w-72 border-r border-border-glass shadow-glass-lg',
        // Fix round 2 (Critical 1 da revisão final): a Gaveta é `fixed`, então
        // não rola com a `window` (ao contrário do trilho, que fica no fluxo
        // — ver `docs/.../nav-retratil-direcao-visual.md` §5.9, corrigida por
        // esta mudança). Em telefone pequeno (~360×640) a soma dos 9 itens +
        // cabeçalho + rodapé passa de 608px, e sem rolagem própria os
        // últimos itens (Hierarquia, o toggle de tema) ficavam fora da tela
        // e inalcançáveis, mesmo continuando no tab order. `overscroll-contain`
        // evita que o scroll da Gaveta "vaze" para a página atrás do véu.
        'overflow-y-auto overscroll-contain',
        'transition-transform duration-[var(--duration-slow)] ease-glass motion-reduce:transition-none',
        gavetaAberta ? 'translate-x-0' : '-translate-x-full',
        // ≥1024px: coluna no fluxo (contrapesos obrigatórios — §4 do
        // documento: sem eles o trilho herdaria a borda/sombra/translate da
        // Gaveta e sairia da tela). `lg:sticky lg:top-0` é o MESMO molde do
        // `<aside>` da casca pessoal (`routes/AppShell.tsx:131`,
        // `sticky top-0 h-svh`) -- troca `lg:relative` (Fix round 1, T6) sem
        // perder o cancelamento do `fixed` da Gaveta: sticky também tira o
        // `<nav>` do fluxo posicionado da Gaveta e o devolve à coluna do
        // flex row, só que agora ele acompanha a rolagem da `window` em vez
        // de escapar por cima dela.
        //
        // 🔴 Regressão da fase Suporte (T10, revisão do portão): com o 14º
        // item, o conteúdo natural do Aberto passou de ~800px para 848px
        // (medido em 1280×800) -- `align-items: stretch` (padrão do flex
        // row) esticava o `<main>` para casar com essa altura, inflando o
        // DOCUMENTO além da viewport (a "barra vestigial" que este mesmo
        // arquivo já existia para evitar, ver `altura-fixa-hierarquia.spec.ts`).
        // O CONSERTO é o mecanismo que o `<nav>` já tem para a Gaveta
        // (`overflow-y-auto`, acima) -- só reativado no Aberto: `lg:h-svh`
        // trava a altura na viewport (em vez de deixá-la crescer com o
        // conteúdo) e `lg:overflow-y-auto` rola os itens que não cabem por
        // DENTRO do `<nav>`, igual à Gaveta já faz.
        //
        // A Trilha (`recolhida`) FICA DE FORA de propósito: o tooltip do
        // item sai do `<nav>` por `absolute`, posicionado à direita, e
        // precisa de um ancestral SEM overflow recortando-o na direção
        // horizontal -- `overflow-y-auto` força `overflow-x` a deixar de
        // ser `visible` (regra do CSS), o que cortaria a dobra do tooltip.
        // A Trilha continua com a altura natural (média por `align-stretch`,
        // como sempre foi) -- o 14º item não é alcançado por nenhum teste
        // nesse modo, e trocar o mecanismo do tooltip é fora do escopo desta
        // correção.
        'lg:sticky lg:top-0 lg:z-30 lg:translate-x-0 lg:border-r-0 lg:shadow-none',
        recolhida ? 'lg:overflow-visible' : 'lg:h-svh lg:overflow-y-auto',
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
        {/* Só na Gaveta: fechar sem depender do véu nem do Esc (Tarefa 6).
            `size-11` = 44px, o piso de alvo tocável que o resto do app usa
            (achado dívida 29 do ROADMAP — este botão nascia `size-9`, 36px,
            abaixo do piso). */}
        <button
          type="button"
          onClick={aoFecharGaveta}
          className={cn(
            'flex size-11 items-center justify-center rounded-lg text-text-secondary lg:hidden',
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
        {/* Fix round 1 (Important 3 da revisão): `recolhida` é o estado
            Aberta/Trilha, persistido em `localStorage` SEM escopo de
            breakpoint — quem recolheu a coluna no desktop e depois abre a
            Gaveta no celular via `recolhida=true` veria o toggle na variante
            'trilha' (40×44, compacta) dentro de uma barra de 288px com
            rótulos completos, porque `'trilha'` em `ToggleTemaEmpresa.tsx`
            é branch JS puro, sem NENHUM prefixo `lg:` (ao contrário do
            rótulo/tooltip dos itens, que são `lg:`-condicionados). A Gaveta
            só existe abaixo do breakpoint — ali o toggle tem de ser SEMPRE
            'pilula', mesmo que `recolhida` esteja `true`. */}
        <ToggleTemaEmpresa
          modo={recolhida && !abaixoDoBreakpointLg ? 'trilha' : 'pilula'}
          className="ml-1 lg:ml-0"
        />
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
      {item.emDesenvolvimento && (
        <>
          <span
            aria-hidden
            className="led-wip size-[5px] shrink-0 rounded-full bg-warning"
            title="Em desenvolvimento"
          />
          <span className="sr-only"> (em desenvolvimento)</span>
        </>
      )}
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
