import { useMemo, useState } from 'react';
import { GlassCard, cn } from '../../../components/ui';
import { StatTile, FluxoMensal, DonutGastosPorCategoria } from '../../../components/charts';
import { formatBRL, formatPercent } from '../../../lib/format';
import { useAnalisesEmpresa, useMeuVinculo } from '../../../lib/hooks';
import type { Janela } from '../../../lib/analisesEmpresa';
import { EstadoVazioRecorte } from '../components/EstadoVazioRecorte';

/**
 * Rótulo pequeno "código do microprocesso · nome" -- mesmo padrão que
 * `PainelPage.tsx`/`ContasPage.tsx`/`OrcamentoPage.tsx` já usam. Copiada como
 * função local de propósito (Global Constraint desta fase): `Eyebrow` NÃO é
 * um componente compartilhado, é uma cópia de 9 linhas em cada página que a
 * usa.
 */
function Eyebrow({ codigo, texto }: { codigo: string; texto: string }) {
  return (
    <div className="flex items-center gap-2 font-dado text-[10px] font-semibold tracking-[0.14em] text-text-muted uppercase">
      <span className="text-accent-strong">{codigo}</span>
      <span>{texto}</span>
      <span aria-hidden className="h-px flex-1 bg-border-glass" />
    </div>
  );
}

const JANELAS: Janela[] = [3, 6, 12];

/**
 * Seletor de janela (3/6/12 meses) -- segmentado, um `aria-pressed` por
 * botão. Padrão 6 (a mesma janela que `PainelPage`/`RioFluxo` já usam para
 * a série mensal do mês ativo).
 */
function SeletorJanela({ janela, aoMudar }: { janela: Janela; aoMudar: (j: Janela) => void }) {
  return (
    <div
      role="group"
      aria-label="Janela de meses"
      className="inline-flex items-center gap-1 rounded-pill border border-border-glass bg-surface p-1"
    >
      {JANELAS.map((j) => {
        const ativo = j === janela;
        return (
          <button
            key={j}
            type="button"
            aria-pressed={ativo}
            onClick={() => aoMudar(j)}
            className={cn(
              'inline-flex min-h-11 items-center justify-center rounded-pill px-3.5 text-xs font-medium tabular-nums',
              'transition-colors duration-[var(--duration-fast)] ease-glass',
              ativo
                ? 'bg-accent-strong text-accent-contrast shadow-accent-glow'
                : 'text-text-secondary hover:bg-surface-hover hover:text-text-primary',
              'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
            )}
          >
            {j} meses
          </button>
        );
      })}
    </div>
  );
}

/**
 * Análises (microprocessos `2.4`–`2.6` -- ver `docs/MAPA-DE-PROCESSOS.md`):
 * a ÚNICA tela do Volt Empresa que não é fotografia de um mês -- mostra uma
 * JANELA (3/6/12 meses) de tendência em vez do mês ativo. Aba própria desde
 * esta task (9ª), entre DRE (apurar) e Orçamento (planejar) na navegação:
 * apurar → analisar → planejar.
 *
 * **Não é a `AnalisesPage` do Pessoal reaproveitada** (408 linhas presas a
 * taxa de poupança, patrimônio e investimentos -- nenhum desses conceitos
 * existe em empresa). O que se reusa é `components/charts`, neutro: apenas
 * `FluxoMensal`, `DonutGastosPorCategoria` e `StatTile`.
 *
 * ⚠️ `ComparativoCategorias` (comparação entre DOIS períodos) foi
 * deliberadamente descartado aqui: um ranking de UM período (gasto por setor
 * ou por categoria NA janela) é `DonutGastosPorCategoria`, não um comparativo
 * -- e a Task 15 não produz um segundo período para comparar.
 *
 * Dados vêm inteiros de `useAnalisesEmpresa` (Task 15) -- esta página só
 * decide COMO desenhar, nunca reagrega nada sozinha.
 */
export function AnalisesEmpresaPage() {
  const [janela, setJanela] = useState<Janela>(6);
  const { loading, erro, serie, porSetor, porCategoria, orcamentos } = useAnalisesEmpresa(janela);
  const { vinculo } = useMeuVinculo();

  // Total orçado NA JANELA: soma `limite` dos orçamentos cujo `mes_referencia`
  // cai dentro dos meses que `serie` já resolveu -- `useOrcamentos()` (dentro
  // do hook) busca TODOS os orçamentos do espaço, sem filtro de mês, então o
  // recorte pela janela é feito aqui.
  const mesesDaJanela = useMemo(() => new Set(serie.map((p) => p.mes)), [serie]);
  const orcadoNaJanelaCent = useMemo(
    () =>
      orcamentos
        .filter((o) => mesesDaJanela.has(o.mes_referencia))
        .reduce((acc, o) => acc + Math.round(o.limite * 100), 0),
    [orcamentos, mesesDaJanela],
  );
  const realizadoNaJanelaCent = useMemo(
    () => serie.reduce((acc, p) => acc + Math.round(p.saidas * 100), 0),
    [serie],
  );
  const percentualRealizado =
    orcadoNaJanelaCent > 0 ? realizadoNaJanelaCent / orcadoNaJanelaCent : null;

  // A janela voltou genuinamente vazia (nenhuma saída em setor OU categoria
  // nenhum) -- honestidade do recorte (achado A2, Fase 4): para quem tem
  // escopo recortado (`'setor'`/`'proprios'`, nunca `'tudo'`), "nenhum gasto"
  // pode significar "nenhum gasto NO MEU recorte", não "a empresa não gastou
  // nada". `EstadoVazioRecorte` substitui os dois donuts por UMA explicação
  // só -- não julga o escopo, só desenha o nome que já resolveu.
  const janelaVazia = !loading && !erro && porSetor.length === 0 && porCategoria.length === 0;
  const explicarRecorte = janelaVazia && vinculo !== null && vinculo.escopo !== 'tudo';

  const rotuloJanela = `${janela} meses`;

  return (
    <div className="flex flex-col gap-6 p-6 lg:p-8">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-text-primary">Análises</h1>
          <p className="text-sm text-text-secondary">
            Tendência dos últimos {rotuloJanela}: fluxo, orçado × realizado e onde o dinheiro foi.
          </p>
          <Eyebrow codigo="2.5–2.6" texto="tendência" />
        </div>
        <SeletorJanela janela={janela} aoMudar={setJanela} />
      </header>

      {/* 2.5 — série mensal de entradas x saídas x resultado, sem adaptador.
          `erro` checado ANTES de `loading` e do conteúdo -- mesma ordem de
          `OrcadoXRealizado.tsx`/`PainelPage.tsx` (achado Important da
          revisão: sem isto, uma falha de rede cai em `itens = [] `dentro do
          hook e `serieMensal` preenche a janela toda com zero, desenhando
          uma tendência zerada REAL-PARECENDO em vez de dizer que falhou). */}
      <GlassCard className="flex flex-col gap-4">
        <Eyebrow codigo="2.5" texto="tendência" />
        {erro ? (
          <p role="alert" className="py-4 text-center text-sm text-negative">
            Não consegui carregar o fluxo mensal agora. Recarregue a página.
          </p>
        ) : (
          <FluxoMensal data={serie} loading={loading} />
        )}
      </GlassCard>

      {/* 2.6 — orçado x realizado AO LONGO da janela (não duplica a aba
          Orçamento, que é do mês). Mesma ordem `erro` → `loading` →
          conteúdo/vazio do bloco acima. */}
      <GlassCard className="flex flex-col gap-4">
        <Eyebrow codigo="2.6" texto="orçado × realizado na janela" />
        {erro ? (
          <p role="alert" className="py-4 text-center text-sm text-negative">
            Não consegui carregar orçado × realizado agora. Recarregue a página.
          </p>
        ) : loading ? (
          <p className="py-4 text-center text-sm text-text-muted">Carregando…</p>
        ) : (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <StatTile label={`Orçado em ${rotuloJanela}`} valor={formatBRL(orcadoNaJanelaCent / 100)} />
              <StatTile
                label={`Realizado em ${rotuloJanela}`}
                valor={formatBRL(realizadoNaJanelaCent / 100)}
                delta={
                  percentualRealizado !== null
                    ? {
                        valor: formatPercent(percentualRealizado),
                        tom: percentualRealizado > 1 ? 'negative' : 'positive',
                        descricao: 'do orçado na janela',
                      }
                    : undefined
                }
              />
            </div>
            {orcadoNaJanelaCent > 0 ? (
              <div aria-hidden className="h-2 overflow-hidden rounded-pill border border-border-glass bg-surface-hover">
                <div
                  className={cn(
                    'h-full rounded-pill',
                    realizadoNaJanelaCent > orcadoNaJanelaCent ? 'bg-negative' : 'bg-accent',
                  )}
                  style={{ width: `${Math.min(100, (realizadoNaJanelaCent / orcadoNaJanelaCent) * 100)}%` }}
                />
              </div>
            ) : (
              <p className="text-xs text-text-muted">Nenhum orçamento definido nesta janela.</p>
            )}
          </>
        )}
      </GlassCard>

      {/* 2.4 (proxy declarado, mesmo docblock da `AnalisesPage` do Pessoal:
          este app não modela "contrato" como entidade) — gasto por setor e
          por categoria NA janela: rankings de UM período, não comparação
          entre dois -- por isso `DonutGastosPorCategoria`, não
          `ComparativoCategorias`. `erro` checado ANTES de `explicarRecorte`:
          sem isto, uma falha de rede cai no ramo "vazio" e os dois donuts
          mostram "Nenhum gasto no período" -- fato fabricado, não a falha
          real. */}
      {erro ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <GlassCard className="flex flex-col gap-4">
            <Eyebrow codigo="2.4" texto="por setor na janela" />
            <p role="alert" className="py-4 text-center text-sm text-negative">
              Não consegui carregar o gasto por setor agora. Recarregue a página.
            </p>
          </GlassCard>
          <GlassCard className="flex flex-col gap-4">
            <Eyebrow codigo="2.4" texto="por categoria na janela" />
            <p role="alert" className="py-4 text-center text-sm text-negative">
              Não consegui carregar o gasto por categoria agora. Recarregue a página.
            </p>
          </GlassCard>
        </div>
      ) : explicarRecorte ? (
        <GlassCard className="flex flex-col gap-4">
          <Eyebrow codigo="2.4" texto="gasto na janela" />
          <EstadoVazioRecorte
            setorNome={vinculo.setorNome}
            mensagem={`Nenhuma saída lançada no seu setor nos últimos ${rotuloJanela}.`}
          />
        </GlassCard>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          <GlassCard className="flex flex-col gap-4">
            <Eyebrow codigo="2.4" texto="por setor na janela" />
            <DonutGastosPorCategoria
              data={porSetor.map((s) => ({ categoria: s.nome, valor: s.total }))}
              loading={loading}
              labelTotal={`Total (${rotuloJanela})`}
            />
          </GlassCard>
          <GlassCard className="flex flex-col gap-4">
            <Eyebrow codigo="2.4" texto="por categoria na janela" />
            <DonutGastosPorCategoria
              data={porCategoria.map((c) => ({ categoria: c.nome, valor: c.total }))}
              loading={loading}
              labelTotal={`Total (${rotuloJanela})`}
            />
          </GlassCard>
        </div>
      )}
    </div>
  );
}
