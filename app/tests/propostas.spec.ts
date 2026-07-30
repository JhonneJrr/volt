// Bug 2 da Fase 21: a releitura do histórico descartava propostas cujo tipo não
// estava na allowlist (lembrar_fato/esquecer_fato ficaram de fora na Fase 4), e a
// regravação do array inteiro em seguida APAGAVA essas propostas do banco.
// Estes testes fixam o contrato novo: nada se perde na ida e volta.
import { test, expect } from 'playwright/test';
import { mensagemParaChat, propostasDe } from '../src/features/consultor/propostas';

const msg = (propostas: unknown[]) =>
  ({ id: 'm1', papel: 'assistant', conteudo: 'oi', propostas }) as never;

test('proposta de memoria sobrevive a releitura', () => {
  const chat = mensagemParaChat(
    msg([{ id: 'p1', tipo: 'lembrar_fato', dados: { conteudo: 'x' }, status: 'pendente' }]),
  );
  expect(chat.propostas).toHaveLength(1);
});

test('releitura seguida de regravacao nao perde a proposta de memoria', () => {
  const original = [
    { id: 'p1', tipo: 'transacao', dados: {}, status: 'pendente' },
    { id: 'p2', tipo: 'lembrar_fato', dados: { conteudo: 'ganho 8 mil' }, status: 'pendente' },
  ];
  const chat = mensagemParaChat(msg(original));
  expect(propostasDe(chat)).toHaveLength(2);
  expect(propostasDe(chat).map((p) => p.tipo)).toContain('lembrar_fato');
});

test('tipo desconhecido e preservado mas marcado', () => {
  const chat = mensagemParaChat(
    msg([{ id: 'p9', tipo: 'tipo_do_futuro', dados: {}, status: 'pendente' }]),
  );
  expect(chat.propostas?.[0]?.desconhecida).toBe(true);
  expect(propostasDe(chat)).toHaveLength(1);
});
