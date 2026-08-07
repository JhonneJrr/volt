import type { AtualizacaoEspaco, CriacaoEspaco, DataISO, RegistroEspaco, UUID } from './common';

/** Cada depósito rumo a uma meta. `valor_atual` da meta é derivado da soma dos aportes. */
export type Aporte = RegistroEspaco & {
  meta_id: UUID;
  valor: number;
  data: DataISO;
  observacao: string | null;
};

export type NovoAporte = CriacaoEspaco<Aporte>;
export type AtualizarAporte = AtualizacaoEspaco<Aporte>;
