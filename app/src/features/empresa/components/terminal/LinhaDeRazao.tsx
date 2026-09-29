/** @jsxImportSource react */
// Ver o comentário em `components/ui/movimento.tsx` (D-P6): sem esta
// anotação, o `.tsx` renderiza com o JSX-runtime FALSO do próprio Playwright.
import type { ReactNode } from 'react';
import { cn } from '../../../../components/ui';

/**
 * A linha de razão (B2, `.rz` -- canvas `Claro-2` etc.; CSS
 * `proposta-B2.html:383-399`; spec §8.4): `(b) ENTRADAS ······ ▲ -9,9% R$
 * 187.640,00` -- rótulo mono indexado, fio pontilhado, variação e valor, e
 * uma nota de terminal embaixo. É também a alternativa textual dos gráficos
 * (§8.6). \`classe\` = a cor do valor (\`v-pos\`, \`v-neg\`, \`v-ale\`).
 */
export function LinhaDeRazao({
  indice,
  rotulo,
  valor,
  variacao,
  deHoje,
  antes,
  nota,
  classe,
  led,
  testId,
}: {
  indice: string;
  rotulo: ReactNode;
  valor: ReactNode;
  variacao?: ReactNode;
  deHoje?: ReactNode;
  /** Texto pequeno antes do valor (`3 negócios`). */
  antes?: ReactNode;
  /** A nota sob a linha (`+R$ 31,2 mil a receber · …`). */
  nota?: ReactNode;
  classe?: string;
  /** O LED pulsante do "Em risco" (em fase com a faixa Hoje). */
  led?: ReactNode;
  testId?: string;
}) {
  return (
    <div data-testid={testId} className="rz">
      <span className="rz-k">
        <i>({indice})</i>
        {led}
        {rotulo}
        {deHoje}
      </span>
      <span className="rz-l" aria-hidden="true" />
      <span className={cn('rz-v', classe)}>
        {variacao}
        {antes ? <small>{antes}</small> : null}
        {valor}
      </span>
      {nota ? (
        <span className="rz-nota">
          <span className="desl">{nota}</span>
        </span>
      ) : null}
    </div>
  );
}
