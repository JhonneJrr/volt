import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { cn } from '../../components/ui';
import { useEspacoAtivo } from '../../lib/espacoAtivoContexto';
import { useNomesDeClientes, useOportunidades } from '../../lib/hooks';
import { ComissoesDoEspaco } from './components/ComissoesDoEspaco';
import { PedidosDoEspaco } from './components/PedidosDoEspaco';
import { PoliticaDoEspaco } from './components/PoliticaDoEspaco';

/**
 * Vendas (fase 1 de Vendas, 04/09/2026) — a 11ª aba do Volt Empresa, abrindo o
 * setor 5 do `docs/MAPA-DE-PROCESSOS.md`. Pedido que nasce de uma oportunidade
 * `ganho`, com itens, desconto sob alçada (`aprovar_desconto`) e, ao ser
 * aprovado, uma conta a receber por parcela em `transacoes`.
 *
 * Microprocessos: `5.1`/`5.3`/`5.4` — pedido de venda.
 *
 * ── T7 encaixou o miolo ──────────────────────────────────────────────────────
 * O painel `'pedidos'` é `<PedidosDoEspaco espacoId={espacoId} />` -- a tabela,
 * a ficha dos seis estados de recebível e o diálogo de criação/edição vivem
 * lá dentro (T6/T7).
 *
 * ── `?novo=` -- a costura com Comercial (T9) ─────────────────────────────────
 * O botão "Gerar pedido" da oportunidade `ganho` (`OportunidadesDoEspaco.tsx`)
 * navega para `paths.empresaVendas?novo=<oportunidade_id>`. Esta página lê o
 * parâmetro, acha a oportunidade em `useOportunidades` (mesma lista que o
 * Comercial já busca -- nenhuma porta nova ao backend) e monta
 * `oportunidadeParaNovoPedido` com cliente e oportunidade resolvidos, que desce
 * para `PedidosDoEspaco`. Enquanto a lista de oportunidades ainda não chegou,
 * ou o id não bate com nenhuma, o valor é `null` -- sem `?novo=`, o diálogo de
 * criação simplesmente não abre sozinho.
 *
 * `limparNovo` desce junto: `PedidosDoEspaco` chama de volta quando o diálogo
 * fecha (salvo ou cancelado), tirando `?novo=` da URL. Sem isso o parâmetro
 * sobrevive ao fechamento e um F5 depois reabre o diálogo de criação sozinho
 * -- a montagem do componente lê `?novo=` do zero e não distingue "primeira
 * vez" de "usuário já fechou e recarregou a página".
 *
 * Mecanismo de sub-abas copiado de `ComercialPage.tsx:31-94` — nasceu com
 * **uma** aba só (`Pedidos`) porque `5.6` (comissão) seria a segunda e
 * reformar depois custaria mais que já nascer com a estrutura de `?aba=`.
 *
 * ── T9 fecha o setor 5 com as outras duas sub-abas ───────────────────────────
 * `Comissões` (`5.6` apuração de comissão) e `Política` (`5.2` conferência da
 * política comercial) chegam como painéis irmãos de `Pedidos`, no mesmo
 * mecanismo -- `ComissoesDoEspaco` e `PoliticaDoEspaco` (T7/T8) já existiam
 * prontos, esta tarefa só os encaixa. Continua abrindo em `pedidos`.
 */

const ABAS = [
  { id: 'pedidos', rotulo: 'Pedidos' },
  { id: 'comissoes', rotulo: 'Comissões' },
  { id: 'politica', rotulo: 'Política' },
] as const;

type AbaId = (typeof ABAS)[number]['id'];

function ehAbaId(valor: string | null): valor is AbaId {
  return valor === 'pedidos' || valor === 'comissoes' || valor === 'politica';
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

  // `?novo=<oportunidade_id>` -- a costura com o botão "Gerar pedido" do
  // Comercial (T9). Resolve cliente e oportunidade AQUI, uma vez, em vez de
  // `PedidosDoEspaco` importar `useOportunidades` só para isso.
  const novoParam = searchParams.get('novo');
  //  ANEXO 2 da Task 11: o nome do cliente vinha por embed do PostgREST
  //  (`cliente:clientes(nome)`), que voltaria `null` para quem tem o verbo
  //  deste modulo e nao tem `ver_comercial`. Vem da view `clientes_para_escolha`.
  const nomesDeClientes = useNomesDeClientes(espacoId);
  const oportunidades = useOportunidades(espacoId);
  const oportunidadeOrigem = oportunidades.data?.find((o) => o.id === novoParam) ?? null;
  const oportunidadeParaNovoPedido =
    novoParam !== null && oportunidadeOrigem !== null
      ? {
          oportunidadeId: oportunidadeOrigem.id,
          clienteId: oportunidadeOrigem.cliente_id,
          clienteNome: nomesDeClientes.get(oportunidadeOrigem.cliente_id) ?? '—',
        }
      : null;

  // Achado (investigação) da rodada de consertos da fase 1: sem isto, `?novo=`
  // sobrevive ao fechamento do diálogo e um F5 reabre a criação sozinha.
  function limparNovo() {
    setSearchParams(
      (prev) => {
        if (!prev.has('novo')) return prev;
        const proximo = new URLSearchParams(prev);
        proximo.delete('novo');
        return proximo;
      },
      { replace: true },
    );
  }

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
          <PedidosDoEspaco
            espacoId={espacoId}
            oportunidadeParaNovoPedido={oportunidadeParaNovoPedido}
            limparNovo={limparNovo}
          />
        )}
        {/*
          `key={espacoId}` NAO e enfeite: trocar de empresa no seletor nao
          remonta estes componentes sozinho, e `PoliticaDoEspaco` guarda os
          campos do formulario em estado local. Sem a chave, os campos ficavam
          com o teto da empresa ANTERIOR e "Salvar politica" gravava a politica
          de uma empresa em cima da outra -- corrupcao de dado silenciosa,
          achada pela revisao externa da branch em 04/09.

          O componente tambem se defende por dentro (guarda `carregadoDe`), e as
          duas defesas existem de proposito: a chave e estrutural e nao depende
          de ninguem lembrar da regra ao mexer no componente depois.
        */}
        {aba === 'comissoes' && <ComissoesDoEspaco key={espacoId ?? 'sem-espaco'} espacoId={espacoId} />}
        {aba === 'politica' && <PoliticaDoEspaco key={espacoId ?? 'sem-espaco'} espacoId={espacoId} />}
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
