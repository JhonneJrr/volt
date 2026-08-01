import { useCallback, useEffect, useRef, useState } from 'react';
import { lerNotaFiscal, type NotaLida } from '../../lib/services/lerNota';
// AUDITORIA: os tipos vivem em app/src/types/ (não em lib/types, que não existe).
import type { Categoria } from '../../types';

const LADO_MAX = 1280;
const QUALIDADE = 0.8;

/** Comprime a foto no cliente: maior lado ≤1280px, JPEG 0.8 → base64 sem prefixo. */
async function comprimir(arquivo: Blob): Promise<{ base64: string; mime: string }> {
  const bitmap = await createImageBitmap(arquivo);
  const escala = Math.min(1, LADO_MAX / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * escala);
  canvas.height = Math.round(bitmap.height * escala);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const dataUrl = canvas.toDataURL('image/jpeg', QUALIDADE);
  return { base64: dataUrl.slice(dataUrl.indexOf(',') + 1), mime: 'image/jpeg' };
}

/**
 * Envelope de `comprimir()` com mensagem própria em PT.
 *
 * REVISÃO: `DOMException` (o que `createImageBitmap` rejeita com, ex. para um
 * HEIC da galeria ou uma foto corrompida) também É `instanceof Error` — sem
 * este catch dedicado, `e.message` do catch de `processar` vencia e o inglês
 * do navegador ("The source image could not be decoded.") vazava pro
 * usuário. Aqui o erro já nasce traduzido; `processar` só precisa deixar
 * `e.message` passar para o erro (já traduzido na origem) de `lerNotaFiscal`.
 */
async function comprimirOuFalhar(arquivo: Blob): Promise<{ base64: string; mime: string }> {
  try {
    return await comprimir(arquivo);
  } catch {
    throw new Error('Não consegui abrir esta imagem. Tente fotografar de novo.');
  }
}

/**
 * O miolo comum das duas portas da foto de nota: abre a câmera (ou recebe um
 * blob já compartilhado), comprime, chama a Edge Function e entrega a NotaLida
 * a quem decide o que abrir. Estados de UI (pill "Lendo…"/erro) ficam aqui.
 */
export function useFotoNota({ categorias, aoLer }: {
  categorias: Categoria[];
  aoLer: (nota: NotaLida) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [lendo, setLendo] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  // O erro some sozinho em 6s — não há sistema de toast no app (limitação conhecida).
  useEffect(() => {
    if (!erro) return;
    const t = setTimeout(() => setErro(null), 6000);
    return () => clearTimeout(t);
  }, [erro]);

  const processar = useCallback(async (arquivo: Blob) => {
    setErro(null);
    setLendo(true);
    try {
      const { base64, mime } = await comprimirOuFalhar(arquivo);
      const nomes = categorias.filter((c) => c.tipo === 'despesa').map((c) => c.nome);
      aoLer(await lerNotaFiscal(base64, mime, nomes));
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não consegui ler esta nota.');
    } finally {
      setLendo(false);
    }
  }, [categorias, aoLer]);

  const abrirCamera = useCallback(() => inputRef.current?.click(), []);

  const inputProps = {
    ref: inputRef,
    type: 'file' as const,
    accept: 'image/*',
    capture: 'environment' as const,
    className: 'hidden',
    'aria-hidden': true as const,
    tabIndex: -1,
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
      const f = e.target.files?.[0];
      e.target.value = ''; // permite fotografar de novo o mesmo arquivo
      if (f) void processar(f);
    },
  };

  return { abrirCamera, processarBlob: processar, lendo, erro, inputProps };
}
