import type { Page } from 'playwright/test';

export type Rgb = [number, number, number];

/**
 * Cor REAL do pixel na viewport, lida do compositor.
 *
 * `getComputedStyle` não serve aqui: o fundo da Maré é a composição de céu +
 * água + véu do mergulho + vidro da boia, todas translúcidas, e a API devolve
 * `rgba(0,0,0,0)` para cada uma. Então: screenshot de 1×1 → data URL → canvas
 * da própria página → `getImageData`. Sem dependência nova, sem taint (data:
 * URL é same-origin).
 *
 * `animations: 'disabled'` cancela as animações infinitas para o quadro inicial
 * — sem isso, uma bolha passando pelo ponto amostrado tornaria a medida
 * irreprodutível.
 */
export async function corNoPonto(page: Page, x: number, y: number): Promise<Rgb> {
  const png = await page.screenshot({
    clip: { x, y, width: 1, height: 1 },
    animations: 'disabled',
  });
  const base64 = png.toString('base64');
  const rgb = await page.evaluate(
    (dados) =>
      new Promise<number[]>((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
          const tela = document.createElement('canvas');
          tela.width = 1;
          tela.height = 1;
          const ctx = tela.getContext('2d');
          if (ctx === null) {
            reject(new Error('sem contexto 2d'));
            return;
          }
          ctx.drawImage(img, 0, 0);
          const d = ctx.getImageData(0, 0, 1, 1).data;
          resolve([d[0], d[1], d[2]]);
        };
        img.onerror = () => reject(new Error('falha ao decodificar o screenshot'));
        img.src = `data:image/png;base64,${dados}`;
      }),
    base64,
  );
  return [rgb[0], rgb[1], rgb[2]];
}

/**
 * Cor composta ATRÁS do texto de um elemento.
 *
 * O truque: apaga o glifo (`color: transparent`) e a sombra (`text-shadow:
 * none` — ela é pintada mesmo com cor transparente e poluiria a amostra), lê o
 * pixel do centro da caixa, e restaura.
 */
export async function corDeFundoDe(page: Page, seletor: string): Promise<Rgb> {
  const alvo = page.locator(seletor).first();
  // O `clip` do screenshot é relativo à VIEWPORT: um alvo fora dela produziria
  // uma medida errada em silêncio. Trazer para a tela e conferir os limites.
  await alvo.scrollIntoViewIfNeeded();
  const caixa = await alvo.boundingBox();
  if (caixa === null) throw new Error(`elemento sem caixa visível: ${seletor}`);
  const janela = page.viewportSize();
  const px = Math.round(caixa.x + caixa.width / 2);
  const py = Math.round(caixa.y + caixa.height / 2);
  if (janela !== null && (px < 0 || py < 0 || px >= janela.width || py >= janela.height)) {
    throw new Error(`ponto de amostra fora da viewport para ${seletor}: (${px}, ${py})`);
  }
  await alvo.evaluate((el) => {
    const node = el as HTMLElement;
    node.dataset.corAnterior = node.style.color;
    node.dataset.sombraAnterior = node.style.textShadow;
    node.style.color = 'transparent';
    node.style.textShadow = 'none';
  });
  const cor = await corNoPonto(page, px, py);
  await alvo.evaluate((el) => {
    const node = el as HTMLElement;
    node.style.color = node.dataset.corAnterior ?? '';
    node.style.textShadow = node.dataset.sombraAnterior ?? '';
    delete node.dataset.corAnterior;
    delete node.dataset.sombraAnterior;
  });
  return cor;
}

/**
 * Cor REAL com que o texto de um elemento é PINTADO na tela — a cor declarada
 * já composta com toda a `opacity` que houver no caminho até a raiz.
 *
 * `corDoTextoDe` (abaixo) devolve `getComputedStyle().color`, que ignora
 * `opacity`: um `opacity-60` num rótulo faz o glifo ser pintado a 60% sobre o
 * fundo, e a API continua devolvendo a cor cheia. Medir contraste com ela num
 * elemento esmaecido dá um número OTIMISTA que não existe em pixel nenhum — foi
 * exatamente o buraco do achado Important 2 da revisão final da Hierarquia A1
 * (`opacity-60` na contagem da placa de cargo, `opacity-55` no cartão da pessoa
 * desligada).
 *
 * O truque: pinta a caixa do próprio elemento com a cor do texto dele
 * (`background-color: <color>`, `color: transparent`) e lê o pixel do centro.
 * O bloco sólido atravessa a MESMA pilha de camadas que o glifo atravessaria —
 * inclusive a `opacity` de qualquer ancestral, que é aplicada ao grupo inteiro
 * — então o pixel lido é a cor efetiva do texto, sem antialiasing de glifo
 * para poluir a amostra. Depois restaura.
 *
 * Par com `corDeFundoDe`: as duas amostram o MESMO ponto, uma com o glifo
 * apagado e outra com ele espalhado por toda a caixa.
 */
export async function corDoTextoPintadoDe(page: Page, seletor: string): Promise<Rgb> {
  const alvo = page.locator(seletor).first();
  await alvo.scrollIntoViewIfNeeded();
  const caixa = await alvo.boundingBox();
  if (caixa === null) throw new Error(`elemento sem caixa visível: ${seletor}`);
  const janela = page.viewportSize();
  const px = Math.round(caixa.x + caixa.width / 2);
  const py = Math.round(caixa.y + caixa.height / 2);
  if (janela !== null && (px < 0 || py < 0 || px >= janela.width || py >= janela.height)) {
    throw new Error(`ponto de amostra fora da viewport para ${seletor}: (${px}, ${py})`);
  }
  await alvo.evaluate((el) => {
    const node = el as HTMLElement;
    node.dataset.corAnterior = node.style.color;
    node.dataset.sombraAnterior = node.style.textShadow;
    node.dataset.fundoAnterior = node.style.backgroundColor;
    node.dataset.imagemAnterior = node.style.backgroundImage;
    node.style.backgroundColor = getComputedStyle(node).color;
    node.style.backgroundImage = 'none';
    node.style.color = 'transparent';
    node.style.textShadow = 'none';
  });
  const cor = await corNoPonto(page, px, py);
  await alvo.evaluate((el) => {
    const node = el as HTMLElement;
    node.style.color = node.dataset.corAnterior ?? '';
    node.style.textShadow = node.dataset.sombraAnterior ?? '';
    node.style.backgroundColor = node.dataset.fundoAnterior ?? '';
    node.style.backgroundImage = node.dataset.imagemAnterior ?? '';
    delete node.dataset.corAnterior;
    delete node.dataset.sombraAnterior;
    delete node.dataset.fundoAnterior;
    delete node.dataset.imagemAnterior;
  });
  return cor;
}

function deTexto(valor: string): Rgb {
  const limpo = valor.trim();
  if (limpo.startsWith('#')) {
    const hex = limpo.length === 4
      ? limpo
          .slice(1)
          .split('')
          .map((c) => c + c)
          .join('')
      : limpo.slice(1);
    return [
      Number.parseInt(hex.slice(0, 2), 16),
      Number.parseInt(hex.slice(2, 4), 16),
      Number.parseInt(hex.slice(4, 6), 16),
    ];
  }
  const nums = limpo.match(/-?\d+(\.\d+)?/g) ?? [];
  if (nums.length < 3) throw new Error(`cor não reconhecida: ${valor}`);
  return [Number(nums[0]), Number(nums[1]), Number(nums[2])];
}

/** Cor declarada do texto de um elemento (opaca, então `getComputedStyle` basta). */
export async function corDoTextoDe(page: Page, seletor: string): Promise<Rgb> {
  const valor = await page
    .locator(seletor)
    .first()
    .evaluate((el) => getComputedStyle(el).color);
  return deTexto(valor);
}

/** Valor de um token do design system, resolvido na raiz do documento. */
export async function corDeToken(page: Page, nome: string): Promise<Rgb> {
  const valor = await page.evaluate(
    (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim(),
    nome,
  );
  if (valor === '') throw new Error(`token inexistente: ${nome}`);
  return deTexto(valor);
}

function canalLinear(v: number): number {
  const s = v / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

function luminancia([r, g, b]: Rgb): number {
  return 0.2126 * canalLinear(r) + 0.7152 * canalLinear(g) + 0.0722 * canalLinear(b);
}

/** Razão de contraste WCAG 2.x entre duas cores opacas. */
export function razaoDeContraste(a: Rgb, b: Rgb): number {
  const la = luminancia(a);
  const lb = luminancia(b);
  const claro = Math.max(la, lb);
  const escuro = Math.min(la, lb);
  return (claro + 0.05) / (escuro + 0.05);
}
