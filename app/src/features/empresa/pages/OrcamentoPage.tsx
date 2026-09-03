import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { cn } from '../../../components/ui';
import { useCategorias, useTransacoes } from '../../../lib/hooks';
import { useEspacoAtivo } from '../../../lib/espacoAtivoContexto';
import { useMesAtivo } from '../mesAtivoContexto';
import { OrcadoXRealizado } from '../components/OrcadoXRealizado';
import { ProjetosDoEspaco } from '../components/ProjetosDoEspaco';

/**
 * Orçamento por centro de custo (microprocesso `2.6`, análise orçado ×
 * realizado — ver `docs/MAPA-DE-PROCESSOS.md`) do mês corrente. Aba própria
 * desde a Task 14 — decisão do dono em 23/08, que reverteu o Ruling 12.
 *
 * Fase Metas de receita (02/09, `1.2` metas e budget): a página passou a ter
 * DOIS cartões do mesmo componente — tetos de gasto e metas de receita.
 *
 * Fase Projetos (03/09, `1.6` / `7.7`): os dois cartões empilhados viraram
 * TRÊS SUB-ABAS — Gasto | Receita | Projetos —, decisão do dono por
 * AskUserQuestion. O mecanismo é o que `PendenciasPage.tsx:103-116,427-453` já
 * usa, COPIADO e não inventado: `role="tablist"`, par
 * `aria-selected`/`aria-controls`, estado na URL via `?aba=` com
 * `replace: true`, e só o painel ativo MONTADO.
 *
 * DEFAULT `'gasto'`: sem `?aba=`, a tela é exatamente a de antes — quem tem a
 * aba nos favoritos não perde o teto de gasto.
 *
 * Montar só o painel ativo aqui NÃO economiza rede (as duas queries de
 * Gasto/Receita são da página, e o cache do React Query é o mesmo) — economiza
 * DOM e mantém UM padrão só na base. Para Projetos economiza rede de verdade:
 * `useProjetos` só dispara quando a sub-aba é aberta.
 */

const ABAS = [
  { id: 'gasto', rotulo: 'Gasto' },
  { id: 'receita', rotulo: 'Receita' },
  { id: 'projetos', rotulo: 'Projetos' },
] as const;

type AbaId = (typeof ABAS)[number]['id'];

function ehAbaId(valor: string | null): valor is AbaId {
  return valor === 'gasto' || valor === 'receita' || valor === 'projetos';
}

export function OrcamentoPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const abaParam = searchParams.get('aba');
  const aba: AbaId = ehAbaId(abaParam) ? abaParam : 'gasto';

  function irPara(nova: AbaId) {
    setSearchParams(
      (prev) => {
        const proximo = new URLSearchParams(prev);
        proximo.set('aba', nova);
        return proximo;
      },
      { replace: true },
    );
  }

  const { espacoId } = useEspacoAtivo();
  const { dataInicio, dataFim, rotulo } = useMesAtivo().periodo;
  const { mesReferencia } = useMesAtivo();
  const { data: itens, isPending, isError } = useTransacoes({ dataInicio, dataFim });
  const { data: categorias, isPending: categoriasPending, isError: categoriasError } = useCategorias();

  const comum = {
    espacoId,
    itens: itens ?? [],
    itensPending: isPending,
    itensError: isError,
    categorias,
    categoriasPending,
    categoriasError,
    mesReferencia,
    mesLabel: rotulo,
  };

  return (
    <div className="flex flex-col gap-6 p-6 lg:p-8">
      {/* header removido -- título vem da Topbar (AppShellEmpresa) */}

      <div role="tablist" aria-label="Orçamento" className="flex gap-6 border-b border-border-glass text-sm">
        {ABAS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            id={`aba-${item.id}`}
            aria-selected={aba === item.id}
            aria-controls={`painel-${item.id}`}
            onClick={() => irPara(item.id)}
            className={cn(
              'flex min-h-11 items-center border-b-2 px-0.5 font-medium transition-colors',
              'duration-[var(--duration-fast)] ease-glass',
              'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
              aba === item.id
                ? 'border-accent-strong text-text-primary'
                : 'border-transparent text-text-secondary hover:text-text-primary',
            )}
          >
            {item.rotulo}
          </button>
        ))}
      </div>

      <PainelQueEntra aba={aba}>
        {aba === 'gasto' && <OrcadoXRealizado {...comum} lado="gasto" />}
        {aba === 'receita' && <OrcadoXRealizado {...comum} lado="receita" />}
        {aba === 'projetos' && <ProjetosDoEspaco espacoId={espacoId} />}
      </PainelQueEntra>
    </div>
  );
}

/**
 * A transição pedida pelo dono: fade curto + subida de 4px na montagem de cada
 * painel. Nada de biblioteca de animação — é o idioma que `Eclusa.tsx:96` e
 * `Mar.tsx:136` já usam, com `motion-reduce:transition-none` para quem pediu
 * menos movimento no sistema.
 *
 * O `requestAnimationFrame` existe porque a classe inicial e a final precisam
 * cair em QUADROS diferentes; aplicadas no mesmo, o browser não interpola nada.
 */
function PainelQueEntra({ aba, children }: { aba: AbaId; children: ReactNode }) {
  const [entrou, setEntrou] = useState(false);

  useEffect(() => {
    setEntrou(false);
    const quadro = requestAnimationFrame(() => setEntrou(true));
    return () => cancelAnimationFrame(quadro);
  }, [aba]);

  return (
    <div
      id={`painel-${aba}`}
      role="tabpanel"
      aria-labelledby={`aba-${aba}`}
      className={cn(
        'transition-[opacity,transform] duration-[var(--duration-base)] ease-glass',
        'motion-reduce:transition-none',
        entrou ? 'translate-y-0 opacity-100' : 'translate-y-1 opacity-0',
      )}
    >
      {children}
    </div>
  );
}
