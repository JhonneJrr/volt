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
 * `[scrollbar-width:thin]` + `[scrollbar-color:...]` — a barra fina na paleta
 * do tema, no lugar da barra crua do sistema. Propriedades PADRÃO (nada de
 * `::-webkit-scrollbar`), então o polegar continua sendo o do navegador: a
 * área de agarre é a que ele já dá em `thin`, e não uma faixa de 4px
 * impossível de pegar com o mouse. O polegar usa `--color-text-muted` — token,
 * nunca cor solta — que é a MESMA cor de texto que o projeto já mede em AA nos
 * dois temas; a pista fica transparente, para a barra desaparecer no bloco
 * quando ninguém está rolando.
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
  'lg:[scrollbar-width:thin]',
  'lg:[scrollbar-color:var(--color-text-muted)_transparent]',
  'lg:motion-safe:scroll-smooth',
].join(' ');
