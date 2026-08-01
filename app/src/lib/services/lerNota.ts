// AUDITORIA: em resposta não-2xx o functions.invoke devolve { data: null,
// error: FunctionsHttpError } com o corpo NÃO-LIDO em error.context — sem ler
// isso, toda mensagem específica da function (413/422/429/504) colapsa no
// fallback. FunctionsHttpError é re-exportado por @supabase/supabase-js, então
// o import respeita a regra "lib/ é a única porta".
import { FunctionsHttpError } from '@supabase/supabase-js';
import { supabase } from '../supabase';

/** O que a Edge Function `ler-nota` extrai de uma foto de nota fiscal. */
export type NotaLida = {
  estabelecimento: string;
  total_centavos: number;
  /** YYYY-MM-DD ou null quando a nota não tem data legível. */
  data: string | null;
  /** Um dos nomes enviados em `categorias`, ou null. */
  categoria_sugerida: string | null;
  itens: { nome: string; preco_centavos: number }[];
};

const FALLBACK = 'Não consegui ler esta nota. Tente uma foto mais nítida.';

/**
 * Manda a foto (já comprimida) para a Edge Function `ler-nota` e devolve a
 * extração. A imagem NÃO é armazenada em lugar nenhum — analisada e descartada.
 */
export async function lerNotaFiscal(
  imagemBase64: string,
  mime: string,
  categorias: string[],
): Promise<NotaLida> {
  const { data, error } = await supabase.functions.invoke<NotaLida>(
    'ler-nota',
    { body: { imagem_base64: imagemBase64, mime, categorias } },
  );
  if (error instanceof FunctionsHttpError) {
    // A mensagem específica da function vive no corpo do Response de error.context.
    const corpo = (await (error.context as Response).json().catch(() => null)) as
      | { erro?: string }
      | null;
    throw new Error(corpo?.erro ?? FALLBACK);
  }
  if (error || !data) throw new Error(FALLBACK);
  return data;
}
