import type { Page } from 'playwright/test';

/**
 * Tudo que o dedo pode acertar. A lista `button, a[href], input` do brief
 * original da T9 é cega para controle não-nativo (`[role="button"]`), para
 * `select`/`textarea` e para `summary`.
 */
export const SELETOR_INTERATIVO = [
  'button',
  'a[href]',
  'input:not([type="hidden"])',
  'select',
  'textarea',
  'summary',
  '[role="button"]',
  '[role="link"]',
  '[role="switch"]',
  '[role="tab"]',
].join(', ');

export interface AlvoMedido {
  nome: string;
  tag: string;
  /** Está no DOM mas sem caixa (colapsado, `display:none`, área zero)? */
  temCaixa: boolean;
  /** Parte da caixa DENTRO da viewport — o que o dedo realmente acerta. */
  larguraTocavel: number;
  alturaTocavel: number;
}

/**
 * Mede o alvo tocável REAL de cada controle sob `raizSeletor`.
 *
 * Quatro regras, cada uma vinda de defeito medido neste projeto (ver
 * `task-9-preparo-piso.md`, seção 2.1):
 *
 * 1. Mede a CAIXA, nunca a classe. `cn()` não usa tailwind-merge
 *    (`components/ui/utils.ts`): a classe da base do componente vence a que
 *    você passa, então `min-h-11` escrito na chamada não prova nada.
 * 2. Mede a parte DENTRO da viewport. Um item meio para fora tem 44px de caixa
 *    e menos de dedo — o defeito da 6ª aba (`investir.spec.ts`).
 * 3. Um `input` visualmente escondido (`sr-only`) cujo alvo real é o `<label>`
 *    em volta é medido PELO LABEL — é assim que o radiogroup do onboarding
 *    funciona. Sem esta regra o teste reprova por motivo errado, e alguém o
 *    afrouxa.
 * 4. Devolve TAMBÉM os controles sem caixa, marcados. Um `if (caixa)` os
 *    pularia em silêncio — e "colapsou a zero" é pior que "está pequeno".
 */
export async function medirAlvosTocaveis(page: Page, raizSeletor: string): Promise<AlvoMedido[]> {
  return page.evaluate(
    ({ raiz, seletor }) => {
      const root = document.querySelector(raiz);
      if (root === null) throw new Error(`raiz inexistente no DOM: ${raiz}`);
      const vw = document.documentElement.clientWidth;
      const vh = window.innerHeight;

      const nomeDe = (el: Element): string => {
        const porAria = el.getAttribute('aria-label');
        const porLabel = el.id ? document.querySelector(`label[for="${CSS.escape(el.id)}"]`) : null;
        const texto = porAria ?? porLabel?.textContent ?? el.textContent ?? '';
        return texto.trim().replace(/\s+/g, ' ').slice(0, 40) || `<${el.tagName.toLowerCase()}>`;
      };

      return Array.from(root.querySelectorAll(seletor)).map((el) => {
        const s = getComputedStyle(el);
        const oculto = s.display === 'none' || s.visibility === 'hidden';
        const propria = el.getBoundingClientRect();
        // Regra 3: `sr-only` = caixa de 1px posicionada fora — o alvo é o label.
        const ehSrOnly = s.position === 'absolute' && (propria.width <= 1 || propria.height <= 1);
        const medido = !oculto && ehSrOnly ? (el.closest('label') ?? el) : el;
        const r = medido.getBoundingClientRect();
        return {
          nome: nomeDe(el),
          tag: el.tagName.toLowerCase(),
          temCaixa: !oculto && r.width > 0 && r.height > 0,
          // HORIZONTAL: recorta pela viewport de verdade. É a regra 2, e o
          // defeito que ela existe para pegar (a 6ª aba, `investir.spec.ts`) é
          // deste eixo — um item meio para fora tem 44px de caixa e menos de
          // dedo, e rolar não conserta.
          larguraTocavel: Math.max(0, Math.min(r.right, vw) - Math.max(r.left, 0)),
          // VERTICAL: a altura própria, no máximo uma tela.
          //
          // Recortar pela viewport aqui media, sem querer, uma propriedade que
          // ninguém pediu — "o controle cabe na primeira dobra". Formulário
          // mais alto que a tela é normal: rolar é o gesto, e um botão de 44px
          // continua com 44px de dedo depois de rolar. Descoberto em
          // 2026-08-21, quando a faixa de marca do celular (achado D-I2)
          // empurrou o "Voltar" do passo 2 para baixo da dobra a 320px e a
          // altura tocável mediu ZERO com o botão intacto.
          //
          // ⚠️ A primeira tentativa de conserto foi `scrollIntoView()` antes de
          // medir, e ela QUEBROU o teste (E): rolar move o ponto de partida da
          // navegação sequencial por Tab do Chrome, o tour de foco passou a
          // começar fora do cartão e visitou zero controles. Um helper de
          // MEDIÇÃO não pode mutar o estado da página — é por isso que a conta
          // aqui é aritmética, e não um comando ao navegador.
          alturaTocavel: Math.min(r.height, vh),
        };
      });
    },
    { raiz: raizSeletor, seletor: SELETOR_INTERATIVO },
  );
}

export interface PontoRoubado {
  nome: string;
  ladrao: string;
}

/**
 * Quem pega o ponteiro no CENTRO de cada elemento? (teste de colisão)
 *
 * `temOverflowHorizontal` mede a PÁGINA estourando para os lados; é cego para
 * dois elementos que se sobrepõem DENTRO de um cartão. Mesmo instrumento de
 * `fluxo-visual.spec.ts` (`elementFromPoint`), aplicado a todo mundo.
 *
 * `alvo` = 'controles' (o que se clica) ou 'texto' (folhas com texto visível
 * — as VÍTIMAS do defeito histórico; um botão por cima de um rótulo não muda
 * o hit-test do botão, só o do rótulo).
 *
 * LIMITE CONHECIDO, escrito para não virar falsa garantia: um ANCESTRAL que
 * cobre o próprio descendente (ex.: `::after` do cartão) devolve o ancestral
 * e é aceito. Este teste pega irmão sobre irmão, que é o caso real da tela.
 */
export async function pontosRoubados(
  page: Page,
  raizSeletor: string,
  alvo: 'controles' | 'texto',
): Promise<PontoRoubado[]> {
  return page.evaluate(
    ({ raiz, seletor, modo }) => {
      const root = document.querySelector(raiz);
      if (root === null) throw new Error(`raiz inexistente no DOM: ${raiz}`);

      const candidatos =
        modo === 'controles'
          ? Array.from(root.querySelectorAll(seletor))
          : Array.from(root.querySelectorAll('*')).filter(
              (el) =>
                el.children.length === 0 &&
                (el.textContent ?? '').trim() !== '' &&
                el.getAttribute('aria-hidden') !== 'true' &&
                el.closest('[aria-hidden="true"]') === null,
            );

      const fora: { nome: string; ladrao: string }[] = [];
      for (const el of candidatos) {
        const s = getComputedStyle(el);
        if (s.display === 'none' || s.visibility === 'hidden' || Number(s.opacity) === 0) continue;
        // `sr-only` não é vítima de colisão: ele É invisível de propósito, com
        // caixa de 1px empilhada sobre o conteúdo real, então `elementFromPoint`
        // sempre devolve outra pessoa. Acusá-lo seria reprovar todo texto
        // escrito só para leitor de tela — e `medirAlvosTocaveis` (regra 3) já
        // reconhece essa mesma assinatura. As duas funções deste arquivo
        // precisam concordar sobre o que é `sr-only`.
        const caixa = el.getBoundingClientRect();
        if (s.position === 'absolute' && (caixa.width <= 1 || caixa.height <= 1)) continue;
        // Texto de várias linhas: o centro da caixa cai entre linhas. Usa o
        // primeiro rect de linha, cujo centro é tinta de verdade.
        const r = el.getClientRects()[0] ?? el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        const x = r.left + r.width / 2;
        const y = r.top + r.height / 2;
        if (x < 0 || y < 0 || x >= window.innerWidth || y >= window.innerHeight) continue;

        const topo = document.elementFromPoint(x, y);
        const proprio = topo !== null && (topo === el || el.contains(topo) || topo.contains(el));
        if (!proprio) {
          fora.push({
            nome: (el.textContent ?? el.tagName).trim().replace(/\s+/g, ' ').slice(0, 40),
            ladrao:
              topo === null
                ? '(nada — coberto por algo fora da árvore)'
                : `${topo.tagName.toLowerCase()}${topo.className ? `.${String(topo.className).slice(0, 40)}` : ''}`,
          });
        }
      }
      return fora;
    },
    { raiz: raizSeletor, seletor: SELETOR_INTERATIVO, modo: alvo },
  );
}

/**
 * Elementos VISÍVEIS cuja caixa sai da tela — a medida que `scrollWidth` do
 * documento não faz.
 *
 * `documentElement.scrollWidth` é cego a três coisas, e as três podem
 * existir nesta tela: (i) elemento `fixed`; (ii) conteúdo clipado por um
 * ancestral com `overflow:hidden` — o cartão da Recepção usa `overflow-hidden`
 * para os cantos arredondados e para conter o ⚡ do painel; (iii) overflow
 * para a ESQUERDA, que nunca aumenta `scrollWidth`.
 *
 * Decoração (`aria-hidden="true"`) é ignorada de propósito: o ⚡ do painel
 * SANGRA pela borda por desenho. Sangrar decoração é escolha; sangrar
 * conteúdo é bug.
 */
export async function conteudoForaDaTela(page: Page, raizSeletor: string): Promise<string[]> {
  return page.evaluate((raiz) => {
    const root = document.querySelector(raiz);
    if (root === null) throw new Error(`raiz inexistente no DOM: ${raiz}`);
    const vw = document.documentElement.clientWidth;
    const fora: string[] = [];
    for (const el of Array.from(root.querySelectorAll('*'))) {
      if (el.getAttribute('aria-hidden') === 'true' || el.closest('[aria-hidden="true"]')) continue;
      const s = getComputedStyle(el);
      if (s.display === 'none' || s.visibility === 'hidden') continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (r.right > vw + 0.5 || r.left < -0.5) {
        const nome = (el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 30);
        fora.push(`${el.tagName.toLowerCase()} "${nome}" [${r.left.toFixed(1)}..${r.right.toFixed(1)}] vw=${vw}`);
      }
    }
    return fora;
  }, raizSeletor);
}
