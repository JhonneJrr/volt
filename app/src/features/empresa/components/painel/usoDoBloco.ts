import { useMeuVinculo } from '../../../../lib/hooks';
import { definicaoDe, linkDoBloco } from './registroDeBlocos';
import type { DefinicaoDeBloco, IdDoBloco } from './registroDeBlocos';

/** A definição do bloco e o destino do título/número-líder — link só quando o cargo vê o destino (§5.3). */
export function useBaseDoBloco(bloco: IdDoBloco): { def: DefinicaoDeBloco; destino: string | null } {
  const { vinculo, isPending } = useMeuVinculo();
  const def = definicaoDe(bloco);
  return { def, destino: linkDoBloco(def, vinculo, isPending) };
}

/** `Setembro de 2026` → `setembro` (o "{mês}" dos rótulos, §6.8, §9.3). */
export function nomeDoMesDe(rotuloDoPeriodo: string): string {
  return (rotuloDoPeriodo.split(' ')[0] ?? rotuloDoPeriodo).toLowerCase();
}
