import { useCallback, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { GlassCard, Button, Icone } from '../../../components/ui';
import { FluxoMensal, StatTile } from '../../../components/charts';
import type { PontoFluxoMensal } from '../../../components/charts';
import {
  GotaCriacao,
  LequeMagnetico,
  Reservatorio,
  acaoLocal,
  acaoRemota,
  comportamentoDeScroll,
  useAberturaPorRota,
} from '../../../components/fluxo';
import { nivelDeProporcao } from '../../../lib/fluxo';
import { formatBRL, hojeLocalISO } from '../../../lib/format';
import type { Categoria, Conta, Transacao } from '../../../types';
import { useCarteiraData } from '../useCarteiraData';
import { CardInvestimentos } from '../components/CardInvestimentos';
import { CartaoConta } from '../components/CartaoConta';
import { ListaMovimentacoes } from '../components/ListaMovimentacoes';
import { AddMovimentacaoDialog } from '../components/AddMovimentacaoDialog';
import { ConfirmDialog } from '../../gastos/components/ConfirmDialog';
import { FiltroMovimentacoes } from '../components/FiltroMovimentacoes';
import type { FiltroTipo } from '../components/FiltroMovimentacoes';

function mesRefDe(data: Date): string {
  return `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, '0')}`;
}

function rotuloMes(data: Date): string {
  const nome = data.toLocaleDateString('pt-BR', { month: 'long' });
  return `${nome.charAt(0).toUpperCase()}${nome.slice(1)} ${data.getFullYear()}`;
}

function somaPorTipo(itens: Transacao[], tipo: Transacao['tipo']): number {
  return itens.reduce((acc, t) => (t.tipo === tipo ? acc + t.valor : acc), 0);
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
      {direcao === 'anterior' ? (
        <ChevronLeft size={20} strokeWidth={2} aria-hidden />
      ) : (
        <ChevronRight size={20} strokeWidth={2} aria-hidden />
      )}
    </button>
  );
}

function LoadingSkeleton() {
  return (
    <div className="flex flex-col gap-6" role="status" aria-live="polite">
      <span className="sr-only">Carregando carteira…</span>
      <div className="h-32 animate-pulse rounded-glass bg-surface" />
      <div className="grid gap-4 sm:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-20 animate-pulse rounded-glass bg-surface" />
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
        <Icone nome="wallet" size={32} />
      </span>
      <div>
        <p className="text-lg font-semibold text-text-primary">Nenhuma movimentação por aqui</p>
        <p className="mx-auto mt-1 max-w-xs text-sm text-text-secondary">
          Nada entrou nem saiu neste período. Que tal registrar a primeira?
        </p>
      </div>
      <Button onClick={onAdicionar}>Adicionar movimentação</Button>
    </GlassCard>
  );
}

export function CarteiraPage() {
  const {
    loading,
    categorias,
    contas,
    transacoes,
    historicoMensal,
    adicionarMovimentacao,
    editarMovimentacao,
    removerMovimentacao,
  } = useCarteiraData();

  const navegar = useNavigate();
  const [gotaAtiva, setGotaAtiva] = useState(false);

  const [cursor, setCursor] = useState<Date>(() => {
    const hoje = new Date();
    return new Date(hoje.getFullYear(), hoje.getMonth(), 1);
  });
  const [filtro, setFiltro] = useState<FiltroTipo>('todas');
  const [dialogAberto, setDialogAberto] = useState(false);
  const [movEmEdicao, setMovEmEdicao] = useState<Transacao | null>(null);
  const [movParaExcluir, setMovParaExcluir] = useState<Transacao | null>(null);

  const mesRef = mesRefDe(cursor);

  const categoriaPorId = useMemo(
    () => new Map<string, Categoria>(categorias.map((c) => [c.id, c])),
    [categorias],
  );
  const contaPorId = useMemo(
    () => new Map<string, Conta>(contas.map((c) => [c.id, c])),
    [contas],
  );

  // Saldo atual de cada conta = saldo_inicial + entradas − saídas (todas as datas).
  const saldoPorConta = useMemo(() => {
    const mapa = new Map<string, number>();
    for (const c of contas) mapa.set(c.id, c.saldo_inicial);
    for (const t of transacoes) {
      const atual = mapa.get(t.conta_id);
      if (atual === undefined) continue;
      mapa.set(t.conta_id, atual + (t.tipo === 'entrada' ? t.valor : -t.valor));
    }
    return mapa;
  }, [contas, transacoes]);

  const contasVisiveis = useMemo(
    () => contas.filter((c) => !c.arquivada),
    [contas],
  );

  // Saldo geral: só contas marcadas para compor o total (exclui cartão de crédito).
  const saldoGeral = useMemo(
    () =>
      contasVisiveis.reduce(
        (acc, c) => (c.incluir_no_saldo_geral ? acc + (saldoPorConta.get(c.id) ?? 0) : acc),
        0,
      ),
    [contasVisiveis, saldoPorConta],
  );

  // Movimentações do mês em foco.
  const doMes = useMemo(
    () => transacoes.filter((t) => t.data.slice(0, 7) === mesRef),
    [transacoes, mesRef],
  );

  // 🔴 ESTAS DUAS SOMAS SÃO O MOTIVO DE O APP PESSOAL NÃO TER TRANSFERÊNCIA
  // AINDA (migration 0068, bloco 8, `12.5`). `useCarteiraData` pede
  // `incluirTransferencias: true` — e tem de pedir, porque o saldo POR CONTA
  // acima precisa das duas pernas. Mas `entradasMes`/`saidasMes` (e o fluxo
  // mensal, logo abaixo) derivam da MESMA lista, aqui dentro, sem passar por
  // `aplicarFiltroTransacoes`: uma transferência seria contada como receita E
  // como despesa do mês. Quem for ligar transferência no Pessoal recorta
  // `transferencia_id` NESTAS derivações ANTES de afrouxar a guarda do banco.
  const entradasMes = useMemo(() => somaPorTipo(doMes, 'entrada'), [doMes]);
  const saidasMes = useMemo(() => somaPorTipo(doMes, 'saida'), [doMes]);
  const resultadoMes = entradasMes - saidasMes;

  // Nível: quanto das entradas do mês já foi consumido pelas saídas.
  const nivelAgua = useMemo(
    () =>
      nivelDeProporcao(
        saidasMes,
        entradasMes,
        'das entradas do mês usadas',
        'Registre entradas para acompanhar o nível',
      ),
    [saidasMes, entradasMes],
  );

  // O nível NÃO é publicado para o Mar: o dono pediu a água de fundo fora
  // (2026-07-31) — a água que ele gostou é a de dentro do cartão. O Mar fica em
  // CALMARIA. Para trazer de volta, basta `useMar(nivelAgua)` aqui.

  const encerrarGota = useCallback(() => setGotaAtiva(false), []);
  const dispararGota = useCallback(() => {
    window.scrollTo({ top: 0, behavior: comportamentoDeScroll() });
    setGotaAtiva(true);
  }, []);

  useAberturaPorRota((id) => {
    if (id === 'movimentacao') setDialogAberto(true);
  });

  // Lista filtrada e ordenada (desc. por data e criação).
  const listaFiltrada = useMemo(() => {
    const arr = doMes.filter((t) => filtro === 'todas' || t.tipo === filtro);
    return [...arr].sort((a, b) => {
      if (a.data !== b.data) return a.data < b.data ? 1 : -1;
      return a.criado_em < b.criado_em ? 1 : -1;
    });
  }, [doMes, filtro]);

  // Fluxo dos 6 meses terminando no mês em foco: transações quando há, senão
  // o histórico agregado dos meses antigos.
  const fluxoSeis = useMemo<PontoFluxoMensal[]>(() => {
    const somaMes = new Map<string, { entradas: number; saidas: number }>();
    for (const t of transacoes) {
      const mes = t.data.slice(0, 7);
      const atual = somaMes.get(mes) ?? { entradas: 0, saidas: 0 };
      if (t.tipo === 'entrada') atual.entradas += t.valor;
      else atual.saidas += t.valor;
      somaMes.set(mes, atual);
    }
    const pontos: PontoFluxoMensal[] = [];
    for (let i = 5; i >= 0; i -= 1) {
      const d = new Date(cursor.getFullYear(), cursor.getMonth() - i, 1);
      const mes = mesRefDe(d);
      const daTx = somaMes.get(mes);
      const agregado = daTx ?? historicoMensal[mes] ?? { entradas: 0, saidas: 0 };
      pontos.push({ mes, entradas: agregado.entradas, saidas: agregado.saidas });
    }
    return pontos;
  }, [transacoes, cursor, historicoMensal]);

  const hojeIso = hojeLocalISO();
  const dataPadrao = mesRef === mesRefDe(new Date()) ? hojeIso : `${mesRef}-01`;

  const semMovimentacoes = doMes.length === 0;

  return (
    <div className="flex flex-col gap-6">
      <Reservatorio
        titulo="CARTEIRA"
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
        valor={formatBRL(saldoGeral)}
        nivel={nivelAgua}
        rotuloBotao="Adicionar"
        onAdicionar={() => setDialogAberto(true)}
      />

      {loading ? (
        <LoadingSkeleton />
      ) : (
        <>
          {/* Saldo geral em destaque */}
          <GlassCard strong className="flex flex-col gap-1.5">
            <span className="text-sm font-medium text-text-secondary">Saldo geral</span>
            <p
              className={
                'text-3xl font-bold tabular-nums leading-tight sm:text-4xl ' +
                (saldoGeral < 0 ? 'text-negative' : 'text-text-primary')
              }
            >
              {formatBRL(saldoGeral)}
            </p>
            <span className="text-xs text-text-muted">
              Soma das contas incluídas no total (cartão de crédito não entra).
            </span>
          </GlassCard>

          {/*
            Porta para `/investir` (plano B da Fase 7b — a 6ª aba reprovou no
            portão de 320px). Fica logo abaixo do saldo geral de propósito: é a
            ÚNICA entrada para a tela de investimentos, então precisa ser
            alcançável sem rolar a lista de contas.
          */}
          <CardInvestimentos />

          {/* Cartões de conta */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {contasVisiveis.map((c) => (
              <CartaoConta key={c.id} conta={c} saldo={saldoPorConta.get(c.id) ?? 0} />
            ))}
          </div>

          {/* Indicadores do mês */}
          <div className="grid gap-4 sm:grid-cols-3">
            <StatTile
              balanco={0}
              label="Entradas no mês"
              valor={formatBRL(entradasMes)}
              cor="var(--color-positive)"
              delta={{ valor: '+', tom: 'positive', descricao: 'recebido no período' }}
            />
            <StatTile
              balanco={1}
              label="Saídas no mês"
              valor={formatBRL(saidasMes)}
              cor="var(--color-negative)"
              delta={{ valor: '−', tom: 'negative', descricao: 'gasto no período' }}
            />
            <StatTile
              balanco={2}
              label="Resultado do mês"
              valor={formatBRL(resultadoMes)}
              cor={resultadoMes >= 0 ? 'var(--color-positive)' : 'var(--color-negative)'}
              delta={{
                valor: resultadoMes >= 0 ? 'Sobrou' : 'Faltou',
                direcao: resultadoMes >= 0 ? 'subiu' : 'desceu',
                tom: resultadoMes >= 0 ? 'positive' : 'negative',
                descricao: 'entradas − saídas',
              }}
            />
          </div>

          {/* Fluxo mensal */}
          <GlassCard className="flex flex-col gap-4">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-lg font-semibold text-text-primary">Fluxo dos últimos meses</h2>
              <span className="text-xs text-text-muted">Entradas x saídas</span>
            </div>
            <FluxoMensal data={fluxoSeis} />
          </GlassCard>

          {/* Movimentações */}
          <GlassCard className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-baseline gap-2">
                <h2 className="text-lg font-semibold text-text-primary">Movimentações</h2>
                <span className="text-sm text-text-secondary">
                  {listaFiltrada.length}{' '}
                  {listaFiltrada.length === 1 ? 'lançamento' : 'lançamentos'}
                </span>
              </div>
              <FiltroMovimentacoes filtro={filtro} onFiltro={setFiltro} />
            </div>

            {semMovimentacoes ? (
              <EmptyState onAdicionar={() => setDialogAberto(true)} />
            ) : listaFiltrada.length === 0 ? (
              <p className="py-10 text-center text-sm text-text-muted">
                {filtro === 'entrada'
                  ? 'Nenhuma entrada neste período.'
                  : 'Nenhuma saída neste período.'}
              </p>
            ) : (
              <ListaMovimentacoes
                transacoes={listaFiltrada}
                categoriaPorId={categoriaPorId}
                contaPorId={contaPorId}
                onEditar={setMovEmEdicao}
              />
            )}
          </GlassCard>
        </>
      )}

      <LequeMagnetico
        acoes={[
          acaoLocal('movimentacao', () => setDialogAberto(true)),
          acaoRemota(navegar, 'gasto'),
          acaoRemota(navegar, 'meta'),
          acaoRemota(navegar, 'aporte'),
        ]}
        acoesSecundarias={[acaoRemota(navegar, 'conta'), acaoRemota(navegar, 'categoria')]}
      />

      <GotaCriacao ativa={gotaAtiva} aoTerminar={encerrarGota} />

      <AddMovimentacaoDialog
        open={dialogAberto || movEmEdicao !== null}
        onClose={() => {
          setDialogAberto(false);
          setMovEmEdicao(null);
        }}
        registroEmEdicao={movEmEdicao}
        onSalvar={(input) => {
          if (movEmEdicao) {
            editarMovimentacao(movEmEdicao.id, input);
          } else {
            adicionarMovimentacao(input);
            dispararGota();
          }
          setDialogAberto(false);
          setMovEmEdicao(null);
        }}
        onExcluir={() => {
          if (movEmEdicao) {
            setMovParaExcluir(movEmEdicao);
            setMovEmEdicao(null);
          }
        }}
        categorias={categorias}
        contas={contas}
        dataPadrao={dataPadrao}
      />

      <ConfirmDialog
        open={movParaExcluir !== null}
        onClose={() => setMovParaExcluir(null)}
        titulo="Excluir movimentação?"
        descricao={
          movParaExcluir
            ? `“${movParaExcluir.descricao}” será removida. Esta ação não pode ser desfeita.`
            : 'Esta ação não pode ser desfeita.'
        }
        confirmLabel="Excluir movimentação"
        onConfirm={() => {
          if (movParaExcluir) removerMovimentacao(movParaExcluir.id);
          setMovParaExcluir(null);
        }}
      />
    </div>
  );
}
