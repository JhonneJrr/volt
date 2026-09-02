import { useId, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { cn } from '../../../components/ui/utils';
import { formatBRLSemCentavos, formatPercent } from '../../../lib/format';
import { compararPeriodos, variacao } from '../../../lib/agregacao';
import type { Comparacao } from '../../../lib/agregacao';

/** Uma linha CONTÁBIL do Demonstrativo — Receita/Despesas expandem para as
 * categorias delas; Resultado é o fecho, nunca expande (`filhos: []`). */
export interface LinhaDoDemonstrativo {
  chave: 'receita' | 'despesas' | 'resultado';
  rotulo: string;
  valor: number;
  /** Fração (0–1) sobre a receita do RECORTE visível, nunca a da empresa. `null` sem receita no recorte. */
  pctReceita: number | null;
  valorAnterior: number;
  filhos: Array<{ id: string | null; rotulo: string; valor: number; pctReceita: number | null; valorAnterior: number }>;
}

export interface DemonstrativoProps {
  linhas: LinhaDoDemonstrativo[];
  /** Rótulo do mês de comparação, minúsculo: "julho". */
  rotuloAnterior: string;
  /** `null` = empresa inteira. */
  nomeDoSetorEmFoco: string | null;
  /**
   * A consulta do mês anterior (`itensAnteriores`, `DrePage`) ainda não
   * resolveu ou falhou — achado da revisão final da Fase B. Sem este flag,
   * `linha.valorAnterior`/`filho.valorAnterior` chegam como `0` (a query
   * falhou, `itensAnteriores` é `undefined`, `resultado(undefined ?? [])` é
   * zero) e a coluna "Período anterior" mostra "R$ 0" — um número FALSO,
   * nunca apurado. Com o flag, ela mostra "—" em vez disso. O selo de
   * Variação não precisa do flag: `variacao(atual, 0)` já devolve `null`
   * sozinho, e os dois selos (`SeloPill`/`SeloTexto`) já tratam `null` como
   * "—".
   */
  comparacaoIndisponivel?: boolean;
}

/** Crescer é bom em Receita/Resultado; em Despesas crescer é ruim. Os filhos
 * herdam a regra da linha-mãe (uma categoria de despesa que cresce também é ruim). */
const CRESCE_EH_BOM: Record<LinhaDoDemonstrativo['chave'], boolean> = {
  receita: true,
  despesas: false,
  resultado: true,
};

/** O selo retangular de variação das linhas-mãe (Fase C, Task 6 — substitui o
 * `rounded-pill` da Fase B pelo vocabulário de terminal financeiro). */
function SeloPill({
  valor,
  cresceEhBom,
  inversao,
}: {
  valor: number | null;
  cresceEhBom: boolean;
  /** Só a linha Resultado passa isto — mesmos textos do medidor (`MedidoresDaDre.tsx`). */
  inversao?: Extract<Comparacao, { tipo: 'inversao' }>;
}) {
  if (inversao) {
    const saiuDoVermelho = inversao.para > 0;
    return (
      <span
        data-testid="dre-selo-variacao"
        className={cn(
          'num font-dado inline-block rounded-[3px] border px-1.5 py-0.5 text-[9.5px] font-bold tracking-[0.08em] uppercase',
          saiuDoVermelho
            ? 'border-positive/40 bg-positive-soft text-positive'
            : 'border-negative/40 bg-negative-soft text-negative',
        )}
      >
        {saiuDoVermelho ? 'Saiu do vermelho' : 'Entrou no vermelho'}
      </span>
    );
  }
  if (valor === null) {
    return (
      <span
        data-testid="dre-selo-variacao"
        className="num font-dado inline-block rounded-[3px] border border-border-glass bg-surface-sunken px-1.5 py-0.5 text-[9.5px] font-bold tracking-[0.08em] text-text-muted uppercase"
      >
        —
      </span>
    );
  }
  const bom = (valor >= 0) === cresceEhBom;
  return (
    <span
      data-testid="dre-selo-variacao"
      className={cn(
        'num font-dado inline-block rounded-[3px] border px-1.5 py-0.5 text-[9.5px] font-bold tracking-[0.08em] uppercase',
        bom ? 'border-positive/40 bg-positive-soft text-positive' : 'border-negative/40 bg-negative-soft text-negative',
      )}
    >
      {formatPercent(valor, { sinal: true })}
    </span>
  );
}

/** O selo de variação dos filhos: texto colorido simples, sem pill — um degrau
 * abaixo da linha-mãe, como o canvas desenha. */
function SeloTexto({ valor, cresceEhBom }: { valor: number | null; cresceEhBom: boolean }) {
  if (valor === null) {
    return <span className="num font-dado text-[10.5px] text-text-muted">—</span>;
  }
  const bom = (valor >= 0) === cresceEhBom;
  return (
    <span className={cn('num font-dado text-[10.5px]', bom ? 'text-positive' : 'text-negative')}>
      {formatPercent(valor, { sinal: true })}
    </span>
  );
}

const CLASSE_TH =
  'num font-dado px-3 py-2 text-[9px] font-semibold tracking-[0.14em] text-text-muted uppercase';

/**
 * O Demonstrativo (microprocesso `2.3`, apuração da DRE gerencial) — três
 * linhas contábeis (Receita, Despesas, Resultado) numa `<table>` de verdade:
 * é dado tabular, e o leitor de tela precisa dos cabeçalhos (`<th scope="col">`).
 * Receita e Despesas expandem para as categorias delas; Resultado é o fecho,
 * nunca expande — **é essa forma que aguenta a dívida 42 (a cascata contábil de
 * verdade) quando ela for paga**: níveis novos entram como linhas, sem
 * redesenho.
 *
 * A coluna "% da receita" é sempre sobre a receita do RECORTE visível — se o
 * filtro de setor (Task 4) está em Comercial, é a receita do Comercial, nunca
 * a da empresa. Quem calcula isso é `linhas` (montada por `DrePage`, a partir
 * de `agregarPorCategoria`/`resultado`); este componente só formata e decide
 * cor — nenhuma soma acontece aqui, mesma disciplina de `MedidoresDaDre`.
 */
export function Demonstrativo({ linhas, rotuloAnterior, nomeDoSetorEmFoco, comparacaoIndisponivel }: DemonstrativoProps) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const [abertos, setAbertos] = useState<Record<string, boolean>>({});

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2 px-1">
        <span className="text-[11px] text-text-secondary">
          {nomeDoSetorEmFoco ? `Recorte: ${nomeDoSetorEmFoco}` : 'Recorte: empresa inteira'}
        </span>
        {nomeDoSetorEmFoco ? (
          <span className="num font-dado rounded-pill bg-accent-soft px-1.5 py-0.5 text-[9.5px] font-bold tracking-[0.06em] text-accent-strong">
            SETOR FILTRADO
          </span>
        ) : null}
      </div>

      {/*
       * Sem este contêiner a tabela (`min-w-[560px]`) estoura a largura da
       * tela abaixo de ~600px — mesmo padrão de `MatrizPorSetor.tsx`
       * (construída depois, no Lote B) e da versão antiga desta página
       * (`GlassCard className="overflow-x-auto"`), regressão pega na
       * revisão final da Fase B.
       */}
      <div className="overflow-x-auto">
      <table data-testid="dre-demonstrativo" className="w-full min-w-[560px] border-collapse text-sm">
        <caption className="sr-only">
          Demonstrativo — {nomeDoSetorEmFoco ?? 'empresa inteira'}, comparado a {rotuloAnterior}
        </caption>
        <colgroup>
          <col />
          <col style={{ width: '108px' }} />
          <col style={{ width: '80px' }} />
          <col style={{ width: '108px' }} />
          <col style={{ width: '92px' }} />
        </colgroup>
        <thead>
          <tr className="border-b border-border-glass text-left">
            <th scope="col" className={CLASSE_TH}>
              Linha
            </th>
            <th scope="col" className={cn(CLASSE_TH, 'text-right')}>
              Período
            </th>
            <th scope="col" className={cn(CLASSE_TH, 'text-right')}>
              % da receita
            </th>
            <th scope="col" className={cn(CLASSE_TH, 'text-right')}>
              Período anterior · {rotuloAnterior}
            </th>
            <th scope="col" className={cn(CLASSE_TH, 'text-right')}>
              Variação
            </th>
          </tr>
        </thead>
        {linhas.map((linha) => {
          const idFilhos = `${uid}-${linha.chave}-filhos`;
          const aberta = !!abertos[linha.chave];
          const expansivel = linha.filhos.length > 0;
          const cresceEhBom = CRESCE_EH_BOM[linha.chave];
          const ehResultado = linha.chave === 'resultado';
          // Só o Resultado inverte sinal; receita/despesa seguem com `variacao`.
          const comparacao = ehResultado ? compararPeriodos(linha.valor, linha.valorAnterior) : null;
          return (
            <tbody key={linha.chave} id={idFilhos}>
              <tr
                data-testid={`dre-linha-${linha.chave}`}
                className={cn(
                  'border-b border-border-glass/60',
                  ehResultado && 'border-t-[1.5px] border-border-glass-strong bg-accent-soft',
                )}
              >
                <td className="px-3 py-2.5">
                  {expansivel ? (
                    <button
                      type="button"
                      aria-expanded={aberta}
                      aria-controls={idFilhos}
                      onClick={() => setAbertos((atual) => ({ ...atual, [linha.chave]: !atual[linha.chave] }))}
                      // `min-h-11` = o piso de 44px do dedo (conserto Importante 2
                      // da revisão do Lote A) -- mesmo padrão de
                      // `CategoriasDoSetor.tsx`/`ControlesDaDre.tsx`: o texto sozinho
                      // não bate 44px, `min-height` força o piso sem mexer na
                      // densidade visual da tabela (a célula cresce pra caber).
                      className="flex min-h-11 items-center gap-2 rounded-glass-sm font-semibold text-text-primary outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
                    >
                      <ChevronRight
                        aria-hidden
                        className={cn(
                          'size-3.5 shrink-0 text-accent-strong transition-transform duration-[var(--duration-fast)] motion-reduce:transition-none',
                          aberta && 'rotate-90',
                        )}
                      />
                      {linha.rotulo}
                    </button>
                  ) : (
                    <span className="font-bold text-text-primary">{linha.rotulo}</span>
                  )}
                </td>
                <td className="num font-dado px-3 py-2.5 text-right font-semibold text-text-primary">
                  {formatBRLSemCentavos(linha.valor)}
                </td>
                <td className="num font-dado px-3 py-2.5 text-right text-text-secondary">
                  {linha.pctReceita !== null ? formatPercent(linha.pctReceita) : '—'}
                </td>
                <td className="num font-dado px-3 py-2.5 text-right text-text-secondary">
                  {comparacaoIndisponivel ? '—' : formatBRLSemCentavos(linha.valorAnterior)}
                </td>
                <td className="px-3 py-2.5 text-right">
                  <SeloPill
                    valor={variacao(linha.valor, linha.valorAnterior)}
                    cresceEhBom={cresceEhBom}
                    inversao={comparacao?.tipo === 'inversao' ? comparacao : undefined}
                  />
                </td>
              </tr>
              {aberta &&
                expansivel &&
                linha.filhos.map((filho, i) => (
                  <tr
                    key={filho.id ?? `sem-categoria-${i}`}
                    data-testid={`dre-filho-${linha.chave}`}
                    className="border-b border-border-glass/40"
                  >
                    <td className="pl-11 pr-3 py-2 text-[12px] text-text-secondary">{filho.rotulo}</td>
                    <td className="num font-dado px-3 py-2 text-right text-[11.5px] text-text-primary">
                      {formatBRLSemCentavos(filho.valor)}
                    </td>
                    <td className="num font-dado px-3 py-2 text-right text-[10.5px] text-text-muted">
                      {filho.pctReceita !== null ? formatPercent(filho.pctReceita) : '—'}
                    </td>
                    <td className="num font-dado px-3 py-2 text-right text-[11px] text-text-secondary">
                      {comparacaoIndisponivel ? '—' : formatBRLSemCentavos(filho.valorAnterior)}
                    </td>
                    <td className="px-3 py-2 text-right">
                      <SeloTexto valor={variacao(filho.valor, filho.valorAnterior)} cresceEhBom={cresceEhBom} />
                    </td>
                  </tr>
                ))}
            </tbody>
          );
        })}
      </table>
      </div>
    </div>
  );
}
