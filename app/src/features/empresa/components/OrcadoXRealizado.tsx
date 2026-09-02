import { useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { Button, GlassCard, cn } from '../../../components/ui';
import { formatBRL } from '../../../lib/format';
import { agregarOrcadoPorCentro, nomeDoCentro } from '../../../lib/agregacao';
import type { CentroOrcado } from '../../../lib/agregacao';
import { useCriarOrcamento, useOrcamentos, useSetores } from '../../../lib/hooks';
import type { Categoria, Transacao, UUID } from '../../../types';
import { AddOrcamentoDialog } from '../../gastos/components/AddOrcamentoDialog';
import type { OrcamentoFormValue } from '../../gastos/components/AddOrcamentoDialog';
import { useMesAtivo } from '../mesAtivoContexto';

/** Que lado do orçamento este cartão mostra — ver o docblock do componente. */
export type LadoDoOrcamento = 'gasto' | 'receita';

/**
 * Orçado × realizado por centro de custo (microprocesso `2.6`, ver
 * `docs/MAPA-DE-PROCESSOS.md`) — aba própria (`OrcamentoPage`, Task 14).
 *
 * ⚠️ Morou dentro da aba DRE até a Task 14 (Ruling 12 do controlador: o
 * comparativo mora na mesma família do 2.3, DRE gerencial, que já agrega por
 * categoria e período; não ganharia aba própria). O dono reverteu essa
 * decisão em 23/08 — o mapa de processos confirma que `2.6` não pertence ao
 * `2.3`. Este componente não mudou de comportamento, só de quem o renderiza.
 *
 * Cada BLOCO é um centro de custo (setor + mês, migration 0037): a soma
 * orçado × realizado, filtrada pelas transações do MESMO setor, vive em
 * `agregarOrcadoPorCentro` (`lib/agregacao.ts`, extraída daqui na Task 5 —
 * move puro, mesmo cálculo).
 *
 * ── Fase Metas de receita (02/09, `1.2` metas e budget) ────────────────────
 * O MESMO componente serve os dois lados do orçamento, pela prop `lado`:
 * - `gasto` (o de sempre): tetos por categoria de DESPESA; barra de uso,
 *   estouro hachurado, alerta a 75%. Rótulos, `data-testid` e textos
 *   INALTERADOS — os testes de `orcamento-centro.spec.ts` continuam valendo.
 * - `receita`: METAS por categoria de RECEITA; bater a meta é bom, então a
 *   barra enche de `--positive` ao chegar/passar (nunca a hachura vermelha),
 *   e o alerta só acende quando o mês já vai avançado (dia ≥ 20, ou mês
 *   ativo já passado) e ainda está abaixo da metade — para não gritar no
 *   dia 3.
 * Só entram no cartão os centros que têm orçamento DAQUELE lado.
 */
export function OrcadoXRealizado({
  espacoId,
  itens,
  itensPending,
  itensError,
  categorias,
  categoriasPending,
  categoriasError,
  mesReferencia,
  mesLabel,
  lado = 'gasto',
}: {
  espacoId: UUID | null;
  /**
   * Transações do mês em foco, no MESMO formato que `DrePage` já busca —
   * `OrcamentoPage` (Task 14) faz sua própria `useTransacoes` para o mesmo
   * período; o React Query dedupe pela `queryKey` quando as duas abas foram
   * visitadas na mesma sessão, mas isto não é mais "nenhuma consulta extra"
   * garantida (era, quando as duas viviam na mesma página).
   */
  itens: Transacao[];
  itensPending: boolean;
  itensError: boolean;
  categorias: Categoria[] | undefined;
  categoriasPending: boolean;
  categoriasError: boolean;
  /** `YYYY-MM` do mês em foco — mesmo formato de `orcamentos.mes_referencia`. */
  mesReferencia: string;
  mesLabel: string;
  lado?: LadoDoOrcamento;
}) {
  const setoresQuery = useSetores(espacoId);
  const orcamentosQuery = useOrcamentos({ mesReferencia });
  const criarOrcamento = useCriarOrcamento();
  const { ehMesCorrente } = useMesAtivo();
  const [dialogAberto, setDialogAberto] = useState(false);
  const ehReceita = lado === 'receita';

  const isPending = itensPending || setoresQuery.isPending || orcamentosQuery.isPending;
  const isError = itensError || setoresQuery.isError || orcamentosQuery.isError;

  // "Definir orçamento" abre o AddOrcamentoDialog com `categoriasDoLado`
  // (abaixo) — que fica `[]` enquanto `categorias` está em voo OU falhou.
  // `[]` categorias faz o diálogo achar que "todas já têm orçamento" e
  // escrever isso na tela (`AddOrcamentoDialog.tsx`, ramo `semCategorias`) —
  // um fato FALSO, não um estado vazio genuíno. O botão trava até os quatro
  // dados que o diálogo consome (itens/setores/orçamentos/categorias)
  // resolverem sem erro (achado Important 2 da revisão).
  const botaoDesabilitado = isPending || isError || categoriasPending || categoriasError;

  // Apresentação em barras-bala (Task 9): UM bloco por CENTRO DE CUSTO. A
  // soma em si (Task 19, protegida — "a soma não pode mudar", decisão do
  // dono) vive em `agregarOrcadoPorCentro` (`lib/agregacao.ts`), extraída
  // deste componente na Task 5 (Painel-hub) como um MOVE puro — mesmo
  // cálculo linha a linha, em CENTAVOS INTEIROS, só de endereço novo — para
  // `OrcadoCompacto` reusar sem duplicar a lógica. Desde a fase Metas, a
  // função também separa o lado de receita; aqui só se filtra o lado pedido.
  const centros = useMemo(() => {
    return agregarOrcadoPorCentro(orcamentosQuery.data ?? [], itens, categorias ?? [])
      .filter((c) => (ehReceita ? c.metaCent > 0 : c.orcadoCent > 0))
      .sort((a, b) =>
        nomeDoCentro(a.setorId, setoresQuery.data, setoresQuery.isPending).localeCompare(
          nomeDoCentro(b.setorId, setoresQuery.data, setoresQuery.isPending),
          'pt-BR',
        ),
      );
  }, [orcamentosQuery.data, itens, categorias, ehReceita, setoresQuery.data, setoresQuery.isPending]);

  const centrosNoAlvo = ehReceita
    ? centros.filter((c) => c.alcancadoCent >= c.metaCent).length
    : centros.filter((c) => c.realizadoCent <= c.orcadoCent).length;

  // Todas as categorias do LADO: o formulário não pré-filtra por "já tem
  // orçamento", porque agora a mesma categoria pode ter um orçamento por
  // centro — checar "já orçada" exigiria saber o centro ANTES de abrir o
  // formulário. Uma tentativa duplicada (mesma categoria+centro+mês) é
  // recusada pelo banco (UNIQUE da 0037); não é um caminho comum.
  const categoriasDoLado = useMemo(
    () => (categorias ?? []).filter((c) => c.tipo === (ehReceita ? 'receita' : 'despesa')),
    [categorias, ehReceita],
  );

  // Mês avançado: o alerta da META só faz sentido quando ainda dá tempo de
  // reagir mas já passou da metade do caminho — ou quando o mês já fechou.
  const mesAvancado = !ehMesCorrente || new Date().getDate() >= 20;

  function handleSalvar(input: OrcamentoFormValue) {
    criarOrcamento.mutate({
      categoria_id: input.categoria_id,
      limite: input.limite,
      mes_referencia: mesReferencia,
      setor_id: input.setor_id,
    });
    setDialogAberto(false);
  }

  const textos = ehReceita
    ? {
        titulo: 'Metas de receita',
        subtitulo: `Meta × alcançado em ${mesLabel}.`,
        botao: 'Definir meta',
        erro: 'Não consegui carregar as metas de receita agora. Recarregue a página.',
        carregando: 'Carregando as metas de receita…',
        vazio: `Nenhuma meta definida para ${mesLabel}.`,
        rodape: `${centrosNoAlvo} de ${centros.length} setores com a meta batida`,
        testId: 'metas-receita',
        testIdLista: 'lista-metas-receita',
      }
    : {
        titulo: 'Orçamento por centro de custo',
        subtitulo: `Orçado × realizado em ${mesLabel}.`,
        botao: 'Definir orçamento',
        erro: 'Não consegui carregar o orçamento por centro de custo agora. Recarregue a página.',
        carregando: 'Carregando o orçamento por centro de custo…',
        vazio: `Nenhum orçamento definido para ${mesLabel}.`,
        rodape: `${centrosNoAlvo} de ${centros.length} centros dentro do orçado`,
        testId: 'orcado-realizado',
        testIdLista: 'lista-orcado-realizado',
      };

  return (
    <GlassCard padding="none" className="overflow-x-auto" data-testid={textos.testId}>
      <div className="flex flex-wrap items-baseline justify-between gap-3 border-b border-border-glass p-5">
        <div>
          <h2 className="text-lg font-semibold text-text-primary">{textos.titulo}</h2>
          <p className="text-sm text-text-secondary">{textos.subtitulo}</p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          disabled={botaoDesabilitado}
          onClick={() => setDialogAberto(true)}
        >
          <Plus size={16} strokeWidth={2.5} aria-hidden />
          {textos.botao}
        </Button>
      </div>

      {isError ? (
        <p role="alert" className="p-5 text-sm text-negative">
          {textos.erro}
        </p>
      ) : isPending ? (
        <div className="h-24 animate-pulse" role="status" aria-live="polite">
          <span className="sr-only">{textos.carregando}</span>
        </div>
      ) : centros.length === 0 ? (
        <p className="p-5 text-sm text-text-secondary">{textos.vazio}</p>
      ) : (
        <div className="p-5">
          <ul data-testid={textos.testIdLista} className="flex flex-col gap-5">
            {centros.map((c) => {
              const nome = nomeDoCentro(c.setorId, setoresQuery.data, setoresQuery.isPending);
              return ehReceita ? (
                <BlocoDeMeta key={c.setorId ?? 'sem-centro'} nome={nome} centro={c} mesAvancado={mesAvancado} />
              ) : (
                <BlocoDeTeto key={c.setorId ?? 'sem-centro'} nome={nome} centro={c} />
              );
            })}
          </ul>
          <div className="mt-4 flex items-center gap-2 border-t border-border-glass pt-4 text-xs text-text-secondary">
            {textos.rodape}
          </div>
        </div>
      )}

      <AddOrcamentoDialog
        open={dialogAberto}
        onClose={() => setDialogAberto(false)}
        onSalvar={handleSalvar}
        categoriasDisponiveis={categoriasDoLado}
        setoresDisponiveis={setoresQuery.data ?? []}
        mesLabel={mesLabel}
        rotulos={
          ehReceita
            ? {
                titulo: 'Definir meta',
                descricao: `Defina uma meta de receita por categoria para ${mesLabel}.`,
                valor: 'Meta mensal',
                erroValor: 'Informe uma meta maior que zero.',
                salvar: 'Salvar meta',
                semCategorias: `Não há categoria de receita para definir meta em ${mesLabel}. Crie uma categoria de receita primeiro.`,
              }
            : undefined
        }
      />
    </GlassCard>
  );
}

/** Um centro no lado GASTO — barra, textos e cores exatamente como antes da fase Metas. */
function BlocoDeTeto({ nome, centro: c }: { nome: string; centro: CentroOrcado }) {
  // Mesma disciplina de `emCentavos` em `lib/agregacao.ts` e do achado
  // Minor 7 da revisão: comparações em CENTAVOS INTEIROS, nunca nos reais
  // já divididos (`l.realizado > l.orcado` direto), para não acender
  // "estourado"/faixa errada por erro de ponto flutuante num centro
  // "empatado" com o teto.
  const estourado = c.realizadoCent > c.orcadoCent;
  const emAlerta = !estourado && c.orcadoCent > 0 && c.realizadoCent * 4 >= c.orcadoCent * 3;
  const percentualLargura = c.orcadoCent > 0 ? Math.min(c.realizadoCent / c.orcadoCent, 1) * 100 : 0;
  const percentualUsado = c.orcadoCent > 0 ? Math.round((c.realizadoCent / c.orcadoCent) * 100) : 0;
  const gasto = c.realizadoCent / 100;
  const limite = c.orcadoCent / 100;

  return (
    <li aria-label={nome} className="flex flex-col gap-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-sm font-semibold text-text-primary">{nome}</span>
        <span className="num font-dado text-xs text-text-secondary">
          <b className="font-semibold text-text-primary">{formatBRL(gasto)}</b> de {formatBRL(limite)}
        </span>
      </div>
      <div aria-hidden className="h-3.5 overflow-hidden rounded-pill border border-border-glass bg-surface-hover">
        <div
          className={cn('h-full rounded-pill', estourado ? undefined : emAlerta ? 'bg-alerta-soft' : 'bg-accent-soft')}
          style={
            estourado
              ? {
                  width: `${percentualLargura}%`,
                  backgroundColor: 'var(--color-negative-soft)',
                  backgroundImage:
                    'repeating-linear-gradient(-45deg, var(--color-negative-soft) 0 6px, var(--color-negative) 6px 8px)',
                }
              : { width: `${percentualLargura}%` }
          }
        />
      </div>
      <p className="text-xs text-text-secondary">
        {estourado ? (
          <span className="font-semibold text-negative">
            estourou em {formatBRL(gasto - limite)} ({percentualUsado}%)
          </span>
        ) : (
          <span className={emAlerta ? 'text-alerta' : undefined}>
            {percentualUsado}% usado — faltam {formatBRL(limite - gasto)} para o teto
          </span>
        )}
      </p>
    </li>
  );
}

/**
 * Um centro no lado RECEITA. Bater a meta é BOM: a barra enche de
 * `--positive` e o texto vira "meta batida" — nunca a hachura de estouro.
 * Abaixo da meta, a barra é o azul do Volt (`accent-soft`); só vira alerta
 * quando o mês já vai avançado e ainda falta mais da metade.
 */
function BlocoDeMeta({ nome, centro: c, mesAvancado }: { nome: string; centro: CentroOrcado; mesAvancado: boolean }) {
  const batida = c.alcancadoCent >= c.metaCent;
  const fracao = c.metaCent > 0 ? c.alcancadoCent / c.metaCent : 0;
  const emAlerta = !batida && mesAvancado && fracao < 0.5;
  const percentualLargura = Math.min(fracao, 1) * 100;
  const percentual = Math.round(fracao * 100);
  const alcancado = c.alcancadoCent / 100;
  const meta = c.metaCent / 100;
  const diferenca = Math.abs(c.alcancadoCent - c.metaCent) / 100;

  return (
    <li aria-label={nome} data-meta-batida={batida ? 'true' : undefined} className="flex flex-col gap-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-sm font-semibold text-text-primary">{nome}</span>
        <span className="num font-dado text-xs text-text-secondary">
          <b className={cn('font-semibold', batida ? 'text-positive' : 'text-text-primary')}>{formatBRL(alcancado)}</b>{' '}
          de {formatBRL(meta)}
        </span>
      </div>
      <div aria-hidden className="h-3.5 overflow-hidden rounded-pill border border-border-glass bg-surface-hover">
        <div
          className={cn(
            'h-full rounded-pill transition-[width] duration-[var(--duration-base)] motion-reduce:transition-none',
            batida ? 'bg-positive' : emAlerta ? 'bg-alerta-soft' : 'bg-accent-soft',
          )}
          style={{ width: `${percentualLargura}%` }}
        />
      </div>
      <p className="text-xs text-text-secondary">
        {batida ? (
          <span className="font-semibold text-positive">
            meta batida{c.alcancadoCent > c.metaCent ? ` — ${formatBRL(diferenca)} acima` : ''}
          </span>
        ) : (
          <span className={emAlerta ? 'text-alerta' : undefined}>
            {percentual}% da meta — faltam {formatBRL(diferenca)}
          </span>
        )}
      </p>
    </li>
  );
}
