/**
 * Componentes de visualização de dados (dataviz) — todos presentational:
 * recebem dados via props, sem tocar em Supabase/hooks. Consomem os tokens do
 * design system e os helpers de formatação em `lib/format`.
 */

export {
  CATEGORICAL_PALETTE,
  COR_OUTROS,
  corDaCategoria,
  coresPorIndice,
} from './palette';
export type { CategoricalColor } from './palette';

export { Sparkline } from './Sparkline';
export type { SparklineProps } from './Sparkline';

export { DonutGastosPorCategoria } from './DonutGastosPorCategoria';
export type {
  DonutGastosPorCategoriaProps,
  FatiaCategoria,
} from './DonutGastosPorCategoria';

export { StatTile } from './StatTile';
export type { StatTileProps, StatDelta, DeltaTom } from './StatTile';

export { BarraProgressoOrcamento } from './BarraProgressoOrcamento';
export type { BarraProgressoOrcamentoProps } from './BarraProgressoOrcamento';

export { FluxoMensal } from './FluxoMensal';
export type { FluxoMensalProps, PontoFluxoMensal } from './FluxoMensal';

export { AnelProgressoMeta } from './AnelProgressoMeta';
export type { AnelProgressoMetaProps } from './AnelProgressoMeta';

export { ProjecaoMeta } from './ProjecaoMeta';
export type { ProjecaoMetaProps, PontoProjecaoMeta } from './ProjecaoMeta';

export { EvolucaoPatrimonio } from './EvolucaoPatrimonio';
export type { EvolucaoPatrimonioProps, PontoPatrimonio } from './EvolucaoPatrimonio';

export { ComparativoCategorias } from './ComparativoCategorias';
export type {
  ComparativoCategoriasProps,
  ComparativoCategoriaItem,
} from './ComparativoCategorias';

export { ChartTooltipShell, ChartTooltipRow } from './ChartTooltip';
