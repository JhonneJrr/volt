/**
 * TESTE-ARMADILHA do aviso de lista parcial (spec 10.1, revisao 3), no molde
 * de `guarda-de-periodo-fechado.spec.ts:119-135`: le as telas de destino como
 * TEXTO e cobra o aviso ligado a contagem do resumo. Pega um destino esquecido
 * sem um segundo teste de browser.
 */
import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'playwright/test';
import { DESTINOS_DO_HOJE } from '../src/features/empresa/components/painel/destinosDoHoje';

const SRC = join(process.cwd(), 'src');
const RE_AVISO = /<AvisoDeListaParcial\b/;
const RE_CONTAGEM = /<AvisoDeListaParcial\b[^>]*contagem=\{[^}]*contagemDoHoje\(/s;
const reParametro = (p: string) => new RegExp(`\\.get\\(\\s*'${p}'\\s*\\)`);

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
  expect(RE_AVISO.test(readFileSync(join(SRC, 'features/empresa/pages/PainelPage.tsx'), 'utf8'))).toBe(false);
});

for (const d of CORTAVEIS) {
  test(`8.9: ${d.id} -- ${d.arquivoDaLista} tem o aviso ligado a contagemDoHoje e le ?${d.parametro}`, () => {
    const texto = readFileSync(join(SRC, d.arquivoDaLista), 'utf8');
    expect(RE_AVISO.test(texto), `${d.arquivoDaLista} sem <AvisoDeListaParcial`).toBe(true);
    expect(RE_CONTAGEM.test(texto), `${d.arquivoDaLista}: contagem= nao vem de contagemDoHoje(`).toBe(true);
    if (d.parametro !== null) expect(reParametro(d.parametro).test(texto), `${d.arquivoDaLista} nao le ?${d.parametro}`).toBe(true);
  });
}
