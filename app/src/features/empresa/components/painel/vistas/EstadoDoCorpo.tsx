/** @jsxImportSource react */
// Ver o comentário em `components/ui/movimento.tsx` (D-P6): sem esta
// anotação, o `.tsx` renderiza com o JSX-runtime FALSO do próprio Playwright.
import type { ReactNode } from 'react';
import { Button, Esqueleto } from '../../../../../components/ui';
import { mensagemDeErroDoBloco } from '../resumosDoPainel';
import type { EstadoDaFonte } from '../resumosDoPainel';

/**
 * O corpo nos três estados (spec §9.1, §9.2): erro é `role="alert"` com o
 * nome da área e "Tentar de novo" (nunca um número); `42501` diz que o cargo
 * não dá mais acesso e não oferece tentar; carregando e pronto desenham a
 * MESMA grade (a vista põe `EsqueletoDeTexto` no lugar de cada número).
 */
export function EstadoDoCorpo({
  estado,
  area,
  aoTentarDeNovo,
  children,
}: {
  estado: EstadoDaFonte;
  area: string;
  aoTentarDeNovo: () => void;
  children: ReactNode;
}) {
  if (estado.estado === 'erro') {
    return (
      <div role="alert" data-erro-do-bloco className="flex flex-col items-start gap-3 py-2">
        <p className="text-sm text-negative">{mensagemDeErroDoBloco(area, estado.semAcesso)}</p>
        {!estado.semAcesso ? (
          <Button type="button" size="md" variant="secondary" onClick={aoTentarDeNovo}>
            Tentar de novo
          </Button>
        ) : null}
      </div>
    );
  }
  return (
    <Esqueleto carregando={estado.estado === 'carregando'} className="flex flex-col gap-4">
      {children}
    </Esqueleto>
  );
}
