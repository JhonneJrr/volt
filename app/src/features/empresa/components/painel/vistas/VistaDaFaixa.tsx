/** @jsxImportSource react */
// Ver o comentário em `components/ui/movimento.tsx` (D-P6): sem esta
// anotação, o `.tsx` renderiza com o JSX-runtime FALSO do próprio Playwright.
import { EsqueletoDeTexto, NumeroVivo } from '../../../../../components/ui';
import type { IdDoItemDoHoje } from '../../../../../lib/painel/tipos';
import { somarAgregados } from '../../graficos/escalas';
import { AvisoAoVivoDoHoje } from '../AvisoAoVivoDoHoje';
import { formatarInteiro } from '../formatacaoDoPainel';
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
  /** `AAAA-MM-DD` do hoje do espaço, para o chip `SÁB 26/09`; sem ele o chip some. */
  hoje?: string | null;
}

const DIAS = ['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB'] as const;

/** `2026-09-26` → `SÁB 26/09` (o chip do cabeçalho; montado da string, nunca `new Date(iso)` local). */
function chipDoDia(hoje: string): string {
  const [a, m, d] = hoje.split('-').map(Number);
  const dia = DIAS[new Date(Date.UTC(a ?? 1970, (m ?? 1) - 1, d ?? 1)).getUTCDay()] ?? '';
  return `${dia} ${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}`;
}

/**
 * A faixa Hoje (B2, canvas `Main.dc.html` 1 "Topo e Hoje", `<section class=
 * "hoje">`; CSS `proposta-B2.html:187-271`; spec §5.4, §8.6, §9.1–§9.3): o
 * cabeçalho (HOJE, o chip do dia, o placar "zerar a faixa" e o resumo "N
 * pendências em M áreas") e as três trilhas. Esqueleto enquanto qualquer fonte
 * voa; "Nada pedindo ação hoje." só com todas respondidas; fonte em erro não
 * esvazia a faixa.
 */
export function VistaDaFaixa({ carregando, vazia, falhas, trilhas, resolvidos, novas, atravessados, placar, mensagem, hoje = null }: PropsDaFaixa) {
  const idsResolvidos = new Set(resolvidos.map((r) => r.id));
  const vazioDeVez = vazia && resolvidos.length === 0;
  const total = somarAgregados(trilhas.map((t) => t.filas));
  const areas = new Set(trilhas.flatMap((t) => t.itens.map((i) => i.area))).size;
  return (
    <section data-faixa-hoje aria-labelledby="t-faixa-hoje" className={`hoje pn-card${vazioDeVez ? ' vazia' : ''}`}>
      <header className="hoje-cab">
        <h2 id="t-faixa-hoje">Hoje</h2>
        {hoje !== null ? <span className="cod">{chipDoDia(hoje)}</span> : null}
        <PlacarDoHoje resolvidas={placar.resolvidas} total={placar.total} celulas={placar.celulas} />
        {!carregando && !vazioDeVez ? (
          <p className="hoje-sub">
            <span className="odo">
              <NumeroVivo valor={total} formatar={formatarInteiro} />
            </span>{' '}
            {total === 1 ? 'pendência' : 'pendências'} em{' '}
            <span className="odo">
              <NumeroVivo valor={areas} formatar={formatarInteiro} />
            </span>{' '}
            {areas === 1 ? 'área' : 'áreas'}, da mais urgente à menos urgente. Não muda com o mês escolhido acima.
          </p>
        ) : null}
      </header>
      {carregando ? (
        <div aria-busy="true" className="trilhas">
          {TRILHAS.map((t) => (
            <div key={t} className="trilha" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <EsqueletoDeTexto largura="8ch" />
              <EsqueletoDeTexto largura="100%" />
              <EsqueletoDeTexto largura="80%" />
            </div>
          ))}
        </div>
      ) : vazioDeVez ? (
        // Fix round 2, achado 1: enquanto houver `resolvidos` em exibição
        // (a janela do "✓ resolvido"), eles aparecem na trilha deles -- o
        // "vazia" só vence DEPOIS que a janela acaba, senão a última
        // pendência que zera pula direto para "Nada..." sem o odômetro, o
        // risco nem o selo.
        <p className="hoje-vazio" role="status">
          <span className="selo pos">✓ Faixa zerada</span>
          <span>Nada pedindo ação hoje.</span>
        </p>
      ) : (
        <div className="trilhas">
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
        <p key={area} className="text-xs text-negative" style={{ marginTop: 8 }}>
          Não consegui conferir {area} agora.
        </p>
      ))}
      <AvisoAoVivoDoHoje mensagem={mensagem} />
    </section>
  );
}
