/** @jsxImportSource react */
// Ver o comentário em `components/ui/movimento.tsx` (D-P6): sem esta
// anotação, o `.tsx` renderiza com o JSX-runtime FALSO do próprio Playwright.
import { cn } from '../../../../components/ui';
import { ROTULO_DA_TRILHA } from '../painel/reguaDoHoje';
import type { Trilha } from '../painel/reguaDoHoje';

const CLASSE: Readonly<Record<Trilha, string>> = {
  atrasado: 'selo neg cheio',
  em_risco: 'selo ale',
  na_fila: 'selo acc',
};

/**
 * O selo da trilha do Hoje (B2, `proposta-B2.html:723-725` + CSS `:157-161,226`):
 * Atrasado = selo cheio; Em risco = contornado; Na fila = suave. Cantos quase
 * retos (2 px). Trilha que zera SE ACALMA (o CSS apaga o preenchimento com
 * `:has(> ul.vazia)`). O contador de FILAS (D15) é irmão do selo, no cabeçalho.
 */
export function SeloDeTrilha({ trilha, id, calma }: { trilha: Trilha; id: string; calma: boolean }) {
  return (
    <span id={id} data-calma={calma || undefined} className={cn(CLASSE[trilha], calma && 'calma')}>
      {ROTULO_DA_TRILHA[trilha]}
    </span>
  );
}
