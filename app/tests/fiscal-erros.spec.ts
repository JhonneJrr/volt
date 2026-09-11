import { expect, test } from 'playwright/test';
import { traduzirErroFiscal } from '../src/lib/services/fiscalErros';

/**
 * `traduzirErroFiscal` (fase Fiscal, setor 11, T7) -- achado da revisão: o
 * ramo `22023` não pode esconder as mensagens DINÂMICAS (as mais
 * instrutivas, com `%s` interpolado pela migration) atrás do texto
 * genérico. Este arquivo prova as DUAS metades: a tabela continua
 * traduzindo o que ela conhece (âncora positiva), e o que ela NÃO conhece
 * passa inteiro, cru, para a tela.
 */

test('22023 conhecido -- a tabela traduz para o texto da tela', () => {
  const erro = { code: '22023', message: 'a vigência não pode começar a mais de um ano no futuro' };
  expect(traduzirErroFiscal(erro)).toBe('A vigência não pode começar a mais de um ano no futuro.');
});

test('22023 DESCONHECIDO (mensagem dinâmica) -- passa CRU, nunca o texto genérico', () => {
  // Molde exato da guarda 13 de `calcular_tributos_da_fatura`
  // (0062_fiscal.sql:873-876, 946-956): mensagem instrutiva com `%s`
  // interpolado, que por ser dinâmica NUNCA vai ter chave na tabela fixa.
  const mensagemDinamica =
    'esta empresa ainda não tem parâmetros fiscais para 05/09/2026 — abra Perfil da empresa › Fiscal e informe o regime tributário antes de faturar';
  const erro = { code: '22023', message: mensagemDinamica };

  const traduzida = traduzirErroFiscal(erro);

  expect(traduzida).toBe(mensagemDinamica);
  expect(traduzida).not.toBe('Não foi possível salvar: verifique os dados informados.');
});

test('42501 -- a mensagem de alçada sai crua (nomeia o verbo que falta)', () => {
  const erro = {
    code: '42501',
    message: 'só quem tem a permissão de parametrização fiscal pode simular tributos',
  };
  expect(traduzirErroFiscal(erro)).toBe('só quem tem a permissão de parametrização fiscal pode simular tributos');
});

test('P0002 -- "empresa não encontrada" sai crua', () => {
  expect(traduzirErroFiscal({ code: 'P0002', message: 'empresa não encontrada' })).toBe('empresa não encontrada');
});

test('sem mensagem nenhuma -- cai no genérico, nunca em branco', () => {
  expect(traduzirErroFiscal({ code: '22023', message: '' })).toBe('Não foi possível salvar: verifique os dados informados.');
  expect(traduzirErroFiscal(null)).toBe('Não foi possível salvar agora. Tente de novo.');
});
