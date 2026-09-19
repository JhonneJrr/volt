import { expect, test } from 'playwright/test';
import { decodificarCsv, formatoPeloNome, lerArquivoDeExtrato } from '../src/lib/lerArquivoDeExtrato';

/**
 * BYTES -> LINHAS, no navegador (T22, ruling R4). O que importa provar aqui e
 * a DECODIFICACAO: o leitor de OFX e o de CSV tem os proprios testes
 * (`ofx.spec.ts`, `extrato-csv.spec.ts`).
 */

const CSV_CABECALHO = 'data;descricao;valor\n';

test('CSV em UTF-8 fica UTF-8 -- o acento chega inteiro', () => {
  const bytes = new TextEncoder().encode(`${CSV_CABECALHO}2026-09-10;Manutenção;-300,00\n`);
  const r = lerArquivoDeExtrato('extrato.csv', bytes, 'c1');
  expect(r.charset).toBe('utf-8');
  expect(r.linhas).toHaveLength(1);
  expect(r.linhas[0].descricao).toBe('Manutenção');
});

test('CSV em windows-1252 cai para windows-1252 -- nunca vira "�" em silencio', () => {
  // "Manutenção" em cp1252: ç = 0xE7, ã = 0xE3 -- bytes altos isolados, UTF-8 invalido.
  const texto = `${CSV_CABECALHO}2026-09-10;Manutenção;-300,00\n`;
  const bytes = Uint8Array.from([...texto].map((c) => c.charCodeAt(0)));
  // ANCORA: esses bytes NAO sao UTF-8 valido (e por isso o fallback existe).
  expect(() => new TextDecoder('utf-8', { fatal: true }).decode(bytes)).toThrow();
  const { charset, texto: lido } = decodificarCsv(bytes);
  expect(charset).toBe('windows-1252');
  expect(lido).toContain('Manutenção');
  expect(lido).not.toContain('�');
  const r = lerArquivoDeExtrato('EXTRATO.CSV', bytes, 'c1');
  expect(r.linhas[0].descricao).toBe('Manutenção');
});

test('OFX usa o charset do cabecalho (CHARSET:1252), nao o palpite', () => {
  const ofx =
    'OFXHEADER:100\nDATA:OFXSGML\nVERSION:102\nENCODING:USASCII\nCHARSET:1252\n\n' +
    '<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKTRANLIST>' +
    '<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20260910<TRNAMT>-300.00<FITID>FIT-001<MEMO>Manutenção</STMTTRN>' +
    '</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>';
  const bytes = Uint8Array.from([...ofx].map((c) => c.charCodeAt(0)));
  const r = lerArquivoDeExtrato('extrato.ofx', bytes, 'c1');
  expect(r.formato).toBe('ofx');
  expect(r.charset).toBe('windows-1252');
  expect(r.linhas).toEqual([{ fitid: 'FIT-001', data: '2026-09-10', valor: -300, descricao: 'Manutenção' }]);
});

test('extensao desconhecida LANCA com mensagem de gente -- nunca lista vazia', () => {
  expect(formatoPeloNome('extrato.ofx')).toBe('ofx');
  expect(formatoPeloNome('extrato.txt')).toBeNull();
  expect(() => lerArquivoDeExtrato('extrato.pdf', new Uint8Array([1, 2]), 'c1')).toThrow(/não é OFX nem CSV/);
});
