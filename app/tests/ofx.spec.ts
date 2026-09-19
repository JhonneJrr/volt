import { expect, test } from 'playwright/test';
import { detectarCharsetOfx, lerOfx } from '../src/lib/ofx';

/**
 * Converte uma `string` JS para bytes "um caractere = um byte" (latin1),
 * simulando como um arquivo cp1252/latin1 chegaria em bytes crus -- os
 * codepoints usados nos testes (acentos comuns em pt-BR) coincidem em
 * latin1 e windows-1252.
 */
function paraBytesLatin1(texto: string): Uint8Array {
  const bytes = new Uint8Array(texto.length);
  for (let i = 0; i < texto.length; i++) bytes[i] = texto.charCodeAt(i) & 0xff;
  return bytes;
}

/**
 * 12.4 -- leitor de extrato OFX. As duas amostras sao do formato REAL: a 1.x
 * e SGML (cabecalho `OFXHEADER:100`, tags que nao fecham) e a 2.x e XML
 * (declaracao `<?xml`, tags fechadas, entidades). O terceiro caso e o FITID
 * repetido DENTRO do mesmo arquivo.
 */
const OFX_1X = `OFXHEADER:100
DATA:OFXSGML
VERSION:102
SECURITY:NONE
ENCODING:USASCII
CHARSET:1252
COMPRESSION:NONE
OLDFILEUID:NONE
NEWFILEUID:NONE

<OFX>
<BANKMSGSRSV1>
<STMTTRNRS>
<STMTRS>
<CURDEF>BRL
<BANKACCTFROM>
<BANKID>341
<ACCTID>12345-6
<ACCTTYPE>CHECKING
</BANKACCTFROM>
<BANKTRANLIST>
<DTSTART>20260901
<DTEND>20260930
<STMTTRN>
<TRNTYPE>CREDIT
<DTPOSTED>20260903120000[-3:BRT]
<TRNAMT>1500.00
<FITID>2026090300001
<MEMO>TED RECEBIDA CLIENTE ALFA
</STMTTRN>
<STMTTRN>
<TRNTYPE>DEBIT
<DTPOSTED>20260905
<TRNAMT>-249.90
<FITID>2026090500002
<MEMO>PAGAMENTO FORNECEDOR BETA
</STMTTRN>
</BANKTRANLIST>
</STMTRS>
</STMTTRNRS>
</BANKMSGSRSV1>
</OFX>`;

const OFX_2X = `<?xml version="1.0" encoding="UTF-8"?>
<?OFX OFXHEADER="200" VERSION="211" SECURITY="NONE" OLDFILEUID="NONE" NEWFILEUID="NONE"?>
<OFX>
  <BANKMSGSRSV1>
    <STMTTRNRS>
      <STMTRS>
        <BANKTRANLIST>
          <STMTTRN>
            <TRNTYPE>CREDIT</TRNTYPE>
            <DTPOSTED>20260910</DTPOSTED>
            <TRNAMT>980.55</TRNAMT>
            <FITID>2026091000007</FITID>
            <MEMO>PIX RECEBIDO ALFA &amp; BETA LTDA</MEMO>
          </STMTTRN>
          <STMTTRN>
            <TRNTYPE>DEBIT</TRNTYPE>
            <DTPOSTED>20260912</DTPOSTED>
            <TRNAMT>-45.00</TRNAMT>
            <FITID>2026091200008</FITID>
            <NAME>TARIFA MENSAL</NAME>
          </STMTTRN>
        </BANKTRANLIST>
      </STMTRS>
    </STMTTRNRS>
  </BANKMSGSRSV1>
</OFX>`;

test('12.4: OFX 1.x (SGML, tags que nao fecham) -- duas linhas, sinal e data corretos', () => {
  const linhas = lerOfx(OFX_1X);
  expect(linhas).toHaveLength(2);
  expect(linhas[0]).toEqual({
    fitid: '2026090300001',
    data: '2026-09-03',
    valor: 1500,
    descricao: 'TED RECEBIDA CLIENTE ALFA',
  });
  //  Saida do banco vem NEGATIVA, e o sinal e preservado -- e ele que casa com
  // titulo do tipo `saida` na conciliacao (T19).
  expect(linhas[1].valor).toBe(-249.9);
  expect(linhas[1].data).toBe('2026-09-05');
});

test('12.4: OFX 2.x (XML) -- mesma saida, com entidade decodificada e `NAME` no lugar de `MEMO`', () => {
  const linhas = lerOfx(OFX_2X);
  expect(linhas).toHaveLength(2);
  expect(linhas[0].descricao).toBe('PIX RECEBIDO ALFA & BETA LTDA');
  expect(linhas[0].fitid).toBe('2026091000007');
  //  `NAME` e a alternativa do padrao quando nao ha `MEMO`.
  expect(linhas[1].descricao).toBe('TARIFA MENSAL');
  expect(linhas[1].valor).toBe(-45);
});

test('12.4: FITID repetido DENTRO do arquivo -- a primeira ocorrencia vence, a segunda cai', () => {
  const comRepetido = OFX_1X.replace('2026090500002', '2026090300001');
  //  ANCORA POSITIVA: sem a troca sao duas linhas...
  expect(lerOfx(OFX_1X)).toHaveLength(2);
  //  ...e com o FITID repetido sobra UMA, a primeira.
  const linhas = lerOfx(comRepetido);
  expect(linhas).toHaveLength(1);
  expect(linhas[0].valor).toBe(1500);
});

test('12.4: decimal com virgula (banco que foge do padrao) e lido igual', () => {
  const linhas = lerOfx(OFX_1X.replace('<TRNAMT>1500.00', '<TRNAMT>1500,00'));
  expect(linhas[0].valor).toBe(1500);
});

test('12.4: transacao SEM FITID e recusada com mensagem de dominio, nunca ignorada', () => {
  const semFitid = OFX_1X.replace('<FITID>2026090300001\n', '');
  expect(() => lerOfx(semFitid)).toThrow(/FITID/i);
});

test('12.4: arquivo que nao e extrato e recusado com mensagem de dominio', () => {
  expect(() => lerOfx('isto aqui nao e um OFX')).toThrow(/extrato/i);
});

//  --- Casos exigidos pelo ruling do orquestrador (regua do banco real) ---

test('12.4: DTPOSTED com fuso entre colchetes perto da virada do dia -- o DIA LOCAL do banco nao muda, nunca vira UTC', () => {
  //  21h30 do dia 15, em -3. Se o leitor convertesse para UTC (00h30 do dia
  //  16), a data do lancamento mudaria de dia -- o que a regra do dono proibe
  //  explicitamente. ANCORA POSITIVA: a mesma transacao SEM colchete de fuso
  //  (2a transacao do OFX_1X) ja prova que a data pura de 8 digitos funciona;
  //  este teste prova que a hora+fuso tambem nao desloca o dia.
  const comHoraNoLimite = OFX_1X.replace(
    '<DTPOSTED>20260903120000[-3:BRT]',
    '<DTPOSTED>20260915213000[-3:BRT]',
  );
  const linhas = lerOfx(comHoraNoLimite);
  expect(linhas[0].data).toBe('2026-09-15');
});

test('12.4: DTPOSTED sem hora (so os 8 digitos AAAAMMDD) e lido igual a com hora', () => {
  //  ANCORA POSITIVA: a 1a transacao do OFX_1X tem hora+fuso e da 2026-09-03;
  //  esta, so com a data, tem que dar o mesmo tipo de resultado (2026-09-05,
  //  que ja e o caso da 2a transacao do proprio OFX_1X).
  const linhas = lerOfx(OFX_1X);
  expect(linhas[1].data).toBe('2026-09-05');
});

test('12.4: cabecalho CHARSET:1252 com acento no MEMO -- texto ja decodificado passa intacto (quem decodifica bytes e a tela, nao esta funcao)', () => {
  //  A funcao recebe `string` (JS, sempre UTF-16 internamente). Simulamos o
  //  texto EXATAMENTE como chegaria apos a tela decodificar os bytes cp1252
  //  do cabecalho `CHARSET:1252` -- ou seja, ja com os acentos corretos. Esta
  //  funcao nao deve mexer nisso (nem estragar, nem "consertar").
  const comAcento = OFX_1X.replace('TED RECEBIDA CLIENTE ALFA', 'PAGAMENTO CARTAO CONTA CORRENTE ATE 15/09 - JOAO D\'AVILA');
  const linhas = lerOfx(comAcento);
  expect(linhas[0].descricao).toBe("PAGAMENTO CARTAO CONTA CORRENTE ATE 15/09 - JOAO D'AVILA");

  const comAcentoReal = OFX_1X.replace('TED RECEBIDA CLIENTE ALFA', 'PAGAMENTO CARTÃO ATÉ 15/09 - JOÃO');
  const linhasComAcentoReal = lerOfx(comAcentoReal);
  //  ANCORA: o acento chega intacto -- nunca vira '?' ou caractere de
  //  substituicao (U+FFFD), o que aconteceria se esta funcao tentasse
  //  redecodificar ou normalizar bytes por conta propria.
  expect(linhasComAcentoReal[0].descricao).toBe('PAGAMENTO CARTÃO ATÉ 15/09 - JOÃO');
  expect(linhasComAcentoReal[0].descricao).not.toContain('�');
});

test('12.4: TRNAMT no formato BR completo (ponto de milhar + virgula decimal) nunca vira 1.5', () => {
  const linhas = lerOfx(OFX_1X.replace('<TRNAMT>1500.00', '<TRNAMT>1.500,00'));
  //  ANCORA POSITIVA: o teste de virgula simples (sem ponto de milhar) ja
  //  prova 1500,00 -> 1500; este prova que o ponto de milhar nao quebra isso
  //  nem faz o valor virar 1.5 (o bug classico de tratar '.' como decimal).
  expect(linhas[0].valor).toBe(1500);
});

test('12.4: tag SGML sem fechamento seguida por outra tag NA MESMA LINHA (sem quebra de linha entre elas)', () => {
  const linhaUnica = `OFXHEADER:100
DATA:OFXSGML
VERSION:102

<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKTRANLIST><STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20260901<TRNAMT>10.00<FITID>Z1<MEMO>ABC DEF<NAME>NAO USAR</STMTTRN></BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;
  const linhas = lerOfx(linhaUnica);
  expect(linhas).toHaveLength(1);
  //  MEMO tem que parar no '<' de NAME, mesmo sem quebra de linha -- e MEMO
  // vence NAME quando os dois existem.
  expect(linhas[0].descricao).toBe('ABC DEF');
  expect(linhas[0].fitid).toBe('Z1');
});

test('12.4: tag vazia (MEMO sem conteudo, sem NAME) -- descricao fica string vazia, nunca quebra a leitura', () => {
  const semMemo = OFX_1X.replace('<MEMO>TED RECEBIDA CLIENTE ALFA', '<MEMO>');
  //  ANCORA POSITIVA: a outra transacao do mesmo arquivo continua com MEMO
  //  preenchido, entao a leitura em si nao quebrou.
  const linhas = lerOfx(semMemo);
  expect(linhas).toHaveLength(2);
  expect(linhas[0].descricao).toBe('');
  expect(linhas[1].descricao).toBe('PAGAMENTO FORNECEDOR BETA');
});

test('12.4: arquivo com mais de uma conta (dois STMTRS) e recusado com mensagem de dominio', () => {
  const duasContas = `OFXHEADER:100
DATA:OFXSGML
VERSION:102

<OFX>
<BANKMSGSRSV1>
<STMTTRNRS>
<STMTRS>
<CURDEF>BRL
<BANKACCTFROM>
<BANKID>341
<ACCTID>111
<ACCTTYPE>CHECKING
</BANKACCTFROM>
<BANKTRANLIST>
<STMTTRN>
<TRNTYPE>CREDIT
<DTPOSTED>20260901
<TRNAMT>100.00
<FITID>A1
<MEMO>CONTA UM
</STMTTRN>
</BANKTRANLIST>
</STMTRS>
</STMTTRNRS>
<STMTTRNRS>
<STMTRS>
<CURDEF>BRL
<BANKACCTFROM>
<BANKID>341
<ACCTID>222
<ACCTTYPE>CHECKING
</BANKACCTFROM>
<BANKTRANLIST>
<STMTTRN>
<TRNTYPE>CREDIT
<DTPOSTED>20260902
<TRNAMT>200.00
<FITID>A2
<MEMO>CONTA DOIS
</STMTTRN>
</BANKTRANLIST>
</STMTRS>
</STMTTRNRS>
</BANKMSGSRSV1>
</OFX>`;
  //  ANCORA POSITIVA: OFX_1X, com UMA conta so, le normalmente (primeiro
  //  teste do arquivo). Aqui, com DUAS, tem que recusar.
  expect(() => lerOfx(duasContas)).toThrow(/conta/i);
});

test('12.4: extrato de cartao (CCSTMTRS) e lido como as demais transacoes', () => {
  const cartao = `<?xml version="1.0" encoding="UTF-8"?>
<?OFX OFXHEADER="200" VERSION="211" SECURITY="NONE"?>
<OFX>
  <CREDITCARDMSGSRSV1>
    <CCSTMTTRNRS>
      <CCSTMTRS>
        <BANKTRANLIST>
          <STMTTRN>
            <TRNTYPE>DEBIT</TRNTYPE>
            <DTPOSTED>20260908</DTPOSTED>
            <TRNAMT>-120.30</TRNAMT>
            <FITID>CC001</FITID>
            <MEMO>COMPRA CARTAO LOJA X</MEMO>
          </STMTTRN>
        </BANKTRANLIST>
      </CCSTMTRS>
    </CCSTMTTRNRS>
  </CREDITCARDMSGSRSV1>
</OFX>`;
  const linhas = lerOfx(cartao);
  expect(linhas).toHaveLength(1);
  expect(linhas[0]).toEqual({
    fitid: 'CC001',
    data: '2026-09-08',
    valor: -120.3,
    descricao: 'COMPRA CARTAO LOJA X',
  });
});

//  --- Rodada de conserto 1 (revisao) ---

test('12.4: TRNAMT com os dois separadores -- o que aparece POR ULTIMO e o decimal, nao importa se e BR ou US', () => {
  //  ANCORA POSITIVA: com SO um separador (ponto), o comportamento historico
  //  continua -- ja provado no teste "OFX 1.x" acima (1500.00 -> 1500).
  expect(lerOfx(OFX_1X.replace('<TRNAMT>1500.00', '<TRNAMT>1,500.00')).at(0)?.valor).toBe(1500);
  expect(lerOfx(OFX_1X.replace('<TRNAMT>1500.00', '<TRNAMT>1.500,00')).at(0)?.valor).toBe(1500);
  expect(lerOfx(OFX_1X.replace('<TRNAMT>-249.90', '<TRNAMT>-1.234,56')).at(1)?.valor).toBe(-1234.56);
  expect(lerOfx(OFX_1X.replace('<TRNAMT>-249.90', '<TRNAMT>-1,234.56')).at(1)?.valor).toBe(-1234.56);
});

test('12.4: TRNAMT em formato impossivel (separador decimal repetido) e recusado com mensagem de dominio', () => {
  //  ANCORA POSITIVA: o mesmo arquivo, sem a troca, le normalmente (teste
  //  logo acima).
  expect(() => lerOfx(OFX_1X.replace('<TRNAMT>1500.00', '<TRNAMT>1.500.00,00,0'))).toThrow(
    /formato impossível/i,
  );
});

test('12.4: "-0.00" normaliza para 0 (nunca -0)', () => {
  const linhas = lerOfx(OFX_1X.replace('<TRNAMT>1500.00', '<TRNAMT>-0.00'));
  //  ANCORA POSITIVA: Object.is distingue 0 de -0 (0 === -0 e' true, mas
  //  Object.is(0,-0) e' false) -- se a funcao nao normalizasse, este teste
  //  passaria em toBe(0) mas falharia aqui.
  expect(Object.is(linhas[0].valor, 0)).toBe(true);
  expect(Object.is(linhas[0].valor, -0)).toBe(false);
});

test('12.4: DTPOSTED com dia que nao existe no mes (20260231, fevereiro nao tem 31 dias) e recusado', () => {
  const comDataImpossivel = OFX_1X.replace('<DTPOSTED>20260903120000[-3:BRT]', '<DTPOSTED>20260231');
  expect(() => lerOfx(comDataImpossivel)).toThrow(/dia inválido/i);
});

test('12.4: 29/02 de ano bissexto (20280229) e aceito -- ancora positiva do teste de calendario acima', () => {
  const comBissexto = OFX_1X.replace('<DTPOSTED>20260903120000[-3:BRT]', '<DTPOSTED>20280229');
  const linhas = lerOfx(comBissexto);
  expect(linhas[0].data).toBe('2028-02-29');
});

test('12.4: DTPOSTED com mes invalido (13) e recusado', () => {
  const comMesInvalido = OFX_1X.replace('<DTPOSTED>20260903120000[-3:BRT]', '<DTPOSTED>20261303');
  expect(() => lerOfx(comMesInvalido)).toThrow(/mês inválido/i);
});

test('12.4: detectarCharsetOfx -- 1.x: CHARSET:1252 diz windows-1252, CHARSET:UTF-8 diz utf-8, CHARSET:NONE cai no default seguro windows-1252', () => {
  //  ANCORA: o proprio OFX_1X (CHARSET:1252 explicito no cabecalho).
  expect(detectarCharsetOfx(paraBytesLatin1(OFX_1X))).toBe('windows-1252');

  const semCharset = OFX_1X.replace('CHARSET:1252', 'CHARSET:NONE');
  expect(detectarCharsetOfx(paraBytesLatin1(semCharset))).toBe('windows-1252');

  const utf8 = OFX_1X.replace('CHARSET:1252', 'CHARSET:UTF-8');
  expect(detectarCharsetOfx(paraBytesLatin1(utf8))).toBe('utf-8');
});

test('12.4: detectarCharsetOfx -- 2.x le a declaracao <?xml ... encoding=...?>', () => {
  //  ANCORA: OFX_2X ja declara encoding="UTF-8".
  expect(detectarCharsetOfx(paraBytesLatin1(OFX_2X))).toBe('utf-8');

  const iso = OFX_2X.replace('encoding="UTF-8"', 'encoding="ISO-8859-1"');
  expect(detectarCharsetOfx(paraBytesLatin1(iso))).toBe('iso-8859-1');
});

test('12.4: charset ponta-a-ponta -- bytes cp1252 com acento no MEMO, decodificados com o rotulo de detectarCharsetOfx, chegam certos em lerOfx', () => {
  const comAcento = OFX_1X.replace('TED RECEBIDA CLIENTE ALFA', 'PAGAMENTO CARTÃO ATÉ 15/09 - JOÃO');
  const bytes = paraBytesLatin1(comAcento);

  const rotulo = detectarCharsetOfx(bytes);
  expect(rotulo).toBe('windows-1252');

  const decodificado = new TextDecoder(rotulo).decode(bytes);
  const linhas = lerOfx(decodificado);
  expect(linhas[0].descricao).toBe('PAGAMENTO CARTÃO ATÉ 15/09 - JOÃO');
  //  ANCORA: nunca vira caractere de substituicao.
  expect(linhas[0].descricao).not.toContain('�');
});
