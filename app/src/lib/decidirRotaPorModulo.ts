/**
 * A decisão PURA de `RotaPorModulo` (`routes/router.tsx`, fase Hierarquia,
 * 22/09) — sem React, sem `Navigate`, sem DOM no caminho: é o que permite
 * provar o guard em Node, no projeto `unit`, sem montar rota nenhuma.
 *
 * Espelha exatamente a ordem de decisão do componente: em voo primeiro
 * (esqueleto, nunca `null` -- spec §6.3), erro é fail-closed (mesmo destino do
 * "sem o verbo"), e só então o par `podeVerModulo`/`temVerbo` decide. Manter a
 * ordem aqui e no componente sincronizada é o próprio motivo da extração --
 * um guard, um lugar só que decide.
 */
import { podeVerModulo, temVerbo } from './permissoes';
import type { ModuloId, Permissao, VinculoParaModulo } from './permissoes';

export type DecisaoDeRotaPorModulo = 'esqueleto' | 'redireciona' | 'renderiza';

export function decidirRotaPorModulo(
  vinculo: VinculoParaModulo,
  isPending: boolean,
  isError: boolean,
  modulo: ModuloId,
  exigeTambem?: Permissao,
): DecisaoDeRotaPorModulo {
  if (isPending) return 'esqueleto';
  if (isError) return 'redireciona';
  if (!podeVerModulo(vinculo, modulo)) return 'redireciona';
  if (exigeTambem !== undefined && !temVerbo(vinculo, exigeTambem)) return 'redireciona';
  return 'renderiza';
}
