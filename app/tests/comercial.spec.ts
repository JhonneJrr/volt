import { expect, test } from 'playwright/test';
import {
  ESTAGIOS,
  agruparPorEstagio,
  oportunidadeAberta,
  rotuloDoEstagio,
  totalDoFunil,
} from '../src/lib/comercial';

/**
 * A conta do funil comercial (fase 1 de Comercial, `4.2` / `4.7`). Tudo em
 * centavos inteiros -- regra dura do CLAUDE.md, e e o que faz a soma bater com
 * o `numeric` exato do Postgres.
 */

test('a ordem de ESTAGIOS e o contrato de apresentacao, e ela espelha o enum da 0052', () => {
  expect([...ESTAGIOS]).toEqual(['lead', 'qualificado', 'proposta', 'ganho', 'perdido']);
  // Cinco rotulos, nao vazios e distintos entre si.
  const rotulos = ESTAGIOS.map(rotuloDoEstagio);
  expect(rotulos).toEqual(['Lead', 'Qualificado', 'Proposta', 'Ganho', 'Perdido']);
  expect(new Set(rotulos).size).toBe(5);
});

test('aberta = ainda no funil; ganho e perdido saem -- e os tres abertos continuam abertos', () => {
  expect(oportunidadeAberta('lead')).toBe(true);
  expect(oportunidadeAberta('qualificado')).toBe(true);
  expect(oportunidadeAberta('proposta')).toBe(true);
  // Os negativos, com as tres ancoras positivas acima na MESMA prova.
  expect(oportunidadeAberta('ganho')).toBe(false);
  expect(oportunidadeAberta('perdido')).toBe(false);
});

test('totalDoFunil soma em centavos: 0,07 x3 da exato, e ganho/perdido ficam de fora', () => {
  // 0.07 + 0.07 + 0.07 em float da 0.21000000000000002. Em centavos, 7+7+7=21.
  const r = totalDoFunil([
    { estagio: 'lead', valor_estimado: 0.07 },
    { estagio: 'qualificado', valor_estimado: 0.07 },
    { estagio: 'proposta', valor_estimado: 0.07 },
    { estagio: 'ganho', valor_estimado: 999 },
    { estagio: 'perdido', valor_estimado: 888 },
  ]);
  expect(r.abertasCent).toBe(21);
  // Ancora positiva do lado da contagem: sao TRES abertas, nao cinco nem zero.
  expect(r.quantidadeAbertas).toBe(3);
});

test('funil vazio: zero e zero', () => {
  const r = totalDoFunil([]);
  expect(r.abertasCent).toBe(0);
  expect(r.quantidadeAbertas).toBe(0);
});

test('agruparPorEstagio mantem o grupo VAZIO na lista -- e os cheios com subtotal certo', () => {
  const grupos = agruparPorEstagio([
    { estagio: 'lead', valor_estimado: 100, titulo: 'A' },
    { estagio: 'lead', valor_estimado: 250.5, titulo: 'B' },
    { estagio: 'ganho', valor_estimado: 1000, titulo: 'C' },
  ]);

  // Cinco grupos, na ordem de ESTAGIOS -- o funil mostra o buraco.
  expect(grupos.map((g) => g.estagio)).toEqual(['lead', 'qualificado', 'proposta', 'ganho', 'perdido']);

  // Ancora positiva: os grupos CHEIOS estao certos.
  const lead = grupos[0];
  expect(lead.itens.map((i) => i.titulo)).toEqual(['A', 'B']);
  expect(lead.totalCent).toBe(35_050);
  const ganho = grupos[3];
  expect(ganho.itens).toHaveLength(1);
  expect(ganho.totalCent).toBe(100_000);

  // E so entao o negativo: "qualificado" continua na lista, vazio.
  const qualificado = grupos[1];
  expect(qualificado.itens).toHaveLength(0);
  expect(qualificado.totalCent).toBe(0);
});
