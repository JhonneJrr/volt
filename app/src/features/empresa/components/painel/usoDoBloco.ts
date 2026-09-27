import { useMeuVinculo } from '../../../../lib/hooks';
import { podeVerModulo } from '../../../../lib/permissoes';
import type { ModuloId } from '../../../../lib/permissoes';
import { definicaoDe, linkDoBloco } from './registroDeBlocos';
import type { DefinicaoDeBloco, IdDoBloco } from './registroDeBlocos';

/** A definição do bloco e o destino do título/número-líder — link só quando o cargo vê o destino (§5.3). */
export function useBaseDoBloco(bloco: IdDoBloco): { def: DefinicaoDeBloco; destino: string | null } {
  const { vinculo, isPending } = useMeuVinculo();
  const def = definicaoDe(bloco);
  return { def, destino: linkDoBloco(def, vinculo, isPending) };
}

/**
 * "Este vínculo alcança este módulo?" — mesma disciplina fail-closed de
 * `linkDoBloco` (vínculo em voo conta como "não alcança"). Existe para uma
 * PARTE de um bloco gateada por um verbo DIFERENTE do `moduloDoDestino` do
 * próprio bloco (fix round 1, Task 16, achado do revisor: o bloco 1 tem
 * destino em `ver_dre_analises`, mas "projetado p/ fim do mês" exige
 * `ver_contas`, spec §6.2/§6.0a) — o esqueleto do carregando reserva a MESMA
 * linha que o pronto vai mostrar para quem alcança, sem esperar a resposta
 * chegar para saber se a parte existe.
 */
export function usePodeVerModulo(moduloId: ModuloId): boolean {
  const { vinculo, isPending } = useMeuVinculo();
  return !isPending && podeVerModulo(vinculo, moduloId);
}

/** `Setembro de 2026` → `setembro` (o "{mês}" dos rótulos, §6.8, §9.3). */
export function nomeDoMesDe(rotuloDoPeriodo: string): string {
  return (rotuloDoPeriodo.split(' ')[0] ?? rotuloDoPeriodo).toLowerCase();
}
