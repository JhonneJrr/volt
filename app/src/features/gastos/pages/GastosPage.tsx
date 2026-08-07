import { useCallback, useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { GlassCard, Button, Icone } from '../../../components/ui';
import { DonutGastosPorCategoria, StatTile } from '../../../components/charts';
import type { FatiaCategoria } from '../../../components/charts';
import {
  Eclusa,
  GotaCriacao,
  LequeMagnetico,
  Reservatorio,
  acaoLocal,
  acaoRemota,
  comportamentoDeScroll,
  useAberturaPorRota,
} from '../../../components/fluxo';
import { nivelDeOrcamento } from '../../../lib/fluxo';
import { formatBRL, formatPercent, hojeLocalISO } from '../../../lib/format';
import type { NotaLida } from '../../../lib/services/lerNota';
import type { Categoria, Conta, Orcamento, Transacao } from '../../../types';
import { useFotoNota } from '../useFotoNota';
import { useGastosData } from '../useGastosData';
import { AddGastoDialog } from '../components/AddGastoDialog';
import { AddOrcamentoDialog } from '../components/AddOrcamentoDialog';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { FiltrosGastos } from '../components/FiltrosGastos';
import type { Periodo } from '../components/FiltrosGastos';
import { ListaGastos } from '../components/ListaGastos';

function mesRefDe(data: Date): string {
  return `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, '0')}`;
}

function rotuloMes(data: Date): string {
  const nome = data.toLocaleDateString('pt-BR', { month: 'long' });
  return `${nome.charAt(0).toUpperCase()}${nome.slice(1)} ${data.getFullYear()}`;
}

function noPeriodo(data: string, periodo: Periodo): boolean {
  if (periodo === 'mes') return true;
  const dia = Number(data.slice(8, 10));
  return periodo === 'primeira' ? dia <= 15 : dia >= 16;
}

function somar(itens: Transacao[]): number {
  return itens.reduce((acc, t) => acc + t.valor, 0);
}

/** Acha o id da categoria de despesa cujo NOME bate com a sugestão da leitura da nota. */
function idDaCategoriaPorNome(
  categorias: Categoria[],
  nome: string | null | undefined,
): string | undefined {
  if (!nome) return undefined;
  return categorias.find((c) => c.nome === nome)?.id;
}

function IconeSeta({ direcao }: { direcao: 'anterior' | 'proximo' }) {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" aria-hidden>
      <path
        d={direcao === 'anterior' ? 'M15 6l-6 6 6 6' : 'M9 6l6 6-6 6'}
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function BotaoMes({
  direcao,
  onClick,
}: {
  direcao: 'anterior' | 'proximo';
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={direcao === 'anterior' ? 'Mês anterior' : 'Próximo mês'}
      className="flex size-10 items-center justify-center rounded-pill border border-border-glass bg-surface text-text-secondary backdrop-blur-xl transition-colors duration-[var(--duration-fast)] ease-glass hover:bg-surface-hover hover:text-text-primary focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2"
    >
      <IconeSeta direcao={direcao} />
    </button>
  );
}

function LoadingSkeleton() {
  return (
    <div className="flex flex-col gap-6" role="status" aria-live="polite">
      <span className="sr-only">Carregando gastos…</span>
      <div className="grid gap-4 sm:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-28 animate-pulse rounded-glass bg-surface" />
        ))}
      </div>
      <div className="h-72 animate-pulse rounded-glass bg-surface" />
      <div className="h-56 animate-pulse rounded-glass bg-surface" />
    </div>
  );
}

function EmptyState({ onAdicionar }: { onAdicionar: () => void }) {
  return (
    <GlassCard className="flex flex-col items-center gap-4 py-14 text-center">
      <span
        aria-hidden
        className="flex size-16 items-center justify-center rounded-glass-lg bg-accent-soft text-accent-strong"
      >
        <Icone nome="receipt" size={30} />
      </span>
      <div>
        <p className="text-lg font-semibold text-text-primary">Nenhum gasto por aqui</p>
        <p className="mx-auto mt-1 max-w-xs text-sm text-text-secondary">
          Nada lançado neste período. Que tal registrar sua primeira despesa?
        </p>
      </div>
      <Button onClick={onAdicionar}>Adicionar gasto</Button>
    </GlassCard>
  );
}

export function GastosPage() {
  const {
    loading,
    categorias,
    contas,
    orcamentos,
    transacoes,
    adicionarGasto,
    editarGasto,
    removerGasto,
    criarOrcamento,
    editarOrcamento,
    removerOrcamento,
  } = useGastosData();

  const navegar = useNavigate();
  const [gotaAtiva, setGotaAtiva] = useState(false);

  const [cursor, setCursor] = useState<Date>(() => {
    const hoje = new Date();
    return new Date(hoje.getFullYear(), hoje.getMonth(), 1);
  });
  const [categoriaSelecionada, setCategoriaSelecionada] = useState<string | null>(null);
  const [periodo, setPeriodo] = useState<Periodo>('mes');
  const [dialogAberto, setDialogAberto] = useState(false);
  const [gastoEmEdicao, setGastoEmEdicao] = useState<Transacao | null>(null);
  const [gastoParaExcluir, setGastoParaExcluir] = useState<Transacao | null>(null);
  const [orcamentoDialogAberto, setOrcamentoDialogAberto] = useState(false);
  const [orcamentoEmEdicao, setOrcamentoEmEdicao] = useState<Orcamento | null>(null);
  const [orcamentoParaExcluir, setOrcamentoParaExcluir] = useState<Orcamento | null>(null);
  const [notaLida, setNotaLida] = useState<NotaLida | null>(null);

  const fotoNota = useFotoNota({
    categorias,
    aoLer: (nota) => {
      setNotaLida(nota);
      setDialogAberto(true);
    },
  });

  const mesRef = mesRefDe(cursor);
  const cursorAnterior = new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1);
  const mesRefAnterior = mesRefDe(cursorAnterior);

  const categoriaPorId = useMemo(
    () => new Map<string, Categoria>(categorias.map((c) => [c.id, c])),
    [categorias],
  );
  const contaPorId = useMemo(
    () => new Map<string, Conta>(contas.map((c) => [c.id, c])),
    [contas],
  );

  // Só saídas.
  const saidas = useMemo(() => transacoes.filter((t) => t.tipo === 'saida'), [transacoes]);

  const baseMes = useMemo(
    () => saidas.filter((t) => t.data.slice(0, 7) === mesRef),
    [saidas, mesRef],
  );
  const basePeriodo = useMemo(
    () => baseMes.filter((t) => noPeriodo(t.data, periodo)),
    [baseMes, periodo],
  );

  const listaFiltrada = useMemo(() => {
    const arr = basePeriodo.filter(
      (t) => categoriaSelecionada === null || t.categoria_id === categoriaSelecionada,
    );
    return [...arr].sort((a, b) => {
      if (a.data !== b.data) return a.data < b.data ? 1 : -1;
      return a.criado_em < b.criado_em ? 1 : -1;
    });
  }, [basePeriodo, categoriaSelecionada]);

  const totalMes = useMemo(() => somar(baseMes), [baseMes]);
  const totalAnterior = useMemo(
    () => somar(saidas.filter((t) => t.data.slice(0, 7) === mesRefAnterior)),
    [saidas, mesRefAnterior],
  );

  // Agregação por categoria (do período em foco) para donut + maior categoria.
  const agregados = useMemo(() => {
    const somaPorCat = new Map<string, number>();
    for (const t of basePeriodo) {
      const chave = t.categoria_id ?? 'sem-categoria';
      somaPorCat.set(chave, (somaPorCat.get(chave) ?? 0) + t.valor);
    }
    return Array.from(somaPorCat.entries()).map(([id, valor]) => {
      const cat = categoriaPorId.get(id);
      return {
        id,
        nome: cat?.nome ?? 'Outros',
        icone: cat?.icone ?? 'tag',
        valor,
        cor: cat?.cor,
      };
    });
  }, [basePeriodo, categoriaPorId]);

  const porCategoria = useMemo<FatiaCategoria[]>(
    () => agregados.map((a) => ({ categoria: a.nome, valor: a.valor, cor: a.cor })),
    [agregados],
  );

  const maiorCategoria = useMemo(() => {
    if (agregados.length === 0) return null;
    return agregados.reduce((maior, atual) => (atual.valor > maior.valor ? atual : maior));
  }, [agregados]);

  const totalPeriodo = somar(basePeriodo);

  // Sparkline: total por dia ao longo do mês.
  const sparklineMes = useMemo(() => {
    const dias = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0).getDate();
    const serie = new Array<number>(dias).fill(0);
    for (const t of baseMes) {
      const dia = Number(t.data.slice(8, 10));
      if (dia >= 1 && dia <= dias) serie[dia - 1] += t.valor;
    }
    return serie;
  }, [baseMes, cursor]);

  const orcamentosDoMes = useMemo(
    () => orcamentos.filter((o) => o.mes_referencia === mesRef),
    [orcamentos, mesRef],
  );

  // Nível da água do Reservatório: quanto do orçamento TOTAL do mês já foi usado.
  const nivelAgua = useMemo(() => {
    const limiteTotal = orcamentosDoMes.reduce((s, o) => s + o.limite, 0);
    return nivelDeOrcamento(totalMes, limiteTotal);
  }, [orcamentosDoMes, totalMes]);

  // O nível NÃO é publicado para o Mar do AppShell: o dono avaliou a água de
  // fundo em aparelho real (2026-07-31) e pediu para tirá-la — gostou da água
  // dentro do cartão (o Reservatório, fase FLUXO), não da do fundo. O Mar fica em
  // CALMARIA, que é o estado padrão do contexto. Para trazer de volta, basta
  // `useMar(nivelAgua)` aqui; o mecanismo continua inteiro e testado.

  // A gota só faz sentido com o Reservatório à vista: sobe a página antes de
  // soltá-la (spec, Parte 3). `useCallback` é obrigatório — `GotaCriacao` tem
  // `aoTerminar` nas deps do efeito e uma arrow inline reiniciaria o timer.
  const encerrarGota = useCallback(() => setGotaAtiva(false), []);
  const dispararGota = useCallback(() => {
    window.scrollTo({ top: 0, behavior: comportamentoDeScroll() });
    setGotaAtiva(true);
  }, []);

  // Outra aba pode ter mandado abrir um diálogo daqui (leque cross-tab).
  useAberturaPorRota((id) => {
    if (id === 'gasto') setDialogAberto(true);
    else if (id === 'orcamento') setOrcamentoDialogAberto(true);
  });

  // Categorias de despesa ainda SEM orçamento no mês visível: só essas podem ser
  // orçadas (respeita o UNIQUE espaco_id+categoria_id+mes_referencia — a coluna
  // se chamava `usuario_id` até a migration 0024 re-escopar a unique pelo rename).
  const categoriasSemOrcamento = useMemo(() => {
    const jaOrcadas = new Set(orcamentosDoMes.map((o) => o.categoria_id));
    return categorias.filter((c) => !jaOrcadas.has(c.id));
  }, [categorias, orcamentosDoMes]);

  // Delta vs. mês anterior. Gastar mais = tom negativo (mesmo com seta pra cima).
  const delta = useMemo(() => {
    if (totalAnterior <= 0) return undefined;
    const variacao = (totalMes - totalAnterior) / totalAnterior;
    const igual = Math.abs(totalMes - totalAnterior) < 0.005;
    const subiu = totalMes > totalAnterior;
    return {
      valor: formatPercent(variacao, { sinal: true }),
      direcao: (igual ? 'estavel' : subiu ? 'subiu' : 'desceu') as
        | 'estavel'
        | 'subiu'
        | 'desceu',
      tom: (igual ? 'neutral' : subiu ? 'negative' : 'positive') as
        | 'neutral'
        | 'negative'
        | 'positive',
      descricao: 'vs. mês anterior',
    };
  }, [totalMes, totalAnterior]);

  const hojeIso = hojeLocalISO();
  const dataPadrao = mesRef === mesRefDe(new Date()) ? hojeIso : `${mesRef}-01`;

  const semGastosNoPeriodo = basePeriodo.length === 0;

  // Espelha a guarda da CompartilharPage (`aguardandoLeitura`): enquanto a foto
  // está sendo LIDA, o dialog de CRIAÇÃO não abre. A `notaLida` ainda vai chegar
  // e, por `aoLer`, abrir o dialog já pré-preenchido. Sem isto, tocar
  // "Adicionar"/FAB e digitar durante os 2-5s da leitura faria o `reset()` do
  // AddGastoDialog (efeito de sincronização ao abrir, AddGastoDialog.tsx) apagar
  // o texto no instante em que a nota chegasse. `lendo` volta a `false` tanto no
  // sucesso quanto no erro (o `finally` de `useFotoNota`), então após uma falha
  // o "Novo gasto" manual volta a abrir normalmente. A EDIÇÃO (`gastoEmEdicao`)
  // não depende da leitura e segue abrindo — não é bloqueada por esta guarda.
  const aguardandoLeitura = fotoNota.lendo;

  return (
    <div className="flex flex-col gap-6">
      <Reservatorio
        titulo="GASTOS"
        periodo={
          <span className="flex items-center gap-1.5">
            <BotaoMes
              direcao="anterior"
              onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1))}
            />
            <span className="min-w-[5.5rem] text-center" aria-live="polite">
              {rotuloMes(cursor)}
            </span>
            <BotaoMes
              direcao="proximo"
              onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1))}
            />
          </span>
        }
        valor={formatBRL(totalMes)}
        delta={
          delta ? (
            <span className={delta.tom === 'negative' ? 'text-negative' : 'text-positive'}>
              {delta.valor} {delta.descricao}
            </span>
          ) : null
        }
        nivel={nivelAgua}
        rotuloBotao="Adicionar"
        onAdicionar={() => setDialogAberto(true)}
      />

      {loading ? (
        <LoadingSkeleton />
      ) : (
        <>
          <FiltrosGastos
            categorias={categorias}
            categoriaSelecionada={categoriaSelecionada}
            onCategoria={setCategoriaSelecionada}
            periodo={periodo}
            onPeriodo={setPeriodo}
          />

          {/* Indicadores */}
          <div className="grid gap-4 sm:grid-cols-3">
            <StatTile
              balanco={0}
              label="Gasto no período"
              valor={formatBRL(totalPeriodo)}
              delta={periodo === 'mes' ? delta : undefined}
              sparkline={periodo === 'mes' ? sparklineMes : undefined}
              cor="var(--color-negative)"
            />
            <StatTile
              balanco={1}
              label="Mês anterior"
              valor={formatBRL(totalAnterior)}
              delta={{ valor: rotuloMes(cursorAnterior), tom: 'neutral', descricao: 'total gasto' }}
            />
            <StatTile
              balanco={2}
              label="Maior categoria"
              valor={maiorCategoria ? maiorCategoria.nome : '—'}
              icone={maiorCategoria ? <Icone nome={maiorCategoria.icone} size={18} /> : undefined}
              cor={maiorCategoria?.cor ?? 'var(--color-accent)'}
              delta={
                maiorCategoria
                  ? {
                      valor: formatBRL(maiorCategoria.valor),
                      tom: 'neutral',
                      descricao:
                        totalPeriodo > 0
                          ? `${formatPercent(maiorCategoria.valor / totalPeriodo)} do total`
                          : undefined,
                    }
                  : undefined
              }
            />
          </div>

          {/* Donut + Orçamentos */}
          <div className="grid gap-6 lg:grid-cols-2">
            <GlassCard className="flex flex-col gap-4">
              <h2 className="text-lg font-semibold text-text-primary">Por categoria</h2>
              <DonutGastosPorCategoria data={porCategoria} labelTotal="Gasto" />
            </GlassCard>

            <GlassCard className="flex flex-col gap-4">
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="text-lg font-semibold text-text-primary">Orçamentos</h2>
                <div className="flex items-center gap-3">
                  <span className="text-xs text-text-muted">{rotuloMes(cursor)}</span>
                  {orcamentosDoMes.length > 0 && categoriasSemOrcamento.length > 0 ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => setOrcamentoDialogAberto(true)}
                    >
                      <Plus size={16} strokeWidth={2.5} aria-hidden />
                      Definir
                    </Button>
                  ) : null}
                </div>
              </div>
              {orcamentosDoMes.length > 0 ? (
                <div className="flex flex-col gap-2">
                  {orcamentosDoMes.map((orc) => {
                    const cat = categoriaPorId.get(orc.categoria_id);
                    const gasto = somar(
                      baseMes.filter((t) => t.categoria_id === orc.categoria_id),
                    );
                    const nomeCat = cat ? cat.nome : 'Categoria';
                    return (
                      <button
                        key={orc.id}
                        type="button"
                        onClick={() => setOrcamentoEmEdicao(orc)}
                        aria-label={`Editar orçamento de ${nomeCat}`}
                        className="-mx-2 rounded-glass px-2 py-1.5 text-left transition-colors duration-[var(--duration-fast)] ease-glass hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2"
                      >
                        <Eclusa
                          label={cat ? cat.nome : 'Categoria'}
                          gasto={gasto}
                          limite={orc.limite}
                          cor={cat?.cor}
                        />
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="flex flex-col items-center gap-4 py-8 text-center">
                  <p className="max-w-xs text-sm text-text-muted">
                    Nenhum orçamento definido para este mês. Defina tetos por categoria para
                    acompanhar quanto ainda pode gastar.
                  </p>
                  {categoriasSemOrcamento.length > 0 ? (
                    <Button onClick={() => setOrcamentoDialogAberto(true)}>
                      <Plus size={16} strokeWidth={2.5} aria-hidden />
                      Definir orçamento
                    </Button>
                  ) : (
                    <p className="text-xs text-text-muted">
                      Crie uma categoria de despesa para poder orçá-la.
                    </p>
                  )}
                </div>
              )}
            </GlassCard>
          </div>

          {/* Lista */}
          <GlassCard className="flex flex-col gap-4">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-lg font-semibold text-text-primary">Lançamentos</h2>
              <span className="text-sm text-text-secondary">
                {listaFiltrada.length}{' '}
                {listaFiltrada.length === 1 ? 'gasto' : 'gastos'}
              </span>
            </div>
            {semGastosNoPeriodo ? (
              <EmptyState onAdicionar={() => setDialogAberto(true)} />
            ) : listaFiltrada.length === 0 ? (
              <p className="py-10 text-center text-sm text-text-muted">
                Nenhum gasto nesta categoria neste período.
              </p>
            ) : (
              <ListaGastos
                transacoes={listaFiltrada}
                categoriaPorId={categoriaPorId}
                contaPorId={contaPorId}
                onEditar={setGastoEmEdicao}
              />
            )}
          </GlassCard>
        </>
      )}

      <LequeMagnetico
        acoes={[
          acaoLocal('gasto', () => setDialogAberto(true)),
          acaoLocal('nota', fotoNota.abrirCamera),
          acaoLocal('orcamento', () => setOrcamentoDialogAberto(true)),
          acaoRemota(navegar, 'movimentacao'),
          acaoRemota(navegar, 'meta'),
          acaoRemota(navegar, 'aporte'),
        ]}
        acoesSecundarias={[acaoRemota(navegar, 'conta'), acaoRemota(navegar, 'categoria')]}
        aoToqueDuplo={fotoNota.abrirCamera}
      />

      <input {...fotoNota.inputProps} />

      {fotoNota.lendo || fotoNota.erro ? (
        <div
          role="status"
          className="fixed inset-x-4 bottom-[calc(6rem_+_env(safe-area-inset-bottom))] z-40 mx-auto max-w-sm rounded-glass-sm border border-border-glass-strong bg-surface-strong px-4 py-2.5 text-center text-sm font-medium shadow-glass backdrop-blur-xl sm:hidden"
        >
          {fotoNota.erro ? (
            <span className="text-negative">{fotoNota.erro}</span>
          ) : (
            <span className="text-text-secondary">Lendo a nota…</span>
          )}
        </div>
      ) : null}

      <GotaCriacao ativa={gotaAtiva} aoTerminar={encerrarGota} />

      <AddGastoDialog
        open={(dialogAberto && !aguardandoLeitura) || gastoEmEdicao !== null}
        onClose={() => {
          setDialogAberto(false);
          setGastoEmEdicao(null);
          setNotaLida(null);
        }}
        registroEmEdicao={gastoEmEdicao}
        onSalvar={(input) => {
          if (gastoEmEdicao) {
            editarGasto(gastoEmEdicao.id, input);
          } else {
            adicionarGasto({
              ...input,
              origem_metadata: notaLida ? { fonte: 'nota' } : undefined,
            });
            dispararGota();
          }
          setDialogAberto(false);
          setGastoEmEdicao(null);
          setNotaLida(null);
        }}
        onExcluir={() => {
          if (gastoEmEdicao) {
            setGastoParaExcluir(gastoEmEdicao);
            setGastoEmEdicao(null);
          }
        }}
        categorias={categorias}
        contas={contas}
        dataPadrao={notaLida?.data ?? dataPadrao}
        descricaoInicial={notaLida?.estabelecimento}
        valorInicial={notaLida ? notaLida.total_centavos / 100 : undefined}
        categoriaInicial={idDaCategoriaPorNome(categorias, notaLida?.categoria_sugerida)}
      />

      <ConfirmDialog
        open={gastoParaExcluir !== null}
        onClose={() => setGastoParaExcluir(null)}
        titulo="Excluir gasto?"
        descricao={
          gastoParaExcluir
            ? `“${gastoParaExcluir.descricao}” será removido. Esta ação não pode ser desfeita.`
            : 'Esta ação não pode ser desfeita.'
        }
        confirmLabel="Excluir gasto"
        onConfirm={() => {
          if (gastoParaExcluir) removerGasto(gastoParaExcluir.id);
          setGastoParaExcluir(null);
        }}
      />

      <AddOrcamentoDialog
        open={orcamentoDialogAberto || orcamentoEmEdicao !== null}
        onClose={() => {
          setOrcamentoDialogAberto(false);
          setOrcamentoEmEdicao(null);
        }}
        registroEmEdicao={orcamentoEmEdicao}
        categoriaEmEdicao={
          orcamentoEmEdicao ? categoriaPorId.get(orcamentoEmEdicao.categoria_id) ?? null : null
        }
        categoriasDisponiveis={categoriasSemOrcamento}
        mesLabel={rotuloMes(cursor)}
        onSalvar={(input) => {
          if (orcamentoEmEdicao) editarOrcamento(orcamentoEmEdicao.id, input.limite);
          else criarOrcamento({ ...input, mes_referencia: mesRef });
          setOrcamentoDialogAberto(false);
          setOrcamentoEmEdicao(null);
        }}
        onExcluir={() => {
          if (orcamentoEmEdicao) {
            setOrcamentoParaExcluir(orcamentoEmEdicao);
            setOrcamentoEmEdicao(null);
          }
        }}
      />

      <ConfirmDialog
        open={orcamentoParaExcluir !== null}
        onClose={() => setOrcamentoParaExcluir(null)}
        titulo="Excluir orçamento?"
        descricao={
          orcamentoParaExcluir
            ? `O orçamento de ${
                categoriaPorId.get(orcamentoParaExcluir.categoria_id)?.nome ?? 'categoria'
              } será removido. Esta ação não pode ser desfeita.`
            : 'Esta ação não pode ser desfeita.'
        }
        confirmLabel="Excluir orçamento"
        onConfirm={() => {
          if (orcamentoParaExcluir) removerOrcamento(orcamentoParaExcluir.id);
          setOrcamentoParaExcluir(null);
        }}
      />
    </div>
  );
}
