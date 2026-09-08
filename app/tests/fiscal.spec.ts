import { expect, test } from 'playwright/test';
import {
  agruparTributos,
  formatarAliquota,
  geracaoVigente,
  linhasDaGeracaoVigente,
  liquidoPrevisto,
  retidoAMaior,
  rotuloRecolhimento,
  rotuloTributo,
  vigenciaEmVigor,
  type LinhaDeTributo,
} from '../src/lib/fiscal';

/**
 * As OITO puras da fase Fiscal (setor 11, `11.1` a `11.5`): apresentacao e
 * classificacao das linhas de `fatura_tributos`, nunca calculo de tributo.
 * Nada de React, nada de Supabase -- e o que torna o teste barato.
 *
 * TODAS AS DATAS SAO RELATIVAS AO RELOGIO DO TESTE, exceto onde a virada de
 * vigencia exigir o contrario -- e ali o motivo vai escrito na linha de
 * cima (e a asserção compara a alíquota escolhida, nunca a data em si).
 */

const HOJE = new Date().toISOString().slice(0, 10);

/** Uma linha minima de `fatura_tributos`, com os campos que cada teste sobrescrever. */
function linha(overrides: Partial<LinhaDeTributo> = {}): LinhaDeTributo {
  return {
    tributo: 'irrf',
    natureza: 'retido',
    vencimento: null,
    setor_id: null,
    base: 1000,
    aliquota: '0.015000',
    valor: 15,
    recolhimento: 'devido',
    geracao: 1,
    regime: 'presumido',
    parametro_vigencia_inicio: HOJE,
    explicacao: 'teste',
    ...overrides,
  };
}

/** Soma `dias` a uma data ISO (`AAAA-MM-DD`) sem `new Date(iso)`. */
function maisDias(iso: string, dias: number): string {
  const [ano, mes, dia] = iso.split('-').map(Number);
  const d = new Date(ano, mes - 1, dia);
  d.setDate(d.getDate() + dias);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

test('geracaoVigente: gerações 1 e 2 devolvem 2, lista vazia e null devolvem null', () => {
  expect(geracaoVigente([linha({ geracao: 1 }), linha({ geracao: 2 })])).toBe(2);
  expect(geracaoVigente([])).toBeNull();
  expect(geracaoVigente(null)).toBeNull();
});

test('agruparTributos descarta as gerações antigas -- a geração 1 (IRRF 150,00) some e só a geração 2 (75,00) fica', () => {
  const linhas = [
    linha({ geracao: 1, tributo: 'irrf', natureza: 'retido', valor: 150 }),
    linha({ geracao: 2, tributo: 'irrf', natureza: 'retido', valor: 75 }),
  ];
  const { retidos } = agruparTributos(linhas);
  expect(retidos).toHaveLength(1);
  expect(retidos[0].valor).toBe(75);
});

test('linhasDaGeracaoVigente é a mesma regra de geracaoVigente, em nível de linha', () => {
  const linhas = [
    linha({ geracao: 1, tributo: 'iss' }),
    linha({ geracao: 2, tributo: 'irrf' }),
    linha({ geracao: 2, tributo: 'csrf' }),
  ];
  const vigentes = linhasDaGeracaoVigente(linhas);
  expect(vigentes).toHaveLength(2);
  expect(vigentes.map((l) => l.tributo)).toEqual(['irrf', 'csrf']);
});

test('agruparTributos nunca soma as naturezas -- os dois grupos saem separados', () => {
  const linhas = [
    linha({ tributo: 'iss', natureza: 'incidente', valor: 100 }),
    linha({ tributo: 'pis', natureza: 'incidente', valor: 50 }),
    linha({ tributo: 'irrf', natureza: 'retido', valor: 30 }),
  ];
  const { incidentes, retidos } = agruparTributos(linhas);
  expect(incidentes).toHaveLength(2);
  expect(incidentes.map((l) => l.valor)).toEqual([100, 50]);
  expect(retidos).toHaveLength(1);
  expect(retidos[0].valor).toBe(30);
});

test('agruparTributos([]) e agruparTributos(null) devolvem os dois grupos vazios, sem estourar', () => {
  expect(agruparTributos([])).toEqual({ incidentes: [], retidos: [] });
  expect(agruparTributos(null)).toEqual({ incidentes: [], retidos: [] });
});

test('liquidoPrevisto em centavos inteiros: 10.000,00 - 615,00 = 9.385,00, exato', () => {
  const retidos = [
    linha({ tributo: 'irrf', recolhimento: 'devido', valor: 200 }),
    linha({ tributo: 'csrf', recolhimento: 'devido', valor: 200 }),
    linha({ tributo: 'iss', recolhimento: 'devido', valor: 215 }),
  ];
  expect(liquidoPrevisto(10000, { retidos })).toBe(9385);
});

test('liquidoPrevisto ignora os três recolhimentos que não são devido, com âncora positiva no que sobra', () => {
  const retidos = [
    linha({ tributo: 'irrf', recolhimento: 'devido', valor: 615 }),
    linha({ tributo: 'csrf', recolhimento: 'dispensado_minimo', valor: 300 }),
    linha({ tributo: 'iss', recolhimento: 'dispensado_regime', valor: 300 }),
    linha({ tributo: 'csll', recolhimento: 'informativo', valor: 300 }),
  ];
  // Âncora: os três que ficam de fora somam 900,00 -- se entrassem, o líquido
  // seria 8.485,00, e não 9.385,00.
  expect(liquidoPrevisto(10000, { retidos })).toBe(9385);
});

test('liquidoPrevisto não desconta retido_a_maior -- e o valor existe em retidoAMaior, só não entra na conta', () => {
  const linhaComRetidoAMaior = linha({
    tributo: 'irrf',
    recolhimento: 'devido',
    valor: 150,
    retido_a_maior: 75,
  });
  expect(liquidoPrevisto(10000, { retidos: [linhaComRetidoAMaior] })).toBe(9850);
  expect(retidoAMaior(linhaComRetidoAMaior)).toBe(7500);
});

test('retidoAMaior: coluna ausente e null viram 0, string do PostgREST vira centavos', () => {
  expect(retidoAMaior(linha({ retido_a_maior: undefined }))).toBe(0);
  expect(retidoAMaior(linha({ retido_a_maior: null }))).toBe(0);
  expect(retidoAMaior(linha({ retido_a_maior: '75.00' }))).toBe(7500);
});

test('rotuloRecolhimento cobre os quatro valores, e dispensado_regime não cai no rótulo de dispensado_minimo', () => {
  expect(rotuloRecolhimento('devido')).toBe('');
  expect(rotuloRecolhimento('dispensado_minimo')).toBe('dispensada — abaixo do mínimo legal');
  expect(rotuloRecolhimento('dispensado_regime')).toBe('sem retenção neste caso');
  expect(rotuloRecolhimento('informativo')).toBe('destaque informativo (não recolhido em 2026)');
});

test('rotuloTributo cobre os dez valores do enum, com âncora positiva em cada', () => {
  expect(rotuloTributo('iss')).toBe('ISS');
  expect(rotuloTributo('pis')).toBe('PIS');
  expect(rotuloTributo('cofins')).toBe('COFINS');
  expect(rotuloTributo('csll')).toBe('CSLL');
  expect(rotuloTributo('irpj')).toBe('IRPJ');
  expect(rotuloTributo('irrf')).toBe('IRRF');
  expect(rotuloTributo('csrf')).toBe('CSRF (PIS/COFINS/CSLL)');
  expect(rotuloTributo('cbs')).toBe('CBS');
  expect(rotuloTributo('ibs')).toBe('IBS');
  expect(rotuloTributo('das')).toBe('DAS — Simples Nacional');
});

test('formatarAliquota recebe a string que o PostgREST manda', () => {
  expect(formatarAliquota('0.046500')).toBe('4,65%');
  expect(formatarAliquota('0.015000')).toBe('1,50%');
  expect(formatarAliquota('0.001000')).toBe('0,10%');
});

// A virada de vigência exige duas datas conhecidas no mesmo mês/ano -- não dá
// para provar "sem new Date(iso)" com data relativa ao relógio do teste, e a
// asserção abaixo compara qual vigência foi escolhida, nunca a data em si.
test('vigenciaEmVigor com virada de mês, SEM new Date(iso)', () => {
  const vigencias = [{ vigencia_inicio: '2026-09-01', aliquota: 'setembro' }, { vigencia_inicio: '2026-10-01', aliquota: 'outubro' }];
  expect(vigenciaEmVigor(vigencias, '2026-09-30')?.aliquota).toBe('setembro');
  expect(vigenciaEmVigor(vigencias, '2026-10-01')?.aliquota).toBe('outubro');
  // A prova que pega o new Date: consulta bem no dia 1º devolve a vigência
  // daquele dia, e não null -- que é o que new Date('2026-09-01') em UTC-3 daria.
  expect(vigenciaEmVigor(vigencias, '2026-09-01')?.aliquota).toBe('setembro');
});

test('vigenciaEmVigor([]) e lista só com vigência futura devolvem null', () => {
  expect(vigenciaEmVigor([], HOJE)).toBeNull();
  const futura = [{ vigencia_inicio: maisDias(HOJE, 30) }];
  expect(vigenciaEmVigor(futura, HOJE)).toBeNull();
});
