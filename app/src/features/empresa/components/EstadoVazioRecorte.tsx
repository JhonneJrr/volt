/** @jsxImportSource react */
import { Eye } from 'lucide-react';

export interface EstadoVazioRecorteProps {
  /**
   * Nome do setor que o RLS já recortou para quem olha, ou `null` quando o
   * escopo é amplo (`'tudo'`) ou ainda não se sabe (`useMeuVinculo` em voo).
   * Quem chama decide isto ANTES: passar `setorNome` só quando
   * `vinculo?.escopo !== 'tudo'` e o nome já resolveu — este componente não
   * julga o escopo, só desenha o que recebeu.
   */
  setorNome: string | null;
  /** A frase específica do vazio (ex.: "Nenhum gasto lançado neste mês."). */
  mensagem: string;
}

/**
 * O vazio que EXPLICA o recorte (Task 6, achado A2) — em vez de uma lista
 * vazia genérica, diz por que ela pode estar vazia: o RLS já recortou as
 * transações ao setor de quem está olhando, e "nenhum gasto" pode significar
 * "nenhum gasto DESTE setor", não "nenhum gasto da empresa".
 *
 * EXPORTADO de propósito (não fica preso a `GastoPorSetor`, que é o primeiro
 * consumidor): qualquer lista do Volt Empresa que também respeita o mesmo
 * recorte de escopo — Tasks 8/11 do lote final desta onda — usa o mesmo
 * componente, para a mesma honestidade aparecer com a mesma cara em toda a
 * casca, não reinventada tela a tela.
 */
export function EstadoVazioRecorte({ setorNome, mensagem }: EstadoVazioRecorteProps) {
  return (
    <div
      data-testid="estado-vazio-recorte"
      className="flex flex-col items-center gap-2 py-6 text-center"
    >
      <span
        aria-hidden
        className="flex size-9 items-center justify-center rounded-glass-sm bg-accent-soft text-accent-strong"
      >
        <Eye size={16} strokeWidth={2} />
      </span>
      <p className="max-w-xs text-sm text-text-secondary">
        {setorNome !== null ? (
          <>
            Você está vendo só o setor <span className="font-medium text-text-primary">{setorNome}</span>.{' '}
            {mensagem}
          </>
        ) : (
          mensagem
        )}
      </p>
    </div>
  );
}
