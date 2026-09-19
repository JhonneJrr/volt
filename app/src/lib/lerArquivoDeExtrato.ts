import { detectarCharsetOfx, lerOfx } from './ofx';
import type { LinhaDeExtrato } from './ofx';
import { lerExtratoCsv } from './extratoCsv';

/**
 * BYTES DO ARQUIVO → LINHAS DE EXTRATO, no navegador (T22, ruling R4; spec
 * §7). **Módulo puro**: recebe os bytes que a tela leu do `File` e nunca sobe
 * nada — extrato bancário é o dado mais sensível do produto, e só as baixas
 * CONFIRMADAS saem da máquina.
 *
 * - **OFX**: bytes → `detectarCharsetOfx` (lê o cabeçalho, que é ASCII nos
 *   dois formatos) → `TextDecoder` → `lerOfx`. Nada de adivinhar.
 * - **CSV**: CSV não tem cabeçalho de charset. Tenta **UTF-8 com `fatal:
 *   true`** e, se os bytes não forem UTF-8 válido, cai para
 *   **windows-1252**. Motivo: planilha e sistema de banco no Windows exportam
 *   em cp1252 com frequência, e decodificar esses bytes como UTF-8 SEM `fatal`
 *   trocaria todo acento por `�` em silêncio — a descrição entra corrompida
 *   na identidade sintética (`csv:`) e no desempate por descrição. Com `fatal`
 *   a falha é detectável; e o inverso não acontece: um cp1252 com acento quase
 *   nunca é UTF-8 válido por acaso (byte alto isolado é sequência inválida),
 *   enquanto um UTF-8 genuíno passa de primeira.
 */

export type FormatoDeExtrato = 'ofx' | 'csv';

export interface ExtratoLido {
  formato: FormatoDeExtrato;
  /** O rótulo de charset usado para decodificar — a tela não o mostra; o teste o confere. */
  charset: string;
  linhas: LinhaDeExtrato[];
}

/** O formato pela extensão do nome — o `accept=".ofx,.csv"` do input não é garantia. */
export function formatoPeloNome(nome: string): FormatoDeExtrato | null {
  const n = nome.trim().toLowerCase();
  if (n.endsWith('.ofx')) return 'ofx';
  if (n.endsWith('.csv')) return 'csv';
  return null;
}

/** CSV: UTF-8 estrito primeiro; bytes que não são UTF-8 válido caem para windows-1252. */
export function decodificarCsv(bytes: Uint8Array): { texto: string; charset: string } {
  try {
    return { texto: new TextDecoder('utf-8', { fatal: true }).decode(bytes), charset: 'utf-8' };
  } catch {
    return { texto: new TextDecoder('windows-1252').decode(bytes), charset: 'windows-1252' };
  }
}

/**
 * Lê o arquivo inteiro. `contaId` entra na identidade sintética do CSV
 * (`lerExtratoCsv`). Formato desconhecido ou arquivo malformado LANÇA com
 * mensagem de gente — a tela mostra, nunca uma lista vazia que parece
 * "nada a conciliar".
 */
export function lerArquivoDeExtrato(nome: string, bytes: Uint8Array, contaId: string): ExtratoLido {
  const formato = formatoPeloNome(nome);
  if (formato === null) {
    throw new Error('Este arquivo nao e OFX nem CSV. Exporte o extrato do banco em um desses formatos.');
  }
  if (formato === 'ofx') {
    const charset = detectarCharsetOfx(bytes);
    const texto = new TextDecoder(charset).decode(bytes);
    return { formato, charset, linhas: lerOfx(texto) };
  }
  const { texto, charset } = decodificarCsv(bytes);
  return { formato, charset, linhas: lerExtratoCsv(texto, contaId) };
}
