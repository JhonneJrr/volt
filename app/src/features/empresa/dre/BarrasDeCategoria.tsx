import { formatBRLSemCentavos, formatPercent } from '../../../lib/format';

export interface ItemDeBarra {
  id: string | null;
  rotulo: string;
  valor: number;
  /** Fração (0–1) sobre o TOTAL de despesa do recorte. */
  pct: number;
}

export interface BarrasDeCategoriaProps {
  itens: ItemDeBarra[];
  total: number;
  /** `null` = empresa inteira; o subtítulo muda. */
  nomeDoSetor: string | null;
  corDaBarra: string;
}

/** A partir da 6ª categoria, tudo vira uma linha "Outras N categorias" —
 * nunca uma lista infinita (regra do desenho, Task 5). */
const MAXIMO_INDIVIDUAL = 5;

/** Cinza neutro da linha "Outras" — fora da paleta de propósito, como
 * `COR_SEM_SETOR`: um agrupado não é uma categoria a mais. */
const COR_OUTRAS = 'var(--color-text-muted)';

/**
 * "Para onde vai a despesa" (microprocesso `2.3`, Fase B Task 5) — as
 * categorias de despesa do RECORTE em foco, ordenadas do maior para o menor.
 * A maior barra ocupa 100% da trilha e as outras são proporcionais A ELA, não
 * ao total — é o que dá a leitura de ranking (a segunda categoria "do
 * tamanho" da primeira, não uma fração pequena que se perde visualmente).
 *
 * **Aparece nas DUAS visões** (Demonstrativo e a Matriz da Task 6): quem
 * escolhe o recorte é sempre quem chama (`DrePage`), pela prop `nomeDoSetor`
 * — este componente não sabe em que visão está, só desenha o que recebeu.
 *
 * Lista de verdade (`<ul>`/`<li>`): percentual e valor são TEXTO, nunca só a
 * largura da barra — cor e comprimento não podem ser o único canal de
 * informação (Global Constraints da Task 5).
 */
export function BarrasDeCategoria({ itens, total, nomeDoSetor, corDaBarra }: BarrasDeCategoriaProps) {
  const ordenados = [...itens].sort((a, b) => b.valor - a.valor);
  const individuais = ordenados.slice(0, MAXIMO_INDIVIDUAL);
  const restantes = ordenados.slice(MAXIMO_INDIVIDUAL);

  const linhas = [
    ...individuais.map((item) => ({
      chave: item.id ?? 'sem-categoria',
      rotulo: item.rotulo,
      valor: item.valor,
      pct: item.pct,
      cor: corDaBarra,
    })),
    ...(restantes.length > 0
      ? [
          {
            chave: 'outras',
            rotulo: `Outras ${restantes.length} categorias`,
            valor: restantes.reduce((acc, item) => acc + item.valor, 0),
            pct: restantes.reduce((acc, item) => acc + item.pct, 0),
            cor: COR_OUTRAS,
          },
        ]
      : []),
  ];

  const maiorValor = linhas[0]?.valor ?? 0;
  const subtitulo = nomeDoSetor ? `${nomeDoSetor} · ${formatBRLSemCentavos(total)} no mês` : `Empresa inteira · ${formatBRLSemCentavos(total)} no mês`;

  return (
    <div className="flex flex-col gap-3" data-testid="dre-barras-categoria">
      <div className="flex flex-col gap-0.5">
        <span className="text-[13px] font-bold text-text-primary">Para onde vai a despesa</span>
        <span className="text-[11px] text-text-muted">{subtitulo}</span>
      </div>

      <ul className="flex flex-col gap-3">
        {linhas.map((linha) => {
          // `maiorValor` é o valor da MAIOR CATEGORIA INDIVIDUAL (linhas[0]),
          // não necessariamente o maior valor exibido: "Outras N categorias"
          // soma uma CAUDA inteira e pode superar a líder sozinha (achado
          // Importante 1 da revisão do Lote A). `Math.min(100, …)` é o
          // conserto; `overflow-hidden` na trilha (abaixo) é defesa em
          // profundidade -- mesmo par usado em `AnalisesEmpresaPage.tsx:179`
          // pra essa mesma classe de barra de proporção.
          const larguraPct = maiorValor > 0 ? Math.min(100, (linha.valor / maiorValor) * 100) : 0;
          return (
            <li key={linha.chave} className="flex flex-col gap-1.5">
              <div className="flex items-baseline gap-2">
                <span
                  data-testid="dre-barra-rotulo"
                  className={linha.chave === 'outras' ? 'flex-1 text-[12px] font-medium text-text-muted' : 'flex-1 text-[12px] font-medium text-text-primary'}
                >
                  {linha.rotulo}
                </span>
                <span className="num font-dado text-[11px] text-text-secondary">{formatBRLSemCentavos(linha.valor)}</span>
                <span className="num font-dado w-11 text-right text-[11.5px] font-bold text-text-primary">
                  {formatPercent(linha.pct)}
                </span>
              </div>
              <span aria-hidden className="block h-1.5 overflow-hidden rounded-full bg-surface-sunken">
                <span
                  data-testid="dre-barra-preenchimento"
                  className="block h-1.5 rounded-full"
                  style={{ width: `${larguraPct}%`, background: linha.cor }}
                />
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
