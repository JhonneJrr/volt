import type { ReactNode } from 'react';
import { ArrowRight, CheckCircle2, Clock } from 'lucide-react';
import { Button, GlassCard, Recolhivel, cn } from '../../../../components/ui';
import type { ResumoDeBloco } from '../../../../components/ui';
import { formatBRL } from '../../../../lib/format';
import { carimbarApuracao } from '../../../../lib/carimbo';
import type { Carimbo } from '../../../../lib/carimbo';
import { usePosicaoDeCaixa, useTitulosPorFaixa } from '../../../../lib/hooks';
import { TELA_CONTAS } from '../../blocosDeContas';
import { CabecalhoDeBloco } from './CabecalhoDeBloco';

/**
 * Bloco 1 — Posição de caixa (`12.5`). Mockup aprovado, bloco (a)
 * (`docs/superpowers/mockups/2026-09-16-contas-fusao-aprovado.html:896-915`):
 * QUATRO cartões — saldo efetivado, a receber pendente, a pagar pendente e
 * saldo projetado —, cada um com um selo (ícone + texto, estado nunca só por
 * cor) e o saldo por conta no pé do efetivado.
 *
 * 🔴 CARIMBO EM CADA NÚMERO (spec §6 — a spec vence o mockup aqui, que só
 * carimba o cabeçalho). Saldo apurado às 07:42 ao lado de dado ao vivo, sem
 * dizer a hora, faz alguém pagar errado. Cada valor carrega um
 * `<time data-carimbo>` — inclusive o saldo de cada conta no pé —, e o teste
 * compara a contagem de `[data-valor]` com a de `time[data-carimbo]`.
 *
 * O MOMENTO do carimbo é `dataUpdatedAt` da query que TROUXE aquele número
 * (a posição e os baldes chegam em pedidos diferentes), nunca "agora".
 *
 * AS FONTES, todas somadas NO BANCO:
 * - efetivado, projetado e o saldo por conta: `posicao_de_caixa` (uma linha
 *   por conta; somar as linhas das contas que entram no total é legítimo);
 * - a receber e a pagar pendentes: `titulos_por_faixa`, os MESMOS baldes do
 *   bloco 2, sobre o SALDO — nunca o face.
 *
 * Estados: carregando é esqueleto, erro é alerta ou "indisponível" com tom
 * neutro — NUNCA R$ 0,00 —, vazio é texto honesto (toda empresa nasce com
 * "Caixa" no seed).
 *
 * `aoTransferir` é OPCIONAL: sem ele o botão NÃO é desenhado (um botão que
 * não faz nada é pior que nenhum). A T22/T23 liga o diálogo.
 */
export function PosicaoDeCaixa({ aoTransferir }: { aoTransferir?: () => void }) {
  //  🔴 SEM ARGUMENTO: os hooks leem `useEspacoAtivo()` por dentro.
  const posicao = usePosicaoDeCaixa();
  const aReceber = useTitulosPorFaixa('entrada');
  const aPagar = useTitulosPorFaixa('saida');

  const cabecalho = (
    <CabecalhoDeBloco
      id="t-posicao"
      titulo="Posição de caixa"
      legenda="efetivado · a realizar · projetado"
      codigo="12.5"
      texto="fluxo de caixa"
      acoes={
        aoTransferir ? (
          <Button type="button" size="md" onClick={aoTransferir}>
            Transferir entre contas
          </Button>
        ) : null
      }
    />
  );

  const linhas = posicao.data ?? [];
  const carimboDaPosicao = carimbarApuracao(new Date(posicao.dataUpdatedAt));

  //  🔴 camelCase: `services/financeiro.ts` já traduziu e converteu a string.
  const noTotal = linhas.filter((l) => l.entraNoTotal);
  const efetivadoCent = noTotal.reduce((s, l) => s + Math.round(l.saldoEfetivado * 100), 0);
  const projetadoCent = noTotal.reduce((s, l) => s + Math.round(l.saldoProjetado * 100), 0);
  const aRealizarCent = projetadoCent - efetivadoCent;

  //  🔴 UM `return` só, com o corpo numa variável: o `Recolhivel` envolve TODOS
  //  os estados. Com `return` antecipado a seta sumiria justamente quando o
  //  resumo diz "apurando…" (risco R9 da spec). Nenhuma frase mudou.
  //  O resumo é montado INLINE nas três pernas; a T3 o move, sem mudar o texto,
  //  para `resumoDaPosicao`.
  const resumo: ResumoDeBloco = posicao.isError
    ? { estado: 'erro' }
    : posicao.isPending
      ? { estado: 'carregando' }
      : linhas.length === 0
        ? { estado: 'pronto', texto: 'nenhuma conta na apuração' }
        : {
            estado: 'pronto',
            //  U+2212 no lugar do hífen: com "-R$ 900,00" o texto quebra de linha entre o
            //  sinal e o valor, em 360px. O sinal de menos tipográfico não aceita quebra ali.
            texto: `Consolidado ${formatBRL(efetivadoCent / 100)} · a realizar ${formatBRL(aRealizarCent / 100).replace('-', '−')}`,
          };

  let corpo: ReactNode;
  if (posicao.isError) {
    corpo = (
      <GlassCard padding="sm">
        <p role="alert" className="text-sm text-negative">
          Não consegui apurar a posição de caixa agora. Recarregue a página.
        </p>
      </GlassCard>
    );
  } else if (posicao.isPending) {
    corpo = (
      <div role="status" aria-live="polite" className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <span className="sr-only">Apurando a posição de caixa…</span>
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-32 animate-pulse rounded-glass bg-surface motion-reduce:animate-none" />
        ))}
      </div>
    );
  } else if (linhas.length === 0) {
    corpo = (
      <GlassCard padding="sm">
        <p className="text-sm text-text-secondary">
          Nenhuma conta ativa apareceu na apuração. Toda empresa nasce com a conta Caixa — recarregue a página.
        </p>
      </GlassCard>
    );
  } else {
    corpo = (
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Cartao
          rotulo="Saldo efetivado"
          selo={<Selo tom="positivo" icone={<CheckCircle2 size={12} aria-hidden />} texto="Já aconteceu" />}
        >
          <Numero valor={efetivadoCent / 100} carimbo={carimboDaPosicao} />
          <ul aria-label="Saldo efetivado por conta" className="mt-1 flex flex-col gap-0.5 text-xs text-text-secondary">
            {linhas.map((l) => (
              <li key={l.contaId} className="flex flex-wrap items-baseline gap-x-1.5">
                <span>{l.nome}</span>
                <span data-valor className="num font-dado text-text-primary">
                  {formatBRL(l.saldoEfetivado)}
                </span>
                <time data-carimbo dateTime={carimboDaPosicao.iso} className="font-dado text-[10px] text-text-muted">
                  {carimboDaPosicao.visivel}
                </time>
                {l.entraNoTotal ? null : <span className="text-text-muted">(fora do total)</span>}
              </li>
            ))}
          </ul>
        </Cartao>

        <CartaoDeBaldes rotulo="A receber pendente" tom="positivo" consulta={aReceber} pe="O que ainda vai entrar, pelo saldo em aberto" />
        <CartaoDeBaldes rotulo="A pagar pendente" tom="negativo" consulta={aPagar} pe="O que ainda vai sair, pelo saldo em aberto" />

        <Cartao
          rotulo="Saldo projetado"
          selo={
            <Selo
              tom="acento"
              icone={<ArrowRight size={12} aria-hidden />}
              texto={`${aRealizarCent > 0 ? '+ ' : ''}${formatBRL(aRealizarCent / 100)} a realizar`}
            />
          }
        >
          <Numero valor={projetadoCent / 100} carimbo={carimboDaPosicao} />
          <p className="text-xs text-text-secondary">Se todo o pendente se efetivar</p>
        </Cartao>
      </div>
    );
  }

  return (
    <section data-bloco="posicao" aria-labelledby="t-posicao" className="flex flex-col gap-3">
      <Recolhivel
        tela={TELA_CONTAS}
        bloco="posicao"
        idDoCabecalho="t-posicao"
        cabecalho={cabecalho}
        resumo={resumo}
      >
        {corpo}
      </Recolhivel>
    </section>
  );
}

/** A receber / a pagar: a soma dos BALDES da RPC (no máximo cinco, já agregados no banco). */
function CartaoDeBaldes({
  rotulo,
  tom,
  consulta,
  pe,
}: {
  rotulo: string;
  tom: 'positivo' | 'negativo';
  consulta: ReturnType<typeof useTitulosPorFaixa>;
  pe: string;
}) {
  const baldes = consulta.data;
  const quantidade = (baldes ?? []).reduce((s, b) => s + b.quantidade, 0);
  const centavos = (baldes ?? []).reduce((s, b) => s + Math.round(b.total * 100), 0);
  return (
    <Cartao
      rotulo={rotulo}
      selo={
        baldes ? (
          <Selo
            tom="alerta"
            icone={<Clock size={12} aria-hidden />}
            texto={`${quantidade} ${quantidade === 1 ? 'pendente' : 'pendentes'}`}
          />
        ) : null
      }
    >
      {baldes ? (
        <Numero
          valor={centavos / 100}
          carimbo={carimbarApuracao(new Date(consulta.dataUpdatedAt))}
          tom={tom}
          sinal={tom === 'positivo' ? '+' : '−'}
        />
      ) : (
        //  Sem número não há carimbo: "indisponível"/"apurando" em tom neutro.
        <p className="num font-dado text-2xl leading-tight font-bold text-text-secondary">
          {consulta.isError ? 'indisponível' : 'apurando…'}
        </p>
      )}
      <p className="text-xs text-text-secondary">{pe}</p>
    </Cartao>
  );
}

function Cartao({ rotulo, selo, children }: { rotulo: string; selo: ReactNode; children: ReactNode }) {
  return (
    <GlassCard padding="sm" className="flex h-full flex-col gap-1">
      <div className="flex items-start justify-between gap-2">
        <p className="font-dado text-[10px] font-medium tracking-[0.16em] text-text-secondary uppercase">{rotulo}</p>
        {selo}
      </div>
      {children}
    </GlassCard>
  );
}

const CLASSE_DO_SELO: Record<'positivo' | 'alerta' | 'acento', string> = {
  positivo: 'bg-positive-soft text-positive',
  alerta: 'bg-alerta-soft text-alerta',
  acento: 'bg-accent-soft text-accent-strong',
};

/** Selo do mockup (`.selo`): mono caixa-alta com ÍCONE próprio — estado nunca só por cor. */
function Selo({ tom, icone, texto }: { tom: 'positivo' | 'alerta' | 'acento'; icone: ReactNode; texto: string }) {
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center gap-1 rounded-[2px] px-1.5 py-0.5 font-dado text-[10px] font-semibold tracking-[0.08em] whitespace-nowrap uppercase',
        CLASSE_DO_SELO[tom],
      )}
    >
      {icone}
      {texto}
    </span>
  );
}

function Numero({
  valor,
  carimbo,
  tom,
  sinal,
}: {
  valor: number;
  carimbo: Carimbo;
  tom?: 'positivo' | 'negativo';
  sinal?: string;
}) {
  return (
    <>
      <p
        data-valor
        className={cn(
          'num font-dado mt-1 text-[26px] leading-tight font-bold',
          tom === 'positivo' ? 'text-positive' : tom === 'negativo' ? 'text-negative' : 'text-text-primary',
        )}
      >
        {sinal && valor !== 0 ? `${sinal} ` : ''}
        {formatBRL(valor)}
      </p>
      <p className="font-dado text-[11px] text-text-muted">
        apurado <time data-carimbo dateTime={carimbo.iso}>{carimbo.visivel}</time>
      </p>
    </>
  );
}
