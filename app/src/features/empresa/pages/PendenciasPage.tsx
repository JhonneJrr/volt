import { useSearchParams } from 'react-router-dom';
import { cn } from '../../../components/ui';
import { formatBRL } from '../../../lib/format';
import { useEspacoAtivo } from '../../../lib/espacoAtivoContexto';
import { useAtualizarTransacao, useSetores, useTransacoes } from '../../../lib/hooks';
import { ListaDeLancamentos } from '../components/ListaDeLancamentos';

/**
 * Pendências (Task 3) — o que "A pagar", "A receber" e "Conferência" viram:
 * três telas que eram o MESMO componente (`TitulosPage`, parametrizado por
 * `tipo`) mais uma quase-cópia (`ConferenciaPage`), agora um item de
 * navegação só, com sub-abas (Pagar | Receber | Conferir) — mesmo padrão de
 * casco que `HierarquiaPage` já usa para Pessoas/Cargos/Setores. Cobre os
 * microprocessos `12.1`–`12.4` do `docs/MAPA-DE-PROCESSOS.md`.
 *
 * As rotas ANTIGAS (`empresaPagar`/`empresaReceber`/`empresaConciliacao`)
 * viraram redirects pra cá na Task 4, que também apagou
 * `TitulosPage.tsx`/`ConferenciaPage.tsx`.
 *
 * **Task 8 (Onda C, spec §6, dor 4 do dono):** as 3 sub-abas passam `setores`
 * (via `useSetores(espacoId)`, o MESMO hook de `LancamentosPage`/
 * `GastoPorSetor`) para `ListaDeLancamentos` — puramente aditivo, não muda
 * NENHUM outro comportamento desta tela (ela continua sem `edicaoInline`/
 * `anexos`, que nunca fizeram parte do que Pendências passa).
 *
 * `useMesAtivo` (Task 2) — NÃO É CONSUMIDO aqui, de propósito: pendência não
 * é um corte de mês, é atemporal (uma conta vencida em julho continua "a
 * pagar" em agosto até ser liquidada). Trocar o mês na topbar não deve
 * esvaziar esta lista.
 *
 * ── A barra de sub-abas ──────────────────────────────────────────────────
 * O brief pede "o MESMO componente de sub-abas da Hierarquia". Não existe um
 * componente exportado para importar: `BarraDeAbas` mora dentro de
 * `HierarquiaPage.tsx`, sem `export` (arquivo só exporta `HierarquiaPage`) —
 * e ela guarda a aba ativa em `useState` local, que reseta ao recarregar a
 * página. Esta tela precisa que a aba sobreviva a um reload (`?aba=` na
 * URL), o que `BarraDeAbas` não faz. Por isso `BarraDeSubAbas` abaixo é uma
 * cópia do MESMO padrão visual/a11y (mesmo `role="tablist"`, mesmo
 * sublinhado `border-accent-strong` na aba ativa, mesmo par
 * `aria-selected`/`aria-controls`), só trocando a fonte da verdade de
 * `useState` para `useSearchParams`.
 */

const ABAS = [
  { id: 'pagar', rotulo: 'Pagar' },
  { id: 'receber', rotulo: 'Receber' },
  { id: 'conferir', rotulo: 'Conferir' },
] as const;

type AbaId = (typeof ABAS)[number]['id'];

function ehAbaId(valor: string | null): valor is AbaId {
  return valor === 'pagar' || valor === 'receber' || valor === 'conferir';
}

/** Soma em centavos inteiros — float diverge do numeric exato do Postgres. */
function somarCentavos(itens: { valor: number }[] | undefined): number {
  return (itens ?? []).reduce((s, t) => s + Math.round(t.valor * 100), 0) / 100;
}

export function PendenciasPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const abaParam = searchParams.get('aba');
  const aba: AbaId = ehAbaId(abaParam) ? abaParam : 'pagar';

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

  // Task 8: mesmo hook que `LancamentosPage`/`GastoPorSetor` já usam.
  const { espacoId } = useEspacoAtivo();
  const { data: setores } = useSetores(espacoId);

  // "Conferir" funciona a partir das 3 sub-abas — mesma mutação de
  // `ConferenciaPage.tsx`, uma instância só, compartilhada.
  const atualizar = useAtualizarTransacao();
  const acaoConferir = {
    rotulo: 'Conferir',
    aoClicar: (t: { id: string }) => atualizar.mutate({ id: t.id, alteracoes: { efetivada: true } }),
  };

  // Totalizadores do cabeçalho: independem de qual sub-aba está aberta. Os
  // mesmos filtros que `ListaDeLancamentos` das abas Pagar/Receber usa —
  // mesma `queryKey`, então não duplica requisição enquanto a aba
  // correspondente estiver montada.
  const pendentesSaida = useTransacoes({ tipo: 'saida', efetivada: false, ordem: 'asc' });
  const pendentesEntrada = useTransacoes({ tipo: 'entrada', efetivada: false, ordem: 'asc' });
  const totalAPagar = somarCentavos(pendentesSaida.data);
  const totalAReceber = somarCentavos(pendentesEntrada.data);
  const liquido = Math.round((totalAReceber - totalAPagar) * 100) / 100;

  return (
    <div data-pendencias className="flex flex-col gap-5">
      <div className="flex flex-col gap-4 px-6 pt-6 lg:px-8 lg:pt-8">
        <div>
          <h1 className="text-xl font-bold text-text-primary">Pendências</h1>
          <p className="text-sm text-text-secondary">
            O que ainda não foi liquidado — contas a pagar, a receber e o que falta conferir.
          </p>
        </div>

        <div className="flex items-center gap-2 font-dado text-[10px] font-semibold tracking-[0.14em] text-text-muted uppercase">
          <span className="text-accent-strong">12.1–12.4</span>
          <span>pendências</span>
          <span aria-hidden className="h-px flex-1 bg-border-glass" />
        </div>
        {/* Achado #7 da revisão final: esta página, ao contrário das outras 4
            (Painel/Lançamentos/DRE/Orçamento), já tem um `Eyebrow` de PÁGINA
            logo acima ("12.1–12.4 · pendências") -- reusar o MESMO tratamento
            uppercase/tracked (o que as outras 4 fazem para o subtítulo delas,
            sem um Eyebrow de página por cima) lia como um segundo Eyebrow
            colado no primeiro. O spec original (Task 11, `task-11-brief.md`)
            já pedia "uma linha, `text-text-muted`" -- texto simples, sem
            caixa alta nem tracking, é o que separa visualmente o subtítulo do
            Eyebrow acima dele. */}
        <p className="text-sm text-text-muted">cobrar e pagar</p>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Totalizador rotulo="a pagar" valor={totalAPagar} tom="negativo" testId="pendencias-total-a-pagar" />
          <Totalizador rotulo="a receber" valor={totalAReceber} tom="positivo" testId="pendencias-total-a-receber" />
          <Totalizador
            rotulo="líquido"
            valor={liquido}
            tom={liquido >= 0 ? 'positivo' : 'negativo'}
            testId="pendencias-total-liquido"
          />
        </div>

        <BarraDeSubAbas ativa={aba} aoTrocar={irPara} />
      </div>

      {/* Mesmo cuidado de `HierarquiaPage`: só o painel ativo é MONTADO — um
          `hidden` deixaria os três `ListaDeLancamentos` rodando `useTransacoes`
          ao mesmo tempo, sem necessidade nenhuma (o cabeçalho já tem suas
          próprias duas queries, acima). */}
      {aba === 'pagar' && (
        <div id="painel-pagar" role="tabpanel" aria-labelledby="aba-pagar" className="px-6 pb-8 lg:px-8">
          <ListaDeLancamentos
            filtro={{ tipo: 'saida', efetivada: false, ordem: 'asc' }}
            vazio="Nenhuma conta em aberto. Toda saída lançada já foi liquidada."
            idDoTotal="total-a-pagar"
            acao={acaoConferir}
            setores={setores}
          />
        </div>
      )}

      {aba === 'receber' && (
        <div id="painel-receber" role="tabpanel" aria-labelledby="aba-receber" className="px-6 pb-8 lg:px-8">
          <ListaDeLancamentos
            filtro={{ tipo: 'entrada', efetivada: false, ordem: 'asc' }}
            vazio="Nada a receber em aberto no momento."
            idDoTotal="total-a-receber"
            acao={acaoConferir}
            setores={setores}
          />
        </div>
      )}

      {aba === 'conferir' && (
        <div id="painel-conferir" role="tabpanel" aria-labelledby="aba-conferir" className="px-6 pb-8 lg:px-8">
          <ListaDeLancamentos
            filtro={{ efetivada: false, ordem: 'asc' }}
            vazio="Nada pendente de conferência."
            idDoTotal="total-a-conferir"
            acao={acaoConferir}
            setores={setores}
          />
        </div>
      )}
    </div>
  );
}

/** Mesmo estilo `.vt` do protótipo (`prototipo-funcional/index.html`): pílula
 *  compacta, rótulo em caixa baixa, valor em destaque — aqui via tokens
 *  semânticos (`bg-positive-soft`/`bg-negative-soft`), nunca cor crua. */
function Totalizador({
  rotulo,
  valor,
  tom,
  testId,
}: {
  rotulo: string;
  valor: number;
  tom: 'positivo' | 'negativo';
  testId: string;
}) {
  return (
    <div
      className={cn(
        'flex-1 rounded-glass-sm p-3 font-dado text-xs',
        tom === 'positivo' ? 'bg-positive-soft text-positive' : 'bg-negative-soft text-negative',
      )}
    >
      {rotulo}
      <span data-testid={testId} className="num font-dado mt-0.5 block text-sm font-bold">
        {formatBRL(valor)}
      </span>
    </div>
  );
}

/** Cópia do padrão visual/a11y de `BarraDeAbas` (`HierarquiaPage.tsx`), com a
 *  fonte da verdade em `?aba=` (via `useSearchParams`) em vez de `useState`
 *  local — ver o docblock do arquivo para o porquê de não importar de lá. */
function BarraDeSubAbas({ ativa, aoTrocar }: { ativa: AbaId; aoTrocar: (a: AbaId) => void }) {
  return (
    <div role="tablist" aria-label="Pendências" className="flex gap-6 border-b border-border-glass text-sm">
      {ABAS.map((item) => (
        <button
          key={item.id}
          type="button"
          role="tab"
          id={`aba-${item.id}`}
          aria-selected={ativa === item.id}
          aria-controls={`painel-${item.id}`}
          onClick={() => aoTrocar(item.id)}
          className={cn(
            'flex min-h-11 items-center border-b-2 px-0.5 font-medium transition-colors',
            'duration-[var(--duration-fast)] ease-glass',
            'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
            ativa === item.id
              ? 'border-accent-strong text-text-primary'
              : 'border-transparent text-text-secondary hover:text-text-primary',
          )}
        >
          {item.rotulo}
        </button>
      ))}
    </div>
  );
}
