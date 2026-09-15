import { expect, test } from 'playwright/test';
import { traduzirErroDeSuporte } from '../src/lib/services/suporteErros';

/**
 * `traduzirErroDeSuporte` (fase Suporte, setor 8, T7) -- as RPCs da 0064
 * levantam `22023`/`55000`/`42501`/`P0002` com mensagem já pronta para
 * humano (molde de `traduzirErroFiscal`). Este arquivo prova as QUATRO
 * famílias: mensagem pronta sai crua, corrida (`40001`) e colisão de
 * numeração (`23505`) têm texto próprio, e ausência de mensagem cai no
 * genérico -- nunca em branco.
 */

test('22023 com mensagem pronta -- sai crua (a RPC já escreve para humano)', () => {
  const erro = { code: '22023', message: 'o chamado precisa de um título' };
  expect(traduzirErroDeSuporte(erro)).toBe('o chamado precisa de um título');
});

test('22023 -- as DUAS mensagens novas da revisao final (contato inativo na homologacao, periodo depois do fim do contrato) saem cruas', () => {
  //  Consegue ficar vermelha? Sim: se o tradutor passar a usar tabela fixa sem
  // estas chaves, cairia no generico. Os literais sao os de `0064_suporte.sql`
  // (`c_inativo` de homologar_chamado, `c_pos_fim` de fechar_periodo_de_horas).
  const inativo = 'o contato escolhido está inativo -- quem homologa precisa responder pelo cliente hoje';
  const posFim = 'este período começa depois do fim do contrato -- não há o que fechar';
  expect(traduzirErroDeSuporte({ code: '22023', message: inativo })).toBe(inativo);
  expect(traduzirErroDeSuporte({ code: '22023', message: posFim })).toBe(posFim);
});

test('P0002 -- a MESMA mensagem para "não encontrado" e "de outra empresa" sai crua', () => {
  // Molde exato de `chamado_para_escrita`/`apontamento_para_escrita`: a
  // doutrina do oráculo (determinação 3) faz as duas causas responderem com
  // o mesmo texto -- o tradutor não distingue, só repassa.
  expect(traduzirErroDeSuporte({ code: 'P0002', message: 'chamado não encontrado' })).toBe('chamado não encontrado');
});

test('42501 -- a mensagem de alçada sai crua (nomeia o que falta)', () => {
  const erro = { code: '42501', message: 'você não tem alçada para esta ação neste chamado' };
  expect(traduzirErroDeSuporte(erro)).toBe('você não tem alçada para esta ação neste chamado');
});

test('55000 -- transição fora do desenho sai crua', () => {
  expect(traduzirErroDeSuporte({ code: '55000', message: 'só se resolve chamado em atendimento' })).toBe(
    'só se resolve chamado em atendimento',
  );
});

test('40001 -- corrida: "tente de novo", nunca "dados errados"', () => {
  const traduzida = traduzirErroDeSuporte({ code: '40001', message: 'serialization_failure' });
  expect(traduzida).toBe('Alguém mexeu nisto agora há pouco. Tente de novo.');
  expect(traduzida).not.toContain('serialization_failure');
});

test('23505 -- colisão na numeração de abertura: mensagem própria de retentativa', () => {
  expect(traduzirErroDeSuporte({ code: '23505', message: 'duplicate key value violates unique constraint' })).toBe(
    'Outro chamado foi aberto no mesmo instante. Tente de novo.',
  );
});

test('código desconhecido com mensagem -- ainda devolve a mensagem crua', () => {
  expect(traduzirErroDeSuporte({ code: '23001', message: 'algo específico do banco' })).toBe('algo específico do banco');
});

test('sem mensagem nenhuma -- cai no genérico, nunca em branco', () => {
  expect(traduzirErroDeSuporte({ code: '22023', message: '' })).toBe('Não foi possível concluir agora. Tente de novo.');
  expect(traduzirErroDeSuporte(null)).toBe('Não foi possível concluir agora. Tente de novo.');
});
