import type { ReactElement, ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import type { ResumoDeBloco } from './recolhivelEstado';
import { useBlocoRecolhido } from './useBlocosRecolhidos';
import { cn } from './utils';

export interface RecolhivelProps {
  /** A tela — a primeira metade da chave de memória. Ex.: 'contas'. */
  tela: string;
  /** O bloco — a segunda metade. Ex.: 'posicao'. É também o sufixo do `id` da
   *  região (`regiao-contas-posicao`), então tem de ser único na tela. */
  bloco: string;
  /** O `id` do <h2> que JÁ nomeia a seção (`t-posicao`, `t-titulos`, …). O
   *  botão o usa em `aria-labelledby` para se anunciar com o nome do bloco. */
  idDoCabecalho: string;
  /** O cabeçalho pronto — normalmente um <CabecalhoDeBloco>. Fica SEMPRE
   *  visível, recolhido ou não. */
  cabecalho: ReactNode;
  /** O resumo de uma linha, mostrado SÓ quando recolhido. */
  resumo: ResumoDeBloco;
  /** O corpo do bloco. Continua montado quando recolhido. */
  children: ReactNode;
}

/**
 * Recolher e expandir um bloco (spec 2026-09-21 §6). Padrão Disclosure: um
 * botão nativo com `aria-expanded` / `aria-controls`, e um painel.
 *
 * ── Por que devolve um FRAGMENTO ────────────────────────────────────────────
 * A `<section data-bloco="…" className="flex flex-col gap-3">` de cada bloco
 * continua sendo o PAI DIRETO, com o mesmo `gap`, e nenhum teste de largura ou
 * de posição vê uma caixa nova. `[data-bloco="posicao"] h2` continua casando.
 *
 * ── Por que `[&[hidden]]:hidden` ────────────────────────────────────────────
 * O atributo `hidden` vale, no navegador, por `[hidden] { display: none }`, uma
 * regra de agente de usuário com especificidade de ELEMENTO: qualquer classe de
 * `display` no mesmo elemento (`flex`, `block`, `grid`) GANHA dela. E `cn()`
 * não usa tailwind-merge, então a classe da base vence a que se passa — a
 * família do `hidden sm:inline-flex` da Fase 22.
 * ⚠️ MEDIDO (Tailwind 4.3.2): o preflight que o app carrega JÁ reescreve a
 * regra como `[hidden]:where(:not([hidden='until-found'])) { display: none
 * !important }`, e por isso, HOJE, o painel some mesmo sem a variante (a sonda
 * que a remove segue verde). A variante de atributo fica como cinto e
 * suspensório: ela é o que sustenta o comportamento se o preflight mudar ou se
 * este componente for usado fora dele. A asserção do teste mede o `display`
 * COMPUTADO, nunca a presença do atributo — é o que fica vermelho quando o
 * painel deixa de esconder.
 *
 * ── Por que o corpo NÃO desmonta ────────────────────────────────────────────
 * As consultas do React Query seguem vivas (é de onde o resumo tira o número),
 * o filtro digitado no extrato continua lá e a sub-aba `?aba=` não se perde.
 * E `display: none` tira o conteúdo da ordem do Tab e da árvore de
 * acessibilidade — ao contrário de altura zero com `overflow: hidden`, onde o
 * foco entra num conteúdo que ninguém vê.
 *
 * ── Por que NÃO é `<details>` ───────────────────────────────────────────────
 * `<summary>` não aceita botão dentro, e três dos sete cabeçalhos carregam
 * `acoes` (`Transferir entre contas`, `Nova conta`). Também não é
 * `<div role="button">`: o botão nativo dá Enter e Espaço de graça.
 *
 * O painel NÃO leva `role="region"` nem `aria-labelledby`: a `<section
 * aria-labelledby="t-…">` que já existe é a região rotulada, e duplicar faria
 * o leitor de tela anunciar o mesmo nome aninhado (spec §6.2).
 *
 * ── Decisão visual (skill `impeccable`, modo Operate) ───────────────────────
 * Familiaridade vence invenção num painel de trabalho: a seta é a de
 * disclosure de sempre — `ChevronRight`, que gira 90° quando aberto —, em
 * botão ghost de 44px (só `hover:bg-surface-hover`, sem borda: a borda é do
 * índice de blocos, e dois vocabulários de botão na mesma tela seriam ruído).
 * O único movimento é essa rotação, com o vocabulário do `IndiceDeBlocos`.
 * O resumo é dado, não título: `font-dado`, 12px, caixa normal, sem tracking
 * — a caixa alta espaçada da legenda é ilegível para uma frase com valores.
 */
export function Recolhivel({ tela, bloco, idDoCabecalho, cabecalho, resumo, children }: RecolhivelProps): ReactElement {
  const { recolhido, alternar } = useBlocoRecolhido(tela, bloco);
  const idDaRegiao = `regiao-${tela}-${bloco}`;

  return (
    <>
      {/* `-ml-3` põe o TRAÇO da seta no alinhamento da tela; o alvo de 44px
          avança sobre a margem da página, que é folga. */}
      <div className="flex items-start gap-1">
        <button
          type="button"
          data-recolher={bloco}
          aria-expanded={!recolhido}
          aria-controls={idDaRegiao}
          aria-labelledby={idDoCabecalho}
          onClick={alternar}
          className={cn(
            '-ml-3 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-glass-sm',
            'text-text-secondary transition-colors duration-[var(--duration-fast)] ease-glass motion-reduce:transition-none',
            'hover:bg-surface-hover hover:text-text-primary',
            'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
          )}
        >
          <ChevronRight
            size={18}
            aria-hidden
            className={cn(
              'transition-transform duration-[var(--duration-fast)] ease-glass motion-reduce:transition-none',
              !recolhido && 'rotate-90',
            )}
          />
        </button>
        <div className="min-w-0 flex-1">
          {cabecalho}
          {recolhido ? <LinhaDeResumo bloco={bloco} resumo={resumo} /> : null}
        </div>
      </div>
      <div id={idDaRegiao} hidden={recolhido} className="flex flex-col gap-3 [&[hidden]]:hidden">
        {children}
      </div>
    </>
  );
}

/** As duas frases fixas moram AQUI, e não nas sete funções de resumo: são a
 *  mesma promessa em sete lugares.
 *
 *  🔴 O papel ARIA acompanha o estado. Recolhido, o corpo do bloco fica em
 *  `display: none` e o `role="alert"` dele sai da árvore de acessibilidade:
 *  sem papel aqui, um erro ficaria MUDO para o leitor de tela justamente
 *  quando o bloco está fechado. Erro é `alert`; "apurando…" é `status`
 *  (educado, sem interromper); o resumo pronto é dado, sem papel. */
function LinhaDeResumo({ bloco, resumo }: { bloco: string; resumo: ResumoDeBloco }) {
  const texto =
    resumo.estado === 'pronto' ? resumo.texto : resumo.estado === 'erro' ? 'não consegui apurar agora' : 'apurando…';
  return (
    <p
      data-resumo={bloco}
      role={resumo.estado === 'erro' ? 'alert' : resumo.estado === 'carregando' ? 'status' : undefined}
      className={cn(
        'num font-dado mt-2 text-xs leading-snug',
        resumo.estado === 'erro' ? 'text-negative' : resumo.estado === 'carregando' ? 'text-text-muted' : 'text-text-secondary',
      )}
    >
      {texto}
    </p>
  );
}
