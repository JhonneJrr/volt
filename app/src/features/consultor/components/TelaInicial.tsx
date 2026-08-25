import { Sparkles } from 'lucide-react';
import { SUGESTOES, SUGESTOES_EMPRESA } from '../sugestoes';

type TelaInicialProps = {
  onSugestao: (texto: string) => void;
  desabilitado: boolean;
  /**
   * `true` no espaço de EMPRESA — troca os chips por `SUGESTOES_EMPRESA`.
   * Default `false`: preserva o comportamento de sempre no app pessoal (a
   * imensa maioria dos chamadores — só `/empresa/consultor` passa `true`).
   */
  ehEmpresa?: boolean;
};

/**
 * Estado inicial/vazio da aba: cabeçalho simpático + chips de sugestão. NÃO faz
 * nenhuma chamada automática — a primeira só acontece quando o usuário toca um
 * chip ou envia algo (preserva o rate limit do tier grátis).
 */
export function TelaInicial({ onSugestao, desabilitado, ehEmpresa = false }: TelaInicialProps) {
  const sugestoes = ehEmpresa ? SUGESTOES_EMPRESA : SUGESTOES;
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-6 px-2 py-8 text-center">
      <span
        aria-hidden
        className="flex size-16 items-center justify-center rounded-glass-lg bg-accent-soft text-accent-strong shadow-glass-sm"
      >
        <Sparkles size={30} strokeWidth={2} />
      </span>
      <div className="flex flex-col gap-1.5">
        <h2 className="text-xl font-bold tracking-tight text-text-primary">
          Seu consultor financeiro
        </h2>
        <p className="mx-auto max-w-sm text-sm text-text-secondary">
          Pergunte sobre seus gastos, metas e orçamentos — as respostas usam seus
          dados reais. Você também pode pedir para lançar algo: "gastei 30 no
          almoço".
        </p>
      </div>

      <ul className="flex w-full max-w-md flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:justify-center">
        {sugestoes.map((sugestao) => (
          <li key={sugestao} className="sm:w-auto">
            <button
              type="button"
              onClick={() => onSugestao(sugestao)}
              disabled={desabilitado}
              className="w-full rounded-pill border border-border-glass bg-surface px-4 py-2.5 text-left text-sm text-text-primary backdrop-blur-xl transition-[background-color,border-color,transform] duration-[var(--duration-fast)] ease-glass hover:bg-surface-hover hover:border-border-glass-strong active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2 disabled:opacity-50 disabled:pointer-events-none sm:w-auto"
            >
              {sugestao}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
