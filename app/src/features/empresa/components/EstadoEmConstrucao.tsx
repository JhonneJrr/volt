import { Compass } from 'lucide-react';
import { Badge, GlassCard } from '../../../components/ui';

export type EstadoEmConstrucaoProps = {
  /** Nome da aba, usado como título da tela (ex. "Consultor"). */
  titulo: string;
  /**
   * O que vem, NA ORDEM em que vai chegar. Sem data — só ordem. Cada item
   * deve usar o vocabulário do microprocesso que descreve (ver `docs/MAPA-DE-PROCESSOS.md`).
   */
  oQueVira: string[];
  /**
   * Numeração do mapa de processos que esta aba vai cobrir (ex. "1.5 · 2.5").
   * Citada aqui e no teste — é a rastreabilidade que o mapa existe para dar.
   */
  microprocesso: string;
};

/**
 * Estado "em construção" — para uma aba do Volt Empresa que ainda não tem
 * tela real por trás (hoje, só o Consultor: `router.tsx` apontava para
 * `<div>Consultor</div>`, a última `<div>` de uma palavra do app).
 *
 * Por que NÃO é um parágrafo cinza dizendo "em breve": isso é o que o cliente
 * encontra se sair do roteiro da demo, e precisa parecer decisão de produto,
 * não obra abandonada. A diferença é nomear O QUE vem e EM QUE ORDEM — sem
 * prometer quando. A lista numerada é literal aqui: `oQueVira` É uma
 * sequência real (a ordem de entrega), não decoração.
 *
 * Mesma gramática visual de `EstadoDaSecao` (`AppShellEmpresa.tsx`) — ícone
 * num círculo suave, título curto — para não parecer um componente de outra
 * família dentro da mesma casca.
 */
export function EstadoEmConstrucao({ titulo, oQueVira, microprocesso }: EstadoEmConstrucaoProps) {
  return (
    <div className="flex min-h-[60vh] items-center justify-center p-6">
      <GlassCard padding="lg" className="flex w-full max-w-md flex-col items-center gap-5 text-center">
        <span
          aria-hidden
          className="flex size-14 items-center justify-center rounded-glass-lg bg-accent-soft text-accent-strong"
        >
          <Compass size={26} />
        </span>

        <div className="flex flex-col items-center gap-2">
          <Badge variant="accent">Em construção</Badge>
          <h1 className="text-lg font-semibold text-text-primary">{titulo}</h1>
          <p className="text-sm text-text-secondary">
            Esta aba ainda não existe. O que vem, nesta ordem:
          </p>
        </div>

        <ol className="flex w-full flex-col gap-3 text-left">
          {oQueVira.map((item, indice) => (
            // `indice`, não `item`: a lista é ESTÁTICA (vem sempre do mesmo
            // array literal no chamador), mas o texto de dois itens pode colidir
            // (ex.: duas ordens diferentes citando o mesmo microprocesso) -- `key={item}`
            // quebraria a reconciliação nesse caso. Minor da revisão da Task 12.
            <li key={indice} className="flex items-start gap-3">
              <span
                aria-hidden
                className="flex size-6 shrink-0 items-center justify-center rounded-full bg-accent-soft text-xs font-semibold text-accent-strong"
              >
                {indice + 1}
              </span>
              <span className="pt-0.5 text-sm text-text-secondary">{item}</span>
            </li>
          ))}
        </ol>

        <p className="text-xs text-text-muted">Mapa de processos · {microprocesso}</p>
      </GlassCard>
    </div>
  );
}
