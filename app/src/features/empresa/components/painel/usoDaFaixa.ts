import { useHojeDoEspaco, useMeuVinculo, useFaixaHoje } from '../../../../lib/hooks';
import type { ModuloDoHoje } from '../../../../lib/painel/tipos';
import { useMesAtivo } from '../../mesAtivoContexto';
import { itemAoAlcance } from './destinosDoHoje';
import { itensExibidos } from './modeloDaFaixa';
import { montarFaixa } from './reguaDoHoje';

/**
 * As contagens da faixa Hoje para quem não desenha a faixa (a barra de status na
 * topbar): as MESMAS consultas da `FaixaHoje` (`useFaixaHoje` divide chave com ela),
 * só somadas. `total` = filas com pendência; `areas` = quantas áreas diferentes.
 */
export function useContagemDaFaixa(modulos: readonly ModuloDoHoje[]): {
  carregando: boolean;
  total: number;
  areas: number;
  atualizadoEm: number;
} {
  const { competencia } = useMesAtivo();
  const { hoje } = useHojeDoEspaco();
  const { vinculo } = useMeuVinculo();
  const fontes = useFaixaHoje(modulos, competencia);
  const faixa = montarFaixa(fontes, (id) => itemAoAlcance(vinculo, id));
  const exibidos = hoje === null ? [] : itensExibidos(faixa.itens, fontes, hoje);
  return {
    carregando: faixa.carregando || hoje === null,
    total: faixa.itens.length,
    areas: new Set(exibidos.map((e) => e.area)).size,
    atualizadoEm: Math.max(0, ...fontes.map((f) => f.atualizadoEm)),
  };
}
