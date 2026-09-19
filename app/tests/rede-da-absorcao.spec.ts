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
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'playwright/test';
import { itensParaNav } from '../src/features/empresa/itensDeNavegacao';
import { paths } from '../src/routes/paths';
import { destinoDeTitulo } from '../src/features/empresa/destinoDeTitulo';

function lerFonte(...partes: string[]): string {
  return readFileSync(join(process.cwd(), 'src', ...partes), 'utf8');
}
function lerTeste(...partes: string[]): string {
  return readFileSync(join(process.cwd(), 'tests', ...partes), 'utf8');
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
  // `rota` (mesma tecnica do teste (c) acima) e procuramos
  // `paths.<chave>, element: <Navigate` -- o padrao literal que router.tsx
  // de fato escreve.
  const router = lerFonte('routes', 'router.tsx');
  const chaveRota = Object.entries(paths).find(([, v]) => v === rota)?.[0];
  expect(chaveRota, `${rota} nao esta em paths.ts`).toBeTruthy();
  const ehRedirect = new RegExp(`paths\\.${chaveRota}\\s*,\\s*element:\\s*<Navigate`).test(router);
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
 * 🔴 `DESTINO_DOS_DEEP_LINKS` e a UNICA linha que a T23 edita aqui. O teste
 * dedicado de browser (`visual/empresa-vistas.spec.ts:174-197`) continua
 * existindo e provando a navegacao de verdade; este aqui pega o esquecimento
 * em 2 segundos, e nomeia QUAL rota ficou para tras.
 */
const DESTINO_DOS_DEEP_LINKS = paths.empresaPendencias; // T23: paths.empresaContas
const DEEP_LINKS_ANTIGOS: ReadonlyArray<readonly [string, string]> = [
  [paths.empresaPagar, 'pagar'],
  [paths.empresaReceber, 'receber'],
  [paths.empresaConciliacao, 'conferir'],
  // T23 acrescenta: [paths.empresaPendencias, 'pagar']
];

test('(c) todo deep link antigo tem <Navigate> para o destino vigente, com ?aba=', () => {
  const router = lerFonte('routes', 'router.tsx');
  // Ancora positiva: o arquivo lido e o router mesmo, e a rota-destino existe.
  expect(router).toContain('RequerModoEmpresa');
  expect(router).toContain('paths.empresaPendencias');

  for (const [origem, aba] of DEEP_LINKS_ANTIGOS) {
    const nome = Object.entries(paths).find(([, v]) => v === origem)?.[0];
    expect(nome, `${origem} nao esta em paths.ts`).toBeTruthy();
    const trecho = new RegExp(
      `paths\\.${nome}[\\s\\S]{0,160}<Navigate to=\\{\`\\$\\{paths\\.\\w+\\}\\?aba=${aba}\`\\}`,
    );
    expect(
      trecho.test(router),
      `o deep link ${origem} nao redireciona para ?aba=${aba} -- ponto (c) do inventario`,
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

/**
 * (d) A nav. Hoje 14 itens com `gerir_pessoas` (13 + Hierarquia); a absorcao
 * tira "Pendencias" e o numero cai para 13, e "Contas" sobe do 4o para o 3o
 * lugar — o que muda a ORDEM DE FOCO POR TAB provada em
 * `nav-retratil.spec.ts:122-127` ("3o item de itensParaNav").
 *
 * A contagem sozinha e satisfeita por QUALQUER item novo. Por isso o contrato
 * aqui e a LISTA ORDENADA, nao o numero.
 */
const ROTULOS_DA_NAV: readonly string[] = [
  'Painel', 'Lançamentos', 'Pendências', 'Contas', 'Comercial', 'Vendas',
  'Contratos', 'Faturamento', 'Suporte', 'DRE', 'Análises', 'Orçamento',
  'Consultor', 'Hierarquia',
  // T23 remove 'Pendências' desta lista e de `itensDeNavegacao.ts`.
];

test('(d) a nav tem exatamente estes rotulos, nesta ordem', () => {
  expect(itensParaNav(true).map((i) => i.rotulo)).toEqual(ROTULOS_DA_NAV);
  // Sem `gerir_pessoas`, so Hierarquia sai — o resto e identico.
  expect(itensParaNav(false).map((i) => i.rotulo)).toEqual(
    ROTULOS_DA_NAV.filter((r) => r !== 'Hierarquia'),
  );
});

test('(d) o item medido pelo teste de foco por Tab existe e esta na posicao que o teste presume', () => {
  const spec = lerTeste('visual-empresa', 'nav-retratil.spec.ts');
  const rotulo = /const ITEM_DO_FOCO = '([^']+)'/.exec(spec)?.[1];
  expect(rotulo, 'ITEM_DO_FOCO sumiu de nav-retratil.spec.ts').toBeTruthy();
  const indice = itensParaNav(true).findIndex((i) => i.rotulo === rotulo);
  expect(
    indice,
    `nav-retratil.spec.ts tabula ate "${rotulo}", que nao esta mais na nav`,
  ).toBeGreaterThanOrEqual(0);
});

test('(e) o destino de um titulo pendente sai de UMA funcao, e a Agenda usa ela', () => {
  // Ancora positiva: a funcao devolve os tres deep links de hoje.
  expect(destinoDeTitulo('pagar')).toBe(`${paths.empresaPendencias}?aba=pagar`);
  expect(destinoDeTitulo('receber')).toBe(`${paths.empresaPendencias}?aba=receber`);
  expect(destinoDeTitulo('conferir')).toBe(`${paths.empresaPendencias}?aba=conferir`);

  // E a Agenda NAO monta mais a URL a mao — senao a T23 troca a funcao e o
  // Painel continua mandando a pessoa para uma tela que nao existe mais.
  const agenda = lerFonte('features', 'empresa', 'components', 'graficos', 'AgendaVencimentos.tsx');
  expect(agenda).toContain('destinoDeTitulo(');
  expect(agenda).not.toContain('?aba=');
});
