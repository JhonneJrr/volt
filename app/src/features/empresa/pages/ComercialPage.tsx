import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { cn } from '../../../components/ui';
import { useEspacoAtivo } from '../../../lib/espacoAtivoContexto';
import { ClientesDoEspaco } from '../components/ClientesDoEspaco';
import { OportunidadesDoEspaco } from '../components/OportunidadesDoEspaco';

/**
 * Comercial — CRM e prospecção (setor 4 do `docs/MAPA-DE-PROCESSOS.md`, fase 1,
 * 03/09/2026). A 10ª aba do Volt Empresa, e a primeira cobertura do setor: um
 * grep por cliente/lead/oportunidade em `supabase/` inteiro devolvia UM match,
 * e era prosa num README.
 *
 * Microprocessos: `4.1` captação de leads e `4.2` qualificação (sub-aba
 * Oportunidades, junto com `4.7` registro de ganho ou perda), `4.1`/`4.3` na
 * sub-aba Clientes. `4.4` montagem da solução, `4.5` valor da proposta e `4.6`
 * negociação ficam cobertos EM PARTE — texto livre e valor estimado.
 *
 * DEFAULT `'oportunidades'`: é o funil que se abre todo dia; o cadastro de
 * cliente é meio, não fim.
 *
 * O mecanismo de sub-abas é o de `OrcamentoPage.tsx:35-113` (que copiou
 * `PendenciasPage.tsx:103-116,427-453`), COPIADO e não inventado:
 * `role="tablist"`, par `aria-selected`/`aria-controls`, estado na URL via
 * `?aba=` com `replace: true`, e só o painel ativo MONTADO — o que também faz o
 * erro de uma sub-aba não alcançar a outra enquanto a 0052 não estiver em
 * produção.
 */

const ABAS = [
  { id: 'clientes', rotulo: 'Clientes' },
  { id: 'oportunidades', rotulo: 'Oportunidades' },
] as const;

type AbaId = (typeof ABAS)[number]['id'];

function ehAbaId(valor: string | null): valor is AbaId {
  return valor === 'clientes' || valor === 'oportunidades';
}

export function ComercialPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const abaParam = searchParams.get('aba');
  const aba: AbaId = ehAbaId(abaParam) ? abaParam : 'oportunidades';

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

  return (
    <div className="flex flex-col gap-6 p-6 lg:p-8">
      {/* header removido -- título vem da Topbar (AppShellEmpresa) */}

      <div role="tablist" aria-label="Comercial" className="flex gap-6 border-b border-border-glass text-sm">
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
        {aba === 'clientes' && <ClientesDoEspaco espacoId={espacoId} />}
        {aba === 'oportunidades' && <OportunidadesDoEspaco espacoId={espacoId} />}
      </PainelQueEntra>
    </div>
  );
}

/**
 * Fade curto + subida de 4px na montagem de cada painel. Nada de biblioteca de
 * animação — é o idioma que `Eclusa.tsx:96` e `Mar.tsx:136` já usam, com
 * `motion-reduce:transition-none` para quem pediu menos movimento no sistema.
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
