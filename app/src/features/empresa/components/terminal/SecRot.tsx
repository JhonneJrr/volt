/** @jsxImportSource react */
import type { ReactNode } from 'react';

/**
 * O rótulo de seção do B2 (um `<h3>`: a seção fica navegável por leitor de tela) (`.sec-rot`, `proposta-B2.html:163-166`): `(d) FUNIL
 * POR ESTÁGIO · QTD. E VALOR` em mono, com o fio até a borda. `topo`: o
 * espaço de 16 px que separa a seção do cabeçalho do bloco (no B2, inline).
 */
export function SecRot({ indice, children, topo = false }: { indice: string; children: ReactNode; topo?: boolean }) {
  return (
    <h3 className="sec-rot" style={topo ? { marginTop: 16 } : undefined}>
      <i>({indice})</i>
      {children}
    </h3>
  );
}
