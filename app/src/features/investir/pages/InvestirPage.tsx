import { useCallback, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, GlassCard, Icone } from '../../../components/ui';
import { StatTile } from '../../../components/charts';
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
import { formatBRL, formatPercent } from '../../../lib/format';
import { centavosParaReais, precoDeCotacao, totaisDaCarteira } from '../../../lib/investimentos';
import type { Cotacoes } from '../../../lib/services';
import type { Ativo } from '../../../types';
import { useInvestirData } from '../useInvestirData';
import { CardAtivo } from '../components/CardAtivo';
import { AddAtivoDialog } from '../components/AddAtivoDialog';
import { ConfirmDialog } from '../../gastos/components/ConfirmDialog';

/**
 * Variação do dia de um ticker, com a MESMA tolerância de caixa que
 * `precoDeCotacao` aplica ao preço (o usuário digita `petr4`, a brapi devolve
 * `PETR4`). Indexar o mapa direto perderia a variação em silêncio — e um card
 * mostrando preço mas não a variação pareceria bug do servidor.
 */
function variacaoDoTicker(precos: Cotacoes['precos'] | undefined, ticker: string): number | null {
  if (!precos) return null;
  const chave = ticker.trim();
  const achado = precos[chave] ?? precos[chave.toUpperCase()] ?? precos[chave.toLowerCase()];
  return achado?.variacao_pct ?? null;
}

function LoadingSkeleton() {
  return (
    <div className="flex flex-col gap-6" role="status" aria-live="polite">
      <span className="sr-only">Carregando investimentos…</span>
      <div className="grid gap-4 sm:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-28 animate-pulse rounded-glass bg-surface" />
        ))}
      </div>
      <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-72 animate-pulse rounded-glass bg-surface" />
        ))}
      </div>
    </div>
  );
}

function EmptyState({ onCriar }: { onCriar: () => void }) {
  return (
    <GlassCard className="flex flex-col items-center gap-4 py-16 text-center">
      <span
        aria-hidden
        className="flex size-16 items-center justify-center rounded-glass-lg bg-accent-soft text-accent-strong"
      >
        <Icone nome="trending-up" size={32} />
      </span>
      <div>
        <p className="text-lg font-semibold text-text-primary">Sua carteira começa aqui</p>
        <p className="mx-auto mt-1 max-w-xs text-sm text-text-secondary">
          Adicione seu primeiro ativo para acompanhar. Ações, FIIs e cripto — a cotação
          chega sozinha e o resultado aparece.
        </p>
      </div>
      <Button onClick={onCriar}>Adicione seu primeiro ativo</Button>
    </GlassCard>
  );
}

export function InvestirPage() {
  const {
    loading,
    ativos,
    cotacoes,
    cotacoesCarregando,
    erroCotacoes,
    criarAtivo,
    editarAtivo,
    removerAtivo,
  } = useInvestirData();

  const navegar = useNavigate();
  const [gotaAtiva, setGotaAtiva] = useState(false);
  const [novoAberto, setNovoAberto] = useState(false);
  const [ativoEmEdicao, setAtivoEmEdicao] = useState<Ativo | null>(null);
  const [ativoParaExcluir, setAtivoParaExcluir] = useState<Ativo | null>(null);

  // TODA soma de dinheiro sai daqui, em CENTAVOS INTEIROS (lib/investimentos).
  // A página só converte com `centavosParaReais` na hora de formatar.
  const totais = useMemo(
    () => totaisDaCarteira(ativos, cotacoes?.precos),
    [ativos, cotacoes?.precos],
  );

  const investido = centavosParaReais(totais.investidoCentavos);
  const atual = centavosParaReais(totais.atualCentavos);
  const resultado = centavosParaReais(totais.resultadoCentavos);

  // A água sobe quando a carteira valoriza: a parte é o valor ATUAL, o
  // denominador é o que foi investido. Sem denominador (carteira vazia), o
  // Reservatório fica neutro e convida — um medidor sem base mentiria.
  const nivelAgua = useMemo(
    () =>
      nivelDeProporcao(
        atual,
        investido,
        'do valor investido',
        'Adicione um ativo para acompanhar o nível',
      ),
    [atual, investido],
  );

  // O nível NÃO é publicado para o Mar: o dono pediu a água de fundo fora
  // (2026-07-31) — a água que ele gostou é a de dentro do cartão, e as abas
  // Gastos/Carteira/Metas seguem a mesma regra. Para trazer de volta em TODAS,
  // basta `useMar(nivelAgua)` aqui e nas irmãs.

  const encerrarGota = useCallback(() => setGotaAtiva(false), []);
  const dispararGota = useCallback(() => {
    window.scrollTo({ top: 0, behavior: comportamentoDeScroll() });
    setGotaAtiva(true);
  }, []);

  useAberturaPorRota((id) => {
    if (id === 'ativo') setNovoAberto(true);
  });

  const semAtivos = ativos.length === 0;
  const todosSemCotacao =
    totais.quantidadeDeAtivos > 0 && totais.semCotacao.length === totais.quantidadeDeAtivos;

  const ganhou = totais.resultadoCentavos > 0;
  const perdeu = totais.resultadoCentavos < 0;
  const rotuloResultado = todosSemCotacao
    ? 'Sem cotação'
    : ganhou
      ? 'Lucro'
      : perdeu
        ? 'Prejuízo'
        : 'No zero a zero';

  // Cor NUNCA sozinha: o delta do Reservatório traz a palavra "Lucro"/"Prejuízo"
  // (ou o aviso de cotação) escrita, junto do valor.
  const delta = semAtivos ? (
    <span className="text-text-muted">Ações, FIIs e cripto — tudo somado num lugar só.</span>
  ) : todosSemCotacao ? (
    <span className="text-text-muted">Cotação indisponível — valores pelo preço médio.</span>
  ) : (
    <span className={ganhou ? 'text-positive' : perdeu ? 'text-negative' : 'text-text-muted'}>
      {ganhou ? '▲' : perdeu ? '▼' : '—'} {rotuloResultado} de {formatBRL(Math.abs(resultado))} (
      {formatPercent(totais.resultadoPct, { base100: true, sinal: true })})
    </span>
  );

  // Tickers já cadastrados (menos o que está sendo editado): a tabela tem
  // `unique (usuario_id, ticker)` e o diálogo avisa antes de o servidor recusar.
  const tickersExistentes = useMemo(
    () =>
      ativos
        .filter((a) => a.id !== ativoEmEdicao?.id)
        .map((a) => a.ticker.trim().toUpperCase()),
    [ativos, ativoEmEdicao?.id],
  );

  return (
    <div className="flex flex-col gap-6">
      <Reservatorio
        titulo="INVESTIR"
        valor={formatBRL(atual)}
        delta={delta}
        nivel={nivelAgua}
        rotuloBotao="Adicionar"
        onAdicionar={() => setNovoAberto(true)}
      />

      {loading ? (
        <LoadingSkeleton />
      ) : semAtivos ? (
        <EmptyState onCriar={() => setNovoAberto(true)} />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <StatTile
              balanco={0}
              label="Investido"
              valor={formatBRL(investido)}
              delta={{
                valor: String(totais.quantidadeDeAtivos),
                tom: 'neutral',
                descricao: totais.quantidadeDeAtivos === 1 ? 'ativo na carteira' : 'ativos na carteira',
              }}
            />
            <StatTile
              balanco={1}
              label="Valor atual"
              valor={formatBRL(atual)}
              cor="var(--color-accent)"
              delta={
                totais.cotacaoAusente
                  ? {
                      valor: `${totais.semCotacao.length} sem cotação`,
                      tom: 'neutral',
                      descricao: 'contam pelo preço médio',
                    }
                  : {
                      valor: 'Cotado',
                      tom: 'neutral',
                      descricao: cotacoesCarregando ? 'atualizando…' : 'preço de mercado',
                    }
              }
            />
            <StatTile
              balanco={2}
              label="Resultado"
              valor={todosSemCotacao ? '—' : formatBRL(resultado)}
              cor={
                ganhou
                  ? 'var(--color-positive)'
                  : perdeu
                    ? 'var(--color-negative)'
                    : 'var(--color-accent)'
              }
              delta={{
                valor: todosSemCotacao
                  ? 'Sem cotação'
                  : formatPercent(totais.resultadoPct, { base100: true, sinal: true }),
                direcao: todosSemCotacao ? undefined : ganhou ? 'subiu' : perdeu ? 'desceu' : 'estavel',
                tom: todosSemCotacao ? 'neutral' : ganhou ? 'positive' : perdeu ? 'negative' : 'neutral',
                // O rótulo ESCRITO do resultado — a cor acima é reforço, não o portador.
                descricao: todosSemCotacao ? 'valores pelo preço médio' : rotuloResultado,
              }}
            />
          </div>

          {/* Estado da cotação, por escrito. `role="status"` porque a informação
              chega depois do primeiro paint (a Edge Function é assíncrona). */}
          {erroCotacoes ? (
            <p
              role="status"
              data-aviso-cotacao
              className="rounded-glass border border-border-glass bg-surface px-4 py-3 text-sm text-text-secondary"
            >
              <strong className="font-semibold text-text-primary">
                Não consegui buscar as cotações agora.
              </strong>{' '}
              A carteira está sendo mostrada pelo preço médio que você informou.
            </p>
          ) : totais.cotacaoAusente ? (
            <p
              role="status"
              data-aviso-cotacao
              className="rounded-glass border border-border-glass bg-surface px-4 py-3 text-sm text-text-secondary"
            >
              <strong className="font-semibold text-text-primary">Cotação indisponível</strong> para{' '}
              {totais.semCotacao.join(', ')}. {totais.semCotacao.length === 1 ? 'Esse ativo entra' : 'Esses ativos entram'}{' '}
              na conta pelo preço médio, então o resultado total é parcial.
            </p>
          ) : null}

          <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
            {ativos.map((ativo) => (
              <CardAtivo
                key={ativo.id}
                ativo={ativo}
                // Sempre por `precoDeCotacao`: ele tolera caixa (petr4 ↔ PETR4) e
                // devolve `null` para preço ausente, zerado ou negativo.
                preco={precoDeCotacao(cotacoes?.precos, ativo.ticker)}
                variacaoPct={variacaoDoTicker(cotacoes?.precos, ativo.ticker)}
                onEditar={() => setAtivoEmEdicao(ativo)}
              />
            ))}
          </div>
        </>
      )}

      <LequeMagnetico
        acoes={[
          acaoLocal('ativo', () => setNovoAberto(true)),
          acaoRemota(navegar, 'gasto'),
          acaoRemota(navegar, 'movimentacao'),
          acaoRemota(navegar, 'aporte'),
        ]}
        acoesSecundarias={[acaoRemota(navegar, 'conta'), acaoRemota(navegar, 'categoria')]}
      />

      <GotaCriacao ativa={gotaAtiva} aoTerminar={encerrarGota} />

      <AddAtivoDialog
        open={novoAberto || ativoEmEdicao !== null}
        onClose={() => {
          setNovoAberto(false);
          setAtivoEmEdicao(null);
        }}
        registroEmEdicao={ativoEmEdicao}
        tickersExistentes={tickersExistentes}
        onSalvar={(input) => {
          if (ativoEmEdicao) {
            editarAtivo(ativoEmEdicao.id, input);
          } else {
            criarAtivo(input);
            dispararGota();
          }
          setNovoAberto(false);
          setAtivoEmEdicao(null);
        }}
        onExcluir={() => {
          if (ativoEmEdicao) {
            setAtivoParaExcluir(ativoEmEdicao);
            setAtivoEmEdicao(null);
          }
        }}
      />

      <ConfirmDialog
        open={ativoParaExcluir !== null}
        onClose={() => setAtivoParaExcluir(null)}
        titulo="Excluir ativo?"
        descricao={
          ativoParaExcluir
            ? `“${ativoParaExcluir.ticker} — ${ativoParaExcluir.nome}” sai da carteira. Esta ação não pode ser desfeita.`
            : 'Esta ação não pode ser desfeita.'
        }
        confirmLabel="Excluir ativo"
        onConfirm={() => {
          if (ativoParaExcluir) removerAtivo(ativoParaExcluir.id);
          setAtivoParaExcluir(null);
        }}
      />
    </div>
  );
}
