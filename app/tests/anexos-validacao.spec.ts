/**
 * `lib/anexosValidacao.ts` — a lógica PURA de `lib/services/anexos.ts`
 * (Task 4, Onda A, spec §5 decisão f), testada sem rede e sem o cliente
 * Supabase.
 *
 * Por que separado de `services/anexos.ts`: aquele arquivo importa
 * `lib/supabase.ts`, que lança na hora do `import` se
 * `VITE_SUPABASE_URL`/`VITE_SUPABASE_ANON_KEY` não existirem — e elas só
 * existem via `import.meta.env`, que é um global do bundle do VITE. O
 * projeto `unit` do Playwright roda em Node puro (sem Vite), então qualquer
 * módulo que importe `lib/supabase.ts`, direto ou transitivamente, quebra o
 * `import` aqui. `anexosValidacao.ts` não importa `lib/supabase.ts` —
 * exatamente por isto é testável neste projeto.
 *
 * O que este arquivo NÃO prova: o upload/PATCH/remoção de verdade contra o
 * Storage (`subirNota`/`removerNota`) — isso exigiria ou o bucket real (que
 * não existe em produção enquanto o gate do dono não abre, ver o relatório
 * da Task 4) ou um teste de BROWSER com a rede do Storage mockada, que por
 * sua vez precisaria de um caminho de UI que CHAME essas funções — e esta
 * task degradada não tem nenhum (o clipe fica desabilitado). Ver
 * `visual-empresa/anexo-nota.spec.ts` para a prova do estado degradado da UI.
 */
import { expect, test } from 'playwright/test';
import {
  montarCaminhoAnexo,
  NOME_MAXIMO_CARACTERES,
  sanitizarNomeArquivo,
  TAMANHO_MAXIMO_BYTES,
  validarArquivo,
} from '../src/lib/anexosValidacao';

test('sanitizarNomeArquivo troca todo caractere fora de [a-zA-Z0-9._-] por "_"', () => {
  expect(sanitizarNomeArquivo('nota fiscal (1).pdf')).toBe('nota_fiscal__1_.pdf');
  expect(sanitizarNomeArquivo('nota-fiscal_2026.08.png')).toBe('nota-fiscal_2026.08.png'); // já limpo, sem mudança
  expect(sanitizarNomeArquivo('recibo com acentuação é.jpg')).toBe('recibo_com_acentua__o__.jpg');
});

test('sanitizarNomeArquivo corta em 80 caracteres', () => {
  const nomeLongo = `${'a'.repeat(100)}.pdf`;
  const resultado = sanitizarNomeArquivo(nomeLongo);
  expect(resultado.length).toBe(NOME_MAXIMO_CARACTERES);
  expect(resultado).toBe('a'.repeat(NOME_MAXIMO_CARACTERES));
});

test('validarArquivo aceita PDF', () => {
  expect(validarArquivo({ size: 1024, type: 'application/pdf' })).toBeNull();
});

test('validarArquivo aceita qualquer imagem', () => {
  expect(validarArquivo({ size: 1024, type: 'image/png' })).toBeNull();
  expect(validarArquivo({ size: 1024, type: 'image/jpeg' })).toBeNull();
  expect(validarArquivo({ size: 1024, type: 'image/heic' })).toBeNull();
});

test('validarArquivo recusa tipo fora de PDF/imagem, com mensagem pt-BR, ANTES de qualquer rede', () => {
  const motivo = validarArquivo({ size: 1024, type: 'video/mp4' });
  expect(motivo).not.toBeNull();
  expect(motivo).toContain('PDF ou uma imagem');
});

test('validarArquivo recusa arquivo maior que 10 MB, com mensagem pt-BR', () => {
  const motivo = validarArquivo({ size: TAMANHO_MAXIMO_BYTES + 1, type: 'application/pdf' });
  expect(motivo).not.toBeNull();
  expect(motivo).toContain('10 MB');
});

test('validarArquivo aceita exatamente o teto de 10 MB', () => {
  expect(validarArquivo({ size: TAMANHO_MAXIMO_BYTES, type: 'application/pdf' })).toBeNull();
});

test('montarCaminhoAnexo compõe <espaco>/<transacao>/<nome-sanitizado> — 1ª pasta é o espaço, a que a policy compara', () => {
  const caminho = montarCaminhoAnexo('espaco-abc', 'transacao-123', 'nota do fornecedor.pdf');
  expect(caminho).toBe('espaco-abc/transacao-123/nota_do_fornecedor.pdf');
  expect(caminho.split('/')[0]).toBe('espaco-abc');
});
