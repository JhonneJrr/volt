/**
 * As CINCO amarras da absorção Pendências → Contas, em `unit` (Node puro, 2s).
 *
 * Elas existem porque os cinco pontos do inventário
 * (`docs/superpowers/provas/2026-09-16-inventario-absorcao-pendencias.md` §3)
 * falham SILENCIOSAMENTE ou com mensagem que não explica nada: `ENOENT` num
 * readFileSync, timeout de seletor num projeto de browser de 4 minutos, ou
 * contagem de item de nav que ninguém relaciona com "fundi duas abas".
 *
 * Aqui cada uma vira uma frase em português, em dois segundos, antes de
 * qualquer projeto de browser rodar.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { expect, test } from 'playwright/test';
import { VINCULO_QUE_VE_TUDO, itensParaNav } from '../src/features/empresa/itensDeNavegacao';
import { paths } from '../src/routes/paths';
import { ANCORA_DOS_TITULOS, destinoDeTitulo, destinoPreservandoAba } from '../src/features/empresa/destinoDeTitulo';

function lerFonte(...partes: string[]): string {
  return readFileSync(join(process.cwd(), 'src', ...partes), 'utf8');
}
function lerTeste(...partes: string[]): string {
  return readFileSync(join(process.cwd(), 'tests', ...partes), 'utf8');
}

/**
 * Recorta o objeto `{ path: paths.<chave>, ... }` inteiro de dentro de um
 * texto de rotas (`router.tsx`), pelas chaves que o abrem e fecham -- INDEPENDENTE
 * da ordem das propriedades dentro do objeto (rodada de conserto 1 da T20:
 * o regex antigo exigia `path` imediatamente antes de `element`, e uma
 * reordenação inofensiva das propriedades apagava o tripwire em silêncio).
 * Conta chaves para achar a abertura (andando para tras a partir da marca
 * `path: paths.<chave>`) e o fechamento correspondente (andando para frente),
 * então quem chama procura o que precisar (`element: <Navigate`, por
 * exemplo) DENTRO do recorte, não numa janela de caracteres depois de um
 * ponto fixo do texto.
 */
function extrairObjetoDaRota(codigo: string, chave: string): string {
  const marca = `path: paths.${chave}`;
  const posMarca = codigo.indexOf(marca);
  if (posMarca === -1) return '';

  let inicio = -1;
  let profundidade = 0;
  for (let i = posMarca; i >= 0; i -= 1) {
    if (codigo[i] === '}') profundidade += 1;
    else if (codigo[i] === '{') {
      if (profundidade === 0) {
        inicio = i;
        break;
      }
      profundidade -= 1;
    }
  }
  if (inicio === -1) return '';

  let fim = -1;
  profundidade = 0;
  for (let i = inicio; i < codigo.length; i += 1) {
    if (codigo[i] === '{') profundidade += 1;
    else if (codigo[i] === '}') {
      profundidade -= 1;
      if (profundidade === 0) {
        fim = i + 1;
        break;
      }
    }
  }
  if (fim === -1) return '';

  return codigo.slice(inicio, fim);
}

test('(b) a medicao de --alerta aponta para uma rota que RENDERIZA a faixa, nao para um redirect', () => {
  const spec = lerTeste('visual-empresa', 'contraste-tokens.spec.ts');
  const rota = /const ROTA_DA_FAIXA_DE_AGING = '([^']+)'/.exec(spec)?.[1];
  // Ancora positiva: a constante existe e o seletor continua sendo o do h3.
  expect(rota, 'ROTA_DA_FAIXA_DE_AGING sumiu de contraste-tokens.spec.ts').toBeTruthy();
  expect(spec).toContain("const SELETOR_DA_FAIXA_DE_AGING = 'h3.text-alerta'");

  // E a faixa continua sendo o UNICO h3 com text-alerta do app.
  const faixa = lerFonte('features', 'empresa', 'components', 'FaixaDeAging.tsx');
  expect(faixa).toContain("vence_em_5: 'text-alerta'");

  // A amarra: a rota medida NAO pode ser uma das que viraram <Navigate>.
  //
  // 🔴 DIVERGENCIA do brief, registrada no relatorio da T20: `router.tsx`
  // nunca escreve a string da rota (`/__preview/empresa-...`) por extenso --
  // toda entrada referencia `paths.<chave>` simbolicamente. Um regex que
  // procura o texto HIFENIZADO da rota (`rotaNua`) dentro de router.tsx nunca
  // bate, em NENHUM caso -- provado rodando a sonda negativa (rota trocada
  // para um redirect de verdade, `/__preview/empresa-pagar`, e o teste
  // continuou verde). Localizamos a CHAVE de `paths.ts` que corresponde a
  // `rota` (mesma tecnica do teste (c) acima).
  //
  // 🔴 Rodada de conserto 1: a primeira versao deste conserto ainda exigia
  // `path` imediatamente antes de `element` (`paths.<chave>\s*,\s*element:`)
  // -- uma reordenacao inofensiva das duas propriedades dentro do MESMO
  // objeto de rota apagava o tripwire sem ninguem notar. `extrairObjetoDaRota`
  // recorta o objeto `{ ... }` inteiro pelas chaves (independente de ordem) e
  // aqui so procuramos `element: <Navigate` DENTRO desse recorte.
  const router = lerFonte('routes', 'router.tsx');
  const chaveRota = Object.entries(paths).find(([, v]) => v === rota)?.[0];
  expect(chaveRota, `${rota} nao esta em paths.ts`).toBeTruthy();
  const objetoDaRota = extrairObjetoDaRota(router, chaveRota!);
  expect(
    objetoDaRota,
    `nao achei a entrada "path: paths.${chaveRota}" em router.tsx`,
  ).toBeTruthy();
  const ehRedirect = objetoDaRota.includes('element: <Navigate');
  expect(
    ehRedirect,
    `contraste-tokens.spec.ts mede --alerta em ${rota}, que virou REDIRECT. ` +
      'Aponte ROTA_DA_FAIXA_DE_AGING para a rota que renderiza FaixaDeAging.',
  ).toBe(false);
});

/**
 * (c) Os deep links ANTIGOS. Os tres primeiros nasceram de uma absorcao
 * ANTERIOR (commit `f0bfbec`, que apagou `ConferenciaPage.tsx` e
 * `TitulosPage.tsx`) e ja quebraram uma vez. A fase Contas acrescenta o
 * QUARTO: `empresaPendencias` vira redirect para `empresaContas`.
 *
 * 🔴 `DESTINO_DOS_DEEP_LINKS` e o ponto unico do destino. O teste
 * dedicado de browser (`visual/empresa-vistas.spec.ts:174-197`) continua
 * existindo e provando a navegacao de verdade; este aqui pega o esquecimento
 * em 2 segundos, e nomeia QUAL rota ficou para tras.
 */
const DESTINO_DOS_DEEP_LINKS = paths.empresaContas;
const DEEP_LINKS_ANTIGOS: ReadonlyArray<readonly [string, string]> = [
  [paths.empresaPagar, 'pagar'],
  [paths.empresaReceber, 'receber'],
  [paths.empresaConciliacao, 'conferir'],
];
/**
 * 🔴 O QUARTO destino (T23): `empresaPendencias`, e o par de preview. Ele NAO
 * e um `<Navigate>` de aba fixa como os tres de cima: `/empresa/pendencias`
 * ja carregava `?aba=pagar|receber|conferir` (e `?baixa=`), e um favorito
 * salvo em "Receber" nao pode cair em "Pagar" (ruling R2 da T23). Quem o
 * serve e `RedirecionarPreservandoAba`, que repassa a busca inteira.
 */
const DEEP_LINKS_QUE_PRESERVAM_A_BUSCA: ReadonlyArray<readonly [string, string]> = [
  ['empresaPendencias', 'empresaContas'],
  ['previewEmpresaPendencias', 'previewEmpresaContas'],
];

test('(c) todo deep link antigo tem <Navigate> para o destino vigente, com ?aba=', () => {
  const router = lerFonte('routes', 'router.tsx');
  // Ancora positiva: o arquivo lido e o router mesmo, e a rota-destino existe.
  expect(router).toContain('RequerModoEmpresa');
  expect(router).toContain('paths.empresaContas');

  for (const [origem, aba] of DEEP_LINKS_ANTIGOS) {
    const nome = Object.entries(paths).find(([, v]) => v === origem)?.[0];
    expect(nome, `${origem} nao esta em paths.ts`).toBeTruthy();
    //  Rodada 1 da T23: o destino leva tambem a ANCORA do bloco de titulos --
    //  sem ela o deep link cai no topo da tela unica, com a lista fora da vista.
    const trecho = new RegExp(
      `paths\\.${nome}[\\s\\S]{0,160}<Navigate to=\\{\`\\$\\{paths\\.\\w+\\}\\?aba=${aba}#\\$\\{ANCORA_DOS_TITULOS\\}\`\\}`,
    );
    expect(
      trecho.test(router),
      `o deep link ${origem} nao redireciona para ?aba=${aba} com a ancora do bloco de titulos -- ponto (c) do inventario`,
    ).toBe(true);
  }
  // E TODO redirect de empresa aponta para o destino VIGENTE, nunca para uma
  // tela que a fase apagou.
  const alvos = [...router.matchAll(/<Navigate to=\{`\$\{paths\.(\w+)\}\?aba=/g)].map((m) => m[1]);
  expect(alvos.length).toBeGreaterThanOrEqual(6); // 3 protegidas + 3 de preview
  const nomeDestino = Object.entries(paths).find(([, v]) => v === DESTINO_DOS_DEEP_LINKS)?.[0];
  for (const alvo of alvos) {
    expect(alvo.replace(/^preview/, '').toLowerCase()).toContain(
      nomeDestino!.replace(/^empresa/, '').toLowerCase(),
    );
  }
});

test('(c) o QUARTO deep link (Pendencias) redireciona para Contas PRESERVANDO a busca', () => {
  const router = lerFonte('routes', 'router.tsx');
  for (const [origem, destino] of DEEP_LINKS_QUE_PRESERVAM_A_BUSCA) {
    const objeto = extrairObjetoDaRota(router, origem);
    // Ancora positiva: a rota continua existindo (um favorito antigo nao pode dar 404).
    expect(objeto, `a rota paths.${origem} sumiu de router.tsx -- link salvo daria 404`).toBeTruthy();
    expect(
      objeto,
      `paths.${origem} nao usa RedirecionarPreservandoAba -- um <Navigate> de aba fixa perde ?aba= e ?baixa=`,
    ).toContain('<RedirecionarPreservandoAba');
    expect(objeto).toContain(`para={paths.${destino}}`);
    expect(objeto).toContain('abaPadrao="pagar"');
  }
});

test('(c) a URL do quarto redirect preserva ?aba= e ?baixa= em cada variante', () => {
  const base = paths.empresaContas;
  const lista = `#${ANCORA_DOS_TITULOS}`;
  expect(ANCORA_DOS_TITULOS).toBe('bloco-titulos');
  // Cada aba valida sobrevive -- e, sem hash, o destino e a LISTA (rodada 1).
  expect(destinoPreservandoAba(base, '?aba=pagar', 'pagar')).toBe(`${base}?aba=pagar${lista}`);
  expect(destinoPreservandoAba(base, '?aba=receber', 'pagar')).toBe(`${base}?aba=receber${lista}`);
  expect(destinoPreservandoAba(base, '?aba=conferir', 'pagar')).toBe(`${base}?aba=conferir${lista}`);
  // Sem aba (o link da nav antiga) cai no padrao.
  expect(destinoPreservandoAba(base, '', 'pagar')).toBe(`${base}?aba=pagar${lista}`);
  // Aba desconhecida nao vira ?aba=lixo: cai no padrao, no mesmo lugar.
  expect(destinoPreservandoAba(base, '?aba=lixo', 'pagar')).toBe(`${base}?aba=pagar${lista}`);
  // ?baixa= (o dialogo de baixa) viaja junto, com a aba.
  expect(destinoPreservandoAba(base, '?aba=receber&baixa=t-1', 'pagar')).toBe(`${base}?aba=receber&baixa=t-1${lista}`);
  expect(destinoPreservandoAba(base, '?baixa=t-1', 'pagar')).toBe(`${base}?baixa=t-1&aba=pagar${lista}`);
  // Um hash que ja vinha no link salvo e respeitado (outro bloco); `#` vazio nao conta.
  expect(destinoPreservandoAba(base, '?aba=receber', 'pagar', '#bloco-fluxo')).toBe(`${base}?aba=receber#bloco-fluxo`);
  expect(destinoPreservandoAba(base, '?aba=receber', 'pagar', '#')).toBe(`${base}?aba=receber${lista}`);
});

/**
 * (d) A nav. Eram 14 itens com `gerir_pessoas` (13 + Hierarquia); a absorcao
 * (T23) tirou "Pendencias" e o numero caiu para 13, e "Contas" subiu do 4o
 * para o 3o lugar — o que muda a ORDEM DE FOCO POR TAB provada em
 * `nav-retratil.spec.ts` ("N-esimo item de itensParaNav").
 *
 * A contagem sozinha e satisfeita por QUALQUER item novo. Por isso o contrato
 * aqui e a LISTA ORDENADA, nao o numero.
 */
const ROTULOS_DA_NAV: readonly string[] = [
  'Painel', 'Lançamentos', 'Contas', 'Comercial', 'Vendas', 'Contratos',
  'Faturamento', 'Suporte', 'DRE', 'Análises', 'Orçamento', 'Consultor', 'Hierarquia',
];

test('(d) a nav tem exatamente estes rotulos, nesta ordem', () => {
  expect(itensParaNav(true, VINCULO_QUE_VE_TUDO).map((i) => i.rotulo)).toEqual(ROTULOS_DA_NAV);
  // Sem `gerir_pessoas`, so Hierarquia sai — o resto e identico.
  expect(itensParaNav(false, VINCULO_QUE_VE_TUDO).map((i) => i.rotulo)).toEqual(
    ROTULOS_DA_NAV.filter((r) => r !== 'Hierarquia'),
  );
});

test('(d) o item medido pelo teste de foco por Tab existe e esta na posicao que o teste presume', () => {
  const spec = lerTeste('visual-empresa', 'nav-retratil.spec.ts');
  const rotulo = /const ITEM_DO_FOCO = '([^']+)'/.exec(spec)?.[1];
  expect(rotulo, 'ITEM_DO_FOCO sumiu de nav-retratil.spec.ts').toBeTruthy();
  const indice = itensParaNav(true, VINCULO_QUE_VE_TUDO).findIndex((i) => i.rotulo === rotulo);
  expect(
    indice,
    `nav-retratil.spec.ts tabula ate "${rotulo}", que nao esta mais na nav`,
  ).toBeGreaterThanOrEqual(0);
});

const RAIZ_SRC = join(process.cwd(), 'src');
const CAMINHO_DESTINO_DE_TITULO = join(RAIZ_SRC, 'features', 'empresa', 'destinoDeTitulo.ts');
const CAMINHO_PATHS = join(RAIZ_SRC, 'routes', 'paths.ts');
const CAMINHO_ROUTER = join(RAIZ_SRC, 'routes', 'router.tsx');
/**
 * `destinoDeTitulo.ts` e a ÚNICA linha que constroi o deep link a proposito
 * (e' a definicao); `paths.ts` so declara a rota-base; `router.tsx` monta
 * `?aba=` nos REDIRECTS antigos, amarra ja coberta pelo ponto (c) -- varrer
 * ele aqui de novo so duplicaria o mesmo achado com outra mensagem.
 */
const ARQUIVOS_EXCLUIDOS_DA_VARREDURA = new Set([CAMINHO_DESTINO_DE_TITULO, CAMINHO_PATHS, CAMINHO_ROUTER]);

function arquivosFonte(dir: string): string[] {
  const resultado: string[] = [];
  for (const nome of readdirSync(dir)) {
    const caminho = join(dir, nome);
    if (statSync(caminho).isDirectory()) {
      resultado.push(...arquivosFonte(caminho));
    } else if (nome.endsWith('.ts') || nome.endsWith('.tsx')) {
      resultado.push(caminho);
    }
  }
  return resultado;
}

/**
 * Padroes de montagem MANUAL do deep link de um titulo pendente (rodada de
 * conserto 1 da T20) -- os tres exemplos do briefing do orquestrador:
 *
 * 1. `${paths.empresaPendencias}` INTERPOLADO num template literal -- monta
 *    string a partir do path. Uso legitimo (`itensDeNavegacao.ts`) e so
 *    `para: paths.empresaPendencias,` -- referencia direta, sem `${...}`,
 *    nao bate aqui.
 * 2. A rota cravada por extenso (`'/empresa/pendencias'`), contornando
 *    `paths.ts` de vez.
 * 3. `paths.empresaPendencias` seguido de perto por `?aba=` construido a
 *    mao (cobre concatenacao com `+`, alem do template literal do padrao 1).
 *
 * 🔴 DELIBERADAMENTE NAO uso `?aba=` sozinho como padrao: medido que ele
 * aparece, legitimo, em `ComercialPage.tsx`, `OrcamentoPage.tsx`,
 * `PedidosDoEspaco.tsx` (sub-aba de Orcamento, nao de Pendencias),
 * `HierarquiaPage.tsx`, `VendasPage.tsx`, `ContratosPage.tsx` e no proprio
 * `PendenciasPage.tsx` (que LE `?aba=` da propria URL via `useSearchParams`,
 * nao monta link nenhum). Um padrao bare `?aba=` marcaria todos esses como
 * culpados por vacuidade -- a amarra tem que ser sobre CONSTRUIR o link de
 * TITULO, nao sobre qualquer uso do parametro `aba`.
 */
const PADROES_DE_MONTAGEM_MANUAL: readonly RegExp[] = [
  /\$\{paths\.empresaPendencias\}/,
  /['"`]\/empresa\/pendencias\b/,
  /paths\.empresaPendencias[\s\S]{0,60}\?aba=/,
  // T23: o destino passou a ser Contas. Mesmos tres formatos, sobre a rota nova.
  /\$\{paths\.empresaContas\}\?aba=/,
  /['"`]\/empresa\/contas\?aba=/,
  /paths\.empresaContas[\s\S]{0,60}\?aba=/,
];

/**
 * Remove comentario de bloco (`/* ... *\/`, cobre os docblocks extensos deste
 * projeto) e de linha (`//...`) antes de aplicar os padroes acima --
 * SEM ISSO, `TopbarEmpresa.tsx` acende falso-positivo: o docblock dela cita
 * `` `/empresa/pendencias` `` em PROSA, como exemplo de rota mais longa que
 * `/empresa` ao explicar a ordem do `.find()`, nao como URL montada em
 * codigo. Medido rodando a varredura sem este filtro (ver relatorio da T20,
 * rodada de conserto 1).
 */
function semComentarios(codigo: string): string {
  return codigo.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
}

test('(e) o destino de um titulo pendente sai de UMA funcao, e a Agenda usa ela', () => {
  // Ancora positiva: a funcao devolve os tres deep links de hoje.
  //  Rodada 1 da T23: com a ancora do bloco de titulos.
  expect(destinoDeTitulo('pagar')).toBe(`${paths.empresaContas}?aba=pagar#bloco-titulos`);
  expect(destinoDeTitulo('receber')).toBe(`${paths.empresaContas}?aba=receber#bloco-titulos`);
  expect(destinoDeTitulo('conferir')).toBe(`${paths.empresaContas}?aba=conferir#bloco-titulos`);

  const definicao = lerFonte('features', 'empresa', 'destinoDeTitulo.ts');
  expect(definicao).toContain('export function destinoDeTitulo(');

  // Varredura RECURSIVA de app/src -- nao mais so AgendaVencimentos.tsx.
  const todos = arquivosFonte(RAIZ_SRC);
  // Ancora positiva dupla: (1) a varredura de fato ACHA o arquivo da
  // definicao -- prova que os caminhos de exclusao nao estao digitados
  // errado (um caminho errado faria a exclusao ser vacua); (2) o CONTEUDO
  // dele bate em pelo menos um padrao -- prova que os padroes nao estao tao
  // estreitos a ponto de nunca acender em codigo real.
  expect(todos).toContain(CAMINHO_DESTINO_DE_TITULO);
  expect(PADROES_DE_MONTAGEM_MANUAL.some((p) => p.test(semComentarios(definicao)))).toBe(true);

  const culpados = todos
    .filter((caminho) => !ARQUIVOS_EXCLUIDOS_DA_VARREDURA.has(caminho))
    .filter((caminho) =>
      PADROES_DE_MONTAGEM_MANUAL.some((p) => p.test(semComentarios(readFileSync(caminho, 'utf8')))),
    )
    .map((caminho) => relative(RAIZ_SRC, caminho));
  expect(
    culpados,
    `arquivo(s) montando o deep link de titulo pendente na mao, fora de destinoDeTitulo.ts: ${culpados.join(', ')}`,
  ).toEqual([]);

  // E o chamador conhecido continua chamando a funcao (nao so "nao monta na mao" --
  // de fato USA destinoDeTitulo, senao a lista de proximos vencimentos ficaria
  // sem link nenhum). AgendaVencimentos.tsx saiu na "casca nova" do Painel
  // (f633b78); quem monta o modelo dos "proximos" hoje e' modelosDosBlocos.ts.
  const modelosDosBlocos = lerFonte('features', 'empresa', 'components', 'painel', 'modelosDosBlocos.ts');
  expect(modelosDosBlocos).toContain('destinoDeTitulo(');
});

/**
 * (a-e) O fecho da absorcao (T23). Os tripwires acima provam cada amarra; este
 * prova que NADA de Pendencias sobrou: nem o arquivo, nem quem o importe, nem
 * o item de nav, nem o destino antigo do deep link.
 */
test('(a-e) a absorcao esta COMPLETA: Pendencias sumiu do codigo, da nav e das rotas', () => {
  // (a) o arquivo sumiu...
  const paginas = readdirSync(join(process.cwd(), 'src', 'features', 'empresa', 'pages'));
  expect(paginas.length).toBeGreaterThanOrEqual(8); // ancora positiva
  expect(paginas).toContain('ContasPage.tsx');
  expect(paginas).not.toContain('PendenciasPage.tsx');

  // ...e ninguem o importa mais: nem o router, nem o `lazy.ts`.
  const router = lerFonte('routes', 'router.tsx');
  expect(router).toContain('ContasPage');
  expect(router).not.toContain('PendenciasPage');
  const lazy = lerFonte('features', 'empresa', 'lazy.ts');
  expect(lazy).toContain('ContasPage');
  expect(lazy).not.toContain('PendenciasPage');

  // Nenhum CODIGO de app/src cita o identificador (prosa em comentario pode
  // contar a historia; um `lazy(() => import('./pages/PendenciasPage'))`
  // esquecido so quebraria em runtime, na primeira visita).
  const todos = arquivosFonte(RAIZ_SRC);
  expect(todos.length).toBeGreaterThan(50); // ancora positiva: a varredura leu o src
  const citam = todos
    .filter((c) => /\bPendenciasPage\b/.test(semComentarios(readFileSync(c, 'utf8'))))
    .map((c) => relative(RAIZ_SRC, c));
  expect(citam, `codigo ainda referencia PendenciasPage: ${citam.join(', ')}`).toEqual([]);

  // (d) a nav perdeu o item, e "Contas" subiu para o 3o lugar.
  const rotulos = itensParaNav(true, VINCULO_QUE_VE_TUDO).map((i) => i.rotulo);
  expect(rotulos).toContain('Contas');
  expect(rotulos).not.toContain('Pendências');
  expect(rotulos[2]).toBe('Contas');

  // (e) o destino do deep link passou a ser Contas.
  expect(destinoDeTitulo('receber')).toBe(`${paths.empresaContas}?aba=receber#bloco-titulos`);

  // E a ancora do deep link e o `id` de um bloco que a ContasPage de fato
  // desenha, e a pagina rola ate ela (sem isto o `#` apontaria para o nada).
  const contas = lerFonte('features', 'empresa', 'pages', 'ContasPage.tsx');
  expect(contas).toContain('{ id: ANCORA_DOS_TITULOS, rotulo:');
  expect(contas).toContain('useRolarAteAncora(');
});
