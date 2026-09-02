import { expect, test } from 'playwright/test';
import { gerarSenhaProvisoria } from '../../supabase/functions/criar-funcionario/senha';
import { SENHA_MIN_CARACTERES, senhaAtendePolitica } from '../src/features/auth/senhaPolitica';

test('a senha gerada passa na MESMA política que o servidor exige', () => {
  for (let i = 0; i < 200; i += 1) {
    const senha = gerarSenhaProvisoria();
    expect(senhaAtendePolitica(senha), `falhou em "${senha}"`).toBe(true);
    expect(senha.length).toBeGreaterThanOrEqual(SENHA_MIN_CARACTERES);
  }
});

test('a política aceita 6 caracteres com maiúscula, minúscula e número (ajuste de 02/09)', () => {
  expect(SENHA_MIN_CARACTERES).toBe(6);
  expect(senhaAtendePolitica('Abc123')).toBe(true);
  expect(senhaAtendePolitica('Abc12')).toBe(false);
  expect(senhaAtendePolitica('abc123')).toBe(false);
});

test('não usa caracteres que se confundem ao ditar por telefone', () => {
  const ambiguos = /[0O1lI]/;
  for (let i = 0; i < 200; i += 1) {
    expect(ambiguos.test(gerarSenhaProvisoria())).toBe(false);
  }
});

test('duas chamadas seguidas não repetem', () => {
  const vistas = new Set(Array.from({ length: 500 }, () => gerarSenhaProvisoria()));
  expect(vistas.size).toBe(500);
});
