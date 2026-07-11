import type { Atualizacao, Criacao, DataISO, RegistroBase, UUID } from './common';

/** Cada depósito rumo a uma meta. `valor_atual` da meta é derivado da soma dos aportes. */
export type Aporte = RegistroBase & {
  meta_id: UUID;
  valor: number;
  data: DataISO;
  observacao: string | null;
};

export type NovoAporte = Criacao<Aporte>;
export type AtualizarAporte = Atualizacao<Aporte>;
