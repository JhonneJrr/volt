import { expect, test } from 'playwright/test';
import { lerExtratoCsv } from '../src/lib/extratoCsv';

/**
 * 12.4 -- leitor de extrato CSV. O CSV brasileiro real varia em tres eixos ao
 * mesmo tempo: separador `;` ou `,`, decimal com virgula, e data pt-BR. Este
 * arquivo prova os tres, mais a IDENTIDADE SINTETICA (prefixo `csv:`) e a
 * repeticao legitima dentro do arquivo -- e, na segunda metade, os rulings
 * do orquestrador (R2: identidade estavel entre encodings; R3: regua do CSV
 * real de banco BR; R4: erro de dominio citando a linha, nunca lista vazia
 * silenciosa).
 */
const CONTA = '11111111-1111-1111-1111-111111111111';

const PONTO_E_VIRGULA = `Data;Descricao;Valor
03/09/2026;TED RECEBIDA CLIENTE ALFA;1.500,00
05/09/2026;PAGAMENTO FORNECEDOR BETA;-249,90`;

const VIRGULA = `Data,Description,Amount
2026-09-03,"ALFA, LTDA - TED",1500.00
2026-09-05,TARIFA,-45.00`;

test('12.4: separador `;`, decimal com virgula e data pt-BR', () => {
  const linhas = lerExtratoCsv(PONTO_E_VIRGULA, CONTA);
  expect(linhas).toHaveLength(2);
  expect(linhas[0].data).toBe('2026-09-03');
  expect(linhas[0].valor).toBe(1500);
  expect(linhas[1].valor).toBe(-249.9);
});

test('12.4: separador `,`, aspas com virgula dentro e data ISO', () => {
  const linhas = lerExtratoCsv(VIRGULA, CONTA);
  expect(linhas).toHaveLength(2);
  //  A virgula DENTRO das aspas nao parte a coluna.
  expect(linhas[0].descricao).toBe('ALFA, LTDA - TED');
  expect(linhas[0].valor).toBe(1500);
});

test('12.4: a identidade leva prefixo `csv:` e a conta, a data, o valor em centavos e a descricao normalizada', () => {
  const linhas = lerExtratoCsv(PONTO_E_VIRGULA, CONTA);
  expect(linhas[0].fitid).toBe(`csv:${CONTA}:2026-09-03:150000:ted-recebida-cliente-alfa`);
  //  ANCORA POSITIVA: ela e MESMO diferente da do OFX (que nunca tem `:`
  // nem prefixo) -- e por isso as duas convivem na mesma coluna.
  expect(linhas[0].fitid.startsWith('csv:')).toBe(true);
});

test('12.4: reimportar o MESMO arquivo produz as MESMAS identidades (a dedup do banco funciona)', () => {
  const primeira = lerExtratoCsv(PONTO_E_VIRGULA, CONTA);
  const segunda = lerExtratoCsv(PONTO_E_VIRGULA, CONTA);
  expect(segunda.map((l) => l.fitid)).toEqual(primeira.map((l) => l.fitid));
});

test('12.4: conta diferente muda a identidade -- a mesma linha em duas contas nao colide', () => {
  const outra = lerExtratoCsv(PONTO_E_VIRGULA, '22222222-2222-2222-2222-222222222222');
  expect(outra[0].fitid).not.toBe(lerExtratoCsv(PONTO_E_VIRGULA, CONTA)[0].fitid);
  // ANCORA POSITIVA: as duas foram lidas de verdade.
  expect(outra[0].valor).toBe(1500);
});

test('12.4: duas linhas IDENTICAS no mesmo arquivo -- as duas sobrevivem, a segunda com sufixo #2', () => {
  const comRepetida = `${PONTO_E_VIRGULA}\n05/09/2026;PAGAMENTO FORNECEDOR BETA;-249,90`;
  const linhas = lerExtratoCsv(comRepetida, CONTA);
  expect(linhas).toHaveLength(3);
  expect(linhas[1].fitid).toBe(linhas[2].fitid.replace('#2', ''));
  expect(linhas[2].fitid.endsWith('#2')).toBe(true);
});

test('12.4: arquivo sem coluna de valor e recusado com mensagem de dominio', () => {
  expect(() => lerExtratoCsv('Data;Descricao\n03/09/2026;ALGO', CONTA)).toThrow(/valor/i);
});

test('12.4: data invalida e recusada citando a LINHA, nunca ignorada em silencio', () => {
  const ruim = 'Data;Descricao;Valor\n31/31/2026;ALGO;10,00';
  expect(() => lerExtratoCsv(ruim, CONTA)).toThrow(/linha 2/i);
});

//  --- R2: identidade estavel entre encodings (o mesmo arquivo pode chegar
//  em cp1252, com acento certo, ou re-exportado sem acento por outro
//  sistema) ---

test('12.4 (R2): "TED RECEBIDA JOSE" com e sem acento geram a MESMA identidade -- DE PROPOSITO', () => {
  const comAcento = 'Data;Descricao;Valor\n03/09/2026;TED RECEBIDA JOSÉ;10,00';
  const semAcento = 'Data;Descricao;Valor\n03/09/2026;TED RECEBIDA JOSE;10,00';
  const linhaComAcento = lerExtratoCsv(comAcento, CONTA)[0];
  const linhaSemAcento = lerExtratoCsv(semAcento, CONTA)[0];
  expect(linhaComAcento.fitid).toBe(linhaSemAcento.fitid);
  //  ANCORA POSITIVA: a DESCRICAO (campo devolvido pra tela) continua
  //  guardando o acento como veio -- so a IDENTIDADE (fitid) e normalizada;
  //  duas descricoes de fato diferentes ainda geram fitids diferentes.
  expect(linhaComAcento.descricao).toBe('TED RECEBIDA JOSÉ');
  const outraCoisa = lerExtratoCsv('Data;Descricao;Valor\n03/09/2026;PIX RECEBIDO MARIA;10,00', CONTA)[0];
  expect(outraCoisa.fitid).not.toBe(linhaComAcento.fitid);
});

//  --- R3: a regua do CSV real de banco brasileiro ---

test('12.4 (R3): BOM UTF-8 no inicio do arquivo nao quebra a leitura do cabecalho', () => {
  const comBom = `﻿${PONTO_E_VIRGULA}`;
  const linhas = lerExtratoCsv(comBom, CONTA);
  expect(linhas).toHaveLength(2);
  //  ANCORA POSITIVA: sem o BOM, o mesmo conteudo ja da a mesma leitura --
  //  prova que o BOM em si e o unico fator em jogo aqui.
  expect(linhas[0].valor).toBe(lerExtratoCsv(PONTO_E_VIRGULA, CONTA)[0].valor);
});

test('12.4 (R3): linhas vazias no fim do arquivo sao ignoradas, nao viram lancamento invalido', () => {
  const comLinhasVazias = `${PONTO_E_VIRGULA}\n\n\n`;
  const linhas = lerExtratoCsv(comLinhasVazias, CONTA);
  expect(linhas).toHaveLength(2);
  //  ANCORA POSITIVA: e o mesmo resultado do arquivo sem as linhas vazias.
  expect(linhas).toEqual(lerExtratoCsv(PONTO_E_VIRGULA, CONTA));
});

test('12.4 (R3): quebra de linha CRLF e lida igual a LF', () => {
  const comCrlf = PONTO_E_VIRGULA.split('\n').join('\r\n');
  const linhas = lerExtratoCsv(comCrlf, CONTA);
  expect(linhas).toHaveLength(2);
  //  ANCORA POSITIVA: mesmo conteudo, mesmo resultado -- so a quebra de linha
  //  mudou.
  expect(linhas).toEqual(lerExtratoCsv(PONTO_E_VIRGULA, CONTA));
});

test('12.4 (R3): cabecalho com acento ("Historico", "Descricao", "Data do lancamento") e reconhecido', () => {
  const comAcento = `Data do Lançamento;Histórico;Valor
03/09/2026;TARIFA MENSAL;-45,00`;
  const linhas = lerExtratoCsv(comAcento, CONTA);
  expect(linhas).toHaveLength(1);
  expect(linhas[0].data).toBe('2026-09-03');
  expect(linhas[0].descricao).toBe('TARIFA MENSAL');
  //  ANCORA POSITIVA: o sinal negativo do valor tambem foi lido certo --
  //  prova que a linha inteira foi interpretada, nao so a data.
  expect(linhas[0].valor).toBe(-45);
});

test('12.4 (R3): colunas separadas "Debito"/"Credito" no lugar de "Valor" -- debito negativo, credito positivo', () => {
  const debitoECredito = `Data;Descricao;Debito;Credito
03/09/2026;TED RECEBIDA CLIENTE ALFA;;1500,00
05/09/2026;PAGAMENTO FORNECEDOR BETA;249,90;`;
  const linhas = lerExtratoCsv(debitoECredito, CONTA);
  expect(linhas).toHaveLength(2);
  expect(linhas[0].valor).toBe(1500);
  expect(linhas[1].valor).toBe(-249.9);
  //  ANCORA POSITIVA: a identidade tambem sai correta (mesmo valor em
  //  centavos do formato de coluna unica, no teste do topo do arquivo).
  expect(linhas[0].fitid).toBe(`csv:${CONTA}:2026-09-03:150000:ted-recebida-cliente-alfa`);
});

test('12.4 (R3): linha com Debito E Credito preenchidos ao mesmo tempo e erro de dominio', () => {
  const ambigua = `Data;Descricao;Debito;Credito
03/09/2026;LANCAMENTO ESTRANHO;100,00;50,00`;
  expect(() => lerExtratoCsv(ambigua, CONTA)).toThrow(/linha 2/i);
  //  ANCORA POSITIVA: a mesma estrutura de colunas, com so UM dos dois
  //  preenchido, le normalmente (teste acima).
  const ok = `Data;Descricao;Debito;Credito
03/09/2026;LANCAMENTO OK;100,00;`;
  expect(lerExtratoCsv(ok, CONTA)).toHaveLength(1);
});

test('12.4 (R3): linha "SALDO ANTERIOR"/"SALDO DO DIA" sem valor de transacao e ignorada, nao vira lancamento nem erro', () => {
  const comSaldo = `Data;Descricao;Debito;Credito
01/09/2026;SALDO ANTERIOR;;
03/09/2026;TED RECEBIDA CLIENTE ALFA;;1500,00
30/09/2026;SALDO DO DIA;;`;
  const linhas = lerExtratoCsv(comSaldo, CONTA);
  //  ANCORA POSITIVA: sobra so a transacao real -- as duas linhas de saldo
  //  nao viram lancamento, mas tambem nao quebram a leitura do arquivo
  //  (se quebrassem, este `lerExtratoCsv` teria lancado erro em vez de
  //  devolver uma lista).
  expect(linhas).toHaveLength(1);
  expect(linhas[0].descricao).toBe('TED RECEBIDA CLIENTE ALFA');
});

//  --- R4: erro de dominio citando a linha, nunca lista vazia silenciosa ---

test('12.4 (R4): valor invalido (texto que nao e numero) e recusado citando a LINHA', () => {
  const ruim = 'Data;Descricao;Valor\n03/09/2026;ALGO;abc';
  expect(() => lerExtratoCsv(ruim, CONTA)).toThrow(/linha 2/i);
  //  ANCORA POSITIVA: a mesma estrutura com um valor valido le normalmente.
  const ok = 'Data;Descricao;Valor\n03/09/2026;ALGO;10,00';
  expect(lerExtratoCsv(ok, CONTA)).toHaveLength(1);
});

test('12.4 (R4): celula de valor EM BRANCO (sem ser linha de saldo) e recusada, nunca vira "zero reais" em silencio', () => {
  const branco = 'Data;Descricao;Valor\n03/09/2026;LANCAMENTO SEM VALOR;';
  expect(() => lerExtratoCsv(branco, CONTA)).toThrow(/linha 2/i);
  //  ANCORA POSITIVA: a mesma linha com "0,00" explicito e aceita como
  //  transacao legitima de valor zero -- a recusa e so para AUSENCIA.
  const zero = 'Data;Descricao;Valor\n03/09/2026;LANCAMENTO ZERADO;0,00';
  expect(lerExtratoCsv(zero, CONTA)[0].valor).toBe(0);
});

//  --- Rodada 1 (revisao): tokenizador unico (campo + registro na mesma
//  passada) e estabilidade de CONJUNTO do sufixo #n sob reordenacao ---

test('12.4 (rodada 1): celula entre aspas com quebra de linha (\\n) dentro e UMA celula, nao duas linhas', () => {
  const comQuebraDeLinha = 'Data;Descricao;Valor\n03/09/2026;"TED RECEBIDA\nCLIENTE ALFA";1500,00';
  const linhas = lerExtratoCsv(comQuebraDeLinha, CONTA);
  expect(linhas).toHaveLength(1);
  expect(linhas[0].descricao).toBe('TED RECEBIDA\nCLIENTE ALFA');
  //  ANCORA POSITIVA: valor e data da MESMA linha tambem foram lidos --
  //  prova que a celula com quebra nao "vazou" nem confundiu as colunas
  //  seguintes (o bug antigo dava `Valor invalido na linha 2: ""`).
  expect(linhas[0].valor).toBe(1500);
  expect(linhas[0].data).toBe('2026-09-03');
});

test('12.4 (rodada 1): numeracao de linha FISICA sobrevive a um registro com quebra dentro de aspas', () => {
  //  O registro com a celula multi-linha ocupa as linhas fisicas 2 E 3; o
  //  proximo registro (linha invalida) comeca na linha fisica 4 -- NAO na
  //  linha 3, que seria o resultado errado de contar por INDICE de registro
  //  em vez de linha fisica.
  const comLinhaRuimDepois =
    'Data;Descricao;Valor\n03/09/2026;"TED RECEBIDA\nCLIENTE ALFA";1500,00\n31/31/2026;ALGO;10,00';
  expect(() => lerExtratoCsv(comLinhaRuimDepois, CONTA)).toThrow(/linha 4/i);
  //  ANCORA POSITIVA: sem a linha ruim no final, o mesmo arquivo (so com o
  //  registro multi-linha) le normalmente -- prova que o erro vem mesmo da
  //  terceira linha de dados, nao de um efeito colateral da celula com
  //  quebra.
  expect(lerExtratoCsv('Data;Descricao;Valor\n03/09/2026;"TED RECEBIDA\nCLIENTE ALFA";1500,00', CONTA)).toHaveLength(
    1,
  );
});

test('12.4 (rodada 1): celula entre aspas com quebra de linha CRLF (\\r\\n) dentro tambem e UMA celula', () => {
  const comCrlfDentro = 'Data;Descricao;Valor\r\n03/09/2026;"TED RECEBIDA\r\nCLIENTE ALFA";1500,00';
  const linhas = lerExtratoCsv(comCrlfDentro, CONTA);
  expect(linhas).toHaveLength(1);
  expect(linhas[0].descricao).toBe('TED RECEBIDA\r\nCLIENTE ALFA');
  //  ANCORA POSITIVA: mesmo valor/data do teste de \n simples acima -- prova
  //  que so a forma da quebra (CRLF em vez de LF) mudou, nao o resultado.
  expect(linhas[0].valor).toBe(1500);
  expect(linhas[0].data).toBe('2026-09-03');
});

test('12.4 (rodada 1): aspas que abrem e NUNCA fecham sao erro de dominio citando a linha', () => {
  const semFechar = 'Data;Descricao;Valor\n03/09/2026;"TED RECEBIDA SEM FECHAR;1500,00';
  expect(() => lerExtratoCsv(semFechar, CONTA)).toThrow(/linha 2/i);
  //  ANCORA POSITIVA: a mesma linha com a aspa fechada direito le normalmente.
  const comFechar = 'Data;Descricao;Valor\n03/09/2026;"TED RECEBIDA COM FECHAR";1500,00';
  expect(lerExtratoCsv(comFechar, CONTA)).toHaveLength(1);
});

test('12.4 (rodada 1): detector de separador ignora virgulas DENTRO de aspas no cabecalho', () => {
  //  4 virgulas dentro da coluna extra entre aspas, contra so 3 ponto-e-
  //  virgulas reais -- uma contagem ingenua (sem respeitar aspas) escolheria
  //  `,` errado; o detector precisa ignorar o que esta dentro das aspas.
  const cabecalhoComAspasEVirgulas =
    'Data;Descricao;"Coluna, extra, com, virgulas";Valor\n03/09/2026;ALGO;bagunca;10,00';
  const linhas = lerExtratoCsv(cabecalhoComAspasEVirgulas, CONTA);
  expect(linhas).toHaveLength(1);
  expect(linhas[0].valor).toBe(10);
  //  ANCORA POSITIVA: se o separador tivesse sido detectado como `,`, a
  //  celula de data teria virado "03/09/2026;ALGO;bagunca;10" inteira e
  //  `dataDoCsv` teria recusado antes de chegar aqui.
  expect(linhas[0].data).toBe('2026-09-03');
});

test('12.4 (rodada 1): duas linhas identicas reordenadas geram o MESMO CONJUNTO de fitids -- reordenar nao perde nem duplica baixa', () => {
  const original = `${PONTO_E_VIRGULA}\n05/09/2026;PAGAMENTO FORNECEDOR BETA;-249,90`;
  //  As DUAS copias de "PAGAMENTO FORNECEDOR BETA" continuam juntas (caso
  //  real: banco reexportando o mesmo periodo), mas a linha da ALFA foi
  //  movida do topo para o fim -- a ORDEM RELATIVA entre o grupo BETA e o
  //  grupo ALFA mudou.
  const reordenado = `Data;Descricao;Valor
05/09/2026;PAGAMENTO FORNECEDOR BETA;-249,90
05/09/2026;PAGAMENTO FORNECEDOR BETA;-249,90
03/09/2026;TED RECEBIDA CLIENTE ALFA;1.500,00`;
  const linhasOriginal = lerExtratoCsv(original, CONTA);
  const linhasReordenado = lerExtratoCsv(reordenado, CONTA);
  const conjuntoOriginal = [...linhasOriginal.map((l) => l.fitid)].sort();
  const conjuntoReordenado = [...linhasReordenado.map((l) => l.fitid)].sort();
  expect(conjuntoReordenado).toEqual(conjuntoOriginal);
  //  🔴 M4 da revisao final: a ancora daqui era `conjuntoReordenado.length`
  //  contra `linhasReordenado.length` -- e `conjunto` E o `map` das linhas, os
  //  dois tamanhos sao o MESMO numero por construcao e a assercao nunca podia
  //  falhar. A colisao de FITID que ela dizia pegar so aparece no conjunto de
  //  valores UNICOS: duas linhas identicas que recebessem o mesmo fitid
  //  virariam UMA baixa so, e e isso que este `Set` mede.
  expect(new Set(conjuntoReordenado).size).toBe(linhasReordenado.length);
  expect(new Set(conjuntoOriginal).size).toBe(linhasOriginal.length);
  //  E as duas linhas identicas do arquivo de fato geram fitids DIFERENTES
  //  (senao o `Set` acima teria tamanho 2 e o teste nao provaria nada).
  const daBeta = linhasReordenado.filter((l) => l.descricao.includes('BETA')).map((l) => l.fitid);
  expect(daBeta).toHaveLength(2);
  expect(daBeta[0]).not.toBe(daBeta[1]);
  expect(linhasReordenado).toHaveLength(3);
});
