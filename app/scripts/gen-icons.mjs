// Gera os ícones do PWA (launcher + favicon) desenhando o glifo **Zap** do
// Lucide sobre o fundo gradiente roxo da marca, com o Playwright (já é devDep).
// Rode de dentro de `app/`: `node scripts/gen-icons.mjs`. Saída em public/icons/.
import { chromium } from 'playwright';
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const destino = resolve(raiz, 'public/icons');
mkdirSync(destino, { recursive: true });

// Path oficial do ícone `zap` do Lucide (viewBox 0 0 24 24).
const ZAP =
  'M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z';

const FUNDO = 'radial-gradient(120% 120% at 30% 20%, #7e14ff 0%, #5a10c8 55%, #3a0b86 100%)';

// SVG do glifo Zap branco (preenchido) centralizado num quadrado `size`, com
// `padding` de respiro. `fundo` opcional pinta um quadrado sólido (apple icon).
function pagina({ size, padding, fundoSolido }) {
  const inner = size - padding * 2;
  const bg = fundoSolido ?? FUNDO;
  return `<!doctype html><html><head><meta charset="utf-8"><style>
    html,body{margin:0;padding:0}
    .wrap{width:${size}px;height:${size}px;display:flex;align-items:center;justify-content:center;background:${bg};overflow:hidden}
    svg{width:${inner}px;height:${inner}px;filter:drop-shadow(0 ${Math.round(size * 0.015)}px ${Math.round(size * 0.05)}px rgba(0,0,0,.35))}
  </style></head><body>
    <div class="wrap">
      <svg viewBox="0 0 24 24" fill="#fff" stroke="#fff" stroke-width="1.25" stroke-linejoin="round" stroke-linecap="round">
        <path d="${ZAP}"/>
      </svg>
    </div>
  </body></html>`;
}

const alvos = [
  { nome: 'icon-192.png', size: 192, padding: 48, fundoSolido: undefined },
  { nome: 'icon-512.png', size: 512, padding: 128, fundoSolido: undefined },
  // Maskable: mais respiro (safe zone) porque o Android recorta em círculo.
  { nome: 'icon-maskable-192.png', size: 192, padding: 58, fundoSolido: undefined },
  { nome: 'icon-maskable-512.png', size: 512, padding: 156, fundoSolido: undefined },
  { nome: 'apple-touch-icon.png', size: 180, padding: 46, fundoSolido: '#5a10c8' },
];

const navegador = await chromium.launch();
const pag = await navegador.newPage({ deviceScaleFactor: 1 });
for (const alvo of alvos) {
  await pag.setViewportSize({ width: alvo.size, height: alvo.size });
  await pag.setContent(pagina(alvo), { waitUntil: 'networkidle' });
  await pag.locator('.wrap').screenshot({ path: resolve(destino, alvo.nome) });
  console.log('gerado', alvo.nome, `${alvo.size}x${alvo.size}`);
}
await navegador.close();

// favicon.svg — Zap branco sobre o gradiente da marca, cantos arredondados.
const favicon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48">
  <defs>
    <radialGradient id="g" cx="30%" cy="20%" r="120%">
      <stop offset="0" stop-color="#7e14ff"/>
      <stop offset="0.55" stop-color="#5a10c8"/>
      <stop offset="1" stop-color="#3a0b86"/>
    </radialGradient>
  </defs>
  <rect width="48" height="48" rx="11" fill="url(#g)"/>
  <g transform="translate(12 12) scale(1)">
    <svg viewBox="0 0 24 24" width="24" height="24" fill="#fff" stroke="#fff" stroke-width="1.25" stroke-linejoin="round" stroke-linecap="round">
      <path d="${ZAP}"/>
    </svg>
  </g>
</svg>
`;
writeFileSync(resolve(raiz, 'public/favicon.svg'), favicon);
console.log('gerado favicon.svg');
console.log('OK — ícones em public/icons/ + favicon.svg');
