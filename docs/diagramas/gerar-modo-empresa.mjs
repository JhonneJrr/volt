// Gera o .excalidraw (e um .svg de preview) do fluxo "modo empresa" do Volt.
// Layout declarativo: colunas = etapas de construção, da esquerda para a direita.
import { writeFileSync } from 'node:fs'

const BG = '#121212'
const BRANCO = '#e9ecef'
const AMARELO = '#fab005'
const AZUL = '#4dabf7'
const VIOLETA = '#b197fc'
const VERDE = '#40c057'
const VERMELHO = '#ff8787'
const CINZA = '#868e96'

const F = 16 // fonte padrão
const LH = 1.25

let seedN = 1
const seed = () => (seedN = (seedN * 1103515245 + 12345) % 2147483647)

const nos = new Map()
const elementos = []

function larguraTexto(linhas, fonte) {
  return Math.max(...linhas.map((l) => l.length)) * fonte * 0.52
}

/** Caixa com texto dentro (container + text vinculado) */
function caixa(id, { x, y, w, texto, cor = BRANCO, fonte = F, tracejado = false, preenche = null }) {
  const linhas = texto.split('\n')
  const alturaTexto = linhas.length * fonte * LH
  const h = Math.max(44, Math.round(alturaTexto + 22))
  const rectId = id
  const textId = id + '_t'
  elementos.push({
    id: rectId,
    type: 'rectangle',
    x, y, width: w, height: h,
    angle: 0,
    strokeColor: cor,
    backgroundColor: preenche ?? 'transparent',
    fillStyle: 'solid',
    strokeWidth: 1,
    strokeStyle: tracejado ? 'dashed' : 'solid',
    roughness: 1,
    opacity: 100,
    groupIds: [],
    frameId: null,
    roundness: { type: 3 },
    seed: seed(),
    version: 1,
    versionNonce: seed(),
    isDeleted: false,
    boundElements: [{ id: textId, type: 'text' }],
    updated: 1,
    link: null,
    locked: false,
  })
  const wTexto = Math.min(w - 16, larguraTexto(linhas, fonte))
  elementos.push({
    id: textId,
    type: 'text',
    x: x + (w - wTexto) / 2,
    y: y + (h - alturaTexto) / 2,
    width: wTexto,
    height: alturaTexto,
    angle: 0,
    strokeColor: cor,
    backgroundColor: 'transparent',
    fillStyle: 'solid',
    strokeWidth: 1,
    strokeStyle: 'solid',
    roughness: 1,
    opacity: 100,
    groupIds: [],
    frameId: null,
    roundness: null,
    seed: seed(),
    version: 1,
    versionNonce: seed(),
    isDeleted: false,
    boundElements: null,
    updated: 1,
    link: null,
    locked: false,
    text: texto,
    fontSize: fonte,
    fontFamily: 1,
    textAlign: 'center',
    verticalAlign: 'middle',
    containerId: rectId,
    originalText: texto,
    lineHeight: LH,
    autoResize: true,
  })
  nos.set(id, { x, y, w, h, cor })
  return { x, y, w, h }
}

/** Texto solto (títulos de coluna, legendas) */
function rotulo(x, y, texto, { cor = BRANCO, fonte = 20, align = 'left' } = {}) {
  const linhas = texto.split('\n')
  const w = larguraTexto(linhas, fonte)
  const h = linhas.length * fonte * LH
  elementos.push({
    id: 'lbl_' + seed(),
    type: 'text',
    x, y, width: w, height: h,
    angle: 0,
    strokeColor: cor,
    backgroundColor: 'transparent',
    fillStyle: 'solid',
    strokeWidth: 1,
    strokeStyle: 'solid',
    roughness: 1,
    opacity: 100,
    groupIds: [],
    frameId: null,
    roundness: null,
    seed: seed(),
    version: 1,
    versionNonce: seed(),
    isDeleted: false,
    boundElements: null,
    updated: 1,
    link: null,
    locked: false,
    text: texto,
    fontSize: fonte,
    fontFamily: 1,
    textAlign: align,
    verticalAlign: 'top',
    containerId: null,
    originalText: texto,
    lineHeight: LH,
    autoResize: true,
  })
}

/** Seta ligada de borda a borda entre dois nós */
function seta(deId, paraId, { cor = BRANCO, tracejada = false } = {}) {
  const a = nos.get(deId)
  const b = nos.get(paraId)
  if (!a || !b) throw new Error(`seta sem nó: ${deId} → ${paraId}`)
  const ac = { x: a.x + a.w / 2, y: a.y + a.h / 2 }
  const bc = { x: b.x + b.w / 2, y: b.y + b.h / 2 }
  const dx = bc.x - ac.x
  const dy = bc.y - ac.y
  const gap = 6
  let p1, p2
  if (Math.abs(dx) * (a.h / a.w) > Math.abs(dy)) {
    // sai pelo lado
    const sx = dx > 0 ? a.x + a.w + gap : a.x - gap
    const ex = dx > 0 ? b.x - gap : b.x + b.w + gap
    const t1 = (sx - ac.x) / dx
    const t2 = (ex - ac.x) / dx
    p1 = { x: sx, y: ac.y + dy * t1 }
    p2 = { x: ex, y: ac.y + dy * t2 }
  } else {
    const sy = dy > 0 ? a.y + a.h + gap : a.y - gap
    const ey = dy > 0 ? b.y - gap : b.y + b.h + gap
    const t1 = (sy - ac.y) / dy
    const t2 = (ey - ac.y) / dy
    p1 = { x: ac.x + dx * t1, y: sy }
    p2 = { x: ac.x + dx * t2, y: ey }
  }
  const id = 'arr_' + seed()
  elementos.push({
    id,
    type: 'arrow',
    x: p1.x,
    y: p1.y,
    width: Math.abs(p2.x - p1.x),
    height: Math.abs(p2.y - p1.y),
    angle: 0,
    strokeColor: cor,
    backgroundColor: 'transparent',
    fillStyle: 'solid',
    strokeWidth: 1,
    strokeStyle: tracejada ? 'dashed' : 'solid',
    roughness: 1,
    opacity: 100,
    groupIds: [],
    frameId: null,
    roundness: { type: 2 },
    seed: seed(),
    version: 1,
    versionNonce: seed(),
    isDeleted: false,
    boundElements: null,
    updated: 1,
    link: null,
    locked: false,
    points: [[0, 0], [p2.x - p1.x, p2.y - p1.y]],
    lastCommittedPoint: null,
    startBinding: { elementId: deId, focus: 0, gap: gap },
    endBinding: { elementId: paraId, focus: 0, gap: gap },
    startArrowhead: null,
    endArrowhead: 'arrow',
    elbowed: false,
  })
  for (const [nid, el] of [[deId, null], [paraId, null]]) {
    const r = elementos.find((e) => e.id === nid)
    if (r) r.boundElements = [...(r.boundElements ?? []), { id, type: 'arrow' }]
  }
  return { p1, p2 }
}

/** Seta em L: sai pela direita de A, corre num canal vertical/horizontal livre e entra por cima de B */
function setaCanal(deId, paraId, { xCanal, yCanal, cor = BRANCO }) {
  const a = nos.get(deId)
  const b = nos.get(paraId)
  const gap = 6
  const p0 = { x: a.x + a.w + gap, y: a.y + a.h / 2 }
  const pts = [
    p0,
    { x: xCanal, y: p0.y },
    { x: xCanal, y: yCanal },
    { x: b.x + b.w / 2, y: yCanal },
    { x: b.x + b.w / 2, y: b.y - gap },
  ]
  const id = 'arr_' + seed()
  const xs = pts.map((p) => p.x)
  const ys = pts.map((p) => p.y)
  elementos.push({
    id,
    type: 'arrow',
    x: p0.x,
    y: p0.y,
    width: Math.max(...xs) - Math.min(...xs),
    height: Math.max(...ys) - Math.min(...ys),
    angle: 0,
    strokeColor: cor,
    backgroundColor: 'transparent',
    fillStyle: 'solid',
    strokeWidth: 1,
    strokeStyle: 'solid',
    roughness: 1,
    opacity: 100,
    groupIds: [],
    frameId: null,
    roundness: { type: 2 },
    seed: seed(),
    version: 1,
    versionNonce: seed(),
    isDeleted: false,
    boundElements: null,
    updated: 1,
    link: null,
    locked: false,
    points: pts.map((p) => [p.x - p0.x, p.y - p0.y]),
    lastCommittedPoint: null,
    startBinding: { elementId: deId, focus: 0, gap },
    endBinding: { elementId: paraId, focus: 0, gap },
    startArrowhead: null,
    endArrowhead: 'arrow',
    elbowed: false,
  })
  for (const nid of [deId, paraId]) {
    const r = elementos.find((e) => e.id === nid)
    if (r) r.boundElements = [...(r.boundElements ?? []), { id, type: 'arrow' }]
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// CONTEÚDO
// ─────────────────────────────────────────────────────────────────────────────

rotulo(60, 40, 'Volt — modo empresa: por onde construir a lógica', { fonte: 32 })
rotulo(60, 88, 'do que já está no ar (E1) até o Consultor que avisa ANTES · (n) = setor do mapa Torres, 17 setores', {
  fonte: 16,
  cor: CINZA,
})

const Y0 = 190
const gap = 24

// ── Coluna 0 — o que já existe
const cx0 = 60
const w0 = 240
rotulo(cx0, Y0 - 46, '0 · Já está no ar', { fonte: 22, cor: BRANCO })
let y = Y0
caixa('a1', { x: cx0, y, w: w0, texto: 'Criar conta\n(e-mail + senha)' }); y += nos.get('a1').h + gap
caixa('a2', { x: cx0, y, w: w0, texto: 'CPF é da PESSOA\nCNPJ é do ESPAÇO' }); y += nos.get('a2').h + gap
caixa('a3', { x: cx0, y, w: w0 / 2 - 8, texto: 'Espaço\nPessoal' })
caixa('a4', { x: cx0 + w0 / 2 + 8, y, w: w0 / 2 - 8, texto: 'Espaço\nEmpresa', cor: AMARELO })
y += nos.get('a3').h + gap
caixa('a5', { x: cx0, y, w: w0, texto: 'Convite por token\n→ funcionário entra' }); y += nos.get('a5').h + gap
caixa('a6', { x: cx0, y, w: w0, texto: 'FALTA: papéis.\nhoje todo membro vê\no caixa inteiro', cor: VERMELHO, tracejado: true, fonte: 14 })

seta('a1', 'a2')
seta('a2', 'a3')
seta('a2', 'a4')
seta('a4', 'a5')
seta('a5', 'a6', { tracejada: true })

// ── Coluna 1 — a modelagem que destrava tudo
const cx1 = 380
const w1 = 320
rotulo(cx1, Y0 - 46, '1 · O primeiro passo real', { fonte: 22, cor: AMARELO })
y = Y0
caixa('b1', { x: cx1, y, w: w1, texto: 'O LANÇAMENTO GANHA\nDUAS DATAS + STATUS', cor: AMARELO, fonte: 18 })
y += nos.get('b1').h + gap + 6
caixa('b2', { x: cx1, y, w: w1, texto: 'competência — quando o fato aconteceu', cor: AMARELO, fonte: 14 }); y += nos.get('b2').h + 12
caixa('b3', { x: cx1, y, w: w1, texto: 'vencimento — quando o dinheiro anda', cor: AMARELO, fonte: 14 }); y += nos.get('b3').h + 12
caixa('b4', { x: cx1, y, w: w1, texto: 'previsto  ×  realizado', cor: AMARELO, fonte: 14 }); y += nos.get('b4').h + 12
caixa('b5', { x: cx1, y, w: w1, texto: 'de quem / para quem (cliente · fornecedor)', cor: AMARELO, fonte: 14 }); y += nos.get('b5').h + 12
caixa('b6', { x: cx1, y, w: w1, texto: 'procedência: voz · foto · import · na mão', cor: AMARELO, fonte: 14 }); y += nos.get('b6').h + gap
caixa('b7', { x: cx1, y, w: w1, texto: 'não é um módulo — é UMA modelagem.\ntudo à direita nasce daqui.\nsem isso, nada à direita existe.', cor: CINZA, tracejado: true, fonte: 14 })

seta('b1', 'b2', { cor: AMARELO })
seta('a4', 'b1')

// ── Coluna 2 — o que as duas datas liberam
const cx2 = 780
const w2 = 300
rotulo(cx2, Y0 - 46, '2 · O que isso libera de graça', { fonte: 22, cor: AZUL })
y = Y0
const c = [
  ['c1', 'Contas a pagar  (12.3)'],
  ['c2', 'Contas a receber + régua  (12.1 · 12.2)'],
  ['c3', 'Fluxo de caixa projetado  (12.5)'],
  ['c4', 'DRE por competência  (2.3)'],
  ['c5', 'Orçado × realizado  (2.6)'],
  ['c6', 'Fatura e recorrência  (10)'],
]
for (const [id, t] of c) {
  caixa(id, { x: cx2, y, w: w2, texto: t, cor: AZUL, fonte: 14 })
  y += nos.get(id).h + 16
}
caixa('c7', { x: cx2, y, w: w2, texto: 'oito saídas de uma vez —\né aqui que o Volt para de perder\npara Conta Azul, Omie e Nibo', cor: CINZA, tracejado: true, fonte: 14 })

for (const [id] of c) seta('b1', id, { cor: AZUL })

// ── Coluna 3 — dar nome aos números
const cx3 = 1160
const w3 = 280
rotulo(cx3, Y0 - 46, '3 · Dar nome aos números', { fonte: 22, cor: VIOLETA })
rotulo(cx3, Y0 - 22, 'refina o passo 2 — não bloqueia', { fonte: 14, cor: CINZA })
y = Y0
const d = [
  ['d1', 'Plano de contas  (13.1)'],
  ['d2', 'Centro de custo  (2.1 · 2.2)'],
  ['d3', 'Cliente e fornecedor  (4 · 15)'],
  ['d4', 'Custo-hora e capacidade  (14.3)'],
  ['d5', 'NFS-e e tributos  (11)'],
]
for (const [id, t] of d) {
  caixa(id, { x: cx3, y, w: w3, texto: t, cor: VIOLETA, fonte: 14 })
  y += nos.get(id).h + 16
}
caixa('d6', { x: cx3, y, w: w3, texto: 'DRE tosca > DRE nenhuma.\ncomeça com a categoria de hoje\ne troca por plano de contas depois', cor: CINZA, tracejado: true, fonte: 14 })

// ── Faixa 2 — o prêmio (embaixo, para as setas não cruzarem colunas)
const yE = 720
rotulo(780, yE - 26, '4 · O prêmio: o Consultor vira futuro', { fonte: 22, cor: VERDE })
caixa('e1', { x: 780, y: yE + 30, w: 300, texto: 'hoje ele só olha pra trás\n(o registro só guarda passado)', cor: CINZA, fonte: 14 })
caixa('e2', { x: 1150, y: yE + 18, w: 300, texto: 'com vencimento + status,\nele AVISA ANTES', cor: VERDE, fonte: 18 })
caixa('e3', { x: 1530, y: yE - 42, w: 340, texto: '«com base nesses gastos,\nvocê vai gastar mais do que queria»', cor: VERDE, fonte: 14 })
caixa('e4', { x: 1530, y: yE + 30, w: 340, texto: 'alerta de fator R: o corte de 28%\nsepara 6% de 15,5% do faturamento', cor: VERDE, fonte: 14 })
caixa('e5', { x: 1530, y: yE + 102, w: 340, texto: 'D-90 do vencimento do contrato  (9.3)', cor: VERDE, fonte: 14 })
caixa('e6', { x: 1150, y: yE + 110, w: 300, texto: 'é o único diferencial que\nnenhum concorrente tem hoje', cor: CINZA, tracejado: true, fonte: 14 })

seta('e1', 'e2', { cor: VERDE })
seta('e2', 'e3', { cor: VERDE })
seta('e2', 'e4', { cor: VERDE })
seta('e2', 'e5', { cor: VERDE })
setaCanal('c3', 'e2', { xCanal: 1108, yCanal: 652, cor: VERDE })
setaCanal('c5', 'e2', { xCanal: 1130, yCanal: 670, cor: VERDE })

// ── Faixa 3 — bloqueios fora do código
const yF = 930
rotulo(60, yF - 40, 'Fora do código — trava o piloto, só o dono destrava', { fonte: 20, cor: VERMELHO })
const f = [
  ['f1', 'SMTP próprio\nhoje: 2 e-mails/hora →\ndo 3º convite ninguém confirma'],
  ['f2', 'token novo de Management API\n(3 Edge Functions não sobem)'],
  ['f3', 'Supabase Pro em org da empresa\n(hoje: conta pessoal, plano grátis)'],
  ['f4', 'acordo comercial\no Volt é seu, feito fora do trabalho'],
]
let xf = 60
for (const [id, t] of f) {
  caixa(id, { x: xf, y: yF, w: 380, texto: t, cor: VERMELHO, fonte: 14 })
  xf += 380 + 24
}

// ── Legenda
rotulo(60, yF + 130,
  'Ordem de leitura: 0 → 1 → 2 → 3 → 4. O passo 1 é o único obrigatório antes de qualquer outro.\n' +
  'Os números entre parênteses são os setores do mapa da Torres: entramos primeiro no grupo C (10–13, financeiro e fiscal)\n' +
  'e nos pedaços de A (2 · controladoria) e B (4 · comercial, 9 · renovação) que o dado financeiro já alcança.\n' +
  'Grupos que NÃO tocamos agora: 1, 3, 5, 6, 7, 8, 16, 17 — é ERP inteiro, não é a briga deste ano.',
  { fonte: 15, cor: CINZA })

// ─────────────────────────────────────────────────────────────────────────────
// SAÍDA
// ─────────────────────────────────────────────────────────────────────────────

const doc = {
  type: 'excalidraw',
  version: 2,
  source: 'https://excalidraw.com',
  elements: elementos,
  appState: { gridSize: null, viewBackgroundColor: BG },
  files: {},
}
const destino = process.argv[2]
writeFileSync(destino, JSON.stringify(doc, null, 2), 'utf8')

// preview SVG (aproximação do layout, só para conferir antes de abrir no Excalidraw)
const maxX = Math.max(...elementos.map((e) => e.x + (e.width || 0))) + 60
const maxY = Math.max(...elementos.map((e) => e.y + (e.height || 0))) + 60
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${maxX}" height="${maxY}" viewBox="0 0 ${maxX} ${maxY}">\n<rect width="100%" height="100%" fill="${BG}"/>\n<defs><marker id="a" markerWidth="8" markerHeight="8" refX="7" refY="3" orient="auto"><path d="M0,0 L7,3 L0,6" fill="none" stroke="context-stroke" stroke-width="1.2"/></marker></defs>\n`
for (const e of elementos) {
  if (e.type === 'rectangle') {
    svg += `<rect x="${e.x}" y="${e.y}" width="${e.width}" height="${e.height}" rx="10" fill="none" stroke="${e.strokeColor}" stroke-width="1.2"${e.strokeStyle === 'dashed' ? ' stroke-dasharray="6 4"' : ''}/>\n`
  } else if (e.type === 'arrow') {
    const pts = e.points.map(([px, py]) => `${e.x + px},${e.y + py}`).join(' ')
    svg += `<polyline points="${pts}" fill="none" stroke="${e.strokeColor}" stroke-width="1.2" marker-end="url(#a)"${e.strokeStyle === 'dashed' ? ' stroke-dasharray="5 4"' : ''}/>\n`
  } else if (e.type === 'text') {
    const linhas = e.text.split('\n')
    const anchor = e.textAlign === 'center' ? 'middle' : 'start'
    const cx = e.textAlign === 'center' ? e.x + e.width / 2 : e.x
    linhas.forEach((l, i) => {
      svg += `<text x="${cx}" y="${e.y + (i + 0.8) * e.fontSize * LH}" fill="${e.strokeColor}" font-size="${e.fontSize}" font-family="Segoe UI, sans-serif" text-anchor="${anchor}">${esc(l)}</text>\n`
    })
  }
}
svg += '</svg>\n'
writeFileSync(destino.replace(/\.excalidraw$/, '.svg'), svg, 'utf8')
console.log(`ok: ${elementos.length} elementos · ${maxX}x${maxY}`)
