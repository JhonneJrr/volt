/** @jsxImportSource react */
// Ver o comentário em `components/ui/movimento.tsx` (D-P6): sem esta
// anotação, o `.tsx` renderiza com o JSX-runtime FALSO do próprio Playwright.
import { EsqueletoDeTexto, GlassCard } from '../../../../../components/ui';
import type { IdDoItemDoHoje } from '../../../../../lib/painel/tipos';
import { AvisoAoVivoDoHoje } from '../AvisoAoVivoDoHoje';
import type { ItemExibido } from '../modeloDaFaixa';
import { PlacarDoHoje } from '../PlacarDoHoje';
import type { CelulaDoPlacar, Trilha } from '../reguaDoHoje';
import { TRILHAS } from '../reguaDoHoje';
import { TrilhaDoHoje } from '../TrilhaDoHoje';

export interface PropsDaFaixa {
  carregando: boolean;
  vazia: boolean;
  falhas: readonly string[];
  trilhas: readonly { trilha: Trilha; itens: readonly ItemExibido[]; filas: number }[];
  resolvidos: readonly ItemExibido[];
  novas: ReadonlySet<IdDoItemDoHoje>;
  atravessados: ReadonlyMap<IdDoItemDoHoje, number>;
  placar: { resolvidas: number; total: number; celulas: CelulaDoPlacar[] };
  mensagem: string;
}

/**
 * A faixa Hoje (spec §5.4, §8.6, §9.1–§9.3): uma `<section>` com três listas
 * rotuladas pela trilha. Esqueleto enquanto qualquer fonte voa; "Nada pedindo
 * ação hoje." só com todas respondidas; fonte em erro não esvazia a faixa.
 */
export function VistaDaFaixa({ carregando, vazia, falhas, trilhas, resolvidos, novas, atravessados, placar, mensagem }: PropsDaFaixa) {
  const idsResolvidos = new Set(resolvidos.map((r) => r.id));
  return (
    <GlassCard className="cartao-terminal flex flex-col gap-4" data-faixa-hoje>
      <section aria-labelledby="t-faixa-hoje" className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="t-faixa-hoje" className="font-numero text-[13px] font-bold tracking-[0.1em] text-text-primary uppercase">
            Hoje
          </h2>
          <PlacarDoHoje resolvidas={placar.resolvidas} total={placar.total} celulas={placar.celulas} />
        </div>
        {carregando ? (
          <div aria-busy="true" className="grid gap-4 md:grid-cols-3">
            {TRILHAS.map((t) => (
              <div key={t} className="flex flex-col gap-2">
                <EsqueletoDeTexto largura="8ch" />
                <EsqueletoDeTexto largura="100%" />
                <EsqueletoDeTexto largura="80%" />
              </div>
            ))}
          </div>
        ) : vazia && resolvidos.length === 0 ? (
          // Fix round 2, achado 1: enquanto houver `resolvidos` em exibição
          // (a janela do "✓ resolvido"), eles aparecem na trilha deles -- o
          // "vazia" só vence DEPOIS que a janela acaba, senão a última
          // pendência que zera pula direto para "Nada..." sem o odômetro, o
          // risco nem o selo.
          <p className="text-sm text-text-secondary">Nada pedindo ação hoje.</p>
        ) : (
          <div className="grid gap-4 md:grid-cols-3">
            {trilhas.map((t) => (
              <TrilhaDoHoje
                key={t.trilha}
                trilha={t.trilha}
                itens={[...t.itens, ...resolvidos.filter((r) => r.trilha === t.trilha && !t.itens.some((i) => i.id === r.id))]}
                filas={t.filas}
                resolvidos={idsResolvidos}
                novas={novas}
                atravessados={atravessados}
              />
            ))}
          </div>
        )}
        {falhas.map((area) => (
          <p key={area} className="text-xs text-negative">
            Não consegui conferir {area} agora.
          </p>
        ))}
        <AvisoAoVivoDoHoje mensagem={mensagem} />
      </section>
    </GlassCard>
  );
}
