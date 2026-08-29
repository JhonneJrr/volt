/**
 * O acabamento das regiões que rolam por dentro na Hierarquia — as três da
 * coluna lateral da Lista (graus, básicas da empresa, por setor).
 *
 * ── POR QUE ISTO É UMA CONSTANTE, E NÃO CLASSE COPIADA ─────────────────────
 * As três regiões vivem em DOIS arquivos (`ListaHierarquia.tsx` e
 * `CategoriasDoSetor.tsx`). Vocabulário visual repetido diverge: alguém ajusta
 * a barra num lugar e esquece do outro, e o mesmo bloco passa a ter dois
 * acabamentos. O que muda por região — o TETO de altura — fica em cada lugar,
 * porque a conta é diferente em cada um (número de itens x altura da linha).
 *
 * Num módulo `.ts` próprio (e não exportado de um dos dois componentes) porque
 * `react/only-export-components` acusa constante exportada de arquivo de
 * componente — foi a razão de `GATILHO_DISCRETO`/`ACENTO` terem sido
 * duplicados em vez de importados.
 *
 * ── O QUE CADA PEDAÇO FAZ (pedido de polimento do dono, 29/08: "as rolagens
 *    estão secas") ────────────────────────────────────────────────────────────
 *
 * `overscroll-contain` — chegar ao fim do bloco NÃO sacode a página atrás
 * dele. É a metade mais sentida do "seco": sem isto, cada fim de lista
 * empurrava a página inteira.
 *
 * ⚠️ **A BARRA SAIU DAQUI (29/08).** Estas classes carregavam um par de
 * utilitárias arbitrárias de `scrollbar-width` e `scrollbar-color` (escritas
 * com colchetes — o que, de quebra, fazia o Tailwind gerar utilitárias
 * fantasma a partir DESTE comentário: ele varre os fontes atrás de qualquer
 * coisa com cara de classe). O dono apontou que o problema era maior: TODAS
 * as telas do app mostravam a barra crua do sistema,
 * e só estas três regiões tinham acabamento. O acabamento subiu para
 * `index.css` (`@layer base`, logo depois de `:focus-visible`), onde vale para
 * o documento inteiro — janela, painéis, listas — nos dois motores de
 * renderização. Repetir aqui só criaria uma segunda barra para divergir da
 * primeira. O que ficou é o que é MESMO de região.
 *
 * `motion-safe:scroll-smooth` — suavidade só na rolagem PROGRAMÁTICA (o foco
 * por `Tab` entrando na região, um `scrollIntoView`); a roda do mouse é do
 * navegador e continua intocada. Em `motion-safe`, e não `scroll-smooth` +
 * `motion-reduce:scroll-auto`: `cn()` deste projeto é `join(' ')` puro e a
 * ordem das duas regras no CSS gerado decidiria quem vence — com
 * `motion-safe` só existe UMA regra, e sob `prefers-reduced-motion: reduce`
 * ela simplesmente não se aplica.
 *
 * ⚠️ Tudo em `lg:` porque as regiões só ganham teto no layout de duas colunas
 * (ver os comentários dos tetos): abaixo disso a coluna empilha, a página rola
 * inteira e não há caixa nenhuma para acabar.
 */
export const ROLAGEM_DE_REGIAO = [
  'lg:overflow-y-auto',
  'lg:overscroll-contain',
  'lg:motion-safe:scroll-smooth',
].join(' ');
