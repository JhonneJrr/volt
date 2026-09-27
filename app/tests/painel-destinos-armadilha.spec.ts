/**
 * TESTE-ARMADILHA do aviso de lista parcial (spec 10.1, revisao 3), no molde
 * de `guarda-de-periodo-fechado.spec.ts:119-135`: le as telas de destino como
 * TEXTO e cobra o aviso ligado a contagem do resumo. Pega um destino esquecido
 * sem um segundo teste de browser.
 *
 * 🔴 Fix round 1 (achado Codex): as ancoras casavam TAMBEM dentro de
 * comentario -- um `<AvisoDeListaParcial ...>` ou um `.get('faixa')` escritos
 * num `//...` ou `/* ... *​/` (codigo morto, ou um trecho-isca de proposito)
 * aprovavam a tela mesmo sem o aviso de VERDADE renderizado. `removerComentarios`
 * roda ANTES de qualquer regex, e tem o proprio teste-ancora (positiva: string
 * com `//` sobrevive; negativa: comentario com o trecho-isca some).
 */
import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'playwright/test';
import { DESTINOS_DO_HOJE } from '../src/features/empresa/components/painel/destinosDoHoje';

const SRC = join(process.cwd(), 'src');
const RE_AVISO = /<AvisoDeListaParcial\b/;
const RE_CONTAGEM = /<AvisoDeListaParcial\b[^>]*contagem=\{[^}]*contagemDoHoje\(/s;
const reParametro = (p: string) => new RegExp(`\\.get\\(\\s*'${p}'\\s*\\)`);

/**
 * Remove `//...` (até a quebra de linha) e `/* ... *​/` de um `.tsx`/`.ts`,
 * SEM apagar o que está dentro de uma string (`'...'`, `"..."`, `` `...` ``)
 * -- rastreia em que tipo de string está (ou fora de qualquer uma) e só
 * reconhece início de comentário fora de string. `\` dentro da string escapa
 * o caractere seguinte (nunca fecha a string nem abre comentário no meio).
 */
function removerComentarios(codigo: string): string {
  let saida = '';
  let dentroDe: '"' | "'" | '`' | null = null;
  for (let i = 0; i < codigo.length; i += 1) {
    const atual = codigo[i];
    const proximo = codigo[i + 1];
    if (dentroDe !== null) {
      saida += atual;
      if (atual === '\\' && i + 1 < codigo.length) {
        saida += codigo[i + 1];
        i += 1;
      } else if (atual === dentroDe) {
        dentroDe = null;
      }
      continue;
    }
    if (atual === '"' || atual === "'" || atual === '`') {
      dentroDe = atual;
      saida += atual;
      continue;
    }
    if (atual === '/' && proximo === '/') {
      while (i < codigo.length && codigo[i] !== '\n') i += 1;
      saida += '\n';
      continue;
    }
    if (atual === '/' && proximo === '*') {
      i += 2;
      while (i < codigo.length && !(codigo[i] === '*' && codigo[i + 1] === '/')) i += 1;
      i += 1; // no '/' do fechamento; o for i+=1 avanca pro proximo caractere
      continue;
    }
    saida += atual;
  }
  return saida;
}

const CORTAVEIS = Object.values(DESTINOS_DO_HOJE).filter((d) => d.listaPodeCortar);
const ARQUIVOS = [...new Set(CORTAVEIS.map((d) => d.arquivoDaLista))];

test('10.1 ancora: exatamente as SEIS listas da 8.9, e cada arquivo existe no disco', () => {
  expect(ARQUIVOS.sort()).toEqual([
    'features/empresa/ContratosPage.tsx',
    'features/empresa/FaturamentoPage.tsx',
    'features/empresa/SuportePage.tsx',
    'features/empresa/components/OportunidadesDoEspaco.tsx',
    'features/empresa/components/PedidosDoEspaco.tsx',
    'features/empresa/components/financeiro/TitulosPorFaixa.tsx',
  ]);
  for (const f of ARQUIVOS) expect(statSync(join(SRC, f)).isFile(), f).toBe(true);
});

test('10.1 ancora: a regex casa o modelo certo e NAO casa a contagem pela lista; a PainelPage nao desenha fila', () => {
  const certo = `<AvisoDeListaParcial linhas={lista.length} contagem={idDoHoje === null ? null : contagemDoHoje(resumo.data, idDoHoje)} />`;
  const errado = `<AvisoDeListaParcial linhas={lista.length} contagem={linhas.length} />`;
  expect(RE_CONTAGEM.test(certo)).toBe(true);
  expect(RE_CONTAGEM.test(errado)).toBe(false);
  expect(RE_AVISO.test(removerComentarios(readFileSync(join(SRC, 'features/empresa/pages/PainelPage.tsx'), 'utf8')))).toBe(false);
});

test('fix round 1 (item 6): removerComentarios -- string com "//" sobrevive; comentario com o trecho-isca some', () => {
  // ANCORA POSITIVA: uma string de VERDADE que contem "//" nao pode ser tratada como comentario.
  const comUrl = `const href = 'https://x'; const y = 1;`;
  expect(removerComentarios(comUrl)).toContain(`'https://x'`);
  // O trecho-isca: o aviso e a leitura do parametro escritos SO em comentario --
  // depois de remover comentarios, nenhuma das duas ancoras deve casar.
  const isca = [
    `// <AvisoDeListaParcial linhas={lista.length} contagem={idDoHoje === null ? null : contagemDoHoje(resumo.data, idDoHoje)} />`,
    `/* parametros.get('faixa') */`,
    `export function Tela() { return null; }`,
  ].join('\n');
  const limpo = removerComentarios(isca);
  expect(RE_AVISO.test(limpo), 'a isca em // ainda casou depois de limpar').toBe(false);
  expect(RE_CONTAGEM.test(limpo), 'a isca em // ainda casou depois de limpar').toBe(false);
  expect(/\.get\(\s*'faixa'\s*\)/.test(limpo), 'a isca em /* */ ainda casou depois de limpar').toBe(false);
  // Bloco de comentario que ATRAVESSA varias linhas some por completo.
  const blocoMultilinha = `/*\n<AvisoDeListaParcial linhas={x} contagem={contagemDoHoje(a, b)} />\n*/\nconst z = 2;`;
  expect(RE_CONTAGEM.test(removerComentarios(blocoMultilinha))).toBe(false);
});

for (const d of CORTAVEIS) {
  test(`8.9: ${d.id} -- ${d.arquivoDaLista} tem o aviso ligado a contagemDoHoje e le ?${d.parametro}`, () => {
    const texto = removerComentarios(readFileSync(join(SRC, d.arquivoDaLista), 'utf8'));
    expect(RE_AVISO.test(texto), `${d.arquivoDaLista} sem <AvisoDeListaParcial`).toBe(true);
    expect(RE_CONTAGEM.test(texto), `${d.arquivoDaLista}: contagem= nao vem de contagemDoHoje(`).toBe(true);
    if (d.parametro !== null) expect(reParametro(d.parametro).test(texto), `${d.arquivoDaLista} nao le ?${d.parametro}`).toBe(true);
  });
}

/**
 * 🔴 Fix round 2 (achado Codex): a re-revisão achou os 6 defeitos do fix
 * round 1 ENDEREÇADOS no código, mas os testes daquele round reproduziam as
 * fórmulas LOCALMENTE (uma cópia da lógica, dentro do próprio teste) -- se
 * `PedidosDoEspaco` voltasse a selecionar em `lista`, ou as outras telas
 * voltassem ao ternário antigo sobre `hoje === null`, TUDO continuaria verde,
 * porque nenhum teste lia o ARQUIVO DE VERDADE. As âncoras abaixo prendem no
 * PONTO DE USO real, com backreference (a variável de `estadoDoRecorte(` tem
 * de ser a MESMA que decide a lista -- não coincidência de texto solto).
 */
const RE_SELECIONADO_DE_LISTA_VISIVEL = /const\s+selecionado\s*=\s*listaVisivel\.find\(/;
const RE_COMBINAR_ALCADA = /combinarEstados\(\s*estadoDaConsulta\(vinculosDoEspaco\)\s*,\s*estadoDaConsulta\(cargosDoEspaco\)\s*\)/;

/**
 * A lista final/visível tem de vir do RETORNO de `estadoDoRecorte(` -- uma
 * variável CAPTURADA (`\1`) atribuída de `estadoDoRecorte(...)`, comparada a
 * `'pronto'` perto de onde `nomeDaLista` é (re)atribuída. Um arquivo que
 * declara a variável do estado mas decide a lista por OUTRO caminho (o
 * defeito medido no `CartaoDeCredito.tsx` do fix round 1: a variável existia,
 * solta, sem ninguém ler) NÃO casa -- é exatamente essa desconexão que a
 * re-revisão pegou.
 */
function derivaDoRetornoDoEstadoDoRecorte(nomeDaLista: string): RegExp {
  return new RegExp(
    `const\\s+(\\w+)\\s*=\\s*estadoDoRecorte\\([^;]*\\);[\\s\\S]{0,600}?\\b${nomeDaLista}\\b\\s*=[\\s\\S]{0,250}?\\1\\s*===\\s*'pronto'`,
  );
}

test('fix round 2: ancora + isca -- selecionado de Pedidos vem de listaVisivel.find(, nunca de lista.find(', () => {
  const certo = `const selecionado = listaVisivel.find((p) => p.id === selecionadoId) ?? listaVisivel[0] ?? null;`;
  const isca = `const selecionado = lista.find((p) => p.id === selecionadoId) ?? lista[0] ?? null;`;
  expect(RE_SELECIONADO_DE_LISTA_VISIVEL.test(certo)).toBe(true);
  expect(RE_SELECIONADO_DE_LISTA_VISIVEL.test(isca)).toBe(false);
});

test('fix round 2: ancora + isca -- a alcada de Pedidos combina vinculos E cargos, nunca so isPending', () => {
  const certo = `const estadoDaAlcada = combinarEstados(estadoDaConsulta(vinculosDoEspaco), estadoDaConsulta(cargosDoEspaco));`;
  const isca = `const alcadaPronta = !vinculosDoEspaco.isPending && !cargosDoEspaco.isPending;`;
  expect(RE_COMBINAR_ALCADA.test(certo)).toBe(true);
  expect(RE_COMBINAR_ALCADA.test(isca)).toBe(false);
});

test('fix round 2: ancora + isca -- a lista visivel vem do RETORNO de estadoDoRecorte(, nao de um ternario cru sobre hoje===null', () => {
  const re = derivaDoRetornoDoEstadoDoRecorte('listaVisivel');
  const certo = `const estadoRecorteDeX = estadoDoRecorte(fechamentoVencido, estadoDaConsulta(hojeDoEspaco));\nconst listaVisivel = estadoRecorteDeX === 'pronto' && hoje !== null ? lista.filter(f) : lista;`;
  // ISCA REALISTA: a variável de estadoDoRecorte EXISTE no arquivo, mas a
  // lista visível decide por OUTRO caminho -- as duas coisas NAO se ligam
  // (o defeito medido no CartaoDeCredito.tsx antes deste fix).
  const isca = `const estadoRecorteDeX = estadoDoRecorte(recorteAtivo, estadoDaConsulta(hojeDoEspaco));\nconst listaVisivel = recorteAtivo === null || hojeDoEspaco === null ? lista : lista.filter(f);`;
  expect(re.test(certo), 'a forma certa nao casou').toBe(true);
  expect(re.test(isca), 'a isca (variavel solta, sem ligacao) casou por engano').toBe(false);
  // Sem NENHUMA variavel de estadoDoRecorte no arquivo: nem por coincidencia.
  const semRecorte = `const listaVisivel = hoje !== null ? lista.filter(f) : lista;`;
  expect(re.test(semRecorte)).toBe(false);
});

test('fix round 2 (prova de LIGACAO): PedidosDoEspaco.tsx -- selecionado de listaVisivel e alcada combinada (vinculos e cargos)', () => {
  const texto = removerComentarios(readFileSync(join(SRC, 'features/empresa/components/PedidosDoEspaco.tsx'), 'utf8'));
  expect(RE_SELECIONADO_DE_LISTA_VISIVEL.test(texto), 'selecionado nao vem de listaVisivel.find(').toBe(true);
  expect(RE_COMBINAR_ALCADA.test(texto), 'a alcada nao combina vinculos e cargos').toBe(true);
});

test('fix round 2 (prova de LIGACAO): Oportunidades, Cartao e Contratos -- a lista visivel vem do RETORNO de estadoDoRecorte(', () => {
  const oportunidades = removerComentarios(
    readFileSync(join(SRC, 'features/empresa/components/OportunidadesDoEspaco.tsx'), 'utf8'),
  );
  const cartao = removerComentarios(
    readFileSync(join(SRC, 'features/empresa/components/financeiro/CartaoDeCredito.tsx'), 'utf8'),
  );
  const contratos = removerComentarios(readFileSync(join(SRC, 'features/empresa/ContratosPage.tsx'), 'utf8'));
  expect(
    derivaDoRetornoDoEstadoDoRecorte('listaVisivel').test(oportunidades),
    'OportunidadesDoEspaco: listaVisivel nao vem do retorno de estadoDoRecorte(',
  ).toBe(true);
  expect(
    derivaDoRetornoDoEstadoDoRecorte('cartoesVisiveis').test(cartao),
    'CartaoDeCredito: cartoesVisiveis nao vem do retorno de estadoDoRecorte(',
  ).toBe(true);
  expect(
    derivaDoRetornoDoEstadoDoRecorte('lista').test(contratos),
    'ContratosPage: lista nao vem do retorno de estadoDoRecorte(',
  ).toBe(true);
});
