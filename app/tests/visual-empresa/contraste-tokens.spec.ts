/**
 * O teste-âncora de contraste AA do tema Empresa (Tarefa 1 do plano
 * `.superpowers/sdd/2026-08-28-contraste-aa-tema-empresa/`) -- escrito ANTES
 * do conserto (Tarefa 2). É a rede que faltava: três tokens de texto do
 * `.tema-empresa` (`--text-muted`, `--positive`, `--alerta`) reprovam AA
 * (4,5:1) contra pelo menos uma superfície REAL onde aparecem, atravessando
 * seis revisões sem detecção -- o instrumento de medição do projeto
 * (`corDoTextoDe`) ignora `opacity`, e as medições anteriores só olhavam o
 * tema Pessoal, que passa. Ver `.superpowers/varredura-contraste-tema-empresa.md`
 * (a varredura) para a matriz completa e a lista de usos reais por
 * `arquivo:linha` (seção 3, que este arquivo segue).
 *
 * ⚠️ Este teste DEVE reprovar hoje. Ele passa a ficar verde só depois da
 * Tarefa 2 trocar os três tokens em `app/src/index.css` -- se ele passar
 * antes disso, o teste está medindo a coisa errada.
 *
 * Usa `corDoTextoPintadoDe` (nunca `corDoTextoDe`, que ignora `opacity`) e
 * `corDeFundoDe`, o par que `grade-hierarquia.spec.ts` já valida para este
 * projeto -- mesmo padrão de `expect.soft` (uma bateria que não para na
 * primeira reprovação) e anotação do runner com os números medidos.
 *
 * ── Telas escolhidas ─────────────────────────────────────────────────────
 * Painel e Lançamentos, sozinhas, contêm um uso real para CADA UM dos 5
 * pares texto×superfície que a varredura aponta como "pior caso real" (ver a
 * tabela de números abaixo) -- mais concentrado que os 3 candidatos que o
 * brief sugeriu (Painel/Pendências/Lançamentos), porque o crachá "positivo"
 * de Pendências (`Totalizador`, `PendenciasPage.tsx`) NÃO fica dentro de um
 * `GlassCard` -- compõe sobre `--bg-base`, não `--glass-bg`, medindo ~3,39
 * no claro em vez dos 3,82 da varredura. O crachá de `ListaDeLancamentos`
 * (usado tanto em Lançamentos quanto em Pendências) fica dentro do
 * `GlassCard` que o próprio componente desenha (`ListaDeLancamentos.tsx:337`)
 * e reproduz o número da varredura à risca -- por isso Lançamentos entra no
 * lugar de Pendências para esse par.
 *
 * Pendências entra como TERCEIRA tela só para cobrir `--alerta` num uso
 * informativo DIFERENTE dos outros dois (texto plano de `FaixaDeAging.tsx`,
 * não um crachá) -- é um dos "candidatas mais densas" que o brief citou, e
 * amplia a cobertura de "informativos" (Step 2) sem repetir um par já
 * coberto.
 *
 * ── Divergência encontrada contra a tabela do brief (reportada, não escondida) ──
 * A tabela do brief lista `--text-muted` escuro vs `--glass-bg-hover`
 * (`#262338`) = 3,13:1. Medindo o par real que existe no código para essa
 * combinação (o selo "a vencer" de `AgendaVencimentos.tsx:88`,
 * `bg-surface-hover text-text-muted` -- `bg-surface-hover` É `--glass-bg-hover`,
 * sólido, não translúcido), o valor medido aqui é 3,66:1, não 3,13:1. A
 * própria varredura (seção 2.2, linha ~101) escreve esse mesmo 3,66:1 em
 * prosa ("ainda pior — 3,66:1"), e o cálculo independente feito para validar
 * esta task bate com 3,66 duas vezes (fórmula reimplementada + a varredura).
 * A hipótese mais provável é que o "3,13" da tabela do brief veio, por
 * engano, do intervalo "crachás: 3,13–3,30" da seção 2.2 da varredura (que é
 * sobre os crachás `*-soft`, não sobre `--glass-bg-hover` puro) em vez da
 * linha correta. Reportado no relatório desta tarefa -- ver lá para os dois
 * números lado a lado.
 *
 * ── Os pares medidos (ver o relatório para os números REAIS impressos) ───
 * | Alvo                                          | Token         | Tema  | Piso  |
 * |------------------------------------------------|---------------|-------|-------|
 * | Painel: Eyebrow "lançamentos" sobre `bg-base`   | text-muted    | ambos | 4,5:1 |
 * | Painel: selo "a vencer" (`bg-surface-hover`)    | text-muted    | ambos | 4,5:1 |
 * | Painel: selo "vence logo" (`bg-alerta-soft`)    | alerta        | ambos | 4,5:1 |
 * | Painel: "Entradas do mês" sobre `glass-bg`      | positive      | ambos | 4,5:1 |
 * | Lançamentos: valor da entrada sobre `glass-bg`  | positive      | ambos | 4,5:1 |
 * | Lançamentos: crachá de tipo (`bg-positive-soft`)| positive      | ambos | 4,5:1 |
 * | Pendências: `FaixaDeAging` "vence em até 5 dias"| alerta        | ambos | 4,5:1 |
 *
 * Nenhum alvo aqui é texto grande (nenhum ≥18,66px+peso≥700 nem ≥24px) nem
 * elemento puramente decorativo -- todos ficam no piso padrão de 4,5:1. O
 * crachá de tipo de `ListaDeLancamentos.tsx` é um ÍCONE (`ArrowUpCircle`,
 * `aria-hidden`), não texto -- mediria só 3:1 pela regra de "elemento não
 * textual" (WCAG 1.4.11). Ainda assim ele entra no piso de 4,5:1 aqui,
 * seguindo a classificação da própria varredura (seção 3.2): é a única forma
 * visual de saber se o lançamento é entrada ou saída, então tratá-lo como
 * "decorativo" para fins de piso reduzido seria otimista demais -- decisão
 * documentada aqui para quem for revisar não achar que foi descuido.
 */
import { expect, test } from 'playwright/test';
import { corDeFundoDe, corDoTextoPintadoDe, razaoDeContraste } from '../visual/helpers/contraste';
import {
  bloquearRestNaoMockado,
  interceptarPerfilAcesso,
  interceptarRest,
  interceptarTitulosEmAberto,
} from '../visual/helpers/mock-rest';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';
import { mockarVinculoDoDono } from '../helpers/vinculoDoDono';

const MOMENTO_DO_MOCK = new Date('2026-08-15T12:00:00');
const PISO = 4.5;

type Transacao = Record<string, unknown> & { tipo: string; efetivada: boolean; data: string };

const CATEGORIA_DESPESA = {
  id: 'cat-aluguel-ct',
  nome: 'Aluguel',
  icone: 'home',
  cor: '#6d5efc',
  tipo: 'despesa',
  arquivada: false,
  espaco_id: 'usuario-mock',
  criado_em: '',
  atualizado_em: '',
};

const CATEGORIA_RECEITA = {
  id: 'cat-vendas-ct',
  nome: 'Vendas',
  icone: 'trending-up',
  cor: '#2e9e6d',
  tipo: 'receita',
  arquivada: false,
  espaco_id: 'usuario-mock',
  criado_em: '',
  atualizado_em: '',
};

const CONTA = {
  id: 'conta-ct',
  nome: 'Banco Empresa',
  tipo: 'banco',
  instituicao: null,
  cor: null,
  icone: null,
  saldo_inicial: 0,
  incluir_no_saldo_geral: true,
  arquivada: false,
  espaco_id: 'usuario-mock',
  criado_em: '',
  atualizado_em: '',
};

/** Define o tema ANTES do primeiro paint -- o script anti-flash de
 *  `index.html` lê a chave "theme" do localStorage. Mesmo padrão de
 *  `grade-hierarquia.spec.ts`. */
async function definirTema(page: import('playwright/test').Page, tema: 'claro' | 'escuro') {
  await page.addInitScript((valor) => {
    window.localStorage.setItem('theme', valor);
  }, tema === 'escuro' ? 'dark' : 'light');
}

/**
 * Mede o contraste AA de UM alvo -- visibilidade, fundo REAL (`corDeFundoDe`),
 * texto PINTADO com `opacity` incluída (`corDoTextoPintadoDe`, nunca
 * `corDoTextoDe`), razão, soft-assert contra `PISO` com mensagem que ensina
 * (nome do alvo, rgb dos dois lados, a alavanca certa), e acumula em
 * `medidos` para a anotação do runner (spec A6: reportar o número medido,
 * nunca estimar).
 *
 * Extraído do corpo idêntico que os três blocos de teste (Painel/
 * Lançamentos/Pendências) repetiam -- achado Important da revisão desta
 * tarefa: uma mudança na lógica de medição ou na mensagem de erro precisava
 * ser replicada em 3 lugares à mão, com risco real de divergência silenciosa
 * entre eles. É refactor de FORMA -- o comportamento (o que cada asserção
 * mede) não muda; os 14 valores medidos continuam os mesmos de antes da
 * extração (conferido linha a linha no relatório desta tarefa).
 */
async function medir(
  page: import('playwright/test').Page,
  tema: 'claro' | 'escuro',
  medidos: string[],
  nome: string,
  seletor: string,
) {
  await expect(page.locator(seletor).first(), `(${tema}) o alvo "${nome}" não existe na tela`).toBeVisible();
  const fundo = await corDeFundoDe(page, seletor);
  const texto = await corDoTextoPintadoDe(page, seletor);
  const razao = razaoDeContraste(texto, fundo);
  medidos.push(`${nome}: ${razao.toFixed(2)}:1`);
  expect.soft(
    razao,
    `(${tema}) ${nome} -- rgb(${texto}) sobre rgb(${fundo}). ` +
      'Se reprovar, a alavanca é TROCAR A COR DO TOKEN em app/src/index.css, nunca esmaecer com opacity.',
  ).toBeGreaterThanOrEqual(PISO);
}

// ── Painel ───────────────────────────────────────────────────────────────

/** Filtro-aware (tipo/efetivada/data gte-lte), mesmo instrumento de
 *  `painel-hub.spec.ts:mockarTransacoes` -- `PainelPage` dispara 4 queries
 *  de `useTransacoes` com filtros distintos (mês ativo, janela de 6 meses,
 *  a pagar, a receber); um mock que devolvesse a mesma lista pra qualquer
 *  query string encheria o hero com lixo dos pendentes. */
async function mockarTransacoesPainel(page: import('playwright/test').Page, itens: Transacao[]) {
  //  T16 (0067): a Agenda do Painel (onde moram os selos medidos abaixo) lê a
  // view `titulos_em_aberto`, não mais `transacoes?efetivada=eq.false`. Os
  // pendentes do MESMO dataset, sem baixa (`saldo === valor`).
  await interceptarTitulosEmAberto(
    page,
    itens
      //  C da rodada 2: a view NAO filtra por `efetivada` (0068: "titulo
      //  recem-liquidado continua na lista com saldo 0") -- quem filtra e o
      //  CHAMADOR, e `interceptarTitulosEmAberto` ja aplica o filtro da URL.
      //  Pre-filtrar aqui escondia a linha EFETIVADA da leitura de saldo por
      //  ids, e a tela (fail-closed) travava a celula do valor dela.
      .map((t) => ({
        id: String(t.id),
        tipo: t.tipo as 'entrada' | 'saida',
        data: t.data,
        valor: Number(t.valor),
        descricao: String(t.descricao ?? ''),
        efetivada: Boolean(t.efetivada),
      })),
  );
  await page.route('**/rest/v1/transacoes*', async (route) => {
    const url = new URL(route.request().url());
    const tipo = url.searchParams.get('tipo');
    const efetivada = url.searchParams.get('efetivada');
    let filtrados = itens;
    if (tipo) filtrados = filtrados.filter((t) => `eq.${t.tipo}` === tipo);
    if (efetivada) filtrados = filtrados.filter((t) => `eq.${t.efetivada}` === efetivada);
    for (const d of url.searchParams.getAll('data')) {
      if (d.startsWith('gte.')) filtrados = filtrados.filter((t) => t.data >= d.slice(4));
      if (d.startsWith('lte.')) filtrados = filtrados.filter((t) => t.data <= d.slice(4));
    }
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(filtrados) });
  });
}

async function mockarDependenciasComuns(page: import('playwright/test').Page) {
  //  O fuso do calendario padrao do espaco (`calendarios_expediente.fuso`, a
  //  coluna que `hoje_no_espaco` le). Entrou com a revisao final do branch da
  //  fase Contas (I2): o bloco 2 e a agenda de vencimentos classificam as
  //  linhas pelo HOJE DO ESPACO, como o bloco 1 e o extrato -- sem este mock a
  //  leitura falha e o bloco fica no estado de ERRO (fail-closed), sem linha
  //  nenhuma. `.maybeSingle()` pede OBJETO, nao array.
  await page.route('**/rest/v1/calendarios_expediente*', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ fuso: 'America/Sao_Paulo' }),
    }),
  );
  await page.route('**/rest/v1/categorias*', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([CATEGORIA_DESPESA, CATEGORIA_RECEITA]),
    }),
  );
  await page.route('**/rest/v1/contas*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([CONTA]) }),
  );
  await page.route('**/rest/v1/setores*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await page.route('**/rest/v1/orcamentos*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await page.route('**/rest/v1/metas*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await page.route('**/rest/v1/aportes*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  // Ajustes pós-teste (02/09): o crachá de tipo medido abaixo só existe
  // dentro de `edicaoInline`, que a lista só OFERECE a quem pode alterar a
  // linha -- o preview olha como dono (`usuario-mock`).
  await mockarVinculoDoDono(page);
}

// Uma entrada EFETIVADA dentro do mês ativo (alimenta "Entradas do mês", o
// alvo `--positive` plano). Dois pendentes de SAÍDA fora do mês (a janela de
// `aPagar`/`aReceber` não filtra por data) -- um a 3 dias (faixa "urgente",
// `--alerta`) e um a 17 dias (faixa "a vencer", `--text-muted`) do relógio
// congelado (15/08), ambos SEM atraso (dias >= 0), para cair nas duas faixas
// que `AgendaVencimentos.tsx:81-89` pinta com os tokens sob teste, não na
// faixa "atrasado" (`--negative`, fora de escopo).
const ENTRADA_DO_MES: Transacao = {
  id: 'entrada-do-mes-ct',
  tipo: 'entrada',
  efetivada: true,
  valor: 5000,
  descricao: 'Receita de agosto',
  data: '2026-08-05',
  categoria_id: CATEGORIA_RECEITA.id,
  conta_id: CONTA.id,
  espaco_id: 'usuario-mock',
  setor_id: null,
  origem: 'manual',
  origem_metadata: null,
  boleto_url: null,
  criado_por: null,
  criado_em: '',
  atualizado_em: '',
};

const TITULO_URGENTE: Transacao = {
  id: 'titulo-urgente-ct',
  tipo: 'saida',
  efetivada: false,
  valor: 200,
  descricao: 'Conta que vence logo',
  data: '2026-08-18', // 3 dias à frente de 15/08 -- faixa "urgente" (<=5, >=0).
  categoria_id: CATEGORIA_DESPESA.id,
  conta_id: CONTA.id,
  espaco_id: 'usuario-mock',
  setor_id: null,
  origem: 'manual',
  origem_metadata: null,
  boleto_url: null,
  criado_por: null,
  criado_em: '',
  atualizado_em: '',
};

const TITULO_A_VENCER: Transacao = {
  id: 'titulo-a-vencer-ct',
  tipo: 'saida',
  efetivada: false,
  valor: 300,
  descricao: 'Conta a vencer sem pressa',
  data: '2026-09-01', // 17 dias à frente -- faixa "a vencer" (>5).
  categoria_id: CATEGORIA_DESPESA.id,
  conta_id: CONTA.id,
  espaco_id: 'usuario-mock',
  setor_id: null,
  origem: 'manual',
  origem_metadata: null,
  boleto_url: null,
  criado_por: null,
  criado_em: '',
  atualizado_em: '',
};

for (const tema of ['claro', 'escuro'] as const) {
  test(`Painel: contraste AA de --text-muted, --positive e --alerta (tema ${tema})`, async ({ page }) => {
    await definirTema(page, tema);
    // Achado da revisão desta rodada (flakiness só no full-suite, não isolado):
    // `PainelPage` conta o saldo do hero via `useContagemAnimada` (rAF por
    // ~800ms), que re-renderiza a árvore inteira a cada quadro -- inclusive
    // `AgendaVencimentos`, mais abaixo. Medir NO MEIO dessa animação podia
    // acertar um quadro em que a screenshot de 1×1 saía com o fundo do
    // GlassCard vazando (medido: um `texto` de rgb(30,28,41), exatamente
    // `--glass-bg` escuro, em vez do `--text-muted` esperado). `mare.spec.ts`
    // já usa este mesmo interruptor para o problema irmão; `useContagemAnimada`
    // lê `prefers-reduced-motion` e pula a animação inteira quando ligado --
    // elimina a corrida em vez de esperar um tempo fixo e torcer.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.clock.setFixedTime(MOMENTO_DO_MOCK);
    await mockarDependenciasComuns(page);
    await mockarTransacoesPainel(page, [ENTRADA_DO_MES, TITULO_URGENTE, TITULO_A_VENCER]);

    await page.goto('/__preview/empresa');
    await expect(page.locator('[data-painel]')).toBeVisible();

    const medidos: string[] = [];

    // Eyebrow "13.1 · lançamentos" -- fora de qualquer GlassCard, direto
    // sobre `--bg-base` (o canvas da página). O pior caso real de
    // `--text-muted` no claro (2,78:1, varredura seção 4.1). 10px,
    // font-semibold (600) -- não é "grande" (precisa 700).
    await medir(
      page,
      tema,
      medidos,
      'Eyebrow "lançamentos" (text-muted sobre bg-base)',
      'div.text-text-muted.uppercase:has-text("13.1") span:nth-child(2)',
    );

    // Selo "a vencer" da Agenda de Vencimentos -- `bg-surface-hover` é
    // `--glass-bg-hover`, um hex SÓLIDO (não translúcido), então o fundo
    // composto é o próprio token, não uma mistura. 11px, font-medium (500).
    await medir(
      page,
      tema,
      medidos,
      'selo "a vencer" (text-muted sobre bg-surface-hover)',
      'a[aria-label^="Conta a vencer sem pressa"] span.rounded-pill',
    );

    // Selo "vence logo" (faixa urgente, <=5 dias) -- `bg-alerta-soft`
    // composto sobre `--glass-bg` (a Agenda de Vencimentos vive dentro do
    // GlassCard "12.1–12.3 · vencimentos", PainelPage.tsx:315-324). É o pior
    // caso real de `--alerta` no claro (2,08:1, o pior número da varredura
    // inteira). 11px, font-medium.
    await medir(
      page,
      tema,
      medidos,
      'selo "vence logo" (alerta sobre bg-alerta-soft/glass-bg)',
      'a[aria-label^="Conta que vence logo"] span.rounded-pill',
    );

    // "Entradas do mês" -- texto PLANO (não crachá) de `--positive` sobre
    // `--glass-bg` (dentro do GlassCard do hero). 14px, font-semibold (600,
    // não 700) -- não é "grande".
    await medir(
      page,
      tema,
      medidos,
      '"Entradas do mês" (positive sobre glass-bg)',
      '[data-testid="painel-entradas-mes"]',
    );

    test.info().annotations.push({ type: `contraste-painel-${tema}`, description: medidos.join(' | ') });
  });
}

// ── Lançamentos ──────────────────────────────────────────────────────────

const ENTRADA_LANCAMENTOS: Transacao = {
  id: 'entrada-lancamentos-ct',
  tipo: 'entrada',
  efetivada: true,
  valor: 1200,
  descricao: 'Consultoria de agosto',
  data: '2026-08-08',
  categoria_id: CATEGORIA_RECEITA.id,
  conta_id: CONTA.id,
  espaco_id: 'usuario-mock',
  setor_id: null,
  origem: 'manual',
  origem_metadata: null,
  boleto_url: null,
  criado_por: null,
  criado_em: '',
  atualizado_em: '',
};

for (const tema of ['claro', 'escuro'] as const) {
  test(`Lançamentos: contraste AA de --positive no valor e no crachá de tipo (tema ${tema})`, async ({ page }) => {
    await definirTema(page, tema);
    await page.clock.setFixedTime(MOMENTO_DO_MOCK);
    await mockarDependenciasComuns(page);
    await page.route('**/rest/v1/transacoes*', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([ENTRADA_LANCAMENTOS]) }),
    );
    //  A3 da revisao externa: o botao de tipo so abre para quem a view diz que
    //  NAO tem baixa. Sem esta linha da view a resposta e "nao sei", o botao fecha
    //  (fail-closed) e o cracha que este teste mede deixa de existir.
    await interceptarTitulosEmAberto(page, [
      { id: ENTRADA_LANCAMENTOS.id, tipo: 'entrada', data: ENTRADA_LANCAMENTOS.data, descricao: 'Consultoria de agosto', valor: 1200, efetivada: true },
    ]);

    await page.goto('/__preview/empresa-lancamentos');
    await expect(page.locator('[data-lancamentos]')).toBeVisible();
    await expect(page.getByText('Consultoria de agosto')).toBeVisible(); // âncora positiva

    const linha = 'li:has-text("Consultoria de agosto")';
    const medidos: string[] = [];

    // Valor da linha -- `ListaDeLancamentos.tsx` renderiza dentro de
    // `edicaoInline` (SEMPRE presente aqui e em Pendências): o span externo
    // carrega `text-positive`, e o valor exibido (`CelulaEditavel` em modo
    // "display") usa `text-inherit` -- a cor PINTADA é a mesma do span
    // externo, então mede igual ao texto plano da varredura (4,39:1 no
    // claro, sobre `--glass-bg`: `ListaDeLancamentos` desenha seu próprio
    // GlassCard em volta da lista, `ListaDeLancamentos.tsx:337`). 14px,
    // font-semibold (600) -- não é "grande".
    await medir(page, tema, medidos, 'valor da entrada (positive sobre glass-bg)', `${linha} span.text-positive`);

    // Crachá de tipo -- ícone `ArrowUpCircle` (aria-hidden) num botão
    // `bg-positive-soft text-positive`, dentro do MESMO GlassCard. É o pior
    // caso real de `--positive` no claro (3,82:1, o crachá reprova mais que
    // o texto plano). Ver o docblock do arquivo sobre o piso de 4,5:1 usado
    // aqui apesar de ser um ícone.
    await medir(
      page,
      tema,
      medidos,
      'crachá de tipo (positive sobre positive-soft/glass-bg)',
      `${linha} button[aria-label="Marcar como saída"]`,
    );

    test.info().annotations.push({ type: `contraste-lancamentos-${tema}`, description: medidos.join(' | ') });
  });
}

// ── Pendências (só o --alerta plano de FaixaDeAging, para não repetir o
// crachá já coberto acima em Lançamentos) ──────────────────────────────────

const SAIDA_VENCE_EM_4_DIAS: Transacao = {
  id: 'saida-vence-4-ct',
  tipo: 'saida',
  efetivada: false,
  valor: 150,
  descricao: 'Título na faixa vence-em-5',
  data: '2026-08-19', // 4 dias à frente de 15/08 -- faixa "vence_em_5".
  categoria_id: CATEGORIA_DESPESA.id,
  conta_id: CONTA.id,
  espaco_id: 'usuario-mock',
  setor_id: null,
  origem: 'manual',
  origem_metadata: null,
  boleto_url: null,
  criado_por: null,
  criado_em: '',
  atualizado_em: '',
};

/**
 * 🔴 ONDE O TOKEN `--alerta` É MEDIDO — ponto (b) do inventário da absorção
 * (T20, rede da absorção).
 *
 * `FaixaDeAging` é o ÚNICO uso de `--alerta` como TEXTO PLANO no app inteiro,
 * e este par (rota, seletor) é a única cobertura AA dele. A absorção da fase
 * Contas (T23) moveu a faixa da página de Pendências para o bloco 2 de
 * `ContasPage` — a rota abaixo é a de Contas desde então.
 * `rede-da-absorcao.spec.ts` (projeto `unit`) falha em segundos se esta
 * constante apontar para uma rota que virou redirect.
 *
 * T23: o bloco 2 lê a VIEW `titulos_em_aberto` e a RPC `titulos_por_faixa`
 * (o total da faixa vem do banco), não mais `transacoes` pendente — o mock
 * abaixo passou a servir as duas, com o MESMO título. E como a tela única
 * monta outros cinco blocos, `bloquearRestNaoMockado` é a primeira rota: nada
 * sem mock sai para o Supabase de produção.
 */
const ROTA_DA_FAIXA_DE_AGING = '/__preview/empresa-contas';
const SELETOR_DA_FAIXA_DE_AGING = 'h3.text-alerta';
const ANCORA_DA_FAIXA_DE_AGING = '[data-pendencias]';

for (const tema of ['claro', 'escuro'] as const) {
  test(`Pendências: contraste AA de --alerta na faixa de aging (tema ${tema})`, async ({ page }) => {
    await definirTema(page, tema);
    await page.clock.setFixedTime(MOMENTO_DO_MOCK);
    await bloquearRestNaoMockado(page);
    await mockarDependenciasComuns(page);
    await interceptarTitulosEmAberto(page, [
      {
        id: SAIDA_VENCE_EM_4_DIAS.id as string,
        tipo: 'saida',
        data: SAIDA_VENCE_EM_4_DIAS.data,
        valor: SAIDA_VENCE_EM_4_DIAS.valor as number,
        descricao: SAIDA_VENCE_EM_4_DIAS.descricao as string,
        conta_id: CONTA.id,
      },
    ]);
    await page.route('**/rest/v1/rpc/titulos_por_faixa*', async (route) => {
      const { p_tipo } = route.request().postDataJSON() as { p_tipo?: string };
      const baldes = p_tipo === 'saida' ? [{ faixa: 'vence_em_5', quantidade: 1, total: '150.00' }] : [];
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(baldes) });
    });

    await page.goto(ROTA_DA_FAIXA_DE_AGING);
    await expect(page.locator(ANCORA_DA_FAIXA_DE_AGING)).toBeVisible();
    // Default é a sub-aba "Pagar" -- o mesmo tipo do título mockado.
    await expect(page.getByText('Título na faixa vence-em-5')).toBeVisible(); // âncora positiva

    // `FaixaDeAging` fica FORA do GlassCard de `ListaDeLancamentos` (é
    // irmã dela, `PainelPorFaixas` em `TitulosPorFaixa.tsx`) -- composta direto sobre
    // `--bg-base`, o canvas da página. Único uso informativo de `--alerta`
    // como TEXTO PLANO (não crachá) encontrado na varredura -- os outros 3
    // usos de `--alerta` são todos crachás `*-soft`. 14px, font-semibold
    // (600) -- não é "grande".
    const medidos: string[] = [];
    await medir(
      page,
      tema,
      medidos,
      'FaixaDeAging "vence em até 5 dias" (alerta sobre bg-base)',
      SELETOR_DA_FAIXA_DE_AGING,
    );

    test.info().annotations.push({ type: `contraste-pendencias-${tema}`, description: medidos.join(' | ') });
  });
}

// ── Painel de Setor (Hierarquia) -- cobre a dívida da Tarefa 2 E o texto ────
// novo da Tarefa 3 (plano A2 "Hierarquia: painéis e abas somem") ───────────
//
// A Tarefa 2 abriu a região única do painel (`PainelHierarquia.tsx`) sem
// medir a MOLDURA dela aqui -- a revisão mediu o risco como baixo
// (`bg-surface-strong` é opaco nos dois temas, o texto usa tokens centrais)
// mas não fez a medição formal. Esta tarefa acrescenta conteúdo real ao
// painel de qualquer forma, então a moldura entra JUNTO com o conteúdo novo:
// título "Setor", botão "Fechar" (a dívida), o rótulo/valor do bloco de
// gasto (`PainelDeSetor.tsx`) e o gasto no cabeçalho da coluna da grade
// (`GradeHierarquia.tsx`) -- este último reusa o MESMO token (`text-text-
// muted`) que `grade-hierarquia.spec.ts` já mede sobre a MESMA superfície
// (`bg-surface` do botão de coluna) para a linha de contagem vizinha, então
// a medição aqui é redundante por design (mesmo par, nunca medido NESTE
// arquivo) -- incluída porque o brief pede "todo texto novo" nesta suíte
// especificamente, não só em `grade-hierarquia.spec.ts`.
//
// Sessão real (`injetarSessaoFake`) em vez do `/__preview/empresa*` que o
// resto deste arquivo usa: a rota da Hierarquia é fechada por
// `RotaHierarquia` (dono OU `gerir_pessoas`) e as rotas `/__preview/*` caem
// em 401 + estado vazio (CLAUDE.md) -- mesmo padrão de
// `painel-hierarquia.spec.ts`/`painel-setor.spec.ts`.

const EMPRESA_ID_PS = 'empresa-contraste-painel-setor';
const DONO_ID_PS = 'dono-contraste-painel-setor';
const SETOR_COMERCIAL_PS = { id: 'setor-comercial-ct', nome: 'Comercial', cor: null, icone: null };
const BRUNO_ID_PS = 'bruno-contraste-painel-setor';

async function abrirPainelDeSetorParaMedicao(page: import('playwright/test').Page, tema: 'claro' | 'escuro') {
  await definirTema(page, tema);
  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await injetarSessaoFake(page, DONO_ID_PS);
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [{ id: EMPRESA_ID_PS, nome: 'Empresa Contraste Painel Setor', pessoal: false }]);
  await page.route('**/rest/v1/rpc/espacos_onde_posso*', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([EMPRESA_ID_PS]) }),
  );
  await interceptarRest(page, 'setores', [SETOR_COMERCIAL_PS]);
  await interceptarRest(page, 'espaco_membros', [
    { usuario_id: DONO_ID_PS, papel: 'dono', cargo_id: null, setor_id: null, ativo: true },
    { usuario_id: BRUNO_ID_PS, papel: 'membro', cargo_id: null, setor_id: SETOR_COMERCIAL_PS.id, ativo: true },
  ]);
  await interceptarRest(page, 'rpc/membros_do_espaco', [
    { usuario_id: DONO_ID_PS, nome: 'Dono Teste', avatar_url: null, papel: 'dono' },
    { usuario_id: BRUNO_ID_PS, nome: 'Bruno', avatar_url: null, papel: 'membro' },
  ]);

  await page.goto('/empresa/pessoas');
  await page.getByRole('button', { name: 'Grade' }).click();
  await page.getByRole('button', { name: /Setor Comercial/ }).click();
  await expect(page.getByRole('dialog', { name: 'Setor' })).toBeVisible();
}

for (const tema of ['claro', 'escuro'] as const) {
  test(`Painel de Setor: contraste AA da moldura (dívida da Tarefa 2) e do conteúdo novo (tema ${tema})`, async ({
    page,
  }) => {
    await abrirPainelDeSetorParaMedicao(page, tema);

    const medidos: string[] = [];

    // ── A dívida da Tarefa 2: a MOLDURA do painel, nunca medida antes ──────
    await medir(
      page,
      tema,
      medidos,
      'título do painel "Setor" (text-primary sobre bg-surface-strong)',
      '#painel-hierarquia-titulo',
    );
    await medir(
      page,
      tema,
      medidos,
      'botão "Fechar" do painel (text-secondary sobre bg-surface-strong)',
      '[role="dialog"] button:has-text("Fechar")',
    );

    // ── O conteúdo novo desta tarefa (PainelDeSetor.tsx) ───────────────────
    await medir(
      page,
      tema,
      medidos,
      'rótulo "Gasto em ..." (text-muted uppercase sobre bg-surface)',
      'p:has-text("Gasto em")',
    );
    await medir(
      page,
      tema,
      medidos,
      'valor do gasto (text-primary sobre bg-surface)',
      '[data-testid="painel-setor-gasto"]',
    );

    test.info().annotations.push({ type: `contraste-painel-setor-${tema}`, description: medidos.join(' | ') });
  });
}

// ── Estados de erro/sucesso do painel (M1 da revisão da Tarefa 3) ──────────
// A auto-revisão original julgou o risco baixo sem medir -- achado M1: a
// justificativa se auto-refutava (`--positive` ESTÁ entre os três tokens que
// a campanha flagrou como quebrados, ver o docblock no topo deste arquivo).
// Medido aqui de verdade: as duas mensagens vivem direto sobre
// `bg-surface-strong` (o fundo do PRÓPRIO painel -- nenhum wrapper `bg-*`
// entre elas e a moldura, diferente do bloco de gasto acima).
// A metade de SUCESSO deste teste saiu (fase dos avisos flutuantes, spec
// `docs/superpowers/specs/2026-09-01-avisos-feedback-de-gravacao-design.md`):
// a mensagem "Setor salvo." foi removida por ficar redundante com o toast
// global -- decisão do dono, 01/09 -- então o par `--positive` sobre
// `bg-surface-strong` que ela media não tem mais uso real no app para medir.
// Achado 2 da revisão final de branch inteiro (Task 7): "Setor salvo."
// voltou como `<p role="status" className="sr-only">`, mas sem caixa
// visível nenhuma (`sr-only` = `position: absolute; width: 1px...`) -- não
// tem par de cor sobre superfície para medir aqui; a prova dela é presença
// no DOM (`painel-setor.spec.ts`), não contraste.
for (const tema of ['claro', 'escuro'] as const) {
  test(`Painel de Setor: contraste AA do estado de erro (tema ${tema})`, async ({ page }) => {
    await abrirPainelDeSetorParaMedicao(page, tema);
    const painel = page.getByRole('dialog', { name: 'Setor' });
    const medidos: string[] = [];

    // Estado de ERRO -- cor inválida (o mesmo cenário do teste de mutação em
    // `painel-setor.spec.ts`, nunca chega a ir à rede). A mensagem sai pelo
    // `error` do `Input` (`Input.tsx`, um `<span>`, não um `<p role="alert">`
    // -- esse é o `erro` de MUTAÇÃO, um estado diferente), então o seletor
    // aqui é por texto, não por papel.
    await painel.getByRole('textbox', { name: 'Cor (hex)' }).fill('vermelho');
    await painel.getByRole('button', { name: 'Salvar' }).click();
    const mensagemErroCor = 'text=Cor inválida — use o formato #RRGGBB (ex.: #7C6FE8).';
    await medir(page, tema, medidos, 'mensagem de erro "Cor inválida..." (negative sobre bg-surface-strong)', mensagemErroCor);

    test.info().annotations.push({ type: `contraste-painel-setor-estados-${tema}`, description: medidos.join(' | ') });
  });
}

// ── O gasto novo no cabeçalho da coluna (GradeHierarquia.tsx, B2) e a placa
// de cargo (buraco de cobertura achado no polimento de 28/08: este arquivo é
// o teste-âncora de contraste do Empresa e nunca tinha medido o NOME do
// cargo na placa da grade -- só o headcount dentro dela, em
// `grade-hierarquia.spec.ts`.
//
// PRIMEIRA medição (28/08, antes do realinhamento visual ao mockup): a placa
// usava `text-accent-strong` sobre `bg-accent-soft`, o mesmo par que reprovou
// 3,96:1 na Lista (`ListaHierarquia.tsx`, comentário junto da placa de cargo
// lá) -- a suspeita era a Grade ter a mesma dívida. MEDIDO aqui: a Grade
// PASSAVA nos dois temas (5,34:1 claro / 6,90:1 escuro) -- `bg-accent-soft`
// é translúcido, e o pixel composto por trás da placa da Grade (dentro do
// `<th>` da tabela) difere do pixel composto por trás do crachá da Lista,
// então o mesmo par de tokens dava números diferentes conforme o que estava
// atrás. Não era motivo para mexer no código NAQUELE momento.
//
// SEGUNDA medição (tarefa seguinte, "realinhar a grade ao mockup aprovado"):
// o código mudou de qualquer forma -- por motivo de FIDELIDADE VISUAL ao
// mockup (`matriz-v2.html:88`, `.cg{background:var(--snk);color:var(--t2)}`),
// não por AA. A placa virou `bg-surface-sunken`/`text-text-secondary`
// (`GradeHierarquia.tsx`, docblock do topo do arquivo). Medido de novo: passa
// com folga MAIOR (5,41:1 claro / 9,94:1 escuro) -- ver os números abaixo.
const CARGO_GERENTE_GRADE_CT = {
  id: 'cargo-gerente-grade-ct',
  nome: 'Gerente',
  escopo: 'setor',
  permissoes: ['lancar'],
  nivel: 3,
};

for (const tema of ['claro', 'escuro'] as const) {
  test(`Grade: contraste AA do gasto e da placa de cargo no cabeçalho (tema ${tema})`, async ({ page }) => {
    await definirTema(page, tema);
    await page.route('**/rest/v1/**', (rota) =>
      rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
    );
    await injetarSessaoFake(page, DONO_ID_PS);
    await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
    await interceptarRest(page, 'espacos', [
      { id: EMPRESA_ID_PS, nome: 'Empresa Contraste Painel Setor', pessoal: false },
    ]);
    await page.route('**/rest/v1/rpc/espacos_onde_posso*', (rota) =>
      rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([EMPRESA_ID_PS]) }),
    );
    await interceptarRest(page, 'setores', [SETOR_COMERCIAL_PS]);
    await interceptarRest(page, 'cargos', [CARGO_GERENTE_GRADE_CT]);
    await interceptarRest(page, 'espaco_membros', [
      { usuario_id: DONO_ID_PS, papel: 'dono', cargo_id: null, setor_id: null, ativo: true },
      {
        usuario_id: BRUNO_ID_PS,
        papel: 'membro',
        cargo_id: CARGO_GERENTE_GRADE_CT.id,
        setor_id: SETOR_COMERCIAL_PS.id,
        ativo: true,
      },
    ]);
    await interceptarRest(page, 'rpc/membros_do_espaco', [
      { usuario_id: DONO_ID_PS, nome: 'Dono Teste', avatar_url: null, papel: 'dono' },
      { usuario_id: BRUNO_ID_PS, nome: 'Bruno', avatar_url: null, papel: 'membro' },
    ]);

    await page.goto('/empresa/pessoas');
    await page.getByRole('button', { name: 'Grade' }).click();
    await expect(page.getByRole('button', { name: /Setor Comercial/ })).toBeVisible();
    // Âncora de que a placa de cargo chegou -- sem ela, o seletor abaixo
    // morreria por timeout em vez de dizer o que faltou.
    await expect(page.getByRole('button', { name: /Cargo Gerente,/ })).toBeVisible();

    const medidos: string[] = [];
    // Mesmo token (`text-text-muted`) que a contagem de pessoas vizinha, já
    // medido em `grade-hierarquia.spec.ts` sobre a MESMA superfície
    // (`bg-surface` do botão de coluna) -- ver o comentário acima da seção.
    await medir(
      page,
      tema,
      medidos,
      'gasto no cabeçalho da coluna (text-muted sobre bg-surface)',
      // O nome do setor deixou de ser filho DIRETO do botão no redesign de
      // 29/08 (ganhou um `<span>` de coluna em volta, para contagem e gasto
      // dividirem uma linha), então o combinador `>` perdeu o alvo.
      '[data-hierarquia] thead button span.truncate + span > span.font-numero',
    );
    // O buraco de cobertura desta tarefa: o NOME do cargo na placa (não o
    // headcount, já coberto em `grade-hierarquia.spec.ts`). O par mudou no
    // redesign de 29/08: o chip virou `bg-surface` + borda (o cartão branco do
    // canvas), com o nome em `text-primary` -- antes era `text-secondary`
    // sobre `surface-sunken`.
    await medir(
      page,
      tema,
      medidos,
      'nome do cargo na placa (text-primary sobre surface)',
      '[data-hierarquia] tbody th button > span',
    );

    test.info().annotations.push({ type: `contraste-grade-gasto-${tema}`, description: medidos.join(' | ') });
  });
}

// ── Painel de Cargo (Tarefa 4 do plano A2) ──────────────────────────────────
//
// `EditorDeCargo` (`components/EditorDeCargo.tsx`) nunca tinha entrado nesta
// suíte -- em produção (Fase 6) ele só aparecia dentro de `AbaCargos`, dentro
// de um `GlassCard` (`--glass-bg`). Composto agora direto sobre
// `bg-surface-strong` (o fundo do PRÓPRIO painel, `PainelDeCargo.tsx`), três
// pares são genuinamente NOVOS (não a mesma superfície de nenhuma medição
// anterior deste arquivo): a legenda do fieldset (`text-muted` sobre
// `bg-surface-strong`), a linha de permissão MARCADA (`text-primary` sobre
// `bg-accent-soft`) e a linha de escopo NÃO marcada (`text-secondary` sobre
// o `bg-surface` que a própria label desenha, `CLASSE_LINHA`). Os estados de
// erro/sucesso reusam os MESMOS tokens que `painel-setor.spec.ts` já mede
// (redundante por desenho -- ver o comentário da seção "Grade" acima sobre o
// motivo de medir mesmo assim: o brief pede todo texto novo NESTA suíte).

const EMPRESA_ID_PC = 'empresa-contraste-painel-cargo';
const DONO_ID_PC = 'dono-contraste-painel-cargo';
const DELEGADO_ID_PC = 'delegado-contraste-painel-cargo';
const CARGO_GERENTE_PC = {
  id: 'cargo-gerente-ct',
  nome: 'Gerente',
  escopo: 'setor',
  permissoes: ['lancar', 'gerir_pessoas', 'gerir_cargos'],
  nivel: 3,
};

async function abrirPainelDeCargoParaMedicao(
  page: import('playwright/test').Page,
  tema: 'claro' | 'escuro',
  como: 'dono' | 'delegado',
) {
  await definirTema(page, tema);
  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await interceptarRest(page, 'cargos', [CARGO_GERENTE_PC]);
  await interceptarRest(page, 'espacos', [{ id: EMPRESA_ID_PC, nome: 'Empresa Contraste Painel Cargo', pessoal: false }]);
  await page.route('**/rest/v1/rpc/espacos_onde_posso*', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([EMPRESA_ID_PC]) }),
  );
  const usuarioId = como === 'dono' ? DONO_ID_PC : DELEGADO_ID_PC;
  await injetarSessaoFake(page, usuarioId);
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(
    page,
    'espaco_membros',
    como === 'dono'
      ? [{ usuario_id: DONO_ID_PC, papel: 'dono', cargo_id: null, setor_id: null, ativo: true }]
      : // O DELEGADO abre o PRÓPRIO cargo -- `possoMexerEm` recusa (nível não
        // estritamente abaixo do dele), então o painel mostra a versão
        // SÓ-LEITURA (`DetalheCargoSomenteLeitura`).
        [{ usuario_id: DELEGADO_ID_PC, papel: 'membro', cargo_id: CARGO_GERENTE_PC.id, setor_id: null, ativo: true }],
  );
  await interceptarRest(page, 'rpc/membros_do_espaco', [
    { usuario_id: usuarioId, nome: 'Pessoa Teste', avatar_url: null, papel: como === 'dono' ? 'dono' : 'membro' },
  ]);

  await page.goto('/empresa/pessoas');
  await page.getByRole('button', { name: 'Grade' }).click();
  await page.getByRole('button', { name: /Cargo Gerente,/ }).click();
  await expect(page.getByRole('dialog', { name: 'Cargo' })).toBeVisible();
}

for (const tema of ['claro', 'escuro'] as const) {
  test(`Painel de Cargo: contraste AA de EditorDeCargo composto sobre a moldura do painel (tema ${tema})`, async ({
    page,
  }) => {
    await abrirPainelDeCargoParaMedicao(page, tema, 'dono');

    const medidos: string[] = [];

    await medir(
      page,
      tema,
      medidos,
      'rótulo "O que ela vê" (text-muted uppercase sobre a linha de Lançamentos)',
      '[data-rotulo-escopo]',
    );
    // Uma linha de permissão MARCADA. O canvas do redesign tirou o fundo de
    // acento das linhas de permissão (só o escopo ATIVO fica destacado, para a
    // escolha única se distinguir da múltipla): o par agora é `text-primary`
    // sobre a própria moldura do painel.
    await medir(
      page,
      tema,
      medidos,
      'permissão marcada "Lançar despesa e receita" (text-primary sobre a linha de Lançamentos (bg-surface))',
      'label:has-text("Lançar despesa e receita")',
    );
    // Uma linha de escopo NÃO marcada -- sem fundo próprio desde o redesign
    // (só a ATIVA acende em `bg-accent-soft`), então ela compõe direto sobre a
    // moldura do painel.
    await medir(
      page,
      tema,
      medidos,
      'escopo não marcado "Vê os lançamentos de toda a empresa" (text-primary sobre a linha de Lançamentos (bg-surface))',
      'label:has-text("Vê os lançamentos de toda a empresa")',
    );

    // As peças da matriz B e do resumo (spec 2026-09-24-tela-de-cargo-folha).
    await medir(page, tema, medidos, 'rótulo "Resumo do cargo" (accent-strong)', '[data-rotulo-do-resumo]');
    await medir(page, tema, medidos, 'etiqueta de módulo no resumo (accent-strong sobre accent-soft)', '[data-etiqueta-modulo]');
    await medir(page, tema, medidos, 'contador da caixa-mãe (text-secondary sobre surface-sunken)', '[data-contador-da-caixa-mae]');
    await medir(page, tema, medidos, 'nome do módulo (text-primary)', '[data-modulo="contas"] [data-nome-do-modulo]');
    await medir(page, tema, medidos, 'dica "ações aparecem ao marcar" (text-secondary)', '[data-modulo="contas"] [data-dica-do-modulo]');
    await medir(page, tema, medidos, 'caixa-mãe "Ver todos os módulos" (text-primary)', 'label:has-text("Ver todos os módulos")');

    test.info().annotations.push({ type: `contraste-painel-cargo-${tema}`, description: medidos.join(' | ') });
  });
}

// A metade de SUCESSO deste teste saiu (fase dos avisos flutuantes, spec
// `docs/superpowers/specs/2026-09-01-avisos-feedback-de-gravacao-design.md`):
// a mensagem "Cargo salvo." foi removida por ficar redundante com o toast
// global -- decisão do dono, 01/09 -- então o par `--positive` sobre
// `bg-surface-strong` que ela media não tem mais uso real no app para medir.
// Achado 2 da revisão final de branch inteiro (Task 7): "Cargo salvo." voltou
// como `<p role="status" className="sr-only">`, sem caixa visível nenhuma --
// não tem par de cor sobre superfície para medir aqui; a prova dela é
// presença no DOM (`painel-cargo.spec.ts`), não contraste.
for (const tema of ['claro', 'escuro'] as const) {
  test(`Painel de Cargo: contraste AA do estado de erro (tema ${tema})`, async ({ page }) => {
    await abrirPainelDeCargoParaMedicao(page, tema, 'dono');
    const painel = page.getByRole('dialog', { name: 'Cargo' });
    const medidos: string[] = [];

    // Estado de ERRO -- o mesmo cenário do teste de mutação da Guarda 1 em
    // `painel-cargo.spec.ts` (nome vazio, nunca chega a ir à rede). Mesmos
    // tokens que `painel-setor.spec.ts` já mede (redundante por desenho).
    await painel.getByRole('textbox', { name: 'Nome do cargo' }).fill('   ');
    await painel.getByRole('button', { name: 'Salvar' }).click();
    await medir(
      page,
      tema,
      medidos,
      'mensagem de erro "Informe o nome do cargo." (negative sobre bg-surface-strong)',
      'text=Informe o nome do cargo.',
    );

    test.info().annotations.push({ type: `contraste-painel-cargo-estados-${tema}`, description: medidos.join(' | ') });
  });
}

for (const tema of ['claro', 'escuro'] as const) {
  test(`Painel de Cargo: contraste AA da versão só-leitura (recorte de autoridade, tema ${tema})`, async ({
    page,
  }) => {
    await abrirPainelDeCargoParaMedicao(page, tema, 'delegado');

    const medidos: string[] = [];

    // `DetalheCargoSomenteLeitura` (`PainelDeCargo.tsx`) -- conteúdo NOVO
    // desta tarefa, nunca composto sobre `bg-surface-strong` antes (o mirror
    // dela em `HierarquiaPage.tsx` sempre viveu dentro de um `GlassCard`).
    await medir(
      page,
      tema,
      medidos,
      'rótulo "Grau" (text-muted uppercase sobre bg-surface-strong)',
      // ESCOPADO ao painel: `:has-text` é case-insensitive, e desde o redesign
      // de 29/08 a grade ATRÁS do painel tem um `<p>` com "Crie um cargo no
      // grau que quiser…" (a faixa "+ Novo grau"). Sem o escopo, o seletor
      // media aquele parágrafo por baixo do véu do painel -- 3,05:1, uma
      // reprovação que não é sobre o painel nem sobre token nenhum.
      '[role="dialog"] p:has-text("Grau")',
    );
    await medir(
      page,
      tema,
      medidos,
      'item de permissão concedida (text-secondary sobre bg-surface-strong)',
      'li:has-text("Criar e apagar cargos abaixo do dela")',
    );

    test.info().annotations.push({ type: `contraste-painel-cargo-leitura-${tema}`, description: medidos.join(' | ') });
  });
}

// ── Painel de Pessoa (Tarefa 5 do plano A2) ─────────────────────────────────
//
// Conteúdo novo (`PainelDePessoa.tsx`), composto direto sobre
// `bg-surface-strong` (o fundo do PRÓPRIO painel), como `PainelDeSetor`/
// `PainelDeCargo`. Dois pares são genuinamente NOVOS nesta suíte: o crachá
// "Ativa" (positive sobre `bg-positive-soft`, dentro de `bg-surface-strong`
// -- nunca medido sobre ESTA superfície, só sobre `glass-bg` em Lançamentos)
// e o crachá "Desligada" (negative sobre `bg-negative-soft`, mesma
// superfície nova). O rótulo "Setor" reusa o MESMO par (`text-muted`
// uppercase sobre `bg-surface-strong`) que `PainelDeCargo` já mede --
// redundante por desenho, incluído porque o brief pede todo texto novo
// NESTA suíte (ver o comentário da seção "Grade" acima sobre o motivo).

const EMPRESA_ID_PP = 'empresa-contraste-painel-pessoa';
const DONO_ID_PP = 'dono-contraste-painel-pessoa';
const BRUNO_ID_PP = 'bruno-contraste-painel-pessoa';
const SETOR_A_PP = { id: 'setor-a-cpp', nome: 'Comercial', cor: null, icone: null };
const CARGO_ASSISTENTE_PP = {
  id: 'cargo-assistente-cpp',
  nome: 'Assistente',
  escopo: 'proprios',
  permissoes: ['lancar'],
  nivel: 5,
};

async function abrirPainelDePessoaParaMedicao(
  page: import('playwright/test').Page,
  tema: 'claro' | 'escuro',
  ativo: boolean,
) {
  await definirTema(page, tema);
  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await interceptarRest(page, 'setores', [SETOR_A_PP]);
  await interceptarRest(page, 'cargos', [CARGO_ASSISTENTE_PP]);
  await interceptarRest(page, 'espacos', [{ id: EMPRESA_ID_PP, nome: 'Empresa Contraste Painel Pessoa', pessoal: false }]);
  await page.route('**/rest/v1/rpc/espacos_onde_posso*', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([EMPRESA_ID_PP]) }),
  );
  await injetarSessaoFake(page, DONO_ID_PP);
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espaco_membros', [
    { usuario_id: DONO_ID_PP, papel: 'dono', cargo_id: null, setor_id: null, ativo: true },
    { usuario_id: BRUNO_ID_PP, papel: 'membro', cargo_id: CARGO_ASSISTENTE_PP.id, setor_id: SETOR_A_PP.id, ativo },
  ]);
  await interceptarRest(page, 'rpc/membros_do_espaco', [
    { usuario_id: DONO_ID_PP, nome: 'Dono Teste', avatar_url: null, papel: 'dono' },
    { usuario_id: BRUNO_ID_PP, nome: 'Bruno', avatar_url: null, papel: 'membro' },
  ]);

  await page.goto('/empresa/pessoas');
  await page.getByRole('button', { name: 'Grade' }).click();
  await page.getByRole('button', { name: /^Bruno —/ }).click();
  await expect(page.getByRole('dialog', { name: 'Pessoa' })).toBeVisible();
}

for (const tema of ['claro', 'escuro'] as const) {
  test(`Painel de Pessoa: contraste AA do conteudo novo -- ativa (tema ${tema})`, async ({ page }) => {
    await abrirPainelDePessoaParaMedicao(page, tema, true);

    const medidos: string[] = [];

    await medir(
      page,
      tema,
      medidos,
      'rótulo "Setor" (text-muted uppercase sobre bg-surface-strong)',
      'p:has-text("Setor")',
    );
    await medir(
      page,
      tema,
      medidos,
      'crachá "Ativa" (positive sobre positive-soft/bg-surface-strong)',
      '[role="dialog"] span:has-text("Ativa")',
    );

    test.info().annotations.push({ type: `contraste-painel-pessoa-${tema}`, description: medidos.join(' | ') });
  });
}

for (const tema of ['claro', 'escuro'] as const) {
  test(`Painel de Pessoa: contraste AA do conteudo novo -- desligada (tema ${tema})`, async ({ page }) => {
    await abrirPainelDePessoaParaMedicao(page, tema, false);

    const medidos: string[] = [];

    await medir(
      page,
      tema,
      medidos,
      'crachá "Desligada" (negative sobre negative-soft/bg-surface-strong)',
      '[role="dialog"] span:has-text("Desligada")',
    );

    test.info().annotations.push({ type: `contraste-painel-pessoa-desligada-${tema}`, description: medidos.join(' | ') });
  });
}
