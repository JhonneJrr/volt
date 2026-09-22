import { useMemo } from 'react';
import type { ReactNode } from 'react';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { GlassCard, Recolhivel, cn } from '../../../../components/ui';
import { formatBRL, formatBRLCompacto } from '../../../../lib/format';
import { carimbarApuracao } from '../../../../lib/carimbo';
import { useProjecaoDeCaixa } from '../../../../lib/hooks';
import type { SemanaDeCaixa } from '../../../../lib/services/financeiro';
import { TELA_CONTAS } from '../../blocosDeContas';
import { CabecalhoDeBloco } from './CabecalhoDeBloco';
import { resumoDoFluxo } from './resumosDeBloco';

/**
 * Bloco 5 — Fluxo de caixa de 13 semanas (`12.5`). Mockup aprovado, bloco (f)
 * (`docs/superpowers/mockups/2026-09-16-contas-fusao-aprovado.html:595-640`):
 * os marcos em cima, o gráfico de entradas × saídas com o saldo acumulado, e
 * a legenda com rótulo (cor nunca é o único canal).
 *
 * 🔴 O NÚMERO É DO BANCO: `projecao_de_caixa(espaco, 13)` (0068, bloco 8B) —
 * caixa inicial, títulos pelo SALDO, efetivado futuro, baixa futura e a
 * fatura do cartão no vencimento. Transferência NÃO é entrada nem saída (spec
 * §12): o recorte é da RPC, e este componente não soma nada por cima — só
 * LÊ as linhas que chegaram. Os marcos (menor saldo, primeira semana
 * negativa) são leitura das 13 linhas, não conta de dinheiro.
 *
 * 🔴 A SEMANA DA VIRADA EM PALAVRAS (spec §6, bloco 5): o `<p role="status">`
 * nomeia a primeira semana em que o acumulado fica negativo, e a lista
 * `sr-only` de `<li data-semana>` torna o gráfico legível sem visão. O
 * gráfico em si é `role="img"` com a história em uma frase. Projeção negativa
 * em DESTAQUE: faixa de alerta, ponto vermelho na linha, marco em vermelho.
 *
 * Estados: carregando (esqueleto), erro (alerta, NUNCA R$ 0,00) e vazio
 * (a RPC devolveu zero semanas — defeito de contrato, dito com palavras).
 *
 * Movimento: `isAnimationActive` desligado sob `prefers-reduced-motion`. O
 * wrapper tem ALTURA FIXA em px — nunca `vh`, nunca `overflow-y`.
 *
 * ⚠️ Os botões "30 dias" e os cenários do mockup ficaram FORA: a spec fixa
 * a janela de 13 semanas e a RPC não tem cenário (divergência no relatório).
 */

const CLASSE_ROTULO = 'font-dado text-[10px] font-medium tracking-[0.16em] text-text-secondary uppercase';

const COR_ENTRADA = 'var(--color-positive)';
const COR_SAIDA = 'var(--color-negative)';
const COR_SALDO = 'var(--color-accent)';

/** `YYYY-MM-DD` → `DD/MM`, sem `Date` (nada de fuso no meio de uma data de calendário). */
function diaMes(iso: string): string {
  const [, mes, dia] = iso.split('-');
  return `${dia}/${mes}`;
}

function reduzMovimento(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

interface Leitura {
  primeiraNegativa: SemanaDeCaixa | null;
  /** 🔴 Achado 3 (revisão externa): zero NÃO é negativo, mas também não é
   *  "positivo" — `find(s => s.saldoAcumulado < 0)` nunca acha uma semana
   *  exatamente zerada, e o resumo (`resumoDoFluxo`) dizia "positivo nas 13
   *  semanas" para uma projeção que zera numa delas. Só faz sentido quando
   *  `primeiraNegativa` é `null`: se alguma semana já é negativa, ela já conta
   *  a história (o texto de domínio não muda por causa de um zero depois). */
  primeiraZerada: SemanaDeCaixa | null;
  menor: SemanaDeCaixa;
  ultima: SemanaDeCaixa;
  primeira: SemanaDeCaixa;
}

function ler(semanas: SemanaDeCaixa[]): Leitura {
  let menor = semanas[0];
  for (const s of semanas) if (s.saldoAcumulado < menor.saldoAcumulado) menor = s;
  const primeiraNegativa = semanas.find((s) => s.saldoAcumulado < 0) ?? null;
  return {
    primeiraNegativa,
    primeiraZerada: primeiraNegativa === null ? (semanas.find((s) => s.saldoAcumulado === 0) ?? null) : null,
    menor,
    primeira: semanas[0],
    ultima: semanas[semanas.length - 1],
  };
}

export function FluxoDeCaixa() {
  //  🔴 SEM ARGUMENTO de espaço: o hook lê `useEspacoAtivo()` por dentro (mesma
  //  regra dos blocos 1-3).
  const projecao = useProjecaoDeCaixa(13);
  const semanas = projecao.data;
  const leitura = useMemo(() => (semanas && semanas.length > 0 ? ler(semanas) : null), [semanas]);

  const cabecalho = (
    <CabecalhoDeBloco
      id="t-fluxo"
      titulo="Fluxo de caixa"
      legenda="13 semanas · a partir de hoje"
      codigo="12.5"
      texto="fluxo de caixa"
    />
  );

  //  O resumo sai da MESMA projeção que o bloco desenha aberto: o número de
  //  semanas, a primeira semana negativa e a primeira zerada (`ler`), nada
  //  recalculado.
  const resumo = resumoDoFluxo({
    erro: projecao.isError,
    carregando: projecao.isPending,
    semanas: semanas?.length ?? 0,
    primeiraNegativa: leitura?.primeiraNegativa?.semanaInicio ?? null,
    primeiraZerada: leitura?.primeiraZerada?.semanaInicio ?? null,
  });

  let corpo: ReactNode;
  if (projecao.isError) {
    corpo = (
      <p role="alert" className="text-sm text-negative">
        Não consegui projetar o fluxo de caixa agora. Recarregue a página.
      </p>
    );
  } else if (projecao.isPending) {
    corpo = (
      <div role="status" aria-live="polite" className="h-72 animate-pulse rounded-glass-sm bg-surface motion-reduce:animate-none">
        <span className="sr-only">Projetando o fluxo de caixa…</span>
      </div>
    );
  } else if (!semanas || !leitura) {
    corpo = (
      <p className="text-sm text-text-secondary">
        A projeção voltou sem nenhuma semana. Isso não é “caixa zerado”: recarregue a página.
      </p>
    );
  } else {
    corpo = <Projecao semanas={semanas} leitura={leitura} momento={projecao.dataUpdatedAt} />;
  }

  return (
    <section data-bloco="fluxo" aria-labelledby="t-fluxo" className="flex flex-col gap-3">
      <Recolhivel tela={TELA_CONTAS} bloco="fluxo" idDoCabecalho="t-fluxo" cabecalho={cabecalho} resumo={resumo}>
        <GlassCard padding="sm" className="flex flex-col gap-3">
          {corpo}
        </GlassCard>
      </Recolhivel>
    </section>
  );
}

function Projecao({ semanas, leitura, momento }: { semanas: SemanaDeCaixa[]; leitura: Leitura; momento: number }) {
  const carimbo = carimbarApuracao(new Date(momento));
  const animar = !reduzMovimento();
  const dados = semanas.map((s) => ({
    rotulo: diaMes(s.semanaInicio),
    entradas: s.entradas,
    //  Saída desenhada ABAIXO do zero: o sinal é só de desenho, o número
    //  mostrado (tooltip, lista) é o da RPC.
    saidas: -s.saidas,
    saldo: s.saldoAcumulado,
  }));
  const { primeiraNegativa, primeiraZerada, menor, ultima } = leitura;

  //  🔴 Achado 3 (revisão externa), mesmo raciocínio de `resumoDoFluxo`: zero
  //  não é negativo, mas também não é "positivo o tempo todo" — dizer isso
  //  seria mentira de domínio. `primeiraZerada` só existe quando NÃO há
  //  semana negativa (a negativa já conta a história sozinha).
  const historia = primeiraNegativa
    ? `Fluxo de caixa das próximas ${semanas.length} semanas: o saldo acumulado fica negativo na semana de ${diaMes(primeiraNegativa.semanaInicio)} e termina em ${formatBRL(ultima.saldoAcumulado)}.`
    : primeiraZerada
      ? `Fluxo de caixa das próximas ${semanas.length} semanas: o saldo acumulado nunca fica negativo, mas zera na semana de ${diaMes(primeiraZerada.semanaInicio)}, e termina em ${formatBRL(ultima.saldoAcumulado)}.`
      : `Fluxo de caixa das próximas ${semanas.length} semanas: o saldo acumulado fica positivo o tempo todo e termina em ${formatBRL(ultima.saldoAcumulado)}.`;

  return (
    <>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Marco rotulo="Saldo na 1ª semana" valor={leitura.primeira.saldoAcumulado} />
        <Marco rotulo="Menor saldo" valor={menor.saldoAcumulado} detalhe={`semana de ${diaMes(menor.semanaInicio)}`} />
        <Marco
          rotulo="Primeira semana negativa"
          texto={primeiraNegativa ? diaMes(primeiraNegativa.semanaInicio) : 'nenhuma'}
          negativo={primeiraNegativa !== null}
        />
        <Marco rotulo={`Saldo em ${semanas.length} semanas`} valor={ultima.saldoAcumulado} />
      </div>

      {/* A LEITURA do gráfico, em palavras — é ela que o leitor de tela anuncia. */}
      <p
        role="status"
        aria-live="polite"
        data-virada={primeiraNegativa ? primeiraNegativa.semanaInicio : undefined}
        data-zerada={!primeiraNegativa && primeiraZerada ? primeiraZerada.semanaInicio : undefined}
        className={cn(
          'flex items-start gap-2 rounded-glass-sm border px-3 py-2 text-[13px]',
          //  Negativo é o único tom de alarme; zerado e positivo dividem o
          //  mesmo fundo neutro (a diferença fica no ícone e no texto).
          primeiraNegativa
            ? 'border-negative/40 bg-negative-soft font-medium text-negative'
            : 'border-border-glass bg-surface-sunken text-text-secondary',
        )}
      >
        {primeiraNegativa ? (
          <AlertTriangle size={16} aria-hidden className="mt-0.5 shrink-0" />
        ) : primeiraZerada ? (
          <AlertTriangle size={16} aria-hidden className="mt-0.5 shrink-0 text-text-secondary" />
        ) : (
          <CheckCircle2 size={16} aria-hidden className="mt-0.5 shrink-0 text-positive" />
        )}
        <span>
          {primeiraNegativa
            ? `O caixa fica negativo na semana de ${diaMes(primeiraNegativa.semanaInicio)}: saldo projetado de ${formatBRL(primeiraNegativa.saldoAcumulado)}. O menor ponto é ${formatBRL(menor.saldoAcumulado)}, na semana de ${diaMes(menor.semanaInicio)}.`
            : primeiraZerada
              ? `O caixa nunca fica negativo, mas zera na semana de ${diaMes(primeiraZerada.semanaInicio)} — sem sobra nenhuma naquela semana. O menor ponto é ${formatBRL(menor.saldoAcumulado)}, na semana de ${diaMes(menor.semanaInicio)}.`
              : `O caixa fica positivo nas ${semanas.length} semanas. O menor ponto é ${formatBRL(menor.saldoAcumulado)}, na semana de ${diaMes(menor.semanaInicio)}.`}
        </span>
      </p>

      <div role="img" aria-label={historia} className="h-[300px] w-full sm:h-[340px]">
        {/* O SVG do Recharts some da árvore de acessibilidade: a leitura é o `aria-label` acima e a lista abaixo. */}
        <div aria-hidden className="size-full">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={dados} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} accessibilityLayer={false}>
            <CartesianGrid stroke="var(--color-border-glass)" vertical={false} />
            <XAxis dataKey="rotulo" tick={{ fontSize: 11, fill: 'var(--color-text-secondary)' }} tickLine={false} />
            <YAxis
              tickFormatter={(v: number) => formatBRLCompacto(v)}
              tick={{ fontSize: 11, fill: 'var(--color-text-secondary)' }}
              tickLine={false}
              axisLine={false}
              width={72}
            />
            <ReferenceLine y={0} stroke="var(--color-negative)" strokeDasharray="4 4" />
            <Tooltip
              formatter={(valor, nome) => [formatBRL(Math.abs(Number(valor))), String(nome)]}
              contentStyle={{
                background: 'var(--color-surface-strong)',
                border: '1px solid var(--color-border-glass)',
                borderRadius: 8,
                fontSize: 12,
              }}
            />
            <Bar dataKey="entradas" name="Entradas previstas" fill={COR_ENTRADA} isAnimationActive={animar} />
            <Bar dataKey="saidas" name="Saídas previstas" fill={COR_SAIDA} isAnimationActive={animar} />
            <Line
              dataKey="saldo"
              name="Saldo acumulado"
              stroke={COR_SALDO}
              strokeWidth={2}
              isAnimationActive={animar}
              dot={(p: { cx?: number; cy?: number; index?: number; payload?: { saldo: number } }) => (
                <circle
                  key={`ponto-${p.index ?? 0}`}
                  cx={p.cx}
                  cy={p.cy}
                  r={(p.payload?.saldo ?? 0) < 0 ? 5 : 3}
                  fill={(p.payload?.saldo ?? 0) < 0 ? COR_SAIDA : COR_SALDO}
                  stroke="none"
                />
              )}
            />
          </ComposedChart>
        </ResponsiveContainer>
        </div>
      </div>

      {/* A lista que torna o gráfico legível sem visão — e que o teste conta. */}
      <ol className="sr-only" aria-label="Semana a semana">
        {semanas.map((s) => (
          <li key={s.semanaInicio} data-semana={s.semanaInicio} data-negativa={s.saldoAcumulado < 0 ? '' : undefined}>
            Semana de {diaMes(s.semanaInicio)}: entram {formatBRL(s.entradas)}, saem {formatBRL(s.saidas)}, saldo
            acumulado {formatBRL(s.saldoAcumulado)}
            {s.saldoAcumulado < 0 ? ' (negativo)' : ''}.
          </li>
        ))}
      </ol>

      <div className="flex flex-wrap items-center gap-4 border-t border-border-glass pt-3">
        <Legenda cor={COR_ENTRADA} rotulo="Entradas previstas" />
        <Legenda cor={COR_SAIDA} rotulo="Saídas previstas" />
        <Legenda cor={COR_SALDO} rotulo="Saldo acumulado" linha />
        <span className={cn(CLASSE_ROTULO, 'ml-auto')}>
          apurado <time data-carimbo dateTime={carimbo.iso}>{carimbo.visivel}</time>
        </span>
      </div>
    </>
  );
}

function Marco({
  rotulo,
  valor,
  texto,
  detalhe,
  negativo,
}: {
  rotulo: string;
  valor?: number;
  texto?: string;
  detalhe?: string;
  negativo?: boolean;
}) {
  const ehNegativo = negativo ?? (valor !== undefined && valor < 0);
  return (
    <div className="flex flex-col gap-0.5">
      <p className={CLASSE_ROTULO}>{rotulo}</p>
      <p className={cn('num font-dado text-lg leading-tight font-bold', ehNegativo ? 'text-negative' : 'text-text-primary')}>
        {valor !== undefined ? formatBRL(valor) : texto}
      </p>
      {detalhe ? <p className="font-dado text-[11px] text-text-muted">{detalhe}</p> : null}
    </div>
  );
}

function Legenda({ cor, rotulo, linha }: { cor: string; rotulo: string; linha?: boolean }) {
  return (
    <span className={cn(CLASSE_ROTULO, 'flex items-center gap-2')}>
      <span
        aria-hidden
        className={linha ? 'inline-block h-[3px] w-4' : 'inline-block size-3 rounded-[2px]'}
        style={{ background: cor }}
      />
      {rotulo}
    </span>
  );
}
