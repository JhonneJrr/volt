import { expect, test } from 'playwright/test';
import { traduzirErroDeFornecedor } from '../src/lib/services/fornecedoresErros';

/**
 * 12.3 -- o cadastro de fornecedores e CRUD direto (0068 bloco 8A), nao RPC:
 * os erros chegam CRUS, em ingles, do Postgres e do PostgREST. Os textos
 * abaixo sao os reais (o do 42501 e o que o `WITH CHECK` de policy levanta; o
 * do PGRST116 e o que o `.single()` devolve com zero linhas).
 */
test('I2: 42501 do WITH CHECK de policy vira frase de dominio em pt-BR', () => {
  const traduzida = traduzirErroDeFornecedor({
    code: '42501',
    message: 'new row violates row-level security policy for table "fornecedores"',
  });
  // ANCORA POSITIVA: a frase de dominio saiu...
  expect(traduzida).toBe('Você não tem permissão para cadastrar ou alterar fornecedores nesta empresa.');
  // ...e o ingles do Postgres nao vazou.
  expect(traduzida).not.toContain('row-level security');
});

test('I2: PGRST116 (update recortado pela RLS) vira frase de dominio em pt-BR', () => {
  const traduzida = traduzirErroDeFornecedor({
    code: 'PGRST116',
    message: 'Cannot coerce the result to a single JSON object',
  });
  expect(traduzida).toBe(
    'Este fornecedor não está ao seu alcance para alteração (sem permissão ou já removido).',
  );
  expect(traduzida).not.toContain('Cannot coerce');
});

test('23514 do nome vazio pede o nome; o resto cai na traducao generica de CRUD', () => {
  expect(traduzirErroDeFornecedor({
    code: '23514',
    message: 'new row for relation "fornecedores" violates check constraint "fornecedores_nome_nao_vazio"',
  })).toBe('Informe o nome do fornecedor.');
  // `mensagemDoBanco` (lib/onboarding.ts) -- a queda de rede em pt-BR.
  const rede = traduzirErroDeFornecedor({ message: 'TypeError: Failed to fetch' });
  expect(rede).toBe('Sem conexão com o servidor. Verifique sua internet.');
  expect(rede).not.toContain('Failed to fetch');
});
