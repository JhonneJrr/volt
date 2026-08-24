/**
 * Regras PURAS de validação/sanitização do anexo de nota fiscal (Onda A,
 * "planilha viva", Task 4, spec §5 decisão f). Vivem separadas de
 * `services/anexos.ts` de propósito: aquele arquivo importa `supabase`
 * (`lib/supabase.ts`), que EXIGE `VITE_SUPABASE_URL`/`VITE_SUPABASE_ANON_KEY`
 * já no import — via `import.meta.env`, que só existe dentro do bundle do
 * Vite. O projeto `unit` do Playwright roda em Node puro (sem Vite), então
 * `import.meta.env` fica vazio ali e qualquer módulo que importe
 * `lib/supabase.ts`, direta ou transitivamente, lança na hora do `import`
 * (é por isso que NENHUM teste `unit` deste projeto importa `lib/supabase.ts`
 * hoje — ver `filtroTransacoes.ts`, que resolve o mesmo problema para os
 * filtros de transação injetando um query-builder em vez de importar o
 * cliente). Isolar a validação aqui é o que permite testar a lógica de
 * `anexos.ts` sem rede e sem as env vars do Supabase.
 */

/** 10 MB — mesmo teto que o Step 3 do brief da Task 4 pede. */
export const TAMANHO_MAXIMO_BYTES = 10 * 1024 * 1024;

/** Nome do arquivo sanitizado nunca passa disto — mesmo teto do brief. */
export const NOME_MAXIMO_CARACTERES = 80;

const CARACTERE_INVALIDO = /[^a-zA-Z0-9._-]/g;

/**
 * Troca todo caractere fora de `[a-zA-Z0-9._-]` por `_` e corta em
 * {@link NOME_MAXIMO_CARACTERES} — o nome vira parte do CAMINHO do objeto no
 * Storage (`<espaco>/<transacao>/<nome>`), então não pode carregar `/`,
 * espaço, acento nem nada que confunda a URL do bucket.
 */
export function sanitizarNomeArquivo(nome: string): string {
  return nome.replace(CARACTERE_INVALIDO, '_').slice(0, NOME_MAXIMO_CARACTERES);
}

/** PDF ou qualquer imagem — o que dá para tirar foto/print de uma nota fiscal. */
function tipoAceito(tipo: string): boolean {
  return tipo === 'application/pdf' || tipo.startsWith('image/');
}

/**
 * Valida ANTES de qualquer chamada de rede (Step 3 do brief: "recusar antes
 * da rede com mensagem pt-BR"). Devolve a mensagem de recusa em pt-BR, ou
 * `null` quando o arquivo pode seguir para o upload.
 */
export function validarArquivo(arquivo: { size: number; type: string }): string | null {
  if (!tipoAceito(arquivo.type)) {
    return 'Só é possível anexar um PDF ou uma imagem (foto ou print da nota).';
  }
  if (arquivo.size > TAMANHO_MAXIMO_BYTES) {
    return 'Arquivo maior que 10 MB — reduza o tamanho e tente de novo.';
  }
  return null;
}

/**
 * `<espaco_id>/<transacao_id>/<nome-sanitizado>` — a primeira pasta é o
 * espaço, e é ela que a policy `notas_*` (SQL do brief da Task 4) compara com
 * `espacos_meus()`.
 */
export function montarCaminhoAnexo(espacoId: string, transacaoId: string, nomeArquivo: string): string {
  return `${espacoId}/${transacaoId}/${sanitizarNomeArquivo(nomeArquivo)}`;
}
