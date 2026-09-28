/**
 * Recolher e expandir os blocos de `/empresa/contas` (spec 2026-09-21).
 *
 * So o que exige DOM de verdade: `display` computado, ordem do Tab, foco,
 * teclado e a memoria do `localStorage` sobrevivendo a um reload. O resto
 * (a chave, as frases, a aritmetica do resumo) e `unit`, em Node.
 *
 * REGRA DURA: sessao FALSA, nenhuma rede real. `montar` (helpers/contasMock)
 * registra `bloquearRestNaoMockado` PRIMEIRO, e os `numeric` chegam como
 * STRING, igual ao PostgREST.
 *
 * Teclado e permitido aqui: a regra de 02/09 proibe simular PONTEIRO no
 * teste de FUMACA (`contas-fumaca.spec.ts`), que continua intocado.
 */
import { expect, test } from 'playwright/test';
import type { Page, Route } from 'playwright/test';
import { CAIXA, CARTAO, EMPRESA, ITAU, montar } from '../helpers/contasMock';
import { interceptarRest } from '../visual/helpers/mock-rest';
import { mockarPainel } from '../helpers/mockPainel';
import { resumoDeContasExemplo } from '../helpers/painelRespostas';

const BOTAO_POSICAO = '[data-recolher="posicao"]';

test('12.5: o bloco 1 nasce ABERTO, com seta, aria-expanded e uma regiao que existe', async ({ page }) => {
  const escapou = await montar(page, { contas: [CAIXA, ITAU] });
  await page.goto('/empresa/contas');

  //  ANCORA POSITIVA: o bloco montou com numero do banco. Sem isto, tudo
  //  abaixo poderia estar medindo uma pagina de erro.
  await expect(page.locator('[data-bloco="posicao"] [data-valor]').first()).toBeVisible();

  const botao = page.locator(BOTAO_POSICAO);
  await expect(botao).toHaveAttribute('aria-expanded', 'true');
  const idDaRegiao = await botao.getAttribute('aria-controls');
  expect(idDaRegiao, 'aria-controls').toBeTruthy();
  await expect(page.locator(`#${idDaRegiao}`)).toBeVisible();

  //  O botao se anuncia com o NOME do bloco, nunca como "expandir" generico:
  //  ele aponta para o <h2> do proprio bloco.
  //  A asserção é pelo `aria-labelledby`, e nao por `toHaveAccessibleName`:
  //  o <h2> leva `uppercase` de CSS, e o nome acessivel que o Chromium
  //  devolve com text-transform nao e estavel entre versoes.
  await expect(botao).toHaveAttribute('aria-labelledby', 't-posicao');

  // E o <h2> continua DENTRO da secao do bloco (o que os testes da fase
  // Contas afere com `[data-bloco="posicao"] h2`).
  await expect(page.locator('[data-bloco="posicao"] h2')).toHaveText('Posição de caixa');

  // Aberto, NAO ha resumo: o resumo e o substituto do corpo.
  await expect(page.locator('[data-resumo="posicao"]')).toHaveCount(0);
  expect(escapou).toEqual([]);
});

test('12.5: Enter recolhe e Espaco expande -- o botao e nativo, o teclado e de graca', async ({ page }) => {
  await montar(page, { contas: [CAIXA, ITAU] });
  await page.goto('/empresa/contas');
  const botao = page.locator(BOTAO_POSICAO);
  await expect(botao).toHaveAttribute('aria-expanded', 'true'); // ancora
  const idDaRegiao = (await botao.getAttribute('aria-controls')) as string;
  const painel = page.locator(`#${idDaRegiao}`);

  await botao.focus();
  await expect(botao).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(botao).toHaveAttribute('aria-expanded', 'false');

  // O `display` COMPUTADO, nunca a presenca do atributo: e o que a pessoa ve. (No
  // Tailwind 4.3.2 o preflight reescreve `[hidden]` com `!important`, entao o atributo
  // GANHA da classe `flex`; a asserção mede o computado por ser a que fica vermelha
  // quando o painel deixa de esconder, por qualquer motivo.)
  await expect(painel).toHaveCSS('display', 'none');

  await page.keyboard.press(' ');
  await expect(botao).toHaveAttribute('aria-expanded', 'true');
  await expect(painel).not.toHaveCSS('display', 'none');
});

test('12.5: recolhido, o corpo some do Tab e o titulo continua na tela', async ({ page }) => {
  await montar(page, { contas: [CAIXA, ITAU] });
  await page.goto('/empresa/contas');
  const acao = page.getByRole('button', { name: 'Transferir entre contas' });

  //  ANCORA POSITIVA: o corpo do bloco 1 esta acessivel enquanto aberto.
  await expect(page.locator('[data-bloco="posicao"] [data-valor]').first()).toBeVisible();
  const visiveisAberto = await page.locator('[data-bloco="posicao"] [data-valor]').count();
  expect(visiveisAberto).toBeGreaterThan(0);

  await page.locator(BOTAO_POSICAO).focus();
  await page.keyboard.press('Enter');

  // O titulo e a acao do cabecalho continuam visiveis...
  await expect(page.locator('[data-bloco="posicao"] h2')).toBeVisible();
  await expect(acao).toBeVisible();
  // ...e o corpo saiu da arvore visivel (e portanto da ordem do Tab).
  await expect(page.locator('[data-bloco="posicao"] [data-valor]:visible')).toHaveCount(0);
});

test('12.5: o bloco recolhido MOSTRA o resumo de uma linha, com o numero do banco', async ({ page }) => {
  await montar(page, { contas: [CAIXA, ITAU] });
  await page.goto('/empresa/contas');
  await expect(page.locator('[data-bloco="posicao"] [data-valor]').first()).toBeVisible(); // ancora

  await page.locator(BOTAO_POSICAO).focus();
  await page.keyboard.press('Enter');

  const resumo = page.locator('[data-resumo="posicao"]');
  await expect(resumo).toBeVisible();
  //  9.200,00 = 1.200 (Caixa) + 8.000 (Itau PJ), o consolidado que
  //  `posicao_de_caixa` devolveu -- e que o bloco JA mostrava aberto.
  await expect(resumo).toContainText('R$ 9.200,00');
  //  E NUNCA R$ 0,00: e o que a uniao discriminada existe para impedir.
  await expect(resumo).not.toContainText('R$ 0,00');
});

test('12.5: a memoria e por tela e por bloco, e sobrevive ao reload', async ({ page }) => {
  await montar(page, { contas: [CAIXA, ITAU] });
  await page.goto('/empresa/contas');
  await expect(page.locator(BOTAO_POSICAO)).toHaveAttribute('aria-expanded', 'true'); // ancora

  await page.locator(BOTAO_POSICAO).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator(BOTAO_POSICAO)).toHaveAttribute('aria-expanded', 'false');

  const guardado = await page.evaluate(() => localStorage.getItem('volt.blocos.contas.posicao'));
  expect(guardado).toBe('1');

  await page.reload();
  await expect(page.locator(BOTAO_POSICAO)).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('[data-resumo="posicao"]')).toBeVisible();
});

test('12.5: primeira visita com armazenamento limpo abre TUDO', async ({ browser }) => {
  const contexto = await browser.newContext();
  const page = await contexto.newPage();
  await montar(page, { contas: [CAIXA, ITAU] });
  await page.goto('/empresa/contas');
  await expect(page.locator('[data-bloco="posicao"] [data-valor]').first()).toBeVisible(); // ancora
  await expect(page.locator(BOTAO_POSICAO)).toHaveAttribute('aria-expanded', 'true');
  await contexto.close();
});

test('12.5: o alvo da seta tem 44px e em 360px a secao nao transborda, aberta ou recolhida', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await montar(page, { contas: [CAIXA, ITAU] });
  await page.goto('/empresa/contas');
  await expect(page.locator('[data-bloco="posicao"] [data-valor]').first()).toBeVisible(); // ancora

  const medir = () =>
    page.locator('[data-bloco="posicao"]').evaluate((el) => ({
      direita: el.getBoundingClientRect().right,
      transborda: el.scrollWidth - el.clientWidth,
    }));

  const caixa = await page.locator(BOTAO_POSICAO).boundingBox();
  expect(caixa, 'boundingBox da seta').not.toBeNull();
  expect(caixa!.height).toBeGreaterThanOrEqual(44);
  expect(caixa!.width).toBeGreaterThanOrEqual(44);

  const aberta = await medir();
  expect(aberta.direita).toBeLessThanOrEqual(361);
  expect(aberta.transborda).toBeLessThanOrEqual(1);

  await page.locator(BOTAO_POSICAO).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-resumo="posicao"]')).toBeVisible(); // ancora do estado recolhido
  const recolhida = await medir();
  expect(recolhida.direita).toBeLessThanOrEqual(361);
  expect(recolhida.transborda).toBeLessThanOrEqual(1);
});

// ── T4: as outras seis secoes ────────────────────────────────────────────────

/** Os SETE recolhiveis, na ordem em que a tela os empilha. */
const SETE = ['posicao', 'contas', 'cartao', 'titulos', 'conciliacao', 'extrato', 'fluxo'];

test('12.1-12.5: as SETE secoes recolhem, e cada seta controla uma regiao que existe', async ({ page }) => {
  const escapou = await montar(page, { contas: [CAIXA, ITAU, CARTAO] });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/empresa/contas');
  await expect(page.locator('[data-bloco="posicao"] [data-valor]').first()).toBeVisible(); // ancora

  const ordem = await page
    .locator('[data-recolher]')
    .evaluateAll((els) => els.map((e) => e.getAttribute('data-recolher')));
  expect(ordem).toEqual(SETE);

  for (const bloco of SETE) {
    const botao = page.locator(`[data-recolher="${bloco}"]`);
    await expect(botao, bloco).toHaveAttribute('aria-expanded', 'true');
    const id = await botao.getAttribute('aria-controls');
    expect(id, `aria-controls de ${bloco}`).toBe(`regiao-contas-${bloco}`);
    await expect(page.locator(`#${id}`), `regiao de ${bloco}`).toHaveCount(1);
  }
  expect(escapou).toEqual([]);
});

/**
 * Um marcador do CORPO de cada bloco, para provar que recolher ESCONDE e nao
 * DESMONTA (spec 6.4): visivel aberto, presente-e-invisivel recolhido.
 */
const MARCADOR_DO_CORPO: Record<string, string> = {
  posicao: '[data-bloco="posicao"] [data-valor]',
  contas: '[data-conta]',
  cartao: '[data-cartao]',
  titulos: '[data-testid="pendencias-total-a-pagar"]',
  conciliacao: '[data-bloco="conciliacao"] select',
  extrato: '[data-bloco="extrato"] table',
  fluxo: '[data-bloco="fluxo"] [data-virada]',
};

//  Sobre o R14 da spec ("consulta pausando ao recolher"): NAO ha teste dele, de
//  proposito. As consultas de que os resumos saem vivem nos componentes-PAI de cada
//  secao (`PosicaoDeCaixa`, `CartaoDeCredito`, ...), acima do `Recolhivel`;
//  desmontar o corpo nao as encosta, entao qualquer teste de "a consulta segue
//  rodando" passaria com ou sem o corpo montado (verde falso). O que impede o R14
//  e estrutural, e o que da para provar e o `MARCADOR_DO_CORPO` abaixo (corpo no
//  DOM, invisivel) e os resumos "apurando"/"nao consegui" da tabela de consultas.
test('12.1-12.5: recolher os SETE deixa os sete titulos e os sete resumos na tela, cada um com o seu numero', async ({ page }) => {
  const escapou = await montar(page, { contas: [CAIXA, ITAU, CARTAO] });
  await page.goto('/empresa/contas');
  await expect(page.locator('[data-bloco="posicao"] [data-valor]').first()).toBeVisible(); // ancora

  //  ANCORA POSITIVA do "montado e escondido": aberto, o corpo de cada bloco esta VISIVEL.
  for (const bloco of SETE) {
    await expect(page.locator(MARCADOR_DO_CORPO[bloco]).first(), `${bloco} aberto`).toBeVisible();
  }

  for (const bloco of SETE) {
    await page.locator(`[data-recolher="${bloco}"]`).focus();
    await page.keyboard.press('Enter');
  }

  for (const bloco of SETE) {
    await expect(page.locator(`#regiao-contas-${bloco}`), bloco).toHaveCSS('display', 'none');
    await expect(page.locator(`[data-bloco="${bloco}"] h2`), bloco).toBeVisible();
    const resumo = page.locator(`[data-resumo="${bloco}"]`);
    await expect(resumo, bloco).toBeVisible();
    //  Nenhum dos sete inventa cifra zero com o bloco fechado, e nenhum ficou
    //  preso em "apurando" (a ancora positiva e o texto do DADO que o mock deu,
    //  conferido logo abaixo).
    await expect(resumo, bloco).not.toContainText('R$ 0,00');
    await expect(resumo, bloco).not.toContainText('apurando');
    await expect(resumo, bloco).not.toContainText('não consegui apurar');
  }

  //  O texto EXATO de cada um, do mock: e o que prova que o resumo sai do dado
  //  que o bloco ja tem em maos.
  await expect(page.locator('[data-resumo="posicao"]')).toContainText('Consolidado R$ 9.200,00');
  await expect(page.locator('[data-resumo="contas"]')).toHaveText('3 contas ativas · 0 arquivadas');
  await expect(page.locator('[data-resumo="cartao"]')).toHaveText('1 cartão · 0 com fatura em aberto');
  await expect(page.locator('[data-resumo="titulos"]')).toHaveText('nenhum título em aberto');
  await expect(page.locator('[data-resumo="conciliacao"]')).toHaveText('Caixa · nenhuma conciliação aberta');
  await expect(page.locator('[data-resumo="extrato"]')).toHaveText('Caixa · nenhum movimento no período');
  await expect(page.locator('[data-resumo="fluxo"]')).toHaveText('13 semanas · negativo a partir de 16/11');

  //  Os sete `data-bloco` continuam existindo uma vez cada -- recolher esconde,
  //  nao desmonta (spec 6.4): o corpo segue NO DOM, so que invisivel.
  for (const bloco of SETE) {
    await expect(page.locator(`[data-bloco="${bloco}"]`), bloco).toHaveCount(1);
    await expect(page.locator(MARCADOR_DO_CORPO[bloco]).first(), `${bloco} recolhido`).toBeAttached();
    await expect(page.locator(MARCADOR_DO_CORPO[bloco]).first(), `${bloco} recolhido`).toBeHidden();
  }
  expect(escapou).toEqual([]);
});

test('12.1-12.5: a ancora #bloco-contas tem DUAS setas, porque empilha duas secoes', async ({ page }) => {
  await montar(page, { contas: [CAIXA, ITAU, CARTAO] });
  await page.goto('/empresa/contas');
  await expect(page.locator('[data-bloco="contas"] h2')).toHaveText('Contas e cartão'); // ancora
  const setas = await page
    .locator('#bloco-contas [data-recolher]')
    .evaluateAll((els) => els.map((e) => e.getAttribute('data-recolher')));
  expect(setas).toEqual(['contas', 'cartao']);
  //  As demais ancoras tem UMA cada.
  for (const ancora of ['bloco-posicao', 'bloco-titulos', 'bloco-conciliacao', 'bloco-extrato', 'bloco-fluxo']) {
    await expect(page.locator(`#${ancora} [data-recolher]`), ancora).toHaveCount(1);
  }

  //  Cada uma das duas recolhe SOZINHA: recolher o cadastro nao leva o cartao.
  await page.locator('[data-recolher="contas"]').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-resumo="contas"]')).toBeVisible(); // ancora do estado recolhido
  await expect(page.locator('[data-recolher="cartao"]')).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('[data-resumo="cartao"]')).toHaveCount(0);
  await expect(page.locator('[data-cartao]')).toBeVisible();
});

test('12.1-12.5: em 360px nenhuma secao transborda com a seta no cabecalho, aberta ou recolhida', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await montar(page, { contas: [CAIXA, ITAU, CARTAO] });
  await page.goto('/empresa/contas');
  await expect(page.locator('[data-bloco="contas"] h2')).toBeVisible(); // ancora

  const medirTodas = async (quando: string) => {
    for (const bloco of SETE) {
      const medida = await page.locator(`[data-bloco="${bloco}"]`).evaluate((el) => ({
        direita: el.getBoundingClientRect().right,
        transborda: el.scrollWidth - el.clientWidth,
      }));
      expect(medida.direita, `${bloco} cabe na janela (${quando})`).toBeLessThanOrEqual(361);
      expect(medida.transborda, `${bloco} nao transborda (${quando})`).toBeLessThanOrEqual(1);
    }
  };
  await medirTodas('aberta');
  //  E o alvo da seta tem 44px de altura.
  for (const bloco of SETE) {
    const caixa = await page.locator(`[data-recolher="${bloco}"]`).boundingBox();
    expect(caixa?.height ?? 0, `alvo de ${bloco}`).toBeGreaterThanOrEqual(44);
  }

  for (const bloco of SETE) {
    await page.locator(`[data-recolher="${bloco}"]`).focus();
    await page.keyboard.press('Enter');
  }
  await expect(page.locator('[data-resumo="fluxo"]')).toBeVisible(); // ancora do estado recolhido
  await medirTodas('recolhida');
});

/**
 * Tudo recolhido DESDE O INICIO (memoria gravada antes da pagina existir) e as
 * consultas seguradas: e o momento em que um resumo por concatenacao diria
 * "Consolidado R$ 0,00" para uma empresa com R$ 9.200,00 em caixa.
 */
test('12.1-12.5: enquanto as consultas correm, os sete resumos dizem "apurando" -- nunca R$ 0,00 -- e depois o numero', async ({ page }) => {
  await page.addInitScript((blocos) => {
    for (const b of blocos) localStorage.setItem(`volt.blocos.contas.${b}`, '1');
  }, SETE);
  await montar(page, { contas: [CAIXA, ITAU, CARTAO] });

  let soltar!: () => void;
  const portao = new Promise<void>((resolve) => {
    soltar = resolve;
  });
  //  Registrada DEPOIS de `montar` (a ultima rota vence) e devolvendo o pedido
  //  ao mock de baixo com `fallback()` quando o portao abre.
  await page.route(
    /\/rest\/v1\/(contas|fatura_de_cartao|conciliacoes|titulos_em_aberto|titulo_baixas|transacoes|calendarios_expediente|rpc\/(posicao_de_caixa|titulos_por_faixa|projecao_de_caixa|saldo_efetivado_da_conta|ciclo_do_cartao))/,
    async (r) => {
      await portao;
      await r.fallback();
    },
  );
  await page.goto('/empresa/contas');

  for (const bloco of SETE) {
    const resumo = page.locator(`[data-resumo="${bloco}"]`);
    //  ANCORA POSITIVA: o resumo existe e diz que esta apurando; so depois o negativo.
    await expect(resumo, bloco).toHaveText('apurando…');
    await expect(resumo, bloco).not.toContainText('R$');
    await expect(page.locator(`[data-recolher="${bloco}"]`), bloco).toHaveAttribute('aria-expanded', 'false');
  }

  soltar();
  await expect(page.locator('[data-resumo="posicao"]')).toContainText('Consolidado R$ 9.200,00');
  await expect(page.locator('[data-resumo="fluxo"]')).toHaveText('13 semanas · negativo a partir de 16/11');
  for (const bloco of SETE) {
    await expect(page.locator(`[data-resumo="${bloco}"]`), bloco).not.toContainText('apurando');
  }
});

test('12.1-12.5: a consulta que falha vira "nao consegui apurar agora", nunca R$ 0,00 -- e as outras seguem com numero', async ({ page }) => {
  await page.addInitScript((blocos) => {
    for (const b of blocos) localStorage.setItem(`volt.blocos.contas.${b}`, '1');
  }, SETE);
  await montar(page, { contas: [CAIXA, ITAU, CARTAO] });
  await page.route('**/rest/v1/rpc/posicao_de_caixa*', (r) =>
    r.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"falhou"}' }),
  );
  await page.goto('/empresa/contas');

  const resumo = page.locator('[data-resumo="posicao"]');
  await expect(resumo).toHaveText('não consegui apurar agora');
  await expect(resumo).not.toContainText('R$');
  //  ANCORA POSITIVA de que so ESTE bloco falhou: o cadastro segue com numero.
  await expect(page.locator('[data-resumo="contas"]')).toHaveText('3 contas ativas · 0 arquivadas');
});

/**
 * A TABELA das dependencias: para cada bloco, CADA consulta de que o resumo
 * depende, uma por vez. E o que pega o resumo que so olha o estado de UMA das
 * consultas: "0 com fatura em aberto" com as faturas ainda carregando,
 * "nenhuma conciliacao aberta" com as conciliacoes ainda carregando.
 * Sao 16 consultas em 7 blocos, e TODAS tem o caso pendente E o caso que falha --
 * inclusive o fuso do espaco (`calendarios_expediente`), de que o extrato e a
 * conciliacao dependem para saber "hoje". O fuso que o navegador nao conhece
 * (invalido, e nao 500) tem os seus testes logo abaixo da tabela.
 */
type Consulta = {
  bloco: string;
  nome: string;
  casa: (url: string, corpo: unknown) => boolean;
  /**
   * 🔴 Achado 2 (revisão externa): a aba PADRÃO de `titulos` é "pagar" — uma
   * falha em `titulos_por_faixa (a receber)` é a faixa da aba INATIVA. A
   * tela aberta fica NEUTRA nesse caso (o totalizador "a receber" mostra
   * "indisponível", sem `role="alert"`), e o resumo recolhido não pode
   * escalar além disso. `'neutro'` é o que essa linha espera na rodada de
   * FALHA; toda linha sem este campo continua esperando `'erro'` (o padrão).
   */
  falhaEsperada?: 'erro' | 'neutro';
};
const REST = '/rest/v1/';
const DEPENDENCIAS: Consulta[] = [
  { bloco: 'posicao', nome: 'posicao_de_caixa', casa: (u) => u.includes(`${REST}rpc/posicao_de_caixa`) },
  { bloco: 'contas', nome: 'contas', casa: (u) => u.includes(`${REST}contas?`) },
  { bloco: 'cartao', nome: 'contas', casa: (u) => u.includes(`${REST}contas?`) },
  { bloco: 'cartao', nome: 'fatura_de_cartao', casa: (u) => u.includes(`${REST}fatura_de_cartao`) },
  {
    bloco: 'titulos',
    nome: 'titulos_por_faixa (a pagar)',
    casa: (u, c) => u.includes(`${REST}rpc/titulos_por_faixa`) && (c as { p_tipo?: string } | null)?.p_tipo === 'saida',
  },
  {
    bloco: 'titulos',
    nome: 'titulos_por_faixa (a receber)',
    casa: (u, c) => u.includes(`${REST}rpc/titulos_por_faixa`) && (c as { p_tipo?: string } | null)?.p_tipo === 'entrada',
    falhaEsperada: 'neutro',
  },
  { bloco: 'conciliacao', nome: 'contas', casa: (u) => u.includes(`${REST}contas?`) },
  { bloco: 'conciliacao', nome: 'conciliacoes', casa: (u) => u.includes(`${REST}conciliacoes`) },
  { bloco: 'conciliacao', nome: 'calendarios_expediente', casa: (u) => u.includes(`${REST}calendarios_expediente`) },
  { bloco: 'extrato', nome: 'contas', casa: (u) => u.includes(`${REST}contas?`) },
  { bloco: 'extrato', nome: 'calendarios_expediente', casa: (u) => u.includes(`${REST}calendarios_expediente`) },
  { bloco: 'extrato', nome: 'titulo_baixas', casa: (u) => u.includes(`${REST}titulo_baixas`) },
  { bloco: 'extrato', nome: 'transacoes', casa: (u) => u.includes(`${REST}transacoes`) },
  { bloco: 'extrato', nome: 'saldo_efetivado_da_conta', casa: (u) => u.includes(`${REST}rpc/saldo_efetivado_da_conta`) },
  { bloco: 'extrato', nome: 'titulos_em_aberto', casa: (u) => u.includes(`${REST}titulos_em_aberto`) },
  { bloco: 'fluxo', nome: 'projecao_de_caixa', casa: (u) => u.includes(`${REST}rpc/projecao_de_caixa`) },
];

async function abrirTudoRecolhido(page: Page) {
  await page.addInitScript((blocos) => {
    for (const b of blocos) localStorage.setItem(`volt.blocos.contas.${b}`, '1');
  }, SETE);
  return montar(page, { contas: [CAIXA, ITAU, CARTAO] });
}

for (const c of DEPENDENCIAS) {
  test(`12.1-12.5: ${c.bloco}: com "${c.nome}" pendente o resumo diz "apurando", nunca R$ 0,00 nem 0`, async ({ page }) => {
    await abrirTudoRecolhido(page);
    let soltar!: () => void;
    const portao = new Promise<void>((resolve) => {
      soltar = resolve;
    });
    await page.route('**/rest/v1/**', async (r) => {
      const corpo = r.request().method() === 'POST' ? r.request().postDataJSON() : null;
      if (!c.casa(r.request().url(), corpo)) return r.fallback();
      await portao;
      return r.fallback();
    });
    try {
      await page.goto('/empresa/contas');
      //  ANCORA POSITIVA: a seta do bloco esta na tela, recolhida -- so entao o texto.
      await expect(page.locator(`[data-recolher="${c.bloco}"]`)).toHaveAttribute('aria-expanded', 'false');
      await expect(page.locator(`[data-resumo="${c.bloco}"]`)).toHaveText('apurando…');
      await expect(page.locator(`[data-resumo="${c.bloco}"]`)).not.toContainText('R$');
      //  Por PAPEL: o leitor de tela anuncia "apurando" (`status`, educado). O corpo
      //  escondido tambem tem um `role="status"` (o esqueleto), mas em display:none --
      //  se aparecesse aqui o `getByRole` acharia DOIS e o modo estrito falharia.
      await expect(page.locator(`[data-bloco="${c.bloco}"]`).getByRole('status')).toHaveText('apurando…');
    } finally {
      soltar();
    }
  });

  const tituloDaFalha =
    c.falhaEsperada === 'neutro'
      ? `12.1-12.5: ${c.bloco}: com "${c.nome}" falhando (aba INATIVA) o resumo NAO escala pra erro -- fica neutro, como o corpo`
      : `12.1-12.5: ${c.bloco}: com "${c.nome}" falhando o resumo diz "nao consegui apurar agora", nunca R$ 0,00 nem 0`;

  test(tituloDaFalha, async ({ page }) => {
    await abrirTudoRecolhido(page);
    let tentativas = 0;
    await page.route('**/rest/v1/**', (r) => {
      const corpo = r.request().method() === 'POST' ? r.request().postDataJSON() : null;
      if (!c.casa(r.request().url(), corpo)) return r.fallback();
      tentativas += 1;
      return r.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"falhou"}' });
    });
    await page.goto('/empresa/contas');
    await expect(page.locator(`[data-recolher="${c.bloco}"]`)).toHaveAttribute('aria-expanded', 'false');
    if (c.falhaEsperada === 'neutro') {
      //  🔴 Achado 2: a aba ATIVA (pagar) continua ok -- a tela aberta não
      //  alarma, então o resumo recolhido também não pode.
      //
      //  🔴 Conserto pós-revisão: a consulta que falhou (a faixa da aba
      //  INATIVA) TERMINOU -- não fica pendente para sempre. Sem o total dela,
      //  o resumo diz "indisponível" (a MESMA palavra do totalizador), nunca
      //  "apurando…" eterno, e mostra o número do lado que chegou (a pagar,
      //  aqui "R$ 0,00" -- o mock default de `titulos_por_faixa` devolve `[]`).
      //
      //  🔴 CUIDADO COM VERDE FALSO: toda consulta NASCE pendente, então o
      //  resumo mostra "apurando…" no PRIMEIRO render de qualquer jeito --
      //  inclusive com o bug presente (a consulta erra e escala pra 'erro' só
      //  DEPOIS de esgotar o retry do React Query, `retry: 1`). Ler o resumo
      //  cedo demais provaria essa transição por acidente, não a ausência
      //  dela. Por isso a asserção espera a consulta ASSENTAR -- as DUAS
      //  tentativas (a original e o retry) -- antes de ler o resumo.
      await expect.poll(() => tentativas, { timeout: 10000 }).toBeGreaterThanOrEqual(2);
      //  ANCORA POSITIVA: o número do lado que chegou (a pagar) aparece no
      //  resumo -- prova que o dado assentou e o resumo o leu, em vez de
      //  ficar preso numa guarda de "ainda não apurei nada".
      await expect(page.locator(`[data-resumo="${c.bloco}"]`)).toHaveText('a pagar R$ 0,00 · a receber indisponível');
      await expect(page.locator(`[data-bloco="${c.bloco}"]`).getByRole('alert')).toHaveCount(0);
      await expect(page.locator(`[data-resumo="${c.bloco}"]`)).not.toHaveAttribute('role', 'alert');
      return;
    }
    await expect(page.locator(`[data-resumo="${c.bloco}"]`)).toHaveText('não consegui apurar agora');
    await expect(page.locator(`[data-resumo="${c.bloco}"]`)).not.toContainText('R$');
    //  Por PAPEL: o erro e ANUNCIADO. O `role="alert"` do corpo esta em display:none
    //  (bloco recolhido) e fora da arvore de acessibilidade; sem papel no resumo o
    //  erro ficaria mudo. Um so alerta no bloco: o do resumo.
    await expect(page.locator(`[data-bloco="${c.bloco}"]`).getByRole('alert')).toHaveText('não consegui apurar agora');
  });
}

test('12.1: a contagem de titulos do resumo e a do BANCO, nao a das linhas da view', async ({ page }) => {
  await montar(page, { contas: [CAIXA, ITAU, CARTAO] }); // a view devolve 2 linhas
  //  O banco diz que ha 1.200 a pagar e 300 a receber: `max_rows` de 1.000 corta
  //  a view calada, e a contagem que vale e a de `faixa.quantidade`.
  await page.route('**/rest/v1/rpc/titulos_por_faixa*', (r) => {
    const { p_tipo } = r.request().postDataJSON() as { p_tipo: string };
    const corpo =
      p_tipo === 'saida'
        ? [{ faixa: 'vencido_30', quantidade: 1200, total: '48000.00' }]
        : [{ faixa: 'vence_em_5', quantidade: 300, total: '9000.00' }];
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(corpo) });
  });
  await page.goto('/empresa/contas');
  await expect(page.getByTestId('pendencias-total-a-pagar')).toContainText('R$ 48.000,00'); // ancora

  await page.locator('[data-recolher="titulos"]').focus();
  await page.keyboard.press('Enter');
  const resumo = page.locator('[data-resumo="titulos"]');
  await expect(resumo).toContainText('1.500 títulos');
  await expect(resumo).toContainText('a pagar R$ 48.000,00');
  await expect(resumo).toContainText('a receber R$ 9.000,00');
});

const DIRETO_DO_EXTRATO = [
  {
    id: 'd1', conta_id: 'c1', tipo: 'entrada', data: '2026-09-05', descricao: 'Venda balcao', valor: '305.00',
    setor_id: null, categoria_id: null, origem: 'manual', transferencia_id: null, titulo_baixas: [],
  },
];

//  ⚠️ Este teste NAO prova "montado e escondido": a busca e o estado do PAI
//  (`ExtratoDaConta`), que sobrevive mesmo que o corpo desmontasse (a sonda
//  `recolhido ? null : children` o deixa verde). Quem prova o "montado" e o
//  marcador de corpo de cada bloco, no teste dos SETE. O que este prova e outra
//  coisa: o resumo conta os movimentos do PERIODO, nao os que a busca deixa ver.
test('12.4: o resumo do extrato conta os movimentos do PERIODO, nao os que a busca deixa visiveis', async ({ page }) => {
  await montar(page, { contas: [CAIXA, ITAU, CARTAO] });
  await page.route('**/rest/v1/transacoes*', (r) => {
    const u = r.request().url();
    const ehPernaB = u.includes('conta_id=eq.c1') && u.includes('titulo_baixas=is.null');
    return r.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(ehPernaB ? DIRETO_DO_EXTRATO : []),
    });
  });
  await page.goto('/empresa/contas');
  const busca = page.getByRole('searchbox', { name: 'Buscar no extrato' });
  await expect(page.getByText('Venda balcao')).toBeVisible(); // ancora: o movimento montou

  await busca.fill('zzz-nada-bate');
  await expect(page.getByText('Nada no extrato bate com a busca.')).toBeVisible(); // o filtro esconde a linha

  await page.locator('[data-recolher="extrato"]').focus();
  await page.keyboard.press('Enter');
  //  O filtro escondeu a linha, mas o extrato TEM 1 movimento: o resumo diz a
  //  verdade do periodo, nunca "nenhum movimento" por causa de uma busca.
  const resumo = page.locator('[data-resumo="extrato"]');
  await expect(resumo).toContainText('1 movimento');
  await expect(resumo).not.toContainText('nenhum movimento');
  await expect(resumo).toContainText('saldo final R$ 9.200,00');

  await page.keyboard.press('Enter');
  await expect(busca).toHaveValue('zzz-nada-bate');
  await expect(page.getByText('Nada no extrato bate com a busca.')).toBeVisible();
});

//  ⚠️ Este teste NAO prova "montado e escondido": a sub-aba vive na URL
//  (`?aba=`), que nao depende de o corpo estar montado. Prova so que recolher e
//  expandir nao mexe na escolha da pessoa.
test('12.1: a sub-aba (?aba=) de titulos continua a escolhida depois de recolher e expandir', async ({ page }) => {
  await montar(page, { contas: [CAIXA, ITAU, CARTAO] });
  await page.goto('/empresa/contas?aba=receber');
  await expect(page.getByRole('tab', { name: 'Receber' })).toHaveAttribute('aria-selected', 'true'); // ancora

  await page.locator('[data-recolher="titulos"]').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-resumo="titulos"]')).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('tab', { name: 'Receber' })).toHaveAttribute('aria-selected', 'true');
});

// ── Rodada de conserto: o resumo com DADO REAL, e o mesmo criterio do corpo ──

test('12.5: o resumo do cartao conta CARTOES com fatura em aberto -- o mesmo criterio do corpo, com dado real', async ({ page }) => {
  //  Quatro cartoes: A tem DUAS faturas em aberto, B uma, D so paga, e X esta
  //  ARQUIVADO (com uma em aberto que o corpo nunca desenha). A conta antiga
  //  (todas as faturas sem `paga_em` do espaco) daria 4; o criterio do corpo
  //  (uma fatura a pagar por cartao ATIVO) da 2 de 3 cartoes.
  const cartao = (id: string, nome: string, extra: Record<string, unknown> = {}) => ({ ...CARTAO, id, nome, ...extra });
  const fatura = (id: string, contaId: string, vencimento: string, paga: string | null) => ({
    id, espaco_id: EMPRESA, conta_id: contaId, fechamento: '2026-08-20', vencimento, total: '100.00',
    paga_em: paga, transferencia_id: null, criado_em: '',
  });
  await montar(page, {
    contas: [CAIXA, ITAU, cartao('ca', 'Cartao A'), cartao('cb', 'Cartao B'), cartao('cd', 'Cartao D'), cartao('cx', 'Cartao X', { arquivada: true })],
    faturas: [
      fatura('f1', 'ca', '2026-09-10', null),
      fatura('f2', 'ca', '2026-10-10', null),
      fatura('f3', 'cb', '2026-09-28', null),
      fatura('f4', 'cd', '2026-09-05', '2026-09-06T12:00:00Z'),
      fatura('f5', 'cx', '2026-09-12', null),
    ],
  });
  await page.goto('/empresa/contas');

  //  ANCORA POSITIVA, no corpo ABERTO: tres cartoes ativos; A e B com fatura a
  //  pagar, D sem; o arquivado nao aparece.
  await expect(page.locator('[data-cartao]')).toHaveCount(3);
  await expect(page.locator('[data-cartao="ca"]')).toContainText('Fatura a pagar');
  await expect(page.locator('[data-cartao="cb"]')).toContainText('Fatura a pagar');
  await expect(page.locator('[data-cartao="cd"]')).toContainText('Nenhuma fatura em aberto');
  await expect(page.locator('[data-cartao="cx"]')).toHaveCount(0);

  await page.locator('[data-recolher="cartao"]').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-resumo="cartao"]')).toHaveText('3 cartões · 2 com fatura em aberto');
});

test('12.4: o resumo da conciliacao diz a data da conciliacao ABERTA, com dado real', async ({ page }) => {
  await montar(page, {
    conciliacoes: [{
      id: 'k1', espaco_id: EMPRESA, conta_id: 'c1', data_referencia: '2026-09-10', saldo_do_banco: '9000.00',
      saldo_do_sistema: '9200.00', fechada_em: null, fechada_por: null, criado_em: '',
    }],
  });
  await page.goto('/empresa/contas');
  //  ANCORA POSITIVA: o corpo aberto mostra a conciliacao aberta.
  await expect(page.locator('[data-conciliacao-aberta]')).toContainText('Conciliação aberta em 10/09');

  await page.locator('[data-recolher="conciliacao"]').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-resumo="conciliacao"]')).toHaveText('Caixa · conciliação aberta em 10/09');
});

// ── Rodada de conserto: o que o resumo diz quando o corpo diz outra coisa ────

test('12.4: extrato que parou no limite de 1.000 linhas -- o resumo recolhido diz "incompletos", nunca "1.000 movimentos"', async ({ page }) => {
  await montar(page, { contas: [CAIXA, ITAU, CARTAO] });
  const muitos = Array.from({ length: 1000 }, (_, i) => ({
    id: `d${i}`, conta_id: 'c1', tipo: 'entrada', data: '2026-09-05', descricao: `Venda ${i}`, valor: '1.00',
    setor_id: null, categoria_id: null, origem: 'manual', transferencia_id: null, titulo_baixas: [],
  }));
  await page.route('**/rest/v1/transacoes*', (r) => {
    const u = r.request().url();
    const ehPernaB = u.includes('conta_id=eq.c1') && u.includes('titulo_baixas=is.null');
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(ehPernaB ? muitos : []) });
  });
  await page.goto('/empresa/contas');
  //  ANCORA POSITIVA: o corpo ABERTO avisa que parou no limite -- o resumo tem de dizer o mesmo.
  await expect(page.locator('[data-contagem-movimentos]')).toContainText('parou no limite de 1.000 linhas', { timeout: 30000 });

  await page.locator('[data-recolher="extrato"]').focus();
  await page.keyboard.press('Enter');
  const resumo = page.locator('[data-resumo="extrato"]');
  await expect(resumo).toHaveText('Caixa · movimentos incompletos (parou no limite de 1.000 linhas) · saldo final R$ 9.200,00');
  await expect(resumo).not.toContainText('1.000 movimentos');
});

// 🔴 Rodada de conserto (achado de revisao): lista vazia SEM erro real e um
// estado NEUTRO, nao um erro. Antes desta correcao, `CadastroDeContas.tsx`
// mandava `erro: true` para os dois casos (vazio e falha de rede) e o resumo
// recolhido virava `role="alert"` / "nao consegui apurar agora" mesmo quando o
// corpo aberto mostrava a MESMA frase em tom neutro, sem papel nenhum -- o
// resumo escalava a severidade alem do que a tela aberta comunicava.
test('12.4: cadastro sem nenhuma conta e SEM erro -- o resumo mostra a MESMA frase do corpo, em tom NEUTRO, sem role="alert"', async ({ page }) => {
  await montar(page, { contas: [] });
  await page.goto('/empresa/contas');
  const FRASE = 'Não consegui carregar suas contas agora. Recarregue a página.';
  //  ANCORA POSITIVA: o corpo aberto do cadastro mostra a frase, SEM role="alert"
  //  (e' o padrao ja existente: nenhum `role` no `<p>` do corpo para esse caso).
  const corpo = page.locator('[data-bloco="contas"]').getByText(FRASE);
  await expect(corpo).toBeVisible();
  await expect(page.locator('[data-bloco="contas"]').getByRole('alert')).toHaveCount(0);

  await page.locator('[data-recolher="contas"]').focus();
  await page.keyboard.press('Enter');
  const resumo = page.locator('[data-resumo="contas"]');
  //  O resumo recolhido diz a MESMA frase do corpo, no MESMO tom -- nunca "0
  //  contas ativas" (inventaria numero) e nunca "nao consegui apurar agora"
  //  (a frase de ERRO DE REDE de verdade, reservada para `erro: true`).
  await expect(resumo).toHaveText(FRASE);
  await expect(resumo).not.toContainText('0 contas');
  await expect(resumo).not.toHaveText('não consegui apurar agora');
  //  E, por PAPEL: nenhum `role="alert"` no bloco inteiro -- nem no corpo
  //  (ja provado acima), nem no resumo recolhido.
  await expect(page.locator('[data-bloco="contas"]').getByRole('alert')).toHaveCount(0);
});

//  A SONDA do achado: erro de rede de VERDADE (a consulta `contas` falhando)
//  continua indo para `role="alert"` -- e' a mesma cobertura de
//  `DEPENDENCIAS` (bloco 'contas', consulta 'contas') logo acima, repetida
//  aqui como contraste direto com o teste de cima, lado a lado com a lista
//  VAZIA sem erro. Reverter o codigo para `erro: erro || lista vazia` faria o
//  teste ACIMA (vazio, sem erro) ficar vermelho: o resumo voltaria a dizer
//  "nao consegui apurar agora" com `role="alert"`, que e exatamente a
//  asercao que este teste (erro de verdade) tambem faz -- so que para o caso
//  errado.
test('12.4: cadastro com ERRO DE REDE de verdade -- esse sim continua role="alert" e "nao consegui apurar agora"', async ({ page }) => {
  await montar(page, { contas: [] });
  await page.route('**/rest/v1/contas?*', (r) =>
    r.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"falhou"}' }),
  );
  await page.goto('/empresa/contas');

  await page.locator('[data-recolher="contas"]').focus();
  await page.keyboard.press('Enter');
  const resumo = page.locator('[data-resumo="contas"]');
  await expect(resumo).toHaveText('não consegui apurar agora');
  await expect(page.locator('[data-bloco="contas"]').getByRole('alert')).toHaveText('não consegui apurar agora');
});

// ── Rodada de conserto: o Tab, o fuso que falha e os estados da conciliacao ──

test('12.5: recolhido, o Tab PULA o corpo escondido; aberto, o mesmo Tab entra nele', async ({ page }) => {
  await montar(page, { contas: [CAIXA, ITAU, CARTAO] });
  await page.goto('/empresa/contas');
  const seta = page.locator('[data-recolher="contas"]');
  const novaConta = page.getByRole('button', { name: 'Nova conta' });
  const editar = page.getByRole('button', { name: 'Editar conta Caixa' });
  await expect(editar).toBeVisible(); // ANCORA: o corpo do bloco tem um botao focavel

  //  ABERTO: seta -> Nova conta (cabecalho) -> Editar conta Caixa (corpo).
  await seta.focus();
  await page.keyboard.press('Tab');
  await expect(novaConta).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(editar).toBeFocused(); // o corpo E alcancavel por teclado enquanto aberto

  //  RECOLHIDO: seta -> Nova conta (cabecalho, visivel) -> a seta do PROXIMO bloco.
  await seta.focus();
  await page.keyboard.press('Enter');
  await expect(seta).toHaveAttribute('aria-expanded', 'false');
  await page.keyboard.press('Tab');
  await expect(novaConta).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.locator('[data-recolher="cartao"]')).toBeFocused();
  //  E o foco nunca esteve dentro da regiao escondida.
  const dentro = await page.evaluate(() => document.activeElement?.closest('#regiao-contas-contas') !== null);
  expect(dentro).toBe(false);
});

type Resposta = (r: Route) => Promise<void>;
//  O 500 do fuso ja esta na tabela de consultas acima; aqui fica o que a tabela nao
//  alcanca: o fuso que CHEGA, mas o navegador nao conhece (`fusoInvalido` no extrato,
//  `hojeFalhou` na conciliacao).
const FUSOS_QUE_FALHAM: Array<[string, Resposta]> = [
  ['fuso que o navegador nao conhece', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ fuso: 'Nao/Existe' }) })],
];
for (const [rotulo, responder] of FUSOS_QUE_FALHAM) {
  for (const bloco of ['conciliacao', 'extrato']) {
    test(`12.4: ${bloco}: fuso do espaco com ${rotulo} -- o resumo diz "nao consegui apurar agora", com papel de alerta`, async ({ page }) => {
      await abrirTudoRecolhido(page);
      await page.route('**/rest/v1/calendarios_expediente*', responder);
      await page.goto('/empresa/contas');
      await expect(page.locator(`[data-recolher="${bloco}"]`)).toHaveAttribute('aria-expanded', 'false'); // ancora
      await expect(page.locator(`[data-resumo="${bloco}"]`)).toHaveText('não consegui apurar agora');
      await expect(page.locator(`[data-bloco="${bloco}"]`).getByRole('alert')).toHaveText('não consegui apurar agora');
    });
  }
}

//  Os estados de `PainelDeConciliacao` que viraram `moldura`: a frase e o papel de
//  cada um ficam presos, e a seta esta na tela em todos.
test('12.4: conciliacao com ERRO: a frase e o role=alert do corpo, e a seta na tela', async ({ page }) => {
  await montar(page, { contas: [CAIXA, ITAU] });
  await page.route('**/rest/v1/contas?*', (r) =>
    r.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"falhou"}' }),
  );
  await page.goto('/empresa/contas');
  const painel = page.locator('[data-bloco="conciliacao"]');
  await expect(painel.getByRole('alert')).toHaveText('Não consegui carregar as contas para conciliar agora. Recarregue a página.');
  await expect(painel.locator('[data-recolher="conciliacao"]')).toHaveAttribute('aria-expanded', 'true');
  await expect(painel.locator('h2')).toHaveText('Conciliação bancária');
});

test('12.4: conciliacao CARREGANDO: a frase do esqueleto e o role=status, e a seta na tela', async ({ page }) => {
  await montar(page, { contas: [CAIXA, ITAU] });
  let soltar!: () => void;
  const portao = new Promise<void>((resolve) => {
    soltar = resolve;
  });
  await page.route('**/rest/v1/contas?*', async (r) => {
    await portao;
    await r.fallback();
  });
  try {
    await page.goto('/empresa/contas');
    const painel = page.locator('[data-bloco="conciliacao"]');
    await expect(painel.locator('[data-recolher="conciliacao"]')).toHaveAttribute('aria-expanded', 'true'); // ancora
    await expect(painel.getByRole('status')).toContainText('Carregando a conciliação…');
  } finally {
    soltar();
  }
});

test('12.4: conciliacao SEM CONTA bancaria ou de caixa: a frase do vazio, sem alerta, e a seta na tela', async ({ page }) => {
  await montar(page, { contas: [CARTAO] }); // cartao nao se concilia
  await page.goto('/empresa/contas');
  const painel = page.locator('[data-bloco="conciliacao"]');
  await expect(painel.getByText('Nenhuma conta bancária ou de caixa ativa para conciliar.')).toBeVisible();
  await expect(painel.getByRole('alert')).toHaveCount(0);
  await expect(painel.locator('[data-recolher="conciliacao"]')).toHaveAttribute('aria-expanded', 'true');
});

// ── T5: a ancora abre o bloco recolhido antes de rolar ───────────────────────

/** Deixa blocos recolhidos ANTES de a pagina carregar, como um retorno real. */
async function semearRecolhidos(page: import('playwright/test').Page, blocos: string[]) {
  await page.addInitScript((lista: string[]) => {
    for (const b of lista) localStorage.setItem(`volt.blocos.contas.${b}`, '1');
  }, blocos);
}

test('T5: deep link para um bloco RECOLHIDO abre o bloco, rola ate ele e foca o cabecalho', async ({ browser }) => {
  const contexto = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await contexto.newPage();
  await semearRecolhidos(page, ['titulos']);
  await montar(page);
  await page.goto('/empresa/contas?aba=receber#bloco-titulos');

  //  ANCORA POSITIVA: a tela montou (o bloco 1 tem numero do banco).
  await expect(page.locator('[data-bloco="posicao"] [data-valor]').first()).toBeVisible();

  //  O bloco de destino ABRIU sozinho...
  await expect(page.locator('[data-recolher="titulos"]')).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('#regiao-contas-titulos')).not.toHaveCSS('display', 'none');
  //  ...a pagina rolou ate ele, o foco esta no <h2>, e a sub-aba e a certa.
  await expect(page.locator('#t-titulos')).toBeInViewport();
  await expect(page.locator('#t-titulos')).toBeFocused();
  await expect(page.locator('#aba-receber')).toHaveAttribute('aria-selected', 'true');
  //  E a memoria foi atualizada: voltar depois encontra o bloco aberto.
  expect(await page.evaluate(() => localStorage.getItem('volt.blocos.contas.titulos'))).toBe('0');
  await contexto.close();
});

test('T5: a ancora #bloco-contas abre as DUAS secoes que ela empilha', async ({ browser }) => {
  const contexto = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await contexto.newPage();
  await semearRecolhidos(page, ['contas', 'cartao']);
  await montar(page, { contas: [CAIXA, ITAU, CARTAO] });
  await page.goto('/empresa/contas#bloco-contas');
  await expect(page.locator('[data-bloco="posicao"] [data-valor]').first()).toBeVisible(); // ancora

  await expect(page.locator('[data-recolher="contas"]')).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('[data-recolher="cartao"]')).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('#t-contas')).toBeFocused();
  await contexto.close();
});

test('T5: a ancora abre SO o bloco de destino -- os outros recolhidos continuam recolhidos', async ({ browser }) => {
  const contexto = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await contexto.newPage();
  await semearRecolhidos(page, ['posicao', 'titulos', 'fluxo']);
  await montar(page);
  await page.goto('/empresa/contas#bloco-titulos');
  await expect(page.locator('[data-recolher="titulos"]')).toHaveAttribute('aria-expanded', 'true'); // ancora

  await expect(page.locator('[data-recolher="posicao"]')).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('[data-recolher="fluxo"]')).toHaveAttribute('aria-expanded', 'false');
  await contexto.close();
});

test('T5: SEM hash, um bloco recolhido continua recolhido e a pagina abre no topo', async ({ browser }) => {
  const contexto = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await contexto.newPage();
  await semearRecolhidos(page, ['titulos']);
  await montar(page);
  await page.goto('/empresa/contas?aba=receber');
  await expect(page.locator('[data-bloco="posicao"] h2')).toBeInViewport(); // ancora positiva
  await expect(page.locator('[data-recolher="titulos"]')).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('#t-titulos')).not.toBeFocused();
  await contexto.close();
});

test('T5: com bloco recolhido, a rolagem continua sendo UMA so, e respeita reduced-motion', async ({ browser }) => {
  for (const [reducedMotion, esperado] of [['reduce', 'auto'], ['no-preference', 'smooth']] as const) {
    const contexto = await browser.newContext({ reducedMotion, viewport: { width: 1280, height: 800 } });
    const page = await contexto.newPage();
    await page.addInitScript(() => {
      const w = window as unknown as { __rolagens: unknown[] };
      w.__rolagens = [];
      const original = Element.prototype.scrollIntoView;
      Element.prototype.scrollIntoView = function (this: Element, arg?: boolean | ScrollIntoViewOptions) {
        w.__rolagens.push({ id: this.id, arg });
        return original.call(this, arg);
      };
    });
    await semearRecolhidos(page, ['posicao', 'titulos']);
    await montar(page);
    await page.goto('/empresa/contas?aba=pagar#bloco-titulos');
    await expect(page.locator('#t-titulos')).toBeFocused(); // ancora

    const rolagens = await page.evaluate(() => (window as unknown as { __rolagens: unknown[] }).__rolagens);
    const doBloco = (rolagens as Array<{ id: string; arg: { behavior?: string } }>)
      .filter((r) => r.id === 'bloco-titulos');
    //  🔴 UMA so: o efeito roda de novo quando o store avisa a expansao, e sem
    //  a marca antecipada de `chegadaTratada` haveria uma segunda rolagem.
    expect(doBloco, `rolagens com ${reducedMotion}`).toHaveLength(1);
    expect(doBloco[0].arg.behavior).toBe(esperado);
    await contexto.close();
  }
});

// ── T7: rodada de conserto -- StrictMode e a chegada com cache QUENTE ───────

/**
 * A hipotese da revisao: `useRolarAteAncora` marca `chegadaTratada` (um
 * `useRef`) ANTES de agendar o quadro duplo que rola e foca. Se `pronto` JA
 * vier `true` no PRIMEIRO efeito do mount (cache do React Query aquecido --
 * sem um `page.goto()` fresco), a dupla invocacao de efeito do `<StrictMode>`
 * (`main.tsx`) rodaria: 1ª passada marca `chegadaTratada` e agenda o quadro
 * duplo; a LIMPEZA da 1ª passada roda em seguida (sincrona, antes do
 * primeiro `requestAnimationFrame` disparar) e cancela esse quadro; a 2ª
 * passada ve `chegadaTratada` ja setado e sai cedo -- SEM agendar rolagem
 * nenhuma. O bloco ainda ABRE (o `expandirBloco` da 1ª passada ja rodou e e'
 * idempotente), mas a pagina NUNCA rola nem foca.
 *
 * A REPRODUCAO: `page.goto` warm-up (sem hash) para aquecer TODAS as
 * consultas de `geometriaPronta` -- o corpo do bloco de titulos fica montado
 * mesmo recolhido (Recolhivel nao desmonta), entao `useTitulosEmAberto` e'
 * buscado igual. Sai da tela por CLIQUE no menu (SPA, sem reload) para o
 * Painel -- o bloco Caixa (Task 23, `resumo_de_contas`) e' quem tem o link
 * clicavel de volta a `#bloco-titulos`; ele NAO compartilha cache com
 * `useTitulosEmAberto` (e' uma RPC agregada a parte, D-P2/D-P3), entao so
 * serve aqui como a PONTE clicavel entre paginas -- a cache quente que a
 * hipotese testa e' a do PROPRIO `useTitulosEmAberto` de ContasPage, aquecida
 * no passo 1 e ainda viva quando ContasPage REMONTA no passo 3. Volta por
 * CLIQUE no link do Caixa (nao `page.goto`) para `#bloco-titulos`: ContasPage
 * REMONTA com o cache ja quente, entao `pronto` e' `true` desde o primeiro
 * commit -- o cenario exato da hipotese.
 */
test('🔴 T7: StrictMode + cache quente -- chegar por CLIQUE (nao goto) ao bloco recolhido expande, rola e foca', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('volt.blocos.contas.titulos', '1'));
  const escapou = await montar(page, { contas: [CAIXA, ITAU, CARTAO] });
  //  O Painel (passo 2) tambem desenha os outros blocos (Resultado, Orcamento,
  //  Consultor etc.) -- `mockarPainel` cobre as RPCs deles; o bloco Caixa
  //  recebe o MESMO "Aluguel" (p1) que `montar()` ja seedou em
  //  `titulos_em_aberto`, so que pela RPC `resumo_de_contas` (Task 23).
  await mockarPainel(page, {
    respostas: {
      resumo_de_contas: {
        ...resumoDeContasExemplo(),
        proximos: [{ transacao_id: 'p1', tipo: 'saida', descricao: 'Aluguel', data: '2026-09-10', saldo_cent: 30_000 }],
      },
    },
  });
  for (const tabela of ['orcamentos', 'metas', 'aportes', 'consultor_insights']) await interceptarRest(page, tabela, []);

  //  1) MOUNT INICIAL por goto, SEM hash: aquece o cache de TODAS as
  //  consultas de `geometriaPronta` (inclusive as do bloco de titulos, que
  //  segue montado recolhido).
  await page.goto('/empresa/contas');
  await expect(page.locator('[data-bloco="posicao"] [data-valor]').first()).toBeVisible(); // ancora: a tela montou com dado do banco
  await expect(page.locator('[data-recolher="titulos"]')).toHaveAttribute('aria-expanded', 'false');

  //  2) Sai por CLIQUE no menu (SPA) para o Painel -- desmonta ContasPage, o
  //  QueryClient (modulo-singleton) preserva o cache de `useTitulosEmAberto`.
  await page.getByRole('link', { name: 'Painel' }).click();
  await expect(page).toHaveURL(/\/empresa$/);
  const caixa = page.locator('[data-bloco-painel="caixa"]');
  const linkDoTitulo = caixa.getByRole('link', { name: /Aluguel/ });
  //  ANCORA POSITIVA: o bloco Caixa do Painel novo tem o link de volta --
  //  a PONTE clicavel que o passo 3 usa (a cache quente sob teste e' a de
  //  ContasPage, verificada la, nao aqui).
  await expect(linkDoTitulo).toBeVisible();

  //  3) Volta por CLIQUE (NAO `page.goto`): remonta ContasPage com o cache JA
  //  quente -- o cenario exato da hipotese.
  await linkDoTitulo.click();
  await expect(page).toHaveURL(/\/empresa\/contas\?aba=pagar#bloco-titulos$/);

  //  O mesmo contrato que T5 prova para a chegada por `page.goto`: o bloco
  //  recolhido abre, a pagina rola ate ele e o foco vai para o <h2>.
  await expect(page.locator('[data-recolher="titulos"]')).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('#t-titulos')).toBeInViewport();
  await expect(page.locator('#t-titulos')).toBeFocused();
  expect(escapou).toEqual([]);
});

// ── T6: Recolher tudo / Expandir tudo ────────────────────────────────────────

test('T6: "Recolher tudo" recolhe as sete, e o rotulo vira "Expandir tudo"', async ({ page }) => {
  await montar(page, { contas: [CAIXA, ITAU, CARTAO] });
  await page.goto('/empresa/contas');
  await expect(page.locator('[data-bloco="posicao"] [data-valor]').first()).toBeVisible(); // ancora

  const controle = page.getByRole('button', { name: 'Recolher tudo' });
  await expect(controle).toBeVisible();
  await controle.click();

  for (const bloco of SETE) {
    await expect(page.locator(`[data-recolher="${bloco}"]`), bloco).toHaveAttribute('aria-expanded', 'false');
    await expect(page.locator(`[data-resumo="${bloco}"]`), bloco).toBeVisible();
  }
  await expect(page.getByRole('button', { name: 'Recolher tudo' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Expandir tudo' })).toBeVisible();
});

test('T6: "Expandir tudo" abre as sete, inclusive as que ja estavam abertas', async ({ browser }) => {
  const contexto = await browser.newContext();
  const page = await contexto.newPage();
  await semearRecolhidos(page, ['posicao', 'contas', 'cartao', 'titulos', 'conciliacao', 'extrato', 'fluxo']);
  await montar(page, { contas: [CAIXA, ITAU, CARTAO] });
  await page.goto('/empresa/contas');
  await expect(page.locator('[data-bloco="posicao"] h2')).toBeVisible(); // ancora

  await page.getByRole('button', { name: 'Expandir tudo' }).click();
  for (const bloco of SETE) {
    await expect(page.locator(`[data-recolher="${bloco}"]`), bloco).toHaveAttribute('aria-expanded', 'true');
    await expect(page.locator(`#regiao-contas-${bloco}`), bloco).not.toHaveCSS('display', 'none');
  }
  await contexto.close();
});

test('T6: com um aberto e seis recolhidos, o controle ainda oferece RECOLHER tudo', async ({ browser }) => {
  const contexto = await browser.newContext();
  const page = await contexto.newPage();
  await semearRecolhidos(page, ['posicao', 'contas', 'cartao', 'titulos', 'conciliacao', 'extrato']);
  await montar(page, { contas: [CAIXA, ITAU, CARTAO] });
  await page.goto('/empresa/contas');
  await expect(page.locator('[data-recolher="fluxo"]')).toHaveAttribute('aria-expanded', 'true'); // ancora
  await expect(page.getByRole('button', { name: 'Recolher tudo' })).toBeVisible();
});

test('T6: o estado do controle sobrevive ao reload', async ({ page }) => {
  await montar(page, { contas: [CAIXA, ITAU, CARTAO] });
  await page.goto('/empresa/contas');
  await expect(page.locator('[data-bloco="posicao"] [data-valor]').first()).toBeVisible(); // ancora
  await page.getByRole('button', { name: 'Recolher tudo' }).click();
  await expect(page.getByRole('button', { name: 'Expandir tudo' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Expandir tudo' })).toBeVisible();
});

// ── Rodada de conserto: tres achados de revisao externa (Codex), 2026-09-22 ──

test('🔴 achado 1 (Codex): a LISTA da aba ativa falhando (titulosAPagar) com as faixas OK -- o resumo diz "nao consegui apurar", nao numeros', async ({ page }) => {
  await montar(page);
  //  So a LISTA (a view `titulos_em_aberto`) da aba ATIVA (pagar, a padrao) falha;
  //  os totalizadores (`titulos_por_faixa`) seguem normais -- o bug do achado era
  //  o resumo so olhar as faixas e ignorar a lista.
  await page.route('**/rest/v1/titulos_em_aberto*', (r) => {
    const url = new URL(r.request().url());
    if (url.searchParams.get('tipo') === 'eq.saida') {
      return r.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"falhou"}' });
    }
    return r.fallback();
  });
  await page.goto('/empresa/contas');
  //  ANCORA POSITIVA: a tela ABERTA (aba "pagar") ja mostra o alerta -- e o
  //  MESMO estado que o resumo recolhido tem de repetir, nunca mais otimista.
  await expect(page.locator('#painel-pagar').getByRole('alert')).toContainText('Não consegui carregar agora');

  await page.locator('[data-recolher="titulos"]').focus();
  await page.keyboard.press('Enter');
  const resumo = page.locator('[data-resumo="titulos"]');
  await expect(resumo).toHaveText('não consegui apurar agora');
  await expect(resumo).toHaveAttribute('role', 'alert');
  await expect(resumo).not.toContainText('R$');
});

test('🔴 achado 2 (Codex): so a FAIXA da aba INATIVA falha (a receber) -- a tela fica neutra, e o resumo tambem, sem role="alert"', async ({ page }) => {
  await montar(page);
  await page.route('**/rest/v1/rpc/titulos_por_faixa*', (r) => {
    const { p_tipo } = r.request().postDataJSON() as { p_tipo: string };
    if (p_tipo === 'entrada') {
      return r.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"falhou"}' });
    }
    return r.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([{ faixa: 'vence_em_5', quantidade: 2, total: '300.00' }]),
    });
  });
  await page.goto('/empresa/contas');
  //  ANCORA POSITIVA: a aba ATIVA (pagar) segue normal, com numero do banco, e
  //  sem alerta nenhum...
  await expect(page.getByTestId('pendencias-total-a-pagar')).toContainText('R$ 300,00');
  await expect(page.locator('[data-bloco="titulos"]').getByRole('alert')).toHaveCount(0);
  //  ...e o totalizador da aba INATIVA (a receber) mostra "indisponível", em
  //  tom NEUTRO -- e a MESMA severidade que o resumo recolhido tem de ecoar.
  await expect(page.getByTestId('pendencias-total-a-receber')).toHaveText('indisponível');

  await page.locator('[data-recolher="titulos"]').focus();
  await page.keyboard.press('Enter');
  const resumo = page.locator('[data-resumo="titulos"]');
  //  O resumo recolhido NAO pode ser mais alarmante que a tela aberta: nada de
  //  role="alert" nem "nao consegui apurar agora" so porque a aba INATIVA
  //  falhou. Mas tambem nao pode ficar preso em "apurando..." para sempre --
  //  a consulta que falhou ja terminou, so nao trouxe numero. O resumo diz a
  //  MESMA palavra do totalizador ("indisponivel") para a faixa que faltou, e
  //  mostra a que chegou -- sem inventar a contagem (que soma as duas faixas).
  //  ANCORA POSITIVA: "R$ 300,00" (a faixa que chegou) prova que o texto foi
  //  lido depois do dado, nao numa tela vazia.
  await expect(resumo).toHaveText('a pagar R$ 300,00 · a receber indisponível');
  await expect(resumo).not.toHaveAttribute('role', 'alert');
  await expect(page.locator('[data-bloco="titulos"]').getByRole('alert')).toHaveCount(0);
});

test('🔴 achado 3 (Codex): fluxo SEM semana negativa mas com uma EXATAMENTE ZERADA -- o resumo recolhido nao diz "positivo"', async ({ page }) => {
  await montar(page);
  //  13 semanas, nenhuma negativa, e a semana de indice 5 (19/10) zera em CHEIO
  //  -- nem sobra, nem falta. `find(s => s.saldoAcumulado < 0)` nunca acha essa
  //  semana, e o resumo antigo diria "positivo nas 13 semanas": mentira de
  //  dominio (zero nao e sobra nenhuma).
  const semanas = Array.from({ length: 13 }, (_, i) => {
    const inicio = new Date(Date.UTC(2026, 8, 14 + i * 7)).toISOString().slice(0, 10);
    const saldo = i === 5 ? 0 : 500 + i * 100;
    return { semana_inicio: inicio, entradas: '1000.00', saidas: '500.00', saldo_acumulado: saldo.toFixed(2) };
  });
  await page.route('**/rest/v1/rpc/projecao_de_caixa*', (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(semanas) }),
  );
  await page.goto('/empresa/contas');
  const bloco = page.locator('[data-bloco="fluxo"]');
  //  ANCORA POSITIVA: as 13 semanas montaram, nenhuma marcada como negativa.
  await expect(bloco.locator('[data-semana]')).toHaveCount(13);
  await expect(bloco.locator('[data-semana][data-negativa]')).toHaveCount(0);

  await page.locator('[data-recolher="fluxo"]').focus();
  await page.keyboard.press('Enter');
  const resumo = page.locator('[data-resumo="fluxo"]');
  await expect(resumo).toHaveText('13 semanas · zerado em 19/10, sem semana negativa');
  await expect(resumo).not.toContainText('positivo');
});
