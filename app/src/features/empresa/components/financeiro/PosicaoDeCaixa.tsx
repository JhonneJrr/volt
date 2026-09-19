import { Button, GlassCard, cn } from '../../../../components/ui';
import { formatBRL } from '../../../../lib/format';
import { carimbarApuracao } from '../../../../lib/carimbo';
import type { Carimbo } from '../../../../lib/carimbo';
import { usePosicaoDeCaixa } from '../../../../lib/hooks';
import { CabecalhoDeBloco } from './CabecalhoDeBloco';

/**
 * Bloco 1 — Posição de caixa (`12.5`). Mockup aprovado, bloco (a)
 * (`docs/superpowers/mockups/2026-09-16-contas-fusao-aprovado.html:366-380`):
 * cartões com rótulo micro, número grande em mono tabular e uma linha de pé.
 *
 * 🔴 CARIMBO EM CADA NÚMERO (spec §6). Saldo apurado às 07:42 ao lado de dado
 * ao vivo, sem dizer a hora, faz alguém pagar errado. Cada valor carrega um
 * `<time data-carimbo>` — e o teste compara a contagem de `[data-valor]` com a
 * de `time[data-carimbo]`, porque um carimbo solto no cabeçalho do bloco
 * satisfaria um olhar e não satisfaz a pessoa que vai pagar.
 *
 * O MOMENTO do carimbo é `dataUpdatedAt` do TanStack Query — a hora em que o
 * número chegou do banco —, nunca "agora": carimbar com o relógio de quem
 * olha diria que um saldo antigo é fresco.
 *
 * NÃO SOMA TÍTULO NO CLIENTE: o consolidado vem de `posicao_de_caixa(espaco)`
 * (spec §6.7), uma linha por conta, já somada no banco. `ContasPage.tsx`
 * somava todas as transações do espaço no navegador — exatamente o que cai
 * calado no teto de 1.000 linhas do PostgREST (`max_rows`, medido), e
 * `.limit(N)` não vence o `db-max-rows`. Somar as poucas linhas da RPC (uma
 * por conta) é legítimo, e é feito em centavos inteiros.
 *
 * Os três estados têm cara própria: carregando é esqueleto (nunca R$ 0,00),
 * erro é alerta (nunca R$ 0,00), vazio é texto honesto — toda empresa nasce
 * com "Caixa" no seed, então lista vazia não é "empresa sem conta".
 */
export function PosicaoDeCaixa({ aoTransferir }: { aoTransferir: () => void }) {
  //  🔴 SEM ARGUMENTO: `usePosicaoDeCaixa()` lê `useEspacoAtivo()` por dentro.
  const posicao = usePosicaoDeCaixa();

  const cabecalho = (
    <CabecalhoDeBloco
      id="t-posicao"
      titulo="Posição de caixa"
      legenda="efetivado · a realizar · projetado"
      codigo="12.5"
      texto="fluxo de caixa"
      acoes={
        <Button type="button" size="md" onClick={aoTransferir}>
          Transferir entre contas
        </Button>
      }
    />
  );

  if (posicao.isError) {
    return (
      <section data-bloco="posicao" aria-labelledby="t-posicao" className="flex flex-col gap-3">
        {cabecalho}
        <GlassCard padding="sm">
          <p role="alert" className="text-sm text-negative">
            Não consegui apurar a posição de caixa agora. Recarregue a página.
          </p>
        </GlassCard>
      </section>
    );
  }

  if (posicao.isPending) {
    return (
      <section data-bloco="posicao" aria-labelledby="t-posicao" className="flex flex-col gap-3">
        {cabecalho}
        <div role="status" aria-live="polite" className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <span className="sr-only">Apurando a posição de caixa…</span>
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-28 animate-pulse rounded-glass bg-surface motion-reduce:animate-none" />
          ))}
        </div>
      </section>
    );
  }

  const linhas = posicao.data;
  const carimbo = carimbarApuracao(new Date(posicao.dataUpdatedAt));

  if (linhas.length === 0) {
    return (
      <section data-bloco="posicao" aria-labelledby="t-posicao" className="flex flex-col gap-3">
        {cabecalho}
        <GlassCard padding="sm">
          <p className="text-sm text-text-secondary">
            Nenhuma conta ativa apareceu na apuração. Toda empresa nasce com a conta Caixa — recarregue a página.
          </p>
        </GlassCard>
      </section>
    );
  }

  //  🔴 OS CAMPOS SÃO camelCase: `services/financeiro.ts` traduz cada linha da
  //  RPC (`saldo_efetivado`, `entra_no_total`) para `ContaNaPosicao` e converte
  //  o `numeric` que chega string. Ler `l.entra_no_total` aqui daria
  //  `undefined`, o `filter` esvaziaria e o consolidado mostraria R$ 0,00.
  const noTotal = linhas.filter((l) => l.entraNoTotal);
  const efetivadoCent = noTotal.reduce((s, l) => s + Math.round(l.saldoEfetivado * 100), 0);
  const projetadoCent = noTotal.reduce((s, l) => s + Math.round(l.saldoProjetado * 100), 0);
  const aRealizarCent = projetadoCent - efetivadoCent;

  return (
    <section data-bloco="posicao" aria-labelledby="t-posicao" className="flex flex-col gap-3">
      {cabecalho}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Numero
          rotulo="Saldo efetivado"
          valor={efetivadoCent / 100}
          carimbo={carimbo}
          pe="O que já aconteceu, nas contas que entram no total"
          destaque
        />
        <Numero
          rotulo="A realizar"
          valor={aRealizarCent / 100}
          carimbo={carimbo}
          pe="Pendente que ainda vai entrar ou sair"
          tom={aRealizarCent >= 0 ? 'positivo' : 'negativo'}
          comSinal
        />
        <Numero
          rotulo="Saldo projetado"
          valor={projetadoCent / 100}
          carimbo={carimbo}
          pe="Se todo o pendente se efetivar"
        />
      </div>

      <ul aria-label="Saldo por conta" className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {linhas.map((l) => (
          <li key={l.contaId}>
            <Numero
              rotulo={l.nome}
              valor={l.saldoEfetivado}
              carimbo={carimbo}
              pe={l.entraNoTotal ? 'Saldo efetivado' : 'Saldo efetivado · fora do total'}
              compacto
            />
          </li>
        ))}
      </ul>
    </section>
  );
}

function Numero({
  rotulo,
  valor,
  carimbo,
  pe,
  destaque,
  compacto,
  tom,
  comSinal,
}: {
  rotulo: string;
  valor: number;
  carimbo: Carimbo;
  pe: string;
  destaque?: boolean;
  compacto?: boolean;
  tom?: 'positivo' | 'negativo';
  comSinal?: boolean;
}) {
  const texto = comSinal && valor > 0 ? `+ ${formatBRL(valor)}` : formatBRL(valor);
  return (
    <GlassCard padding="sm" className="flex h-full flex-col gap-1">
      <p className="font-dado text-[10px] font-medium tracking-[0.16em] text-text-secondary uppercase">{rotulo}</p>
      <p
        data-valor
        className={cn(
          'num font-dado leading-tight font-bold',
          compacto ? 'text-lg' : destaque ? 'text-[26px]' : 'text-2xl',
          tom === 'positivo' ? 'text-positive' : tom === 'negativo' ? 'text-negative' : 'text-text-primary',
        )}
      >
        {texto}
      </p>
      <p className="text-xs text-text-secondary">{pe}</p>
      <p className="font-dado text-[11px] text-text-muted">
        apurado <time data-carimbo dateTime={carimbo.iso}>{carimbo.visivel}</time>
      </p>
    </GlassCard>
  );
}
