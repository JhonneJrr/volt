import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { cn } from '../../components/ui';
import { GlassCard } from '../../components/ui';
import { useEspacoAtivo } from '../../lib/espacoAtivoContexto';
import { usePedidos } from '../../lib/hooks/useVendas';
import { RotuloDeMicroprocesso } from './components/RotuloDeMicroprocesso';

/**
 * Vendas (fase 1 de Vendas, 04/09/2026) — a 11ª aba do Volt Empresa, abrindo o
 * setor 5 do `docs/MAPA-DE-PROCESSOS.md`. Pedido que nasce de uma oportunidade
 * `ganho`, com itens, desconto sob alçada (`aprovar_desconto`) e, ao ser
 * aprovado, uma conta a receber por parcela em `transacoes`.
 *
 * Microprocessos: `5.1`/`5.3`/`5.4` — pedido de venda.
 *
 * ── Esqueleto desta task (T8) ────────────────────────────────────────────────
 * `AddPedidoDialog.tsx` (T6) e `PedidosDoEspaco.tsx` (T7) ainda não existem —
 * são de outro agente, em paralelo. Esta task só encaixa a aba na estrutura
 * (rota, item de navegação, preview, carregamento tardio): o painel
 * `'pedidos'` monta o estado vazio contratado (`vazio` na tabela de textos
 * fixos do plano) direto, sem os componentes visuais. Quando T6/T7 chegarem,
 * troque o miolo do painel por `<PedidosDoEspaco espacoId={espacoId} />` (e o
 * botão "Novo pedido" que abre `AddPedidoDialog`) — nada na rota, no item de
 * nav ou no preview muda.
 *
 * Mecanismo de sub-abas copiado de `ComercialPage.tsx:31-94` — **uma** aba só
 * (`Pedidos`), porque `5.6` (comissão) é a segunda e reformar depois custa
 * mais que já nascer com a estrutura de `?aba=`.
 */

const ABAS = [{ id: 'pedidos', rotulo: 'Pedidos' }] as const;

type AbaId = (typeof ABAS)[number]['id'];

function ehAbaId(valor: string | null): valor is AbaId {
  return valor === 'pedidos';
}

export function VendasPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const abaParam = searchParams.get('aba');
  const aba: AbaId = ehAbaId(abaParam) ? abaParam : 'pedidos';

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
  const pedidos = usePedidos(espacoId);

  return (
    <div className="flex flex-col gap-6 p-6 lg:p-8">
      {/* header removido -- título vem da Topbar (AppShellEmpresa) */}

      <div role="tablist" aria-label="Vendas" className="flex gap-6 border-b border-border-glass text-sm">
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
        {aba === 'pedidos' && (
          <GlassCard className="flex flex-col gap-4">
            <RotuloDeMicroprocesso codigo="5.1 · 5.3 · 5.4" texto="pedido de venda" />
            {(pedidos.data?.length ?? 0) === 0 ? (
              <p className="text-sm text-text-muted">Nenhum pedido registrado ainda.</p>
            ) : (
              // `PedidosDoEspaco.tsx` (T7) substitui esta lista crua quando chegar.
              <ul className="flex flex-col gap-2">
                {pedidos.data?.map((pedido) => (
                  <li key={pedido.id} className="text-sm text-text-secondary">
                    {pedido.numero ?? pedido.id}
                  </li>
                ))}
              </ul>
            )}
          </GlassCard>
        )}
      </PainelQueEntra>
    </div>
  );
}

/**
 * Fade curto + subida de 4px na montagem de cada painel — mesmo idioma de
 * `ComercialPage.tsx:96-127`, copiado, não inventado.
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
