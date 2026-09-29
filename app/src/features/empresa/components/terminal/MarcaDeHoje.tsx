/** @jsxImportSource react */
// Ver o comentário em `components/ui/movimento.tsx` (D-P6): sem esta
// anotação, o `.tsx` renderiza com o JSX-runtime FALSO do próprio Playwright.
import { cn } from '../../../../components/ui';
import { marcaDeHoje } from '../painel/hojeOuMes';

/**
 * A marca `HOJE · 27/09` (spec §6.0a): o número ou bloco DE HOJE não segue o
 * mês. Com o mês ativo diferente do corrente, destaque de acento e o texto
 * completo para o leitor de tela.
 */
export function MarcaDeHoje({
  hoje,
  mesAtivo,
  soSeDestacada = false,
}: {
  hoje: string;
  mesAtivo: { ano: number; mes: number };
  /** O B2 não põe a marca no mês corrente (ela seria ruído); só quando o mês ativo NÃO é o de hoje. */
  soSeDestacada?: boolean;
}) {
  const marca = marcaDeHoje(hoje, mesAtivo);
  if (soSeDestacada && !marca.destacada) return null;
  return (
    <span
      data-marca-hoje={marca.destacada ? 'destacada' : 'normal'}
      className={cn(
        'num font-dado inline-flex items-center rounded-[2px] px-1.5 text-[9.5px] font-semibold tracking-[0.16em] uppercase',
        marca.destacada ? 'bg-accent-soft text-accent-strong' : 'text-text-muted',
      )}
    >
      <span aria-hidden="true">{marca.texto}</span>
      <span className="sr-only">{marca.textoLeitor}</span>
    </span>
  );
}
