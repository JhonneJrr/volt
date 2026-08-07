/**
 * Paridade entre as DUAS cópias do validador de documento.
 *
 * O app valida CPF/CNPJ em `app/src/lib/documento.ts` (para a UX: máscara e
 * erro na hora) e as Edge Functions validam de novo em
 * `supabase/functions/_shared/documento.ts` (porque o cliente é território do
 * usuário — sem o DV no servidor, um `curl` com lixo faz a function gastar
 * cinco chamadas de API pública, e o rate limit dessas APIs é do IP do
 * Supabase, compartilhado por todos).
 *
 * Duas cópias que podem divergir são uma armadilha silenciosa: o app aceitaria
 * um documento que a function recusa (ou o contrário) e ninguém saberia.
 * Este arquivo é o arame de tropeço — ele NÃO reimplementa o cálculo, ele
 * afirma que os dois módulos concordam em todo caso, incluindo os difíceis
 * (CNPJ alfanumérico da IN RFB 2.229/2024, repetidos, tamanho errado).
 *
 * A prova de que o cálculo em si está certo mora em `documento.spec.ts`, que
 * gera DVs de forma independente. Aqui a pergunta é outra: "são iguais?".
 */
import { test, expect } from 'playwright/test';
import { validarCNPJ as cnpjApp, validarCPF as cpfApp } from '../src/lib/documento';
import {
  normalizarDocumento as normalizarServidor,
  validarCNPJ as cnpjServidor,
  validarCPF as cpfServidor,
} from '../../supabase/functions/_shared/documento';

/** CPFs reais de teste + lixo. O esperado vem do módulo do app, já provado. */
const CASOS_CPF = [
  '529.982.247-25',
  '52998224725',
  '111.444.777-35',
  '11144477735',
  '123.456.789-09',
  '12345678909',
  '00000000000',
  '11111111111',
  '99999999999',
  '529.982.247-24',
  '5299822472',
  '529982247250',
  'ABCDEFGHIJK',
  '',
  '   ',
];

/** CNPJs numéricos legados + alfanuméricos + lixo. */
const CASOS_CNPJ = [
  '45.543.915/0001-81', // Carrefour
  '45543915000181',
  '00.000.000/0001-91', // Banco do Brasil
  '00000000000191',
  '33.000.167/0001-01', // Petrobras
  '33000167000101',
  '12ABC34501DE35', // alfanumérico da própria IN RFB (exemplo oficial)
  '12.ABC.345/01DE-35',
  '12abc34501de35', // caixa baixa: a normalização tem de maiuscular
  '11111111111111',
  '00000000000000',
  '45543915000182', // DV trocado
  '12ABC34501DE36', // DV trocado no alfanumérico
  '12ABC34501DEA5', // letra num dos DVs: proibido
  '4554391500018',
  '455439150001811',
  '',
];

test('validarCPF: servidor e app dão o MESMO veredito em todo caso', () => {
  for (const caso of CASOS_CPF) {
    expect(cpfServidor(caso), `CPF divergente entre as cópias: ${JSON.stringify(caso)}`).toBe(
      cpfApp(caso),
    );
  }
});

test('validarCNPJ: servidor e app dão o MESMO veredito em todo caso', () => {
  for (const caso of CASOS_CNPJ) {
    expect(cnpjServidor(caso), `CNPJ divergente entre as cópias: ${JSON.stringify(caso)}`).toBe(
      cnpjApp(caso),
    );
  }
});

test('a bateria de paridade não é vazia dos dois lados (senão o teste passaria à toa)', () => {
  // Um arame de tropeço que só vê `false` não protege nada: se alguém trocasse
  // o validador do servidor por `() => false`, os dois testes acima continuariam
  // passando se a bateria só tivesse documento inválido. Este afirma que há
  // caso VÁLIDO e caso INVÁLIDO na bateria.
  expect(CASOS_CPF.filter(cpfServidor).length).toBeGreaterThan(0);
  expect(CASOS_CPF.filter((c) => !cpfServidor(c)).length).toBeGreaterThan(0);
  expect(CASOS_CNPJ.filter(cnpjServidor).length).toBeGreaterThan(0);
  expect(CASOS_CNPJ.filter((c) => !cnpjServidor(c)).length).toBeGreaterThan(0);
  // E que o alfanumérico realmente passa — é a regra nova (vigente 31/07/2026)
  // e a que mais teria motivo para se perder numa cópia.
  expect(cnpjServidor('12ABC34501DE35')).toBe(true);
});

test('normalizarDocumento do servidor tira máscara e maiuscula', () => {
  expect(normalizarServidor('12.abc.345/01de-35')).toBe('12ABC34501DE35');
  expect(normalizarServidor('529.982.247-25')).toBe('52998224725');
  expect(normalizarServidor('  45 543 915 / 0001 - 81 ')).toBe('45543915000181');
});
