import { expect, test } from 'playwright/test';
import { conciliar, type TituloConciliavel } from '../src/lib/conciliar';
import type { LinhaDeExtrato } from '../src/lib/ofx';

/**
 * 12.4 -- a regra de casamento. Valor EXATO em centavos, sinal, janela de 30
 * dias, `exata` so ate 3 dias e sem empate. Descricao NAO casa: so desempata.
 * A segunda metade prova as quatro sondas do orquestrador (valor toleravel,
 * descricao como filtro, titulo reaproveitado, dia calculado com `Date`) e a
 * aritmetica de dias de calendario, sem fuso.
 */
function linha(p: Partial<LinhaDeExtrato> = {}): LinhaDeExtrato {
  return { fitid: 'F1', data: '2026-09-10', valor: 1000, descricao: 'TED CLIENTE ALFA', ...p };
}
function titulo(p: Partial<TituloConciliavel> = {}): TituloConciliavel {
  return { id: 'T1', tipo: 'entrada', data: '2026-09-10', saldo: 1000, descricao: 'Cliente Alfa', ...p };
}

test('12.4: mesmo valor e mesma data -- confianca `exata`', () => {
  const [s] = conciliar([linha()], [titulo()]);
  expect(s.transacaoId).toBe('T1');
  expect(s.confianca).toBe('exata');
});

test('12.4: dentro de 3 dias ainda e `exata`; no quarto dia vira `provavel`', () => {
  const tres = conciliar([linha({ data: '2026-09-13' })], [titulo()])[0];
  expect(tres.confianca).toBe('exata');
  const quatro = conciliar([linha({ data: '2026-09-14' })], [titulo()])[0];
  //  ANCORA POSITIVA: continua casando com o mesmo titulo...
  expect(quatro.transacaoId).toBe('T1');
  // ...so que com confianca menor.
  expect(quatro.confianca).toBe('provavel');
});

test('12.4: fora da janela de 30 dias nao casa com ninguem', () => {
  const s = conciliar([linha({ data: '2026-10-15' })], [titulo()])[0];
  //  ANCORA POSITIVA: dentro da janela o MESMO par casa.
  expect(conciliar([linha({ data: '2026-10-09' })], [titulo()])[0].transacaoId).toBe('T1');
  expect(s.transacaoId).toBeNull();
  expect(s.confianca).toBe('nenhuma');
});

test('12.4: um centavo de diferenca NAO casa -- nao ha tolerancia de valor', () => {
  //  ANCORA POSITIVA: com o valor igual, casa.
  expect(conciliar([linha({ valor: 1000 })], [titulo()])[0].confianca).toBe('exata');
  const s = conciliar([linha({ valor: 1000.01 })], [titulo()])[0];
  expect(s.transacaoId).toBeNull();
  expect(s.confianca).toBe('nenhuma');
});

test('12.4: o SINAL manda -- saida do banco nao casa com titulo a receber', () => {
  const s = conciliar([linha({ valor: -1000 })], [titulo({ tipo: 'entrada' })])[0];
  expect(s.transacaoId).toBeNull();
  //  ANCORA POSITIVA: com o titulo do tipo certo, a MESMA linha casa.
  expect(conciliar([linha({ valor: -1000 })], [titulo({ tipo: 'saida' })])[0].confianca).toBe('exata');
});

test('12.4: valor ZERO na linha nunca casa com titulo nenhum', () => {
  const s = conciliar([linha({ valor: 0 })], [titulo()])[0];
  expect(s.transacaoId).toBeNull();
  expect(s.confianca).toBe('nenhuma');
  //  ANCORA POSITIVA: com valor diferente de zero, a MESMA configuracao casa.
  expect(conciliar([linha({ valor: 1000 })], [titulo()])[0].transacaoId).toBe('T1');
});

test('12.4: EMPATE na mesma distancia vira `provavel`, e o desempate e a descricao contida', () => {
  const alfa = titulo({ id: 'T-alfa', descricao: 'Cliente Alfa' });
  const beta = titulo({ id: 'T-beta', descricao: 'Cliente Beta' });
  const s = conciliar([linha({ descricao: 'TED CLIENTE ALFA' })], [beta, alfa])[0];
  expect(s.transacaoId).toBe('T-alfa');
  //  Empate na data => a confianca CAI, mesmo tendo escolhido um.
  expect(s.confianca).toBe('provavel');
});

test('12.4: descricao TOTALMENTE diferente ainda casa -- descricao so desempata, nunca filtra', () => {
  const s = conciliar([linha({ descricao: 'PIX RECEBIDO MARIA SILVA' })], [titulo({ descricao: 'Aluguel loja 2' })])[0];
  //  ANCORA embutida na propria asercao: se descricao fosse criterio de
  // casamento, este par (textos sem nenhuma relacao) nao casaria.
  expect(s.transacaoId).toBe('T1');
  expect(s.confianca).toBe('exata');
});

test('12.4: um titulo e sugerido no maximo UMA vez', () => {
  const linhas = [
    linha({ fitid: 'F1', data: '2026-09-10' }),
    linha({ fitid: 'F2', data: '2026-09-11' }),
  ];
  const s = conciliar(linhas, [titulo()]);
  expect(s).toHaveLength(2);
  //  A primeira linha (ordem `(data, fitid)`) leva o titulo...
  expect(s[0].transacaoId).toBe('T1');
  // ...e a segunda fica sem par, em vez de baixar o mesmo titulo duas vezes.
  expect(s[1].transacaoId).toBeNull();
  expect(s[1].confianca).toBe('nenhuma');
});

test('12.4: a saida tem uma sugestao POR LINHA, na ordem em que o extrato chegou', () => {
  const linhas = [linha({ fitid: 'F2', data: '2026-09-11' }), linha({ fitid: 'F1', data: '2026-09-10' })];
  const s = conciliar(linhas, [titulo()]);
  expect(s.map((x) => x.linha.fitid)).toEqual(['F2', 'F1']);
  //  A ordem de PROCESSAMENTO e `(data, fitid)`: quem leva o titulo e a F1.
  expect(s[1].transacaoId).toBe('T1');
});

test('12.4: a escolha gulosa pode deixar um casamento pior que o otimo global -- e o design, nao bug', () => {
  //  Documentado no docblock de `conciliar`: a funcao processa linha por
  // linha, pela ordem `(data, fitid)`, e cada linha leva o candidato mais
  // proximo NA HORA -- sem olhar se outra linha, processada depois,
  // dependeria justamente desse titulo. Este teste prova o caso concreto:
  // existe um casamento alternativo que casaria as DUAS linhas, e a funcao
  // nao o encontra -- de proposito, para o resultado ser reproduzivel.
  const t1 = titulo({ id: 'T1', data: '2026-09-10' });
  const t2 = titulo({ id: 'T2', data: '2026-09-12' });
  const x = linha({ fitid: 'FX', data: '2026-09-12' }); // 0 dia de T2, 2 dias de T1
  const y = linha({ fitid: 'FY', data: '2026-10-11' }); // 29 dias de T2, 31 dias de T1 (fora da janela)

  const s = conciliar([x, y], [t1, t2]);
  // X leva o titulo mais proximo (T2) -- escolha correta PARA X, sozinha.
  expect(s[0].transacaoId).toBe('T2');
  expect(s[0].confianca).toBe('exata');
  // Y fica sem par: seu unico candidato possivel (T2) ja foi levado por X, e
  // T1 esta fora da janela de 30 dias PARA Y (31 dias).
  expect(s[1].transacaoId).toBeNull();
  expect(s[1].confianca).toBe('nenhuma');

  //  ANCORA -- prova que existia, sim, um casamento que teria casado as DUAS
  // linhas: X sozinha com T1 casa (T1 esta dentro da janela dela)...
  expect(conciliar([x], [t1])[0].transacaoId).toBe('T1');
  // ...e Y sozinha com T2 tambem casa. O par global (X-T1, Y-T2) casaria as
  // duas; a escolha gulosa (X-T2, Y-nada) casa so uma. Comportamento
  // documentado, nao bug -- ninguem deve "consertar" isto sem decisao nova.
  expect(conciliar([y], [t2])[0].transacaoId).toBe('T2');
});

//  --- dias de CALENDARIO, sem fuso (ruling 1 do orquestrador) ---

test('12.4 (ruling 1): virada de MES -- 31/08 para 01/09 e 1 dia, `exata`', () => {
  const t = titulo({ data: '2026-08-31' });
  const s = conciliar([linha({ data: '2026-09-01' })], [t])[0];
  expect(s.transacaoId).toBe('T1');
  expect(s.confianca).toBe('exata');
});

test('12.4 (ruling 1): virada de ANO -- 31/12 para 01/01 e 1 dia, `exata`', () => {
  const t = titulo({ data: '2026-12-31' });
  const s = conciliar([linha({ data: '2027-01-01' })], [t])[0];
  expect(s.transacaoId).toBe('T1');
  expect(s.confianca).toBe('exata');
});

test('12.4 (ruling 1): ano bissexto -- 28/02/2028 para 01/03/2028 e 2 dias, `exata`', () => {
  //  2028 e bissexto (fevereiro tem 29 dias): 28 -> 29 -> 01/03, 2 dias.
  // Uma conta que assumisse fevereiro sempre com 28 dias erraria por 1 dia.
  const t = titulo({ data: '2028-02-28' });
  const s = conciliar([linha({ data: '2028-03-01' })], [t])[0];
  expect(s.transacaoId).toBe('T1');
  expect(s.confianca).toBe('exata');
});
