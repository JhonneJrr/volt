/**
 * A cola entre `criarHooksCrud({ avisos })` e o store — spec §3.3. Funções
 * puras com emissor injetado: a prova de que SEM `avisos` nada é emitido é o
 * contrato de "o lado pessoal não muda um byte" (aceite 3).
 */
import { expect, test } from 'playwright/test';
import { avisarErroDe, avisarSucessoDe, type Emissor } from '../src/lib/hooks/avisosDeCrud';

function emissorFalso() {
  const chamadas: { tipo: 'sucesso' | 'erro'; texto: string }[] = [];
  const emissor: Emissor = {
    sucesso: (texto) => {
      chamadas.push({ tipo: 'sucesso', texto });
      return 'id';
    },
    erro: (texto) => {
      chamadas.push({ tipo: 'erro', texto });
      return 'id';
    },
  };
  return { emissor, chamadas };
}

test('com avisos declarados, cada operacao emite o SEU texto de sucesso', () => {
  const { emissor, chamadas } = emissorFalso();
  const avisos = { criar: 'Conta criada', atualizar: 'Conta atualizada', remover: 'Conta removida' };
  avisarSucessoDe(avisos, 'criar', emissor);
  avisarSucessoDe(avisos, 'atualizar', emissor);
  avisarSucessoDe(avisos, 'remover', emissor);
  expect(chamadas).toEqual([
    { tipo: 'sucesso', texto: 'Conta criada' },
    { tipo: 'sucesso', texto: 'Conta atualizada' },
    { tipo: 'sucesso', texto: 'Conta removida' },
  ]);
});

test('operacao sem texto declarado nao emite sucesso; mas o erro sai se `avisos` existe', () => {
  const { emissor, chamadas } = emissorFalso();
  const avisos = { criar: 'Orçamento salvo' }; // só criar
  avisarSucessoDe(avisos, 'remover', emissor);
  expect(chamadas).toEqual([]);
  avisarErroDe(avisos, 'criar', { code: '42501', message: 'permission denied' }, emissor);
  expect(chamadas).toEqual([{ tipo: 'erro', texto: 'permission denied' }]);
});

test('erro passa por mensagemDoBanco: rede vira texto em PT, corpo vazio vira o fallback', () => {
  const { emissor, chamadas } = emissorFalso();
  avisarErroDe({ criar: 'x' }, 'criar', new TypeError('Failed to fetch'), emissor);
  avisarErroDe({ criar: 'x' }, 'criar', {}, emissor);
  expect(chamadas.map((c) => c.texto)).toEqual([
    'Sem conexão com o servidor. Verifique sua internet.',
    'Não foi possível salvar agora. Tente de novo.',
  ]);
});

test('SEM `avisos` (undefined) nada e emitido — nem sucesso, nem erro', () => {
  const { emissor, chamadas } = emissorFalso();
  avisarSucessoDe(undefined, 'criar', emissor);
  avisarSucessoDe(undefined, 'atualizar', emissor);
  avisarSucessoDe(undefined, 'remover', emissor);
  avisarErroDe(undefined, 'criar', new Error('qualquer coisa'), emissor);
  expect(chamadas).toEqual([]);
});

test('com `erroDeSalvarInline`: erro de criar/atualizar NAO emite toast, e o de remover CONTINUA emitindo', () => {
  const { emissor, chamadas } = emissorFalso();
  const avisos = {
    criar: 'Cliente criado',
    atualizar: 'Cliente salvo',
    remover: 'Cliente apagado',
    erroDeSalvarInline: true,
  };
  avisarErroDe(avisos, 'criar', { code: '42501', message: 'sem permissao' }, emissor);
  avisarErroDe(avisos, 'atualizar', { code: '42501', message: 'sem permissao' }, emissor);
  expect(chamadas).toEqual([]); // âncora: nenhum toast de erro de salvar saiu.
  avisarErroDe(avisos, 'remover', { code: '42501', message: 'sem permissao' }, emissor);
  expect(chamadas).toEqual([{ tipo: 'erro', texto: 'sem permissao' }]); // âncora positiva: apagar continua emitindo.
});
