import { cn } from '../../../components/ui/utils';
import { formatBRLSemCentavos, formatPercent } from '../../../lib/format';
import { variacao } from '../../../lib/agregacao';
import type { UUID } from '../../../types';

/** Uma coluna da Matriz — um setor (ou o balde `null`, "Sem setor"). A cor
 * SEMPRE vem de `corDoSetor()` (de quem chama, `DrePage`), nunca de posição
 * na lista — mesma gramática visual de `AnelPorSetor`/`ControlesDaDre`. */
export interface ColunaDaMatriz {
  setorId: UUID | null;
  nome: string;
  cor: string;
  receita: number;
  despesa: number;
  saldo: number;
  receitaAnterior: number;
  despesaAnterior: number;
  saldoAnterior: number;
}

/** A coluna Total — a empresa inteira, mesma soma que `MedidoresDaDre` usa. */
export interface TotalDaMatriz {
  receita: number;
  despesa: number;
  saldo: number;
  receitaAnterior: number;
  despesaAnterior: number;
  saldoAnterior: number;
}

export interface MatrizPorSetorProps {
  colunas: ColunaDaMatriz[];
  total: TotalDaMatriz;
  /** `null` = nenhum setor em foco (nenhuma coluna clicada ainda). */
  setorEmFoco: UUID | null;
  aoFocarSetor: (setorId: UUID | null) => void;
  /** Rótulo do mês de comparação, minúsculo: "julho". */
  rotuloAnterior: string;
}

const CLASSE_TH =
  'num font-dado px-3.5 py-2.5 text-[9px] font-semibold tracking-[0.14em] text-text-muted uppercase';

/** O selo retangular de variação da linha "vs. período anterior" (Fase C,
 * Task 6 — mesmo molde de `SeloPill` em `Demonstrativo.tsx`, substituindo o
 * `rounded-pill` da Fase B). Crescer é sempre bom aqui: a linha inteira é
 * sobre o RESULTADO (saldo), nunca sobre despesa isolada. */
function SeloDeVariacao({ valor }: { valor: number | null }) {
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
  const bom = valor >= 0;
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

function celulaMargem(receita: number, saldo: number): string {
  return receita > 0 ? `Margem ${formatPercent(saldo / receita)}` : '—';
}

/**
 * `setorEmFoco === null` tem DOIS significados diferentes na tela: em
 * `DrePage`, é "Todos os setores" (filtro global, ninguém em foco); em
 * `ColunaDaMatriz.setorId`, é "Sem setor" (o balde de transação sem setor
 * cadastrado). Sem o guard `setorEmFoco !== null`, a comparação nua
 * `coluna.setorId === setorEmFoco` casava os dois `null`s e nascia com a
 * coluna "Sem setor" marcada EM FOCO mesmo sem clique nenhum.
 */
function estaEmFoco(setorIdDaColuna: UUID | null, setorEmFoco: UUID | null): boolean {
  return setorEmFoco !== null && setorIdDaColuna === setorEmFoco;
}

/**
 * A Matriz por setor (microprocesso `2.3`, Fase B Task 6) — a segunda visão
 * do alternador, ao lado do Demonstrativo: cada setor vira uma COLUNA, para
 * responder "que setor está drenando a empresa" numa olhada só — pergunta
 * que o Demonstrativo (uma tabela do RECORTE ativo, um setor de cada vez)
 * não responde sem trocar o filtro repetidamente.
 *
 * Clicar no CABEÇALHO de uma coluna põe aquele setor em foco — o MESMO
 * `setorId` que o filtro de `ControlesDaDre` e o Demonstrativo usam (Task 4):
 * não é um recorte paralelo, é a mesma fonte única. É por isso que as barras
 * "para onde vai a despesa" (`BarrasDeCategoria`) seguem o clique — `DrePage`
 * já as recorta pelo mesmo `setorId`.
 *
 * `<table>` de verdade: é dado tabular, e o cabeçalho de coluna é um
 * `<button>` operável por teclado (Global Constraints da tarefa) —
 * `<th scope="col">` em volta dele mantém a semântica de tabela para o
 * leitor de tela mesmo com o clique embutido.
 */
export function MatrizPorSetor({ colunas, total, setorEmFoco, aoFocarSetor, rotuloAnterior }: MatrizPorSetorProps) {
  return (
    // A rolagem fica CONTIDA nesta `<div>`, não na página (regra do projeto:
    // "quem rola é a `window`") -- uma tabela com uma coluna por setor cresce
    // sem teto, e sem este contêiner ela estouraria a largura da tela em
    // qualquer viewport abaixo de ~720px (mesmo padrão de `dre-secao-tabela`,
    // a tabela por categoria antiga).
    <div className="overflow-x-auto">
      <table data-testid="dre-matriz" className="w-full min-w-[720px] border-collapse text-sm">
        <caption className="sr-only">Matriz por setor, comparada a {rotuloAnterior}</caption>
      <thead>
        <tr className="border-b border-border-glass text-left">
          <th scope="col" className={cn(CLASSE_TH, 'align-bottom')}>
            Setor
          </th>
          {colunas.map((coluna) => {
            const emFoco = estaEmFoco(coluna.setorId, setorEmFoco);
            // A coluna "Sem setor" (`setorId === null`) não tem sentinela
            // próprio para focar de verdade (fora do escopo deste conserto —
            // `aoFocarSetor(null)` já significa "Todos os setores"), então o
            // cabeçalho dela não é interativo: um `<span>`, não um `<button>`
            // que pareceria clicável e seria sempre um no-op.
            const semSetor = coluna.setorId === null;
            const conteudo = (
              <>
                <span aria-hidden className="h-[3px] w-full shrink-0 rounded-full" style={{ background: coluna.cor }} />
                <span className="inline-flex flex-wrap items-center gap-1.5 text-[12.5px] font-semibold text-text-primary">
                  {coluna.nome}
                  {emFoco && (
                    <span className="num font-dado rounded-pill bg-accent px-1.5 py-0.5 text-[8.5px] font-bold tracking-[0.06em] text-accent-contrast">
                      EM FOCO
                    </span>
                  )}
                </span>
              </>
            );
            return (
              <th
                key={coluna.setorId ?? 'sem-setor'}
                scope="col"
                aria-label={coluna.nome}
                className={cn('px-3.5 py-2.5 align-bottom font-normal', emFoco && 'bg-accent-soft')}
              >
                {semSetor ? (
                  <span className="flex min-h-11 w-full flex-col items-start gap-1.5 rounded-glass-sm px-0.5 py-1 text-left">
                    {conteudo}
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => aoFocarSetor(coluna.setorId)}
                    aria-pressed={emFoco}
                    className={cn(
                      'flex min-h-11 w-full flex-col items-start gap-1.5 rounded-glass-sm px-0.5 py-1 text-left outline-none',
                      'focus-visible:ring-2 focus-visible:ring-accent/40',
                    )}
                  >
                    {conteudo}
                  </button>
                )}
              </th>
            );
          })}
          <th scope="col" aria-label="Total" className="border-l border-border-glass-strong px-3.5 py-2.5 align-bottom font-normal">
            <span className="flex flex-col gap-1.5">
              <span aria-hidden className="h-[3px] w-full shrink-0 rounded-full bg-accent" />
              <span className="text-[12.5px] font-bold text-text-primary">Total</span>
            </span>
          </th>
        </tr>
      </thead>
      <tbody>
        <tr className="border-b border-border-glass/60">
          <th scope="row" className={CLASSE_TH}>
            Receita
          </th>
          {colunas.map((coluna) => (
            <td
              key={coluna.setorId ?? 'sem-setor'}
              className={cn('num font-dado px-3.5 py-2.5 text-text-primary', estaEmFoco(coluna.setorId, setorEmFoco) && 'bg-accent-soft')}
            >
              {formatBRLSemCentavos(coluna.receita)}
            </td>
          ))}
          <td className="num font-dado border-l border-border-glass-strong px-3.5 py-2.5 font-semibold text-text-primary">
            {formatBRLSemCentavos(total.receita)}
          </td>
        </tr>

        <tr className="border-b border-border-glass/60">
          <th scope="row" className={CLASSE_TH}>
            Despesas
          </th>
          {colunas.map((coluna) => (
            <td
              key={coluna.setorId ?? 'sem-setor'}
              className={cn('num font-dado px-3.5 py-2.5 text-text-primary', estaEmFoco(coluna.setorId, setorEmFoco) && 'bg-accent-soft')}
            >
              {formatBRLSemCentavos(coluna.despesa)}
            </td>
          ))}
          <td className="num font-dado border-l border-border-glass-strong px-3.5 py-2.5 font-semibold text-text-primary">
            {formatBRLSemCentavos(total.despesa)}
          </td>
        </tr>

        <tr className="border-b border-border-glass/60 bg-surface-sunken/40">
          <th scope="row" className={CLASSE_TH}>
            Resultado
          </th>
          {colunas.map((coluna) => (
            <td
              key={coluna.setorId ?? 'sem-setor'}
              aria-label={`${formatBRLSemCentavos(coluna.saldo)}, ${celulaMargem(coluna.receita, coluna.saldo)}`}
              className={cn('px-3.5 py-2.5', estaEmFoco(coluna.setorId, setorEmFoco) && 'bg-accent-soft')}
            >
              <div className="flex flex-col gap-0.5">
                <span className={cn('num font-numero text-[17px] font-bold', coluna.saldo >= 0 ? 'text-positive' : 'text-negative')}>
                  {formatBRLSemCentavos(coluna.saldo)}
                </span>
                <span className="num font-dado text-[9.5px] text-text-muted uppercase">
                  {celulaMargem(coluna.receita, coluna.saldo)}
                </span>
              </div>
            </td>
          ))}
          <td
            aria-label={`${formatBRLSemCentavos(total.saldo)}, ${celulaMargem(total.receita, total.saldo)}`}
            className="border-l border-border-glass-strong px-3.5 py-2.5"
          >
            <div className="flex flex-col gap-0.5">
              <span className={cn('num font-numero text-[19px] font-bold', total.saldo >= 0 ? 'text-positive' : 'text-negative')}>
                {formatBRLSemCentavos(total.saldo)}
              </span>
              <span className="num font-dado text-[9.5px] text-text-muted uppercase">
                {celulaMargem(total.receita, total.saldo)}
              </span>
            </div>
          </td>
        </tr>

        <tr>
          <th scope="row" className={CLASSE_TH}>
            vs. {rotuloAnterior}
          </th>
          {colunas.map((coluna) => (
            <td
              key={coluna.setorId ?? 'sem-setor'}
              className={cn('px-3.5 py-2.5', estaEmFoco(coluna.setorId, setorEmFoco) && 'bg-accent-soft')}
            >
              <SeloDeVariacao valor={variacao(coluna.saldo, coluna.saldoAnterior)} />
            </td>
          ))}
          <td className="border-l border-border-glass-strong px-3.5 py-2.5">
            <SeloDeVariacao valor={variacao(total.saldo, total.saldoAnterior)} />
          </td>
        </tr>
        </tbody>
      </table>
    </div>
  );
}
